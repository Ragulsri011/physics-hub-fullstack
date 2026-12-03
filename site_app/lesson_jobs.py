import logging
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .ai_clients import gemini_client, lesson_api_error_message
from .lesson_planning import request_lesson_plan, save_lesson_plan, validate_lesson_plan
from .lesson_rendering import (
    RenderCancelled,
    RendererUnavailable,
    compose_video,
    create_narration,
    render_scene,
    renderer_status,
    verify_video_output,
)
from .models import (
    GeneratedLesson,
    LessonAsset,
    LessonGenerationStatus,
    LessonNarration,
    VideoRenderJob,
)


logger = logging.getLogger(__name__)


STAGE_MESSAGES = {
    "understanding": "Understanding the question and what the learner needs.",
    "planning": "Preparing the lesson plan with the Physics Hub AI tutor.",
    "scene_generation": "Converting the plan into individual animation scenes.",
    "code_validation": "Validating scene data and approved animation templates.",
    "rendering": "Rendering the scientific animations.",
    "narration": "Generating narration for each scene.",
    "audio_sync": "Matching narration and captions to the rendered scenes.",
    "composing": "Composing and checking the final video.",
    "completed": "The lesson video is ready to preview and download.",
    "failed": "The lesson could not be completed.",
    "cancelled": "Lesson generation was cancelled.",
}


def update_job_stage(job_id, stage, message=None):
    with transaction.atomic():
        job = VideoRenderJob.objects.select_for_update().get(pk=job_id)
        if job.cancel_requested:
            raise RenderCancelled("The lesson render was cancelled.")
        message = message or STAGE_MESSAGES.get(stage, "Working on the lesson.")
        job.status = "running"
        job.stage = stage
        job.message = message[:240]
        if not job.started_at:
            job.started_at = timezone.now()
        job.save(update_fields=("status", "stage", "message", "started_at", "updated_at"))
        status, _ = LessonGenerationStatus.objects.get_or_create(job=job)
        event = {"stage": stage, "message": message[:240], "at": timezone.now().isoformat()}
        status.stage = stage
        status.message = message[:240]
        status.sequence += 1
        status.history = (status.history + [event])[-30:]
        status.save(update_fields=("stage", "message", "sequence", "history", "updated_at"))
        return job


def _is_cancelled(job_id):
    return VideoRenderJob.objects.filter(pk=job_id, cancel_requested=True).exists()


def _finish(job, status, stage, message, error_message=""):
    job.status = status
    job.stage = stage
    job.message = message[:240]
    job.error_message = error_message[:1500]
    job.finished_at = timezone.now()
    job.save(update_fields=("status", "stage", "message", "error_message", "finished_at", "updated_at"))
    job.lesson.status = {"completed": "completed", "failed": "failed", "cancelled": "cancelled"}[status]
    job.lesson.save(update_fields=("status", "updated_at"))
    status_row, _ = LessonGenerationStatus.objects.get_or_create(job=job)
    status_row.stage = stage
    status_row.message = message[:240]
    status_row.sequence += 1
    status_row.history = (status_row.history + [{"stage": stage, "message": message[:240], "at": timezone.now().isoformat()}])[-30:]
    status_row.save(update_fields=("stage", "message", "sequence", "history", "updated_at"))


def _asset_path(path):
    return str(Path(path).resolve().relative_to(Path(settings.MEDIA_ROOT).resolve()))


