import json
import os
import re
import shutil
import subprocess
import sys
import time
import base64
from pathlib import Path

from django.conf import settings

from .manim_templates import LESSON_SCENE_SOURCE


class RendererUnavailable(RuntimeError):
    pass


class RenderCancelled(RuntimeError):
    pass


def ffmpeg_executable():
    configured = getattr(settings, "FFMPEG_BINARY", "") or os.environ.get("FFMPEG_BINARY", "")
    if configured and Path(configured).is_file():
        return configured
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except (ImportError, RuntimeError):
        manim_python = getattr(settings, "MANIM_PYTHON", sys.executable)
        try:
            result = subprocess.run(
                [manim_python, "-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"],
                capture_output=True, text=True, timeout=20,
            )
            candidate = result.stdout.strip().splitlines()[-1] if result.returncode == 0 and result.stdout.strip() else ""
            return candidate if candidate and Path(candidate).is_file() else ""
        except (OSError, subprocess.SubprocessError):
            return ""


def renderer_status():
    manim_python = getattr(settings, "MANIM_PYTHON", sys.executable)
    try:
        result = subprocess.run(
            [manim_python, "-c", "import manim"], capture_output=True, text=True, timeout=60
        )
        manim_available = result.returncode == 0
    except (OSError, subprocess.SubprocessError):
        manim_available = False
    ffmpeg = ffmpeg_executable()
    missing = []
    if not manim_available:
        missing.append("Manim Community Edition")
    if not ffmpeg:
        missing.append("FFmpeg")
    return {"ready": not missing, "missing": missing, "ffmpeg": ffmpeg}


def _run_process(command, *, cwd, env, log_path, cancel_check, timeout=900):
    started = time.monotonic()
    with open(log_path, "w", encoding="utf-8", errors="replace") as log_file:
        process = subprocess.Popen(command, cwd=cwd, env=env, stdout=log_file, stderr=subprocess.STDOUT)
        while process.poll() is None:
            if cancel_check():
                process.terminate()
                try:
                    process.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=3)
                raise RenderCancelled("The lesson render was cancelled.")
            if time.monotonic() - started > timeout:
                process.terminate()
                try:
                    process.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=3)
                raise RuntimeError("A render step exceeded its time limit. Try Draft quality or a shorter lesson.")
            time.sleep(0.35)
        if process.returncode:
            try:
                details = Path(log_path).read_text(encoding="utf-8", errors="replace")[-1400:]
            except OSError:
                details = ""
            raise RuntimeError("A media render step failed. " + details.strip()[-700:])


def _video_dimensions(lesson):
    resolutions = {"720p": 720, "1080p": 1080}
    height = resolutions.get(lesson.resolution, 720)
    if lesson.aspect_ratio == "9:16":
        width = round(height * 9 / 16)
    elif lesson.aspect_ratio == "1:1":
        width = height
    else:
        width = round(height * 16 / 9)
    if lesson.quality == "draft":
        height = min(height, 480)
        width = round(height * (9 / 16 if lesson.aspect_ratio == "9:16" else 1 if lesson.aspect_ratio == "1:1" else 16 / 9))
    # H.264 with yuv420p requires even dimensions; draft 16:9 at 480p rounds
    # to 853 pixels otherwise and FFmpeg refuses to open the encoder.
    width += width % 2
    height += height % 2
    return width, height


def _find_rendered_video(media_root, output_name):
    candidates = [path for path in media_root.rglob("*.mp4") if path.stem == output_name]
    if not candidates:
        candidates = list(media_root.rglob(output_name + "*.mp4"))
    if not candidates:
        raise RuntimeError("Manim finished without producing a scene video.")
    return max(candidates, key=lambda path: path.stat().st_mtime)


