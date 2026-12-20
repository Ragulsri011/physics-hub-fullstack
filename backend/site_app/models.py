import uuid

from django.db import models


class ProjectCategory(models.Model):
    name = models.CharField(max_length=80, unique=True)
    slug = models.SlugField(max_length=90, unique=True)
    description = models.CharField(max_length=240)
    icon = models.CharField(max_length=12, default="✦")
    display_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("display_order", "name")
        verbose_name_plural = "project categories"

    def __str__(self):
        return self.name


class PhysicsProject(models.Model):
    DIFFICULTY_CHOICES = [(value, value) for value in ("Beginner", "Intermediate", "Advanced")]

    project_id = models.CharField(max_length=24, unique=True)
    slug = models.SlugField(max_length=180, unique=True)
    title = models.CharField(max_length=180)
    short_description = models.CharField(max_length=320)
    description = models.TextField()
    research_question = models.CharField(max_length=320)
    independent_variable = models.CharField(max_length=180)
    dependent_variable = models.CharField(max_length=180)
    controlled_variables = models.JSONField(default=list)
    project_method = models.CharField(max_length=24, default="Experiment")
    category = models.ForeignKey(ProjectCategory, on_delete=models.PROTECT, related_name="projects")
    difficulty = models.CharField(max_length=16, choices=DIFFICULTY_CHOICES)
    student_level = models.CharField(max_length=24)
    estimated_hours = models.PositiveSmallIntegerField()
    estimated_budget_inr = models.PositiveIntegerField()
    materials = models.JSONField(default=list)
    principles = models.JSONField(default=list)
    formulas = models.JSONField(default=list)
    construction_steps = models.JSONField(default=list)
    experiment_procedure = models.JSONField(default=list)
    expected_observations = models.JSONField(default=list)
    safety_precautions = models.JSONField(default=list)
    improvements = models.JSONField(default=list)
    applications = models.JSONField(default=list)
    reference_url = models.URLField(max_length=500)
    reference_title = models.CharField(max_length=180, default="Science Buddies project collection")
    is_featured = models.BooleanField(default=False)
    is_published = models.BooleanField(default=True)
    view_count = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("title",)
        indexes = [
            models.Index(fields=("category", "difficulty")),
            models.Index(fields=("student_level", "estimated_budget_inr")),
            models.Index(fields=("is_published", "created_at")),
        ]

    def __str__(self):
        return f"{self.project_id} · {self.title}"


class ProjectFavorite(models.Model):
    project = models.ForeignKey(PhysicsProject, on_delete=models.CASCADE, related_name="favorites")
    session_key = models.CharField(max_length=40, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("project", "session_key"), name="unique_session_project_favorite")]
        ordering = ("-created_at",)


class StudentProjectProgress(models.Model):
    STATUS_CHOICES = [(value, value.title()) for value in ("planned", "in_progress", "completed")]

    project = models.ForeignKey(PhysicsProject, on_delete=models.CASCADE, related_name="student_progress")
    session_key = models.CharField(max_length=40, db_index=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="planned")
    current_tab = models.CharField(max_length=24, default="overview")
    completed_tabs = models.JSONField(default=list)
    checked_steps = models.JSONField(default=list)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("project", "session_key"), name="unique_session_project_progress")]
        ordering = ("-updated_at",)


class CaseStudyActivity(models.Model):
    """A durable, browser-session-scoped record of a case-study learning action."""

    EVENT_CHOICES = [(value, value.replace("_", " ").title()) for value in (
        "lesson_opened", "lesson_completed", "animation_watched",
        "experiment_completed", "quiz_answered", "quiz_completed",
    )]

    session_key = models.CharField(max_length=40, db_index=True)
    event_type = models.CharField(max_length=24, choices=EVENT_CHOICES)
    topic = models.CharField(max_length=40, blank=True)
    activity_key = models.CharField(max_length=100)
    attempt_id = models.CharField(max_length=36, blank=True, db_index=True)
    difficulty = models.CharField(max_length=16, blank=True)
    is_correct = models.BooleanField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("created_at",)
        constraints = [models.UniqueConstraint(
            fields=("session_key", "activity_key"), name="unique_session_case_study_activity"
        )]
        indexes = [models.Index(fields=("session_key", "event_type", "topic"))]

    def __str__(self):
        return f"{self.event_type} · {self.topic or 'case study'}"


