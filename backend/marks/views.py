from datetime import timedelta
import logging

from django.conf import settings
from django.contrib.auth import password_validation
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import transaction, connection
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode
from django.db.models import Prefetch
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken

from .models import User, Course, StudentProfile, SemesterRecord, Subject, InternalExam, ExamAttempt
from .serializers import (
    CourseSerializer, ProfileSerializer, EditProfileSerializer, RegistrationSerializer,
    LoginSerializer, SemesterInput, RevisionInput, PasswordRequestSerializer,
    PasswordConfirmSerializer, draft_is_complete, serialize_semester,
)

logger = logging.getLogger(__name__)


def own_profile(user, lock=False):
    qs = StudentProfile.objects.select_related("course", "user")
    # Lock profile before semester changes to serialize all edits and deadline updates.
    if lock:
        qs = qs.select_for_update()
    try:
        return qs.get(user=user)
    except StudentProfile.DoesNotExist:
        raise NotFound("No student profile found.")


def student_semester(profile, number, lock=False):
    qs = SemesterRecord.objects.filter(student=profile)
    if lock:
        qs = qs.select_for_update()
    return get_object_or_404(qs, number=number)


def course_summary(profile):
    rows = list(profile.semesters.values("number", "completed_at", "revision"))
    return {
        "profile": ProfileSerializer(profile).data,
        "semesters": rows,
        "completed_count": sum(row["completed_at"] is not None for row in rows),
        "total_semesters": profile.course.total_semesters,
    }


def forbidden_locked():
    return Response({"detail": "Your 15-day editing period has ended. The Memory Book is locked."},
                    status=status.HTTP_403_FORBIDDEN)


def conflict():
    return Response({"detail": "This semester was changed elsewhere. Reload it before saving."},
                    status=status.HTTP_409_CONFLICT)


class HealthView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except Exception:
            logger.exception("Database health check failed")
            return Response({"status": "unavailable"}, status=503)
        return Response({"status": "ok", "database": "connected"})


class CoursesView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response(CourseSerializer(Course.objects.all().order_by("id"), many=True).data)


class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "register"

    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"message": "Registration successful! Your Memory Book is ready."},
                        status=status.HTTP_201_CREATED)


class LoginView(TokenObtainPairView):
    serializer_class = LoginSerializer
    throttle_scope = "login"


class RefreshView(TokenRefreshView):
    throttle_scope = "refresh"


class LogoutView(APIView):
    def post(self, request):
        # Only revoke the current user's submitted refresh token.
        try:
            token = RefreshToken(request.data.get("refresh", ""))
            if str(token.get("user_id")) != str(request.user.id):
                return Response({"detail": "Invalid token."}, status=400)
            token.blacklist()
        except TokenError:
            pass
        return Response(status=204)


class MeView(APIView):
    def get(self, request):
        return Response(ProfileSerializer(own_profile(request.user)).data)

    @transaction.atomic
    def patch(self, request):
        profile = own_profile(request.user, lock=True)
        serializer = EditProfileSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile.full_name = serializer.validated_data["full_name"]
        profile.save(update_fields=["full_name"])
        return Response(ProfileSerializer(profile).data)


class DashboardView(APIView):
    def get(self, request):
        return Response(course_summary(own_profile(request.user)))