def render_scene(scene, index, lesson, output_dir, cancel_check):
    status = renderer_status()
    if not status["ready"]:
        raise RendererUnavailable("MP4 rendering needs " + " and ".join(status["missing"]) + ". The lesson plan and animated preview are ready; install the renderer tools, then retry the video export.")

    output_dir.mkdir(parents=True, exist_ok=True)
    scene_dir = output_dir / ("scene_{:02d}".format(index))
    scene_dir.mkdir(parents=True, exist_ok=True)
    spec_path = scene_dir / "scene.json"
    spec_path.write_text(json.dumps({
        "title": scene.title,
        "visual_type": scene.visual_type,
        "description": scene.description,
        "formula": scene.formula,
        "duration_seconds": scene.duration_seconds,
        "labels": scene.labels,
    }, ensure_ascii=False), encoding="utf-8")
    script_path = scene_dir / "physics_lesson_scene.py"
    script_path.write_text(LESSON_SCENE_SOURCE, encoding="utf-8")
    manim_config_path = scene_dir / "manim.cfg"
    manim_config_path.write_text(
        "[ffmpeg]\nffmpeg_executable = {}\n".format(status["ffmpeg"]),
        encoding="utf-8",
    )

    width, height = _video_dimensions(lesson)
    quality_flag = {"draft": "-ql", "standard": "-qm", "high": "-qh"}.get(lesson.quality, "-qm")
    frame_rate = "60" if lesson.quality == "high" else "30"
    output_name = "scene_{:02d}".format(index)
    media_dir = scene_dir / "manim-media"
    env = os.environ.copy()
    env["PHYSICS_HUB_SCENE_SPEC"] = str(spec_path)
    env["PATH"] = str(Path(status["ffmpeg"]).parent) + os.pathsep + env.get("PATH", "")
    command = [
        getattr(settings, "MANIM_PYTHON", sys.executable), "-m", "manim", quality_flag,
        "--config_file", str(manim_config_path), "--disable_caching", "--media_dir", str(media_dir),
        "--resolution", f"{height},{width}", "--fps", frame_rate,
        "--output_file", output_name, str(script_path), "PhysicsLessonScene",
    ]
    _run_process(command, cwd=settings.BASE_DIR, env=env, log_path=scene_dir / "manim.log", cancel_check=cancel_check)
    return _find_rendered_video(media_dir, output_name)


def _probe_duration(ffmpeg, media_path):
    process = subprocess.run([ffmpeg, "-i", str(media_path)], capture_output=True, text=True, timeout=30)
    output = process.stderr or process.stdout or ""
    match = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", output)
    if not match:
        raise RuntimeError("FFmpeg could not read the duration of a generated media file.")
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def _ffmpeg_run(ffmpeg, args, *, cancel_check, log_path, timeout=900):
    command = [ffmpeg] + list(args)
    _run_process(command, cwd=settings.BASE_DIR, env=os.environ.copy(), log_path=log_path, cancel_check=cancel_check, timeout=timeout)


