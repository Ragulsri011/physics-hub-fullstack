import json

from django.conf import settings
from .ai_clients import gemini_text

from .models import GeneratedLesson, LessonScene


VISUAL_TYPES = {
    "force", "projectile", "wave", "orbit", "induction", "circuit",
    "atom", "quantum", "black_hole", "idea",
}

SUBJECTS = {"Physics", "Astronomy", "Electronics", "General science"}
LANGUAGES = {
    "en": "English", "hi": "Hindi", "ta": "Tamil", "te": "Telugu",
    "bn": "Bengali", "es": "Spanish", "fr": "French", "ar": "Arabic",
}
VOICES = {"alloy", "ash", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"}
ASPECT_RATIOS = {"16:9", "9:16", "1:1"}
RESOLUTIONS = {"720p", "1080p"}
QUALITIES = {"draft", "standard", "high"}


LESSON_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "introduction": {"type": "string"},
        "learning_objectives": {"type": "array", "items": {"type": "string"}},
        "prerequisites": {"type": "array", "items": {"type": "string"}},
        "main_concepts": {"type": "array", "items": {"type": "string"}},
        "scientific_explanation": {"type": "string"},
        "real_world_examples": {"type": "array", "items": {"type": "string"}},
        "conclusion": {"type": "string"},
        "follow_up_questions": {"type": "array", "items": {"type": "string"}},
        "scenes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "duration_seconds": {"type": "integer"},
                    "visual_type": {"type": "string", "enum": sorted(VISUAL_TYPES)},
                    "description": {"type": "string"},
                    "animation_sequence": {"type": "array", "items": {"type": "string"}},
                    "formula": {"type": "string"},
                    "labels": {"type": "array", "items": {"type": "string"}},
                    "narration": {"type": "string"},
                    "transition": {"type": "string"},
                },
                "required": ["title", "duration_seconds", "visual_type", "description", "animation_sequence", "formula", "labels", "narration", "transition"],
            },
        },
    },
    "required": ["title", "introduction", "learning_objectives", "prerequisites", "main_concepts", "scientific_explanation", "real_world_examples", "conclusion", "follow_up_questions", "scenes"],
}


def _clean_text(value, limit, field, required=False):
    if not isinstance(value, str):
        raise ValueError(f"The lesson plan has an invalid {field}.")
    clean = " ".join(value.split())[:limit]
    if required and not clean:
        raise ValueError(f"The lesson plan is missing {field}.")
    return clean


def _clean_list(value, field, *, max_items=8, item_limit=240, required=False):
    if not isinstance(value, list):
        raise ValueError(f"The lesson plan has an invalid {field} list.")
    items = [_clean_text(item, item_limit, field, required=True) for item in value[:max_items] if isinstance(item, str)]
    if required and not items:
        raise ValueError(f"The lesson plan is missing {field}.")
    return items