class SemesterView(APIView):
    def get(self, request, number):
        profile = own_profile(request.user)
        record = student_semester(profile, number)
        return Response(serialize_semester(record))

    @transaction.atomic
    def put(self, request, number):
        profile = own_profile(request.user, lock=True)
        if profile.course_locked:
            return forbidden_locked()
        record = student_semester(profile, number, lock=True)
        serializer = SemesterInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data["revision"] != record.revision:
            return conflict()
        complete = draft_is_complete(data["subjects"], len(data["internal_maximums"]))
        if profile.course_completed_at and not complete:
            return Response({"detail": "During the 15-day editing period, keep every semester complete."},
                            status=400)

        # Replace the validated snapshot in a single transaction. No unrelated records affected.
        record.subjects.all().delete()
        for position, item in enumerate(data["subjects"], 1):
            subject = Subject.objects.create(
                semester=record, position=position, name=item["name"],
                external_maximum=item["external_maximum"], external_mark=item["external_mark"],
            )
            InternalExam.objects.bulk_create([
                InternalExam(subject=subject, number=i, mark=mark)
                for i, mark in enumerate(item["internals"], 1)
            ])
            ExamAttempt.objects.bulk_create([
                ExamAttempt(subject=subject, number=i, status=attempt["status"],
                            exam_date=attempt.get("exam_date"))
                for i, attempt in enumerate(item.get("attempts", []), 1)
            ])
        record.internal_maximums = [str(value) for value in data["internal_maximums"]]
        if not complete:
            record.completed_at = None
        record.revision += 1
        record.save(update_fields=["internal_maximums", "completed_at", "revision"])
        return Response(serialize_semester(record))


class CompleteSemesterView(APIView):
    @transaction.atomic
    def post(self, request, number):
        profile = own_profile(request.user, lock=True)
        if profile.course_locked:
            return forbidden_locked()
        record = student_semester(profile, number, lock=True)
        serializer = RevisionInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        if serializer.validated_data["revision"] != record.revision:
            return conflict()
        data = serialize_semester(record)
        if not draft_is_complete(data["subjects"], len(data["internal_maximums"])):
            return Response({"detail": "Fill every subject name and all internal/external marks before completing."},
                            status=400)
        if not record.completed_at:
            record.completed_at = timezone.now()
            record.revision += 1
            record.save(update_fields=["completed_at", "revision"])
        return Response(serialize_semester(record))


class CompleteCourseView(APIView):
    @transaction.atomic
    def post(self, request):
        profile = own_profile(request.user, lock=True)
        if profile.course_completed_at:
            return Response(course_summary(profile))
        count = profile.semesters.filter(completed_at__isnull=False).count()
        if count != profile.course.total_semesters:
            return Response({"detail": "Complete all semesters first."}, status=400)
        now = timezone.now()
        profile.course_completed_at = now
        profile.course_edit_deadline = now + timedelta(days=15)
        profile.save(update_fields=["course_completed_at", "course_edit_deadline"])
        return Response(course_summary(profile))


class PasswordRequestView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "password_reset"

    def post(self, request):
        serializer = PasswordRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.filter(
            email=serializer.validated_data["email"].strip().lower(), is_active=True,
        ).first()
        if user and user.has_usable_password():
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            url = f"{settings.FRONTEND_URL}/reset-password?uid={uid}&token={token}"
            try:
                send_mail(
                    "Reset your ZikraHub password",
                    f"Use this link within 1 hour to reset your password:\n{url}\n"
                    "If you did not request this, ignore this email.",
                    settings.DEFAULT_FROM_EMAIL, [user.email], fail_silently=False,
                )
            except Exception:
                logger.exception("Password reset email delivery failed")
        return Response({"message": "If an account exists, a password reset link will be sent."})


class PasswordConfirmView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "password_confirm"

    @transaction.atomic
    def post(self, request):
        serializer = PasswordConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            user_id = int(force_str(urlsafe_base64_decode(data["uid"])))
            user = User.objects.select_for_update().get(pk=user_id, is_active=True)
        except (ValueError, TypeError, OverflowError, UnicodeError, User.DoesNotExist):
            return Response({"detail": "Invalid or expired reset link."}, status=400)
        if not default_token_generator.check_token(user, data["token"]):
            return Response({"detail": "Invalid or expired reset link."}, status=400)
        try:
            password_validation.validate_password(data["password"], user)
        except DjangoValidationError as exc:
            return Response({"password": exc.messages}, status=400)
        user.set_password(data["password"])
        user.save(update_fields=["password"])
        for token in OutstandingToken.objects.filter(user=user):
            BlacklistedToken.objects.get_or_create(token=token)
        return Response({"message": "Password changed successfully. Sign in with your new password."})
