# Physics Hub

A multi-page Django website for space physics, class-level physics, electronic components, interactive demos, quizzes, and student project work.

## Run it

The Django backend lives in `backend/`. Run backend commands from that folder:

~~~
cd backend
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py import_project_library
python manage.py runserver
~~~

Then open http://127.0.0.1:8000/.

The first migration creates the SQLite database. The import command loads the 111-guide project catalog across 12 categories. Re-running the import safely updates entries by their stable project IDs.

Validate the data without importing it:

~~~
python manage.py import_project_library --dry-run
~~~

Rebuild the checked-in JSON from its editable source catalog:

~~~
python scripts/generate_project_catalog.py
~~~

Create an administrator account to add, edit, or remove project records in Django Admin at /admin/:

~~~
python manage.py createsuperuser
~~~

Student favorites, checked construction and experiment steps, saved experiment runs, and Physics Case Study activities are stored in a long-lived, browser-specific session. They do not require an account, but do not follow a student to another browser or device. Admins can review project content and session-level progress in Django Admin.

The previous Ohm's law graph project remains available at /project/class-project/. The project library is at /project/, and project workspaces use /project/<project-slug>/.

## Advanced drone engineering simulators

The Physics Hub Projects page includes **Physics Engineering Lab – 3D Simulator**, an advanced interactive quadcopter engineering project, plus the earlier BenchTwin project. The shared frontend uses React, TypeScript, Vite, Three.js, React Three Fiber, Drei, Tailwind CSS, and Zustand. It provides procedural component geometry, orbit and camera presets, component placement and transforms, millimetre measurements, undo/redo, project-specific browser saves, wire connections, an editable code sketch, and a visual test bench.

Build the frontend from the repository root after installing Node.js:

~~~powershell
npm --prefix benchtwin install
npm --prefix benchtwin run build
cd backend
python manage.py import_project_library
~~~

Vite writes the production app to `backend/static/benchtwin/`; Django serves Physics Engineering Lab at `/project/physics-engineering-lab/` and BenchTwin at `/project/bench-twin/`. Rebuild the frontend after changing files in `benchtwin/src/`. The React workspace is shared by both project routes and selects a project-specific title and browser save slot. Its force, torque, drag, and power readouts use explicitly simplified educational estimates.

## NASA Space Explorer

Set `NASA_API_KEY` in `backend/.env` beside `manage.py` for your own NASA API quota. Without a key, NASA's shared `DEMO_KEY` is used and may be rate-limited. NASA responses are cached.

~~~
Set-Location backend
$env:NASA_API_KEY = "your-NASA-key"
python manage.py runserver
~~~

The home page's **Service status** panel calls `GET /api/health` for live Gemini and NASA checks. The app stores data in local SQLite.

## AI physics tutor

The AI Tutor page, Project Copilot, lesson planner, and lesson narration use Google Gemini through the official Google Gen AI Python SDK. Create `backend/.env` beside `manage.py` (recommended):

~~~powershell
Copy-Item backend/.env.example backend/.env
notepad backend/.env
~~~

Set `GEMINI_API_KEY` in `backend/.env`, save it, then start Django from the `backend` directory. Django loads the file beside `manage.py`; a key set in a different PowerShell session is not inherited by the server. `.env` is ignored by Git and the key is never sent to browser JavaScript.

A `GEMINI_API_KEY` already set in the server terminal takes precedence over `.env`. If that terminal has an older key, update it or clear it before restarting so the project file can supply the key.

You can also set the key in the same PowerShell terminal before starting Django:

~~~
Set-Location backend
$env:GEMINI_API_KEY = "your-api-key"
python manage.py runserver
~~~

The default text model is `gemini-3.5-flash-lite`. Set `GEMINI_MODEL` in `.env` to select another model available to your API project. The default narration model is `gemini-3.8-flash-tts`. Free-tier rate limits apply. Never paste an API key into chat or commit it to source control.

In PowerShell, start from the `backend` directory (the one containing `manage.py`):

~~~powershell
Set-Location backend
Copy-Item .env.example .env
notepad .env
python -m pip install -r requirements.txt
python manage.py check
python manage.py runserver
~~~

On the home page, use **Refresh status** in the Service status panel for a controlled Gemini connection check. It verifies the configured model with a small text request; opening the AI Tutor page does not run this diagnostic. The check never returns the key.

