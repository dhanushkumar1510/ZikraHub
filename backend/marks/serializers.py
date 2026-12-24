from decimal import Decimal, InvalidOperation
from math import ceil

from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import User, Course, StudentProfile, SemesterRecord


SPECIAL_MARKS = {"-", "N/A", "NIL"}


def validate_mark(value, maximum):
    value = str(value or "").strip()
    if not value:
        return ""
    value = value.upper()
    if value in SPECIAL_MARKS:
        return value
    try:
        number = Decimal(value)
        if not number.is_finite() or number < 0 or number > maximum:
            raise ValueError
        if number.as_tuple().exponent < -2:
            raise ValueError
        return format(number, "f")
    except (InvalidOperation, ValueError, OverflowError):
        raise serializers.ValidationError(
            f"Enter a mark between 0 and {maximum}, with up to 2 decimal places, or -, N/A, NIL."
        )


class CourseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Course
        fields = ("code", "name", "category", "total_semesters")


class ProfileSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(source="user.email", read_only=True)
    course = CourseSerializer(read_only=True)
    course_locked = serializers.BooleanField(read_only=True)

    class Meta:
        model = StudentProfile
        fields = ("full_name", "phone", "email", "course", "admission_year",
                  "course_completed_at", "course_edit_deadline", "course_locked")


class EditProfileSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=100, trim_whitespace=True)


class RegistrationSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=100, trim_whitespace=True)
    email = serializers.EmailField()
    phone = serializers.RegexField(r"^[0-9]{10}$", max_length=10,
                                   error_messages={"invalid": "Enter a 10-digit phone number."})
    password = serializers.CharField(write_only=True, min_length=8, max_length=128,
                                     trim_whitespace=False)
    course = serializers.SlugRelatedField(slug_field="code", queryset=Course.objects.all())
    admission_year = serializers.IntegerField(min_value=1960)

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("An account already exists for this email.")
        return email

    def validate(self, attrs):
        year = timezone.localdate().year
        admission = attrs["admission_year"]
        duration = ceil(attrs["course"].total_semesters / 2)
        if admission > year or admission + duration - 1 < year:
            raise serializers.ValidationError(
                {"admission_year": "Select an admission year for a currently enrolled student."}
            )
        candidate = User(email=attrs["email"], first_name=attrs["full_name"][:150])
        try:
            password_validation.validate_password(attrs["password"], candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": exc.messages})
        return attrs

    def create(self, validated_data):
        try:
            with transaction.atomic():
                user = User.objects.create_user(
                    email=validated_data["email"], password=validated_data["password"]
                )
                profile = StudentProfile.objects.create(
                    user=user, full_name=validated_data["full_name"], phone=validated_data["phone"],
                    course=validated_data["course"], admission_year=validated_data["admission_year"],
                )
                SemesterRecord.objects.bulk_create([
                    SemesterRecord(student=profile, number=number)
                    for number in range(1, profile.course.total_semesters + 1)
                ])
            return profile
        except IntegrityError:
            raise serializers.ValidationError({"email": "Unable to create this account. Check whether the email already exists."})


class LoginSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        attrs["email"] = attrs["email"].strip().lower()
        return super().validate(attrs)


class AttemptInput(serializers.Serializer):
    status = serializers.ChoiceField(choices=["CURRENT", "PASSED", "ARREAR"])
    exam_date = serializers.DateField(required=False, allow_null=True)


class SubjectInput(serializers.Serializer):
    name = serializers.CharField(max_length=150, allow_blank=True, trim_whitespace=True)
    internals = serializers.ListField(
        child=serializers.CharField(max_length=20, allow_blank=True), max_length=12,
    )
    external_maximum = serializers.DecimalField(max_digits=7, decimal_places=2,
                                                min_value=Decimal("0.01"))
    external_mark = serializers.CharField(max_length=20, allow_blank=True)
    attempts = AttemptInput(many=True, required=False, max_length=20)


class SemesterInput(serializers.Serializer):
    revision = serializers.IntegerField(min_value=0)
    internal_maximums = serializers.ListField(
        child=serializers.DecimalField(max_digits=7, decimal_places=2,
                                       min_value=Decimal("0.01")),
        max_length=12,
    )
    subjects = SubjectInput(many=True, max_length=40)

    def validate(self, attrs):
        maximums = attrs["internal_maximums"]
        for index, subject in enumerate(attrs["subjects"], 1):
            if len(subject["internals"]) != len(maximums):
                raise serializers.ValidationError(
                    {"subjects": f"Subject {index} must have one mark for each internal exam."}
                )
            try:
                subject["internals"] = [
                    validate_mark(mark, maximums[i])
                    for i, mark in enumerate(subject["internals"])
                ]
                subject["external_mark"] = validate_mark(
                    subject["external_mark"], subject["external_maximum"]
                )
            except serializers.ValidationError as exc:
                raise serializers.ValidationError({"subjects": [f"Subject {index}: {exc.detail[0]}"]})
        return attrs


class RevisionInput(serializers.Serializer):
    revision = serializers.IntegerField(min_value=0)


class PasswordRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=128)
    token = serializers.CharField(max_length=200)
    password = serializers.CharField(min_length=8, max_length=128, trim_whitespace=False)


def draft_is_complete(subjects, internal_count):
    return bool(subjects) and all(
        subject["name"].strip()
        and len(subject["internals"]) == internal_count
        and all(mark != "" for mark in subject["internals"])
        and subject["external_mark"] != ""
        for subject in subjects
    )


def serialize_semester(record):
    return {
        "number": record.number,
        "revision": record.revision,
        "completed_at": record.completed_at,
        "internal_maximums": record.internal_maximums,
        "subjects": [{
            "name": subject.name,
            "internals": [exam.mark for exam in subject.internals.all()],
            "external_maximum": str(subject.external_maximum),
            "external_mark": subject.external_mark,
            "attempts": [{"status": attempt.status, "exam_date": attempt.exam_date}
                         for attempt in subject.attempts.all()],
        } for subject in record.subjects.all()],
    }