class ProjectExperimentResult(models.Model):
    progress = models.ForeignKey(StudentProjectProgress, on_delete=models.CASCADE, related_name="results")
    title = models.CharField(max_length=100, default="Experiment run")
    notes = models.TextField(blank=True)
    data = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at",)

    def __str__(self):
        return f"{self.progress.project.title} · {self.title}"


class GeneratedLesson(models.Model):
    STATUS_CHOICES = [(value, value.replace("_", " ").title()) for value in (
        "queued", "planning", "preview_ready", "rendering", "completed", "failed", "cancelled"
    )]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session_key = models.CharField(max_length=40, db_index=True)
    topic = models.CharField(max_length=300)
    objective = models.TextField(blank=True)
    audience = models.CharField(max_length=80, default="High school physics students")
    subject = models.CharField(max_length=48, default="Physics")
    duration_minutes = models.PositiveSmallIntegerField(default=3)
    narration_language = models.CharField(max_length=24, default="en")
    voice = models.CharField(max_length=24, default="coral")
    aspect_ratio = models.CharField(max_length=8, default="16:9")
    resolution = models.CharField(max_length=8, default="720p")
    quality = models.CharField(max_length=16, default="standard")
    tutor_answer = models.TextField()
    lesson_plan = models.JSONField(default=dict, blank=True)
    follow_up_questions = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="queued", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at",)

    def __str__(self):
        return f"{self.topic} · {self.status}"


class LessonScene(models.Model):
    VISUAL_TYPES = [(value, value.replace("_", " ").title()) for value in (
        "force", "projectile", "wave", "orbit", "induction", "circuit", "atom", "quantum", "black_hole", "idea"
    )]

    lesson = models.ForeignKey(GeneratedLesson, on_delete=models.CASCADE, related_name="scenes")
    order = models.PositiveSmallIntegerField()
    title = models.CharField(max_length=120)
    visual_type = models.CharField(max_length=24, choices=VISUAL_TYPES, default="idea")
    description = models.TextField()
    formula = models.CharField(max_length=180, blank=True)
    narration = models.TextField()
    labels = models.JSONField(default=list, blank=True)
    duration_seconds = models.PositiveSmallIntegerField(default=30)
    transition = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("order",)
        constraints = [models.UniqueConstraint(fields=("lesson", "order"), name="unique_lesson_scene_order")]

    def __str__(self):
        return f"{self.lesson.topic} · scene {self.order}: {self.title}"


class VideoRenderJob(models.Model):
    STATUS_CHOICES = [(value, value.title()) for value in ("queued", "running", "completed", "failed", "cancelled")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    lesson = models.ForeignKey(GeneratedLesson, on_delete=models.CASCADE, related_name="render_jobs")
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="queued", db_index=True)
    stage = models.CharField(max_length=32, default="queued")
    message = models.CharField(max_length=240, default="Waiting for the lesson worker.")
    cancel_requested = models.BooleanField(default=False)
    worker_pid = models.PositiveIntegerField(null=True, blank=True)
    error_message = models.TextField(blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at",)


class LessonGenerationStatus(models.Model):
    job = models.OneToOneField(VideoRenderJob, on_delete=models.CASCADE, related_name="generation_status")
    stage = models.CharField(max_length=32, default="queued")
    message = models.CharField(max_length=240, default="Waiting for the lesson worker.")
    sequence = models.PositiveSmallIntegerField(default=0)
    history = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class LessonNarration(models.Model):
    lesson = models.ForeignKey(GeneratedLesson, on_delete=models.CASCADE, related_name="narrations")
    scene = models.OneToOneField(LessonScene, on_delete=models.CASCADE, related_name="narration_asset")
    language = models.CharField(max_length=24)
    voice = models.CharField(max_length=24)
    script = models.TextField()
    audio_path = models.CharField(max_length=500, blank=True)
    duration_seconds = models.FloatField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)


class LessonAsset(models.Model):
    ASSET_TYPES = [(value, value.title()) for value in ("video", "subtitles", "narration", "scene_video", "preview")]

    lesson = models.ForeignKey(GeneratedLesson, on_delete=models.CASCADE, related_name="assets")
    scene = models.ForeignKey(LessonScene, null=True, blank=True, on_delete=models.CASCADE, related_name="assets")
    asset_type = models.CharField(max_length=16, choices=ASSET_TYPES)
    file_path = models.CharField(max_length=500)
    content_type = models.CharField(max_length=80, blank=True)
    size_bytes = models.PositiveBigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("created_at",)
