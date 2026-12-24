from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from django.utils import timezone

class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("Email is required.")
        user = self.model(email=email.strip().lower(), **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        if not extra_fields["is_staff"] or not extra_fields["is_superuser"]:
            raise ValueError("A superuser must be staff and superuser.")
        return self.create_user(email, password, **extra_fields)

class User(AbstractUser):
    username = None
    email = models.EmailField(unique=True)
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []
    objects = UserManager()

class Course(models.Model):
    code = models.SlugField(max_length=50, unique=True)
    name = models.CharField(max_length=150, unique=True)
    category = models.CharField(max_length=100)
    total_semesters = models.PositiveSmallIntegerField()

    def __str__(self):
        return self.name

class StudentProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    full_name = models.CharField(max_length=100)
    phone = models.CharField(max_length=10)
    course = models.ForeignKey(Course, on_delete=models.PROTECT)
    admission_year = models.PositiveSmallIntegerField()
    course_completed_at = models.DateTimeField(null=True, blank=True)
    course_edit_deadline = models.DateTimeField(null=True, blank=True)

    @property
    def course_locked(self):
        return self.course_edit_deadline is not None and timezone.now() >= self.course_edit_deadline

    def __str__(self):
        return self.full_name

class SemesterRecord(models.Model):
    student = models.ForeignKey(StudentProfile, on_delete=models.CASCADE, related_name="semesters")
    number = models.PositiveSmallIntegerField()
    internal_maximums = models.JSONField(default=list, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    revision = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["number"]
        constraints = [
            models.UniqueConstraint(fields=["student", "number"], name="unique_student_semester"),
        ]

class Subject(models.Model):
    semester = models.ForeignKey(SemesterRecord, on_delete=models.CASCADE, related_name="subjects")
    name = models.CharField(max_length=150)
    position = models.PositiveSmallIntegerField()
    external_maximum = models.DecimalField(max_digits=7, decimal_places=2)
    external_mark = models.CharField(max_length=20, blank=True)

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(fields=["semester", "position"], name="unique_subject_position"),
        ]

class InternalExam(models.Model):
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name="internals")
    number = models.PositiveSmallIntegerField()
    mark = models.CharField(max_length=20, blank=True)

    class Meta:
        ordering = ["number"]
        constraints = [
            models.UniqueConstraint(fields=["subject", "number"], name="unique_internal_number"),
        ]

class ExamAttempt(models.Model):
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name="attempts")
    number = models.PositiveSmallIntegerField()
    status = models.CharField(max_length=10, choices=[
        ("CURRENT", "Current"), ("PASSED", "Passed"), ("ARREAR", "Arrear"),
    ])
    exam_date = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ["number"]
        constraints = [
            models.UniqueConstraint(fields=["subject", "number"], name="unique_exam_attempt"),
        ]
