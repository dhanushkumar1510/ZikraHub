from datetime import timedelta
from urllib.parse import urlparse, parse_qs
from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APITestCase
from .models import Course, StudentProfile, SemesterRecord, Subject, InternalExam

User = get_user_model()


class MemoryBookTests(APITestCase):
    def registration(self, email="student@example.test", course="dpharm", **changes):
        data = {
            "full_name": "Test Student", "email": email, "phone": "9876543210",
            "password": "Memory-2026-Fresh-#Book", "course": course,
            "admission_year": timezone.localdate().year,
        }
        data.update(changes)
        return self.client.post("/api/register/", data, format="json")

    def login(self, email="student@example.test", password="Memory-2026-Fresh-#Book"):
        response = self.client.post("/api/login/", {"email": email, "password": password}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + response.data["access"])
        return response.data

    def setup_student(self, email="student@example.test", course="dpharm"):
        self.assertEqual(self.registration(email, course).status_code, 201)
        return self.login(email)

    def marks(self, revision=0, name="Python", external="85", internals=None):
        return {
            "revision": revision, "internal_maximums": ["25", "50"],
            "subjects": [{
                "name": name, "internals": ["20", "N/A"] if internals is None else internals,
                "external_maximum": "100", "external_mark": external,
                "attempts": [{"status": "ARREAR", "exam_date": "2026-01-15"},
                             {"status": "PASSED", "exam_date": None}],
            }],
        }

    def save(self, sem=1, **kwargs):
        return self.client.put(f"/api/semesters/{sem}/", self.marks(**kwargs), format="json")

    def complete(self, sem, revision):
        return self.client.post(f"/api/semesters/{sem}/complete/", {"revision": revision}, format="json")

    def test_catalog_seeded_and_health(self):
        self.assertEqual(self.client.get("/api/health/").status_code, 200)
        self.assertEqual(self.client.get("/api/courses/").status_code, 200)
        self.assertEqual(Course.objects.count(), 24)
        self.assertEqual(sum(Course.objects.values_list("total_semesters", flat=True)), 140)

    def test_register_creates_account_and_semesters(self):
        response = self.registration(course="be")
        self.assertEqual(response.status_code, 201, response.data)
        user = User.objects.get(email="student@example.test")
        self.assertTrue(user.check_password("Memory-2026-Fresh-#Book"))
        self.assertEqual(user.profile.semesters.count(), 8)

    def test_duplicate_email_case_insensitive(self):
        self.assertEqual(self.registration().status_code, 201)
        self.assertEqual(self.registration(email="STUDENT@example.test").status_code, 400)
        self.assertEqual(User.objects.count(), 1)

    def test_validation_and_reject_passed_out(self):
        for changes in [{"phone": "123"}, {"password": "12345678"},
                        {"admission_year": 1990}, {"admission_year": timezone.localdate().year + 1},
                        {"course": "unknown"}]:
            payload = dict(changes)
            course = payload.pop("course", "dpharm")
            self.assertEqual(self.registration(course=course, **payload).status_code, 400)
        self.assertEqual(User.objects.count(), 0)

    def test_login_invalid_and_protected_routes(self):
        self.assertEqual(self.client.get("/api/dashboard/").status_code, 401)
        self.assertEqual(self.client.post("/api/login/",
            {"email": "student@example.test", "password": "wrong"}, format="json").status_code, 401)
        self.setup_student()
        self.assertEqual(self.client.get("/api/dashboard/").status_code, 200)

    def test_edit_name(self):
        self.setup_student()
        response = self.client.patch("/api/me/", {"full_name": "Updated Student"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(StudentProfile.objects.get().full_name, "Updated Student")
        self.assertEqual(self.client.patch("/api/me/", {"full_name": "  "}, format="json").status_code, 400)

    def test_save_load_marks_and_attempts(self):
        self.setup_student()
        response = self.save()
        self.assertEqual(response.status_code, 200, response.data)
        entry = self.client.get("/api/semesters/1/").data
        self.assertEqual(entry["subjects"][0]["external_mark"], "85")
        self.assertEqual(entry["subjects"][0]["internals"], ["20", "N/A"])
        self.assertEqual(entry["subjects"][0]["attempts"][0]["status"], "ARREAR")
        self.assertEqual(InternalExam.objects.count(), 2)
        self.assertEqual(entry["revision"], 1)

    def test_invalid_marks_do_not_replace_existing_data(self):
        self.setup_student()
        self.assertEqual(self.save().status_code, 200)
        for invalid in ["101", "-1", "nan", "1.234"]:
            self.assertEqual(self.save(revision=1, external=invalid).status_code, 400)
        self.assertEqual(Subject.objects.get().external_mark, "85")
        self.assertEqual(self.client.get("/api/semesters/1/").data["revision"], 1)

    def test_zero_mark_and_special_values_are_valid(self):
        self.setup_student()
        self.assertEqual(self.save(external="0", internals=["-", "NIL"]).status_code, 200)
        self.assertEqual(self.complete(1, 1).status_code, 200)

    def test_incomplete_semester_cannot_complete(self):
        self.setup_student()
        self.assertEqual(self.save(external="").status_code, 200)
        self.assertEqual(self.complete(1, 1).status_code, 400)
        self.assertEqual(self.client.post("/api/course/complete/", {}, format="json").status_code, 400)

    def test_stale_revision_is_rejected(self):
        self.setup_student()
        self.assertEqual(self.save().status_code, 200)
        self.assertEqual(self.save(name="Stale").status_code, 409)
        self.assertEqual(Subject.objects.get().name, "Python")

    def test_accounts_are_isolated(self):
        self.setup_student()
        self.assertEqual(self.save(name="Private Subject").status_code, 200)
        self.client.credentials()
        self.setup_student("second@example.test")
        self.assertEqual(self.client.get("/api/semesters/1/").data["subjects"], [])
        self.assertEqual(self.client.get("/api/semesters/99/").status_code, 404)
        self.assertEqual(self.save(name="Other Subject").status_code, 200)
        self.assertEqual(Subject.objects.filter(name="Private Subject").count(), 1)

    def test_full_course_timer_and_lock(self):
        self.setup_student()
        for number in range(1, 5):
            self.assertEqual(self.save(number).status_code, 200)
            self.assertEqual(self.complete(number, 1).status_code, 200)
        profile = StudentProfile.objects.get()
        self.assertIsNone(profile.course_edit_deadline)
        response = self.client.post("/api/course/complete/", {}, format="json")
        self.assertEqual(response.status_code, 200)
        profile.refresh_from_db()
        self.assertEqual(profile.course_edit_deadline - profile.course_completed_at, timedelta(days=15))
        original_deadline = profile.course_edit_deadline
        self.assertEqual(self.client.post("/api/course/complete/", {}, format="json").status_code, 200)
        profile.refresh_from_db()
        self.assertEqual(profile.course_edit_deadline, original_deadline)
        self.assertEqual(self.save(revision=2, external="").status_code, 400)
        self.assertEqual(self.save(revision=2, external="90").status_code, 200)
        profile.course_edit_deadline = timezone.now() - timedelta(seconds=1)
        profile.save(update_fields=["course_edit_deadline"])
        self.assertEqual(self.save(revision=3).status_code, 403)
        self.assertEqual(self.complete(1, 3).status_code, 403)
        self.assertTrue(self.client.get("/api/me/").data["course_locked"])
        self.assertEqual(self.client.get("/api/semesters/1/").status_code, 200)

    def test_reopen_incomplete_before_course_completion(self):
        self.setup_student()
        self.assertEqual(self.save().status_code, 200)
        self.assertEqual(self.complete(1, 1).status_code, 200)
        self.assertEqual(self.save(revision=2, external="").status_code, 200)
        self.assertIsNone(SemesterRecord.objects.get(number=1).completed_at)

    def test_refresh_and_logout(self):
        tokens = self.setup_student()
        fresh = self.client.post("/api/token/refresh/", {"refresh": tokens["refresh"]}, format="json")
        self.assertEqual(fresh.status_code, 200, fresh.data)
        self.assertEqual(self.client.post("/api/token/refresh/", {"refresh": tokens["refresh"]},
                                         format="json").status_code, 401)
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + fresh.data["access"])
        self.assertEqual(self.client.post("/api/logout/", {"refresh": fresh.data["refresh"]},
                                         format="json").status_code, 204)
        self.assertEqual(self.client.post("/api/token/refresh/", {"refresh": fresh.data["refresh"]},
                                         format="json").status_code, 401)

    def test_password_reset(self):
        self.setup_student()
        old_access = self.client._credentials["HTTP_AUTHORIZATION"]
        self.client.credentials()
        result = self.client.post("/api/password/reset/", {"email": "student@example.test"}, format="json")
        self.assertEqual(result.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        link = next(line for line in mail.outbox[0].body.splitlines() if line.startswith("http"))
        query = parse_qs(urlparse(link).query)
        data = {"uid": query["uid"][0], "token": query["token"][0],
                "password": "New-Academic-Pass-#2026"}
        result = self.client.post("/api/password/confirm/", data, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(self.client.post("/api/password/confirm/", data, format="json").status_code, 400)
        self.client.credentials(HTTP_AUTHORIZATION=old_access)
        self.assertEqual(self.client.get("/api/me/").status_code, 401)
        self.client.credentials()
        self.login(password=data["password"])
