from django.urls import path
from .views import (
    HealthView, CoursesView, RegisterView, LoginView, RefreshView, LogoutView,
    MeView, DashboardView, SemesterView, CompleteSemesterView, CompleteCourseView,
    PasswordRequestView, PasswordConfirmView,
)

urlpatterns = [
    path("health/", HealthView.as_view()),
    path("courses/", CoursesView.as_view()),
    path("register/", RegisterView.as_view()),
    path("login/", LoginView.as_view()),
    path("token/refresh/", RefreshView.as_view()),
    path("logout/", LogoutView.as_view()),
    path("me/", MeView.as_view()),
    path("dashboard/", DashboardView.as_view()),
    path("semesters/<int:number>/", SemesterView.as_view()),
    path("semesters/<int:number>/complete/", CompleteSemesterView.as_view()),
    path("course/complete/", CompleteCourseView.as_view()),
    path("password/reset/", PasswordRequestView.as_view()),
    path("password/confirm/", PasswordConfirmView.as_view()),
]
