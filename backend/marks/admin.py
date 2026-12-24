from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from .models import User, Course, StudentProfile, SemesterRecord, Subject, InternalExam, ExamAttempt

@admin.register(User)
class UserAdmin(BaseUserAdmin):
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Permissions", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("Dates", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = ((None, {"classes": ("wide",), "fields": ("email", "password1", "password2")}),)
    list_display = ("email", "is_staff", "is_active")
    search_fields = ("email",)
    ordering = ("email",)

for model in (Course, StudentProfile, SemesterRecord, Subject, InternalExam, ExamAttempt):
    admin.site.register(model)