def _subtitle_timestamp(seconds):
    milliseconds = max(0, round(seconds * 1000))
    hours, remainder = divmod(milliseconds, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    secs, millis = divmod(remainder, 1000)
    return f"{hours:02}:{minutes:02}:{secs:02}.{millis:03}"


def _subtitle_text(text):
    return " ".join(str(text).replace("-->", "→").split())


def compose_video(lesson, scene_video_paths, narration_paths, narration_rows, output_dir, cancel_check):
    ffmpeg = ffmpeg_executable()
    if not ffmpeg:
        raise RendererUnavailable("FFmpeg is not available for composing the final MP4.")
    output_dir.mkdir(parents=True, exist_ok=True)
    width, height = _video_dimensions(lesson)
    segments = []
    cue_start = 0.0
    subtitles = []
    for index, (video_path, audio_path, narration) in enumerate(zip(scene_video_paths, narration_paths, narration_rows), start=1):
        video_duration = _probe_duration(ffmpeg, video_path)
        audio_duration = _probe_duration(ffmpeg, audio_path)
        segment_duration = max(video_duration, audio_duration)
        narration.scene.duration_seconds = max(1, round(segment_duration))
        narration.scene.save(update_fields=("duration_seconds",))
        segment = output_dir / f"segment_{index:02d}.mp4"
        _ffmpeg_run(ffmpeg, [
            "-y", "-i", str(video_path), "-i", str(audio_path),
            "-filter_complex", f"[0:v]scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1,tpad=stop_mode=clone:stop_duration={max(0.1, segment_duration - video_duration):.3f}[v];[1:a]apad[a]",
            "-map", "[v]", "-map", "[a]", "-t", f"{segment_duration:.3f}",
            "-c:v", "libx264", "-preset", "veryfast" if lesson.quality == "draft" else "medium",
            "-pix_fmt", "yuv420p", "-r", "60" if lesson.quality == "high" else "30",
            "-c:a", "aac", "-b:a", "160k", str(segment),
        ], cancel_check=cancel_check, log_path=output_dir / f"compose_{index:02}.log")
        segments.append(segment)
        text = _subtitle_text(narration.script)
        if text:
            subtitles.extend(_scene_subtitle_cues(text, cue_start, segment_duration, len(subtitles) + 1))
        cue_start += segment_duration

    video_list = output_dir / "video-list.txt"
    video_list.write_text("\n".join("file '{}'".format(path.as_posix().replace("'", "'\\''")) for path in segments), encoding="utf-8")
    subtitle_path = output_dir / "captions.vtt"
    subtitle_path.write_text("WEBVTT\n\n" + "\n\n".join(subtitles), encoding="utf-8")
    srt_path = output_dir / "captions.srt"
    srt_cues = []
    for block in subtitles:
        rows = block.splitlines()
        if len(rows) >= 3:
            srt_cues.append(rows[0] + "\n" + rows[1].replace(".", ",", 1) + "\n" + "\n".join(rows[2:]))
    srt_path.write_text("\n\n".join(srt_cues), encoding="utf-8")
    final_path = output_dir / "physics-hub-lesson.mp4"
    _ffmpeg_run(ffmpeg, [
        "-y", "-f", "concat", "-safe", "0", "-i", str(video_list),
        "-i", str(srt_path), "-map", "0:v:0", "-map", "0:a:0", "-map", "1:0",
        "-c:v", "libx264", "-preset", "veryfast" if lesson.quality == "draft" else "medium",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-c:s", "mov_text",
        "-metadata:s:s:0", f"language={lesson.narration_language}", "-movflags", "+faststart",
        str(final_path),
    ], cancel_check=cancel_check, log_path=output_dir / "final-compose.log")
    return final_path, subtitle_path


def _scene_subtitle_cues(text, offset, duration, start_index):
    words = text.split()
    chunks = []
    current = []
    for word in words:
        current.append(word)
        if len(current) >= 12 or word.endswith((".", "?", "!", ",", ";")) and len(current) >= 6:
            chunks.append(" ".join(current))
            current = []
    if current:
        chunks.append(" ".join(current))
    cues = []
    chunk_duration = duration / max(1, len(chunks))
    for index, chunk in enumerate(chunks):
        start = offset + index * chunk_duration
        end = offset + duration if index == len(chunks) - 1 else min(offset + duration, start + chunk_duration)
        cues.append(f"{start_index + index}\n{_subtitle_timestamp(start)} --> {_subtitle_timestamp(end)}\n{chunk}")
    return cues


def create_narration(client, lesson, scene, output_dir, cancel_check):
    voice = lesson.voice if lesson.voice else "coral"
    language = {
        "en": "English", "hi": "Hindi", "ta": "Tamil", "te": "Telugu",
        "bn": "Bengali", "es": "Spanish", "fr": "French", "ar": "Arabic",
    }.get(lesson.narration_language, "English")
    filename = output_dir / f"narration_{scene.order:02}.wav"
    voice_map = {"coral": "Aoede", "alloy": "Iapetus", "sage": "Kore", "nova": "Zephyr", "onyx": "Charon", "shimmer": "Callirrhoe", "echo": "Orus"}
    response = client.interactions.create(
        model=settings.GEMINI_TTS_MODEL,
        input=[{"type": "user_input", "content": [{
            "type": "text", "text": scene.narration[:3500],
            "annotations": [{"type": "speech_metadata", "style": f"Narrate clearly and warmly in {language} for {lesson.audience}. Read formulas and symbol names aloud; do not add facts."}],
        }]}],
        response_format={"type": "audio"},
        generation_config={"speech_config": [{"voice": voice_map.get(voice, "Aoede")}]},
    )
    if cancel_check():
        raise RenderCancelled("The lesson render was cancelled.")
    audio_data = getattr(getattr(response, "output_audio", None), "data", None)
    if not audio_data:
        raise RuntimeError("Gemini returned no narration audio.")
    filename.write_bytes(base64.b64decode(audio_data))
    if not filename.is_file() or filename.stat().st_size < 500:
        raise RuntimeError("The narration service returned an empty audio file.")
    return filename, _probe_duration(ffmpeg_executable(), filename)


def verify_video_output(ffmpeg, video_path):
    if not video_path.is_file() or video_path.stat().st_size < 20_000:
        raise RuntimeError("A rendered lesson video is missing or too small to be valid.")
    if _probe_duration(ffmpeg, video_path) < 5:
        raise RuntimeError("A rendered lesson video is too short to contain its scene.")
    # Decode one representative frame. A zero exit status plus non-empty image data
    # catches truncated or undecodable exports before the job is marked complete.
    result = subprocess.run([
        ffmpeg, "-v", "error", "-ss", "1", "-i", str(video_path), "-frames:v", "1",
        "-f", "image2pipe", "-vcodec", "ppm", "-",
    ], capture_output=True, timeout=45)
    if result.returncode or b"P6" not in result.stdout[:32] or len(result.stdout) < 1000:
        raise RuntimeError("A rendered lesson video could not be decoded for visual verification.")