def run_lesson_job(job_id):
    job = VideoRenderJob.objects.select_related("lesson").get(pk=job_id)
    if job.status in ("completed", "failed", "cancelled"):
        return
    lesson = job.lesson
    try:
        if _is_cancelled(job.pk):
            raise RenderCancelled("The lesson render was cancelled.")

        update_job_stage(job.pk, "understanding")
        client = gemini_client()
        if client is None:
            raise RuntimeError("Set GEMINI_API_KEY in the Django server terminal, then restart Django.")

        update_job_stage(job.pk, "planning")
        raw_plan = request_lesson_plan(client, lesson)

        update_job_stage(job.pk, "scene_generation")
        update_job_stage(job.pk, "code_validation", "Checking every scene against the approved visual template list.")
        plan = validate_lesson_plan(raw_plan, lesson.topic, lesson.duration_minutes)
        save_lesson_plan(lesson, plan)

        update_job_stage(job.pk, "rendering", "Checking that Manim and FFmpeg are available before rendering.")
        tools = renderer_status()
        if not tools["ready"]:
            raise RendererUnavailable(
                "The lesson plan and animated scene preview are ready. MP4 export needs "
                + " and ".join(tools["missing"])
                + ". Install the renderer tools, then retry the video export."
            )

        media_root = Path(settings.MEDIA_ROOT).resolve()
        lesson_dir = media_root / "physics_lessons" / str(lesson.pk)
        scene_dir = lesson_dir / "scenes"
        lesson_dir.mkdir(parents=True, exist_ok=True)
        scene_dir.mkdir(parents=True, exist_ok=True)
        scenes = list(lesson.scenes.all())
        scene_videos = []

        lesson.status = "rendering"
        lesson.save(update_fields=("status", "updated_at"))
        update_job_stage(job.pk, "rendering")
        for index, scene in enumerate(scenes, start=1):
            if _is_cancelled(job.pk):
                raise RenderCancelled("The lesson render was cancelled.")
            update_job_stage(job.pk, "rendering", f"Rendering scene {index} of {len(scenes)}.")
            video = render_scene(scene, index, lesson, scene_dir, lambda: _is_cancelled(job.pk))
            verify_video_output(tools["ffmpeg"], video)
            scene_videos.append(video)
            LessonAsset.objects.update_or_create(
                lesson=lesson,
                scene=scene,
                asset_type="scene_video",
                defaults={"file_path": _asset_path(video), "content_type": "video/mp4", "size_bytes": video.stat().st_size},
            )

        lesson.status = "rendering"
        lesson.save(update_fields=("status", "updated_at"))
        update_job_stage(job.pk, "narration")
        narration_paths = []
        narrations = []
        for index, scene in enumerate(scenes, start=1):
            if _is_cancelled(job.pk):
                raise RenderCancelled("The lesson render was cancelled.")
            update_job_stage(job.pk, "narration", f"Generating narration for scene {index} of {len(scenes)}.")
            audio_path, duration = create_narration(client, lesson, scene, lesson_dir, lambda: _is_cancelled(job.pk))
            narration, _ = LessonNarration.objects.update_or_create(
                scene=scene,
                defaults={
                    "lesson": lesson,
                    "language": lesson.narration_language,
                    "voice": lesson.voice,
                    "script": scene.narration,
                    "audio_path": _asset_path(audio_path),
                    "duration_seconds": duration,
                },
            )
            narrations.append(narration)
            narration_paths.append(audio_path)
            LessonAsset.objects.update_or_create(
                lesson=lesson,
                scene=scene,
                asset_type="narration",
                defaults={"file_path": _asset_path(audio_path), "content_type": "audio/mpeg", "size_bytes": audio_path.stat().st_size},
            )

        update_job_stage(job.pk, "audio_sync")
        final_video, subtitles = compose_video(
            lesson, scene_videos, narration_paths, narrations, lesson_dir, lambda: _is_cancelled(job.pk)
        )
        update_job_stage(job.pk, "composing", "Checking the exported video and subtitle track.")
        verify_video_output(tools["ffmpeg"], final_video)
        LessonAsset.objects.update_or_create(
            lesson=lesson,
            scene=None,
            asset_type="video",
            defaults={"file_path": _asset_path(final_video), "content_type": "video/mp4", "size_bytes": final_video.stat().st_size},
        )
        LessonAsset.objects.update_or_create(
            lesson=lesson,
            scene=None,
            asset_type="subtitles",
            defaults={"file_path": _asset_path(subtitles), "content_type": "text/vtt", "size_bytes": subtitles.stat().st_size},
        )
        _finish(job, "completed", "completed", STAGE_MESSAGES["completed"])
    except RenderCancelled:
        job.refresh_from_db()
        _finish(job, "cancelled", "cancelled", STAGE_MESSAGES["cancelled"])
    except Exception as error:
        logger.exception("Physics Hub lesson job %s failed (%s)", job.pk, type(error).__name__)
        if isinstance(error, ValueError):
            message = str(error)
        elif type(error).__name__.endswith("Error"):
            message = lesson_api_error_message(error)
        else:
            message = str(error)
        if len(message) > 1500:
            message = message[:1500]
        job.refresh_from_db()
        failed_stage = job.stage if job.stage not in ("queued", "completed", "cancelled") else "failed"
        _finish(job, "failed", failed_stage, message, message)