def validate_lesson_plan(plan, topic, target_minutes=3):
    """Validate untrusted model output and reduce it to data accepted by app templates."""
    if not isinstance(plan, dict):
        raise ValueError("The lesson planner returned an invalid plan.")
    scenes = plan.get("scenes")
    if not isinstance(scenes, list) or not 3 <= len(scenes) <= 10:
        raise ValueError("The lesson needs between 3 and 10 animation scenes.")
    target_seconds = max(120, min(480, int(target_minutes) * 60))
    required_scenes = max(3, (target_seconds + 89) // 90)
    if len(scenes) < required_scenes:
        raise ValueError("The lesson needs more scenes to cover the selected duration.")

    cleaned_scenes = []
    for scene in scenes:
        if not isinstance(scene, dict):
            raise ValueError("The lesson contains an invalid animation scene.")
        visual_type = scene.get("visual_type")
        if visual_type not in VISUAL_TYPES:
            raise ValueError("The lesson requested an unsupported visual template.")
        duration = scene.get("duration_seconds")
        if isinstance(duration, bool) or not isinstance(duration, int):
            raise ValueError("A scene duration was not a whole number of seconds.")
        cleaned_scenes.append({
            "title": _clean_text(scene.get("title"), 120, "scene title", required=True),
            "duration_seconds": max(12, min(90, duration)),
            "visual_type": visual_type,
            "description": _clean_text(scene.get("description"), 700, "scene description", required=True),
            "animation_sequence": _clean_list(scene.get("animation_sequence"), "animation sequence", max_items=6, item_limit=180, required=True),
            "formula": _clean_text(scene.get("formula", ""), 180, "formula"),
            "labels": _clean_list(scene.get("labels"), "labels", max_items=5, item_limit=100),
            "narration": _clean_text(scene.get("narration"), 1200, "narration", required=True),
            "transition": _clean_text(scene.get("transition", ""), 100, "transition"),
        })

    weights = [scene["duration_seconds"] for scene in cleaned_scenes]
    weight_total = sum(weights) or len(weights)
    durations = [max(12, min(90, round(target_seconds * weight / weight_total))) for weight in weights]
    difference = target_seconds - sum(durations)
    cursor = 0
    while difference:
        index = cursor % len(durations)
        if difference > 0 and durations[index] < 90:
            durations[index] += 1
            difference -= 1
        elif difference < 0 and durations[index] > 12:
            durations[index] -= 1
            difference += 1
        cursor += 1
    for scene, duration in zip(cleaned_scenes, durations):
        scene["duration_seconds"] = duration

    return {
        "title": _clean_text(plan.get("title"), 120, "lesson title") or topic[:120],
        "introduction": _clean_text(plan.get("introduction"), 1200, "introduction", required=True),
        "learning_objectives": _clean_list(plan.get("learning_objectives"), "learning objectives", max_items=6, item_limit=240, required=True),
        "prerequisites": _clean_list(plan.get("prerequisites"), "prerequisites", max_items=6, item_limit=180),
        "main_concepts": _clean_list(plan.get("main_concepts"), "main concepts", max_items=8, item_limit=240, required=True),
        "scientific_explanation": _clean_text(plan.get("scientific_explanation"), 5000, "scientific explanation", required=True),
        "real_world_examples": _clean_list(plan.get("real_world_examples"), "real-world examples", max_items=6, item_limit=300),
        "conclusion": _clean_text(plan.get("conclusion"), 1200, "conclusion", required=True),
        "follow_up_questions": _clean_list(plan.get("follow_up_questions"), "follow-up questions", max_items=6, item_limit=300),
        "scenes": cleaned_scenes,
    }


def request_lesson_plan(client, lesson):
    language = LANGUAGES.get(lesson.narration_language, "English")
    request = {
        "topic": lesson.topic,
        "student_question": lesson.topic,
        "existing_tutor_explanation": lesson.tutor_answer,
        "lesson_objective": lesson.objective,
        "student_level": lesson.audience,
        "subject": lesson.subject,
        "target_duration_minutes": lesson.duration_minutes,
        "narration_language": language,
        "aspect_ratio": lesson.aspect_ratio,
        "resolution": lesson.resolution,
        "quality": lesson.quality,
    }
    response_text = gemini_text(client, json.dumps(request, ensure_ascii=False),
        system_instruction=(
            "Create a scientifically careful, student-friendly science lesson plan and storyboard. Use the supplied tutor answer as context, "
            "correct misconceptions when needed, and match the selected audience and duration. Return the requested structured JSON only. "
            "Use 3 to 10 scenes and keep total narration concise enough for the requested duration. Each scene must describe one clear visual "
            "idea and a short executable animation sequence. Select only the supplied visual types. The renderer uses application-owned Manim "
            "templates; you are describing the animation, not writing Python code. Formulas must be plain, readable text. Include narration "
            f"in {language} and explain formula symbols aloud. Keep labels and formulas short enough to fit the selected frame."
        ), max_output_tokens=5200, response_schema=LESSON_SCHEMA)
    if not response_text:
        raise ValueError("The lesson planner returned an empty response.")
    return json.loads(response_text)


def plan_lesson(client, lesson):
    return validate_lesson_plan(request_lesson_plan(client, lesson), lesson.topic, lesson.duration_minutes)


def save_lesson_plan(lesson, plan):
    lesson.lesson_plan = {key: value for key, value in plan.items() if key != "scenes"}
    lesson.follow_up_questions = plan["follow_up_questions"]
    lesson.status = "preview_ready"
    lesson.save(update_fields=("lesson_plan", "follow_up_questions", "status", "updated_at"))
    lesson.scenes.all().delete()
    LessonScene.objects.bulk_create([
        LessonScene(
            lesson=lesson,
            order=index,
            title=scene["title"],
            visual_type=scene["visual_type"],
            description=scene["description"],
            formula=scene["formula"],
            narration=scene["narration"],
            labels=scene["labels"],
            duration_seconds=scene["duration_seconds"],
            transition=scene["transition"],
        )
        for index, scene in enumerate(plan["scenes"], start=1)
    ])
