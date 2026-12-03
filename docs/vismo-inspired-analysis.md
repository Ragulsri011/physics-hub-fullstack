# Physics Hub lesson generator: reference analysis

Date: 2026-11-23

## Reference scope and findings

The supplied references identify two different public products. `vismo.com` currently describes employee location tracking and safety software; the math and science animation product is `vismo.studio`. The implementation should follow the latter's public educational workflow and should not reuse its brand, assets, or private services.

The public Vismo Studio creator presents a prompt-first workflow: describe what learners should understand, optionally select an audience and target length, optionally request an outline, then choose narration language/voice, video format, aspect ratio, and resolution before creating the lesson. Its public product page describes a sentence-to-scene, Manim rendering, and narration synchronization workflow. Its public guide describes code execution, render inspection for overlap and frame-edge problems, repair, and final rendering. The signed-in creator's private behavior and implementation are not accessible from public pages, so this analysis does not infer them.

Observed public pages:

- https://vismo.studio/create?prompt=distribute
- https://vismo.studio/a/da8e5579-3749-4fa2-9fad-8b1b508ad2d1
- https://vismo.studio/blog/how-to-make-math-animations-with-ai
- https://www.vismo.com/

## Existing Physics Hub flow

- `templates/ai_tutor.html` shows a chat and a single animated-lesson panel.
- `static/js/ai_tutor.js` streams tutor answers, then posts the latest question and answer to `/api/ai-tutor/video/`. It renders one of six hard-coded CSS shape motifs and uses the browser Speech Synthesis API.
- `site_app/views.py:ai_tutor_video` synchronously asks OpenAI for a 3–5-scene JSON storyboard. There is no durable lesson, background job, rendering, subtitles, video player file, or download endpoint.
- `site_app/models.py` contains project-library models only. The Django project uses SQLite; `requirements.txt` only declares Django and OpenAI.
- Local dependency inventory found no Manim, FFmpeg/ffprobe, Celery, Redis, OpenCV, MoviePy, browser-independent TTS library, or `rea` command on PATH. Python is 3.14.3. No API key values were read.
- The NASA routes and tutor routes are separate. The lesson changes should leave the existing NASA integration and `/api/ai-tutor/ask/` route intact.

## Implementation design

1. Keep the existing chat as the entry point. Add lesson objective, audience/level, subject, duration, narration language/voice, aspect ratio, resolution, and quality controls to the existing tutor lesson panel.
2. Generate a strict, bounded JSON lesson plan and scene descriptions through the existing OpenAI client. The AI response is data, not Python to execute.
3. Persist lesson, scene, and render-job state. Dispatch rendering to a separate Django management-command process so HTTP requests return quickly; expose real stage/status, failure, cancellation, lesson details, and media-download routes.
4. Use a small allowlist of application-owned Manim scene templates. Validate every scene field and length, escape data in generated media/subtitles, and never execute unrestricted model-produced Python. Render previews and verify frames before accepting a final export.
5. Generate per-scene narration and SRT subtitles, then compose them with scene renders using FFmpeg. Keep a browser scene preview available while a render is pending or if local render dependencies are unavailable.
6. Connect follow-up tutor questions to the persisted lesson and selected scene, so the lesson topic, explanation, scene description, formula, and timestamp context inform the tutor.

## Local runtime limits

The machine currently lacks the Manim and FFmpeg executables and has no background queue. The feature can create and preview a lesson without those tools, but a valid MP4 requires a configured Manim Community Edition and FFmpeg runtime. A render job must report that specific missing dependency rather than claim success or display fabricated progress. Manim's current Windows guidance recommends a suitable Python environment and documents additional Windows requirements; verify compatibility before installing dependencies.

## Verification plan

- Unit-test schema validation, allowed templates, stage transitions, cancellation, and the five requested subject families with mocked OpenAI responses.
- Run Django checks and migration checks.
- Exercise the browser UI from question to lesson plan, scene navigation, scene-referenced tutor question, and error states.
- If Manim, FFmpeg, and a usable OpenAI key are configured, render a low-resolution sample for each of Newton's Second Law, electromagnetic induction, projectile motion, quantum mechanics, and black holes; inspect frames, audio synchronization, subtitles, and MP4 output. The current workstation inventory does not satisfy the renderer prerequisites, and API tests must not expose or print secrets.