### Question-to-visual lessons

After the tutor answers, use **AI Science Lesson Studio** to set the learning objective, student level, subject, duration, narration language and voice, aspect ratio, resolution, and animation quality. Physics Hub saves a lesson plan and scene list, then starts a separate Django worker process so rendering does not hold the web request open. Job status and stage history are stored in SQLite. Students can preview scenes, play narration, ask a follow-up tied to the selected scene, and download the MP4 and captions when export completes.

Model output is validated as structured scene data. The renderer uses application-owned Manim templates and does not execute Python generated by the model. The Django server needs access to Manim Community Edition and FFmpeg to export MP4. The scene preview and lesson outline still appear when those tools are missing; the job reports the missing renderer instead of claiming an export succeeded.

On Windows, install the optional renderer into a Python 3.12 environment, then start the site with `MANIM_PYTHON` pointing at that environment. Current Manim Windows installation instructions may require additional system build tools; MathTex is not used by the Physics Hub templates, so a LaTeX installation is not required for these scenes.

~~~powershell
py -3.12 -m venv .venv-renderer
.\.venv-renderer\Scripts\python.exe -m pip install -r requirements-rendering.txt
$env:MANIM_PYTHON = (Resolve-Path .\.venv-renderer\Scripts\python.exe).Path
$env:GEMINI_API_KEY = "your-api-key"
python manage.py runserver
~~~

The renderer environment also installs `imageio-ffmpeg`; Physics Hub can use its bundled FFmpeg executable. If FFmpeg is installed separately, set `FFMPEG_BINARY` to its absolute path instead. GEMINI_TTS_MODEL can optionally select a different supported Gemini speech model. Narration uses a Gemini preset voice and selected language instruction; pronunciation may vary by language.

## Project library sources and testing

The library contains original Physics Hub investigations. It does not reproduce Science Buddies project descriptions, instructions, or images. Each guide links to a relevant Science Buddies subject collection; selected closely related concepts link to an individual project page. Difficulty, grade band, time, and estimated INR budgets are Physics Hub estimates.

Run the library checks with:

~~~
python manage.py check
python manage.py test site_app
~~~

## Pages

| URL | What it has |
|---|---|
| / | Home with links to every section |
| /space/ | Gravity, orbits, escape velocity, stars, black holes, NASA image search, and live NASA data |
| /class-physics/ | Motion, Newton's laws, work and energy, Ohm's law, waves, and interactive solvers |
| /electronics/ | Component guide, resistor calculators, circuit lessons, and electronics coach |
| /project/ | Project library with instant search and category, difficulty, student level, budget, and sort filters |
| /project/<slug>/ | Seven-tab project workspace, safety notes, construction guide, experiment procedure, saved results, favorites, and project-aware AI help |
| /project/class-project/ | Original Ohm's law class project and live V-I graph |
| /quiz/ | Multiple-choice questions, filtered by topic |
| /case-study/ | Student learning story, interactive mechanics and induction demos, concept quiz, and session-based learning indicators |
| /ai-tutor/ | AI physics tutor and animated lesson builder |

## Make it your own

- Project records are in backend/data/project_library.json. Update project content in backend/site_app/models.py through Django Admin or edit the JSON and rerun the import command.
- New category and project starter data can be edited in backend/scripts/generate_project_catalog.py and regenerated into the JSON catalog.
- Your Ohm's law project details live in backend/site_app/project_data.py.
- Quiz questions live in backend/site_app/quiz_data.py.
- Physics Case Study activity is stored in the CaseStudyActivity table and scoped to the browser's Django session. Run python manage.py migrate to install its migration. The case-study quiz is graded by the Django backend; its understanding, accuracy, and progress indicators do not use generated sample scores.
- Colours and layout variables are at the top of backend/static/css/style.css.
- For a new page, add a template, view, and route in backend/site_app/urls.py.

## Folder map

~~~
backend/             Django app, templates, static assets, data, scripts, and Python dependencies
  manage.py          Django command entry point
  physicshub/        Django settings and root URL configuration
  site_app/          Models, views, admin, and project features
  templates/         Shared base layout and page templates
  static/            Site styles, scripts, and built BenchTwin app
benchtwin/           React and Vite source for the engineering simulators
docs/                Project notes
~~~

The project library uses SQLite. Run migrations and the import command after a clean checkout.
