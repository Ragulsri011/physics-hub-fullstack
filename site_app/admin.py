from django.contrib import admin

from .models import (
    CaseStudyActivity, GeneratedLesson, LessonAsset, LessonGenerationStatus, LessonNarration, LessonScene,
    PhysicsProject, ProjectCategory, ProjectExperimentResult, ProjectFavorite,
    StudentProjectProgress, VideoRenderJob,
)


@admin.register(CaseStudyActivity)
class CaseStudyActivityAdmin(admin.ModelAdmin):
    list_display = ("event_type", "topic", "difficulty", "is_correct", "session_key", "created_at")
    list_filter = ("event_type", "topic", "difficulty", "created_at")
    search_fields = ("session_key", "attempt_id")
    readonly_fields = tuple(field.name for field in CaseStudyActivity._meta.fields)


@admin.register(ProjectCategory)
class ProjectCategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "display_order")
    prepopulated_fields = {"slug": ("name",)}
    search_fields = ("name",)


@admin.register(PhysicsProject)
class PhysicsProjectAdmin(admin.ModelAdmin):
    list_display = ("project_id", "title", "category", "difficulty", "student_level", "estimated_budget_inr", "view_count", "is_published", "is_featured")
    list_filter = ("category", "difficulty", "student_level", "is_published", "is_featured")
    search_fields = ("project_id", "title", "short_description", "description")
    prepopulated_fields = {"slug": ("title",)}
    list_editable = ("is_published", "is_featured")
    readonly_fields = ("created_at", "updated_at")
    fieldsets = (
        (None, {"fields": ("project_id", "slug", "title", "short_description", "description", "research_question", "independent_variable", "dependent_variable", "controlled_variables", "project_method", "category")}),
        ("Planning", {"fields": ("difficulty", "student_level", "estimated_hours", "estimated_budget_inr")}),
        ("Project guide", {"fields": ("materials", "principles", "formulas", "construction_steps", "experiment_procedure", "expected_observations", "safety_precautions", "improvements", "applications")}),
        ("Source and display", {"fields": ("reference_url", "reference_title", "view_count", "is_featured", "is_published", "created_at", "updated_at")}),
    )
    readonly_fields = ("view_count", "created_at", "updated_at")


@admin.register(ProjectFavorite)
class ProjectFavoriteAdmin(admin.ModelAdmin):
    list_display = ("project", "session_key", "created_at")
    search_fields = ("project__title", "session_key")
    readonly_fields = ("project", "session_key", "created_at")


class ProjectExperimentResultInline(admin.TabularInline):
    model = ProjectExperimentResult
    extra = 0
    readonly_fields = ("title", "notes", "data", "created_at")


@admin.register(StudentProjectProgress)
class StudentProjectProgressAdmin(admin.ModelAdmin):
    list_display = ("project", "status", "current_tab", "session_key", "updated_at")
    list_filter = ("status", "current_tab")
    search_fields = ("project__title", "session_key")
    readonly_fields = ("project", "session_key", "status", "current_tab", "completed_tabs", "checked_steps", "updated_at")
    inlines = (ProjectExperimentResultInline,)


@admin.register(GeneratedLesson)
class GeneratedLessonAdmin(admin.ModelAdmin):
    list_display = ("topic", "subject", "audience", "status", "duration_minutes", "created_at")
    list_filter = ("status", "subject", "quality", "created_at")
    search_fields = ("topic", "objective", "audience")
    readonly_fields = tuple(field.name for field in GeneratedLesson._meta.fields)


@admin.register(VideoRenderJob)
class VideoRenderJobAdmin(admin.ModelAdmin):
    list_display = ("id", "lesson", "status", "stage", "worker_pid", "created_at", "finished_at")
    list_filter = ("status", "stage", "created_at")
    search_fields = ("lesson__topic", "id", "error_message")
    readonly_fields = tuple(field.name for field in VideoRenderJob._meta.fields)


@admin.register(LessonScene)
class LessonSceneAdmin(admin.ModelAdmin):
    list_display = ("lesson", "order", "title", "visual_type", "duration_seconds")
    list_filter = ("visual_type",)
    search_fields = ("lesson__topic", "title", "description")
    readonly_fields = tuple(field.name for field in LessonScene._meta.fields)


@admin.register(LessonGenerationStatus)
class LessonGenerationStatusAdmin(admin.ModelAdmin):
    list_display = ("job", "stage", "sequence", "updated_at")
    readonly_fields = tuple(field.name for field in LessonGenerationStatus._meta.fields)


@admin.register(LessonNarration)
class LessonNarrationAdmin(admin.ModelAdmin):
    list_display = ("lesson", "scene", "language", "voice", "duration_seconds", "created_at")
    list_filter = ("language", "voice")
    search_fields = ("lesson__topic", "script")
    readonly_fields = tuple(field.name for field in LessonNarration._meta.fields)


@admin.register(LessonAsset)
class LessonAssetAdmin(admin.ModelAdmin):
    list_display = ("lesson", "scene", "asset_type", "content_type", "size_bytes", "created_at")
    list_filter = ("asset_type", "content_type")
    search_fields = ("lesson__topic", "file_path")
    readonly_fields = tuple(field.name for field in LessonAsset._meta.fields)

