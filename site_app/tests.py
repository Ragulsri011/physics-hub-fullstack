import json
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError

from django.core.management import call_command
from django.test import TestCase, override_settings

from .lesson_planning import validate_lesson_plan
from .lesson_jobs import run_lesson_job
from .models import (
    CaseStudyActivity, GeneratedLesson, LessonAsset, LessonGenerationStatus, LessonNarration, LessonScene,
    PhysicsProject, ProjectCategory, ProjectExperimentResult, ProjectFavorite,
    StudentProjectProgress, VideoRenderJob,
)


class PhysicsCaseStudyTests(TestCase):
    def test_case_study_story_simulations_dashboard_and_tutor_handoffs_render(self):
        response = self.client.get("/case-study/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "From School Topper to")
        self.assertContains(response, "Meet Arun")
        self.assertContains(response, "data-topic=\"newton\"")
        self.assertContains(response, "data-topic=\"projectile\"")
        self.assertContains(response, "incident-induction")
        self.assertContains(response, "data-run-demo=\"newton\"")
        self.assertContains(response, "data-run-demo=\"projectile\"")
        self.assertContains(response, "data-run-demo=\"induction\"")
        self.assertContains(response, "illustrative scenarios created")
        self.assertContains(response, "?prompt=")
        self.assertEqual(self.client.get("/api/case-study/progress/").json()["understanding"], None)
        tutor = self.client.get("/ai-tutor/?prompt=Teach+me+inertia")
        self.assertEqual(tutor.status_code, 200)
        self.assertContains(tutor, "id=\"tutor-question\"")

class TopicQuizGenerationTests(TestCase):
    def test_quiz_page_shows_two_options_and_retains_all_thirteen_questions(self):
        response = self.client.get("/quiz/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'id="random-quiz-button"')
        self.assertContains(response, "Random Physics Quiz")
        self.assertContains(response, "Create Your Own Quiz")
        self.assertNotContains(response, 'id="quiz-topics"')
        self.assertEqual(len(response.context["questions"]), 13)

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("site_app.views.gemini_text")
    @patch("site_app.views.gemini_client", return_value=MagicMock())
    def test_topic_quiz_generation_returns_valid_four_option_questions(self, client_factory, generate_text):
        questions = [{"question": f"Newton question {i + 1}?", "options": ["A", "B", "C", "D"], "answer_index": 2, "explanation": "Newton's laws relate force, mass, and motion."} for i in range(5)]
        generate_text.return_value = json.dumps({"questions": questions})
        page = self.client.get("/quiz/")
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "Search any physics topic...")
        response = self.client.post("/api/quiz/generate/", data=json.dumps({"topic": "Newton's Laws of Motion", "difficulty": "Easy", "count": 5}), content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["questions"]), 5)
        self.assertEqual(len(response.json()["questions"][0]["options"]), 4)
        self.assertEqual(response.json()["questions"][0]["answer_index"], 2)
        generate_text.assert_called_once()

    @override_settings(GEMINI_API_KEY="")
    def test_topic_quiz_returns_friendly_missing_key_error(self):
        response = self.client.post("/api/quiz/generate/", data=json.dumps({"topic": "Optics", "difficulty": "Medium", "count": 5}), content_type="application/json")
        self.assertEqual(response.status_code, 503)
        self.assertIn("Gemini is not configured", response.json()["error"])

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("site_app.views.gemini_text", return_value='{"questions": [{"question": "Bad", "options": ["one"], "answer_index": 3, "explanation": ""}]}')
    @patch("site_app.views.gemini_client", return_value=MagicMock())
    def test_invalid_gemini_quiz_is_rejected(self, client_factory, generate_text):
        response = self.client.post("/api/quiz/generate/", data=json.dumps({"topic": "Waves", "difficulty": "Hard", "count": 5}), content_type="application/json")
        self.assertEqual(response.status_code, 502)
        self.assertIn("incomplete quiz", response.json()["error"])


    def test_session_activity_is_validated_idempotent_and_survives_page_refresh(self):
        self.client.get("/case-study/")
        opened = self.client.post(
            "/api/case-study/activity/",
            data=json.dumps({"action": "lesson_opened", "topic": "newton"}),
            content_type="application/json",
        )
        self.assertEqual(opened.status_code, 200)
        invalid = self.client.post(
            "/api/case-study/activity/",
            data=json.dumps({"action": "experiment_completed", "topic": "newton"}),
            content_type="application/json",
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertIn("Run the simulation", invalid.json()["error"])

        def activity(action):
            return self.client.post(
                "/api/case-study/activity/",
                data=json.dumps({"action": action, "topic": "newton"}),
                content_type="application/json",
            )

        self.assertEqual(activity("lesson_opened").status_code, 200)
        self.assertEqual(activity("lesson_opened").status_code, 200)
        self.assertEqual(activity("lesson_completed").status_code, 200)
        self.assertEqual(activity("animation_watched").status_code, 200)
        completed = activity("experiment_completed")
        self.assertEqual(completed.status_code, 200)
        progress = completed.json()["progress"]
        self.assertEqual(progress["progress_completed"], 4)
        self.assertEqual(progress["progress_total"], 13)
        self.assertEqual(progress["lessons_completed"], 1)
        self.assertEqual(progress["animations_watched"], 1)
        self.assertEqual(progress["experiments_completed"], 1)
        self.assertEqual(CaseStudyActivity.objects.filter(session_key=self.client.session.session_key).count(), 4)
        self.client.get("/case-study/")
        persisted = self.client.get("/api/case-study/progress/").json()
        self.assertEqual(persisted["progress_percent"], progress["progress_percent"])
        self.assertEqual(persisted["completed_topics"]["lessons"], ["newton"])

    def test_quiz_is_server_graded_saved_and_reports_difficulty_history(self):
        self.client.get("/case-study/")
        answers = {
            "bus-inertia": 0,
            "projectile-components": 0,
            "induction-flux": 0,
            "projectile-angle": 1,
            "faraday-rate": 0,
        }
        first = self.client.post(
            "/api/case-study/activity/",
            data=json.dumps({
                "action": "quiz_submit", "answers": {key: 1 - value for key, value in answers.items()},
                "attempt_id": "8f6e59ea-5647-4567-a184-3c3ab38797ad",
            }),
            content_type="application/json",
        )
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json()["correct"], 0)
        self.assertEqual(first.json()["progress"]["problem_accuracy"], 0)

        second = self.client.post(
            "/api/case-study/activity/",
            data=json.dumps({
                "action": "quiz_submit", "answers": answers,
                "attempt_id": "1b545030-1572-4df3-9446-9a9a5f1d4f14",
            }),
            content_type="application/json",
        )
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.json()["correct"], 5)
        progress = self.client.get("/api/case-study/progress/").json()
        self.assertEqual(progress["problem_accuracy"], 50)
        self.assertEqual(progress["questions_answered"], 10)
        self.assertEqual(progress["difficulty"]["Basic"], {"correct": 2, "total": 4})
        self.assertEqual(progress["difficulty"]["Applied"], {"correct": 2, "total": 4})
        self.assertEqual(progress["difficulty"]["Challenge"], {"correct": 1, "total": 2})
        self.assertEqual(progress["trend"]["change"], 100)
        self.assertTrue(progress["quiz_completed"])

    def test_quiz_rejects_missing_or_invalid_answers(self):
        self.client.get("/case-study/")
        response = self.client.post(
            "/api/case-study/activity/",
            data=json.dumps({
                "action": "quiz_submit", "topic": "newton",
                "attempt_id": "3b15e17f-d842-4fc1-9b34-4d834d699fa0",
                "answers": {"bus-inertia": 99},
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(CaseStudyActivity.objects.count(), 0)


class ApiHealthTests(TestCase):
    @override_settings(
        GEMINI_API_KEY="", NASA_API_KEY="test-nasa-key",
        FIREBASE_API_KEY="", FIREBASE_PROJECT_ID="", FIREBASE_DATABASE_URL="",
    )
    @patch("site_app.views._nasa_get_json", return_value={"near_earth_objects": []})
    def test_health_reports_missing_gemini_and_live_nasa_with_unconfigured_firebase(self, nasa_get):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["services"]["gemini"]["status"], "disconnected")
        self.assertIn("GEMINI_API_KEY is missing", payload["services"]["gemini"]["message"])
        self.assertEqual(payload["services"]["nasa"]["status"], "connected")
        self.assertEqual(payload["services"]["firebase"]["status"], "not_configured")
        self.assertEqual(nasa_get.call_args.args[0], "https://api.nasa.gov/neo/rest/v1/neo/browse")
        self.assertNotIn("test-nasa-key", response.content.decode("utf-8"))

    @override_settings(
        GEMINI_API_KEY="private-gemini-key", GEMINI_MODEL="gemini-2.5-flash",
        NASA_API_KEY="private-nasa-key", FIREBASE_API_KEY="", FIREBASE_PROJECT_ID="", FIREBASE_DATABASE_URL="",
    )
    @patch("site_app.views._nasa_get_json", return_value={"near_earth_objects": []})
    @patch("site_app.views._gemini_client", return_value=MagicMock())
    @patch("site_app.views.gemini_text", return_value="OK")
    def test_health_checks_configured_gemini_model_and_nasa_without_returning_keys(self, gemini_text, client_factory, nasa_get):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "connected")
        self.assertTrue(payload["services"]["gemini"]["connected"])
        self.assertTrue(payload["services"]["nasa"]["connected"])
        gemini_text.assert_called_once()
        self.assertEqual(nasa_get.call_args.args[1]["api_key"], "private-nasa-key")
        body = response.content.decode("utf-8")
        self.assertNotIn("private-gemini-key", body)
        self.assertNotIn("private-nasa-key", body)

    @override_settings(
        GEMINI_API_KEY="", NASA_API_KEY="test-nasa-key",
        FIREBASE_API_KEY="", FIREBASE_PROJECT_ID="", FIREBASE_DATABASE_URL="",
    )
    @patch("site_app.views._nasa_get_json", side_effect=HTTPError("https://api.nasa.gov", 429, "Too Many Requests", None, None))
    def test_health_describes_nasa_rate_limits(self, nasa_get):
        response = self.client.get("/api/health")
        nasa = response.json()["services"]["nasa"]
        self.assertEqual(nasa["status"], "disconnected")
        self.assertIn("rate limit or quota", nasa["message"])


class SpaceAskSearchTests(TestCase):
    @override_settings(GEMINI_API_KEY="private-gemini-key", GEMINI_MODEL="gemini-2.5-flash")
    @patch("site_app.views._gemini_client", return_value=MagicMock())
    @patch("site_app.views.gemini_text", return_value="Topic title: Star formation\nSimple explanation: Stars form in nebulae.\nScientific explanation: Gravity collapses gas.\nStep-by-step process: Cloud collapses, heats, fusion begins.\nInteresting facts: Stars form in clusters.")
    def test_common_astronomy_questions_are_answered_by_gemini_without_nasa_search(self, gemini_text, client_factory):
        for question in ("How are stars born in nebulae?", "Explain black holes.", "How does a supernova happen?"):
            with self.subTest(question=question):
                response = self.client.post("/api/space/ask/", data=json.dumps({"question": question}), content_type="application/json")
                self.assertEqual(response.status_code, 200)
                self.assertIn("Scientific explanation", response.json()["answer"])
                self.assertEqual(response.json()["answer_source"], "Gemini AI explanation")
                self.assertNotIn("results", response.json())
                self.assertNotIn("private-gemini-key", response.content.decode())
        self.assertEqual(gemini_text.call_count, 3)

    @override_settings(GEMINI_API_KEY="private-gemini-key")
    @patch("site_app.views._gemini_client", return_value=MagicMock())
    @patch("site_app.views.gemini_text", return_value="Topic title: Dark matter\nSimple explanation: It is unseen matter inferred from gravity.")
    def test_gemini_answers_even_without_nasa_search(self, gemini_text, client_factory):
        response = self.client.post("/api/space/ask/", data=json.dumps({"question": "What is dark matter?"}), content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertIn("unseen matter", response.json()["answer"])

    @override_settings(GEMINI_API_KEY="private-gemini-key")
    @patch("site_app.views._gemini_client", return_value=MagicMock())
    @patch("site_app.views.gemini_text", return_value="Topic title: Auroras\nSimple explanation: Charged particles make the sky glow.")
    def test_gemini_answer_has_no_nasa_dependency(self, gemini_text, client_factory):
        response = self.client.post("/api/space/ask/", data=json.dumps({"question": "What causes auroras?"}), content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertIn("Charged particles", response.json()["answer"])
        self.assertNotIn("nasa_error", response.json())

    @override_settings(GEMINI_API_KEY="private-gemini-key")
    @patch("site_app.views._gemini_client", return_value=MagicMock())
    @patch("site_app.views.gemini_text", side_effect=RuntimeError("Gemini offline"))
    def test_gemini_failure_returns_clear_error_without_exposing_key(self, gemini_text, client_factory):
        response = self.client.post("/api/space/ask/", data=json.dumps({"question": "Explain galaxies."}), content_type="application/json")
        self.assertEqual(response.status_code, 502)
        self.assertIn("temporarily unavailable", response.json()["error"])
        self.assertNotIn("private-gemini-key", response.content.decode())

    def test_empty_question_is_rejected_and_space_briefing_shell_is_present(self):
        response = self.client.post("/api/space/ask/", data=json.dumps({"question": "  "}), content_type="application/json")
        self.assertEqual(response.status_code, 400)
        page = self.client.get("/space/")
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, 'id="space-answer"')
        self.assertContains(page, "Ask Gemini")
        self.assertContains(page, "Astronomy Picture of the Day")
        self.assertContains(page, "Our planet from space")


class ProjectLibraryTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("import_project_library", verbosity=0)

    def test_physics_engineering_lab_card_and_learning_simulator_are_available(self):
        library = self.client.get("/project/")
        self.assertEqual(library.status_code, 200)
        self.assertContains(library, "Physics Engineering Lab – 3D Simulator")
        self.assertContains(library, "Explore Simulator")
        self.assertContains(library, "engineering-lab-preview")
        studio = self.client.get("/project/physics-engineering-lab/")
        self.assertEqual(studio.status_code, 200)
        self.assertContains(studio, 'data-project-slug="physics-engineering-lab-3d-simulator"')
        self.assertContains(studio, "benchtwin.js")
        self.assertTrue(PhysicsProject.objects.filter(slug="physics-engineering-lab-3d-simulator", is_published=True).exists())

    def test_benchtwin_advanced_project_opens_its_interactive_workspace(self):
        response = self.client.get("/project/bench-twin/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "benchtwin-root")
        self.assertContains(response, "benchtwin/benchtwin.js")
        self.assertContains(response, "benchtwin/index.css")
        self.assertTrue(PhysicsProject.objects.filter(slug="bench-twin", is_featured=True).exists())

    def test_library_and_all_twelve_domains_are_loaded(self):
        self.assertEqual(PhysicsProject.objects.count(), 111)
        self.assertEqual(ProjectCategory.objects.count(), 12)
        self.assertTrue(all(PhysicsProject.objects.filter(category=category).exists() for category in ProjectCategory.objects.all()))
        call_command("import_project_library", verbosity=0)
        self.assertEqual(PhysicsProject.objects.count(), 111)

    def test_library_discovery_renders_and_existing_sections_remain_available(self):
        response = self.client.get("/project/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Project discovery")
        self.assertContains(response, "111 projects")
        for path in ("/space/", "/ai-tutor/", "/electronics/", "/project/class-project/"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 200)

    def test_search_category_difficulty_and_budget_filters(self):
        response = self.client.get("/api/projects/", {
            "q": "pendulum",
            "category": "mechanics-motion",
            "difficulty": "Advanced",
            "budget": "500",
        })
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertGreaterEqual(payload["total"], 1)
        self.assertTrue(all("pendulum" in item["title"].lower() for item in payload["results"]))
        self.assertTrue(all(item["category_slug"] == "mechanics-motion" for item in payload["results"]))
        self.assertTrue(all(item["difficulty"] == "Advanced" for item in payload["results"]))
        self.assertTrue(all(item["estimated_budget_inr"] <= 500 for item in payload["results"]))

    def test_pagination_and_student_level_filter_cover_every_project(self):
        first_page = self.client.get("/api/projects/?sort=title&page=1").json()
        self.assertEqual(first_page["total"], 111)
        self.assertEqual(first_page["page_size"], 12)
        self.assertGreater(first_page["pages"], 1)
        slugs = []
        for page in range(1, first_page["pages"] + 1):
            slugs.extend(item["slug"] for item in self.client.get(f"/api/projects/?sort=title&page={page}").json()["results"])
        self.assertEqual(len(slugs), 111)
        self.assertEqual(len(set(slugs)), 111)
        level_results = self.client.get("/api/projects/?level=Grades+6%E2%80%938").json()["results"]
        self.assertTrue(level_results)
        self.assertTrue(all(item["student_level"] == "Grades 6–8" for item in level_results))

    def test_project_detail_has_workspace_tabs_and_original_source(self):
        response = self.client.get("/project/mechanics-motion-01/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("sessionid", self.client.cookies)
        self.assertContains(response, "Materials")
        self.assertContains(response, "Construction guide")
        self.assertContains(response, "Physics explanation")
        self.assertContains(response, "Results and observations")
        self.assertContains(response, "project-ideas/Phys_p016/physics/pendulum-motion")

    def test_favorites_filter_and_toggle_are_session_scoped(self):
        project = PhysicsProject.objects.get(project_id="MEC-01")
        add = self.client.post(
            f"/api/projects/{project.slug}/favorite/",
            data=json.dumps({"favorite": True}),
            content_type="application/json",
        )
        self.assertEqual(add.status_code, 200)
        self.assertTrue(add.json()["is_favorite"])
        self.assertEqual(ProjectFavorite.objects.count(), 1)
        saved = self.client.get("/api/projects/?favorites=1")
        self.assertEqual(saved.json()["total"], 1)
        self.assertEqual(saved.json()["results"][0]["slug"], project.slug)
        remove = self.client.post(
            f"/api/projects/{project.slug}/favorite/",
            data=json.dumps({"favorite": False}),
            content_type="application/json",
        )
        self.assertEqual(remove.status_code, 200)
        self.assertFalse(remove.json()["is_favorite"])
        self.assertEqual(ProjectFavorite.objects.count(), 0)

    def test_progress_and_experiment_results_persist_for_the_session(self):
        project = PhysicsProject.objects.get(project_id="MEC-01")
        response = self.client.post(
            f"/api/projects/{project.slug}/progress/",
            data=json.dumps({
                "current_tab": "experiment",
                "completed_tabs": ["overview", "materials", "construction", "physics", "experiment", "results", "applications"],
                "checked_steps": ["build-0", "build-1", "build-2", "experiment-0", "experiment-1", "experiment-2", "experiment-3"],
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["percent"], 100)
        self.assertEqual(StudentProjectProgress.objects.get(project=project).status, "completed")

        saved = self.client.post(
            f"/api/projects/{project.slug}/results/",
            data=json.dumps({
                "title": "Trial set A",
                "notes": "The longest pendulum had the longest period.",
                "data": [{"independent": "20 cm", "dependent": "9.1 s", "observation": "steady swing"}],
            }),
            content_type="application/json",
        )
        self.assertEqual(saved.status_code, 201)
        self.assertEqual(ProjectExperimentResult.objects.count(), 1)
        history = self.client.get(f"/api/projects/{project.slug}/results/")
        self.assertEqual(history.json()["results"][0]["title"], "Trial set A")
        self.assertEqual(history.json()["results"][0]["data"][0]["independent"], "20 cm")

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("site_app.views._gemini_client", return_value=MagicMock())
    @patch("site_app.views.gemini_text", return_value="A longer pendulum usually has a longer period.")
    def test_project_assistant_uses_gemini_and_project_context(self, gemini_text, client_factory):
        project = PhysicsProject.objects.get(project_id="MEC-01")
        response = self.client.post(
            f"/api/projects/{project.slug}/assistant/",
            data=json.dumps({"messages": [{"role": "user", "content": "Why does length matter?"}]}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("longer period", response.json()["answer"])
        request = gemini_text.call_args
        self.assertIn(project.title, request.kwargs["system_instruction"])
        self.assertIn("construction_steps", request.kwargs["system_instruction"])


def sample_lesson_plan(topic="Newton's Second Law"):
    return {
        "title": topic + " visual lesson",
        "introduction": "We will connect a net force to a change in motion.",
        "learning_objectives": ["Explain how net force and mass affect acceleration."],
        "prerequisites": ["Know how to read a simple equation."],
        "main_concepts": ["Net force", "Mass", "Acceleration"],
        "scientific_explanation": "Acceleration is proportional to net force and inversely proportional to mass.",
        "real_world_examples": ["A loaded cart accelerates less than an empty cart under the same push."],
        "conclusion": "The same force causes a larger acceleration for a smaller mass.",
        "follow_up_questions": ["What changes if the net force doubles?"],
        "scenes": [
            {
                "title": "Compare the objects",
                "duration_seconds": 40,
                "visual_type": "force",
                "description": "Compare the motion of two objects under the same push.",
                "animation_sequence": ["Show both masses", "Apply equal force arrows", "Compare acceleration"],
                "formula": "F = m a",
                "labels": ["force", "mass", "acceleration"],
                "narration": "Net force equals mass multiplied by acceleration.",
                "transition": "Move from the comparison to the equation.",
            },
            {
                "title": "Read the equation",
                "duration_seconds": 40,
                "visual_type": "projectile",
                "description": "Show the force and acceleration vectors for a moving object.",
                "animation_sequence": ["Draw axes", "Trace the path", "Reveal the vectors"],
                "formula": "a = F / m",
                "labels": ["net force", "acceleration"],
                "narration": "A larger net force produces a larger acceleration when mass stays fixed.",
                "transition": "Return to a familiar example.",
            },
            {
                "title": "Apply the idea",
                "duration_seconds": 40,
                "visual_type": "idea",
                "description": "Connect the equation to a cart being pushed along a track.",
                "animation_sequence": ["Show the cart", "Increase the push", "Compare the change in speed"],
                "formula": "a = Δv / Δt",
                "labels": ["cart", "push"],
                "narration": "A cart speeds up more when the same mass receives a stronger net push.",
                "transition": "Close with the main takeaway.",
            },
        ],
    }


class AiTutorGeminiTests(TestCase):
    @override_settings(GEMINI_API_KEY="test-key")
    @patch("site_app.views._gemini_client")
    def test_normal_physics_question_streams_gemini_answer(self, client_factory):
        client = MagicMock()
        client.models.generate_content_stream.return_value = [MagicMock(text="Force equals mass times acceleration.")]
        client_factory.return_value = client
        response = self.client.post("/api/ai-tutor/ask/", data=json.dumps({"messages": [{"role": "user", "content": "Explain Newton's second law."}]}), content_type="application/json")
        body = b"".join(response.streaming_content).decode("utf-8")
        self.assertEqual(response.status_code, 200)
        self.assertIn("Force equals mass times acceleration.", body)
        self.assertIn("event: done", body)
        self.assertIn("Physics Hub's patient tutor", client.models.generate_content_stream.call_args.kwargs["config"]["system_instruction"])

    @override_settings(GEMINI_API_KEY="")
    def test_missing_gemini_key_returns_explicit_educational_fallback(self):
        response = self.client.post("/api/ai-tutor/ask/", data=json.dumps({"messages": [{"role": "user", "content": "Why do planets orbit?"}]}), content_type="application/json")
        body = b"".join(response.streaming_content).decode("utf-8")
        self.assertIn("built-in educational fallback", body)
        self.assertIn("not a live AI-generated answer", body)
        self.assertIn("Why do planets orbit?", body)

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("site_app.views._gemini_client")
    def test_api_failure_and_rate_limit_use_visible_fallback(self, client_factory):
        client = MagicMock()
        client.models.generate_content_stream.side_effect = type("ResourceExhausted", (Exception,), {})()
        client_factory.return_value = client
        response = self.client.post("/api/ai-tutor/ask/", data=json.dumps({"messages": [{"role": "user", "content": "How do waves move?"}]}), content_type="application/json")
        body = b"".join(response.streaming_content).decode("utf-8")
        self.assertIn("built-in educational fallback", body)
        self.assertIn("not a live AI-generated answer", body)
        self.assertIn("rate limit", body)

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("site_app.views._gemini_client")
    def test_network_failure_uses_visible_fallback(self, client_factory):
        client = MagicMock()
        client.models.generate_content_stream.side_effect = type("APIConnectionError", (Exception,), {})()
        client_factory.return_value = client
        response = self.client.post("/api/ai-tutor/ask/", data=json.dumps({"messages": [{"role": "user", "content": "Why is the sky blue?"}]}), content_type="application/json")
        body = b"".join(response.streaming_content).decode("utf-8")
        self.assertIn("not a live AI-generated answer", body)
        self.assertIn("could not reach Gemini", body)


class AiLessonGenerationTests(TestCase):
    @override_settings(GEMINI_API_KEY="test-key")
    @patch("site_app.views.subprocess.Popen")
    def test_lesson_request_starts_a_persisted_background_job(self, start_worker):
        start_worker.return_value.pid = 54321
        page = self.client.get("/ai-tutor/")
        self.assertEqual(page.status_code, 200)
        response = self.client.post(
            "/api/ai-tutor/video/",
            data=json.dumps({
                "topic": "Projectile motion",
                "answer": "Horizontal and vertical motion can be analyzed separately.",
                "objective": "Explain why the path curves.",
                "duration_minutes": 5,
                "language": "ta",
                "aspect_ratio": "9:16",
                "quality": "draft",
            }),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 202)
        lesson = GeneratedLesson.objects.get(topic="Projectile motion")
        job = VideoRenderJob.objects.get(lesson=lesson)
        self.assertEqual(lesson.duration_minutes, 5)
        self.assertEqual(lesson.narration_language, "ta")
        self.assertEqual(lesson.aspect_ratio, "9:16")
        self.assertEqual(job.worker_pid, 54321)
        self.assertTrue(LessonGenerationStatus.objects.filter(job=job).exists())
        self.assertEqual(start_worker.call_args.args[0][-2], "run_lesson_job")

    @override_settings(GEMINI_API_KEY="")
    def test_lesson_request_without_api_key_returns_clear_setup_error(self):
        response = self.client.post(
            "/api/ai-tutor/video/",
            data=json.dumps({"topic": "Waves", "answer": "A wave carries energy."}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 503)
        self.assertIn("GEMINI_API_KEY", response.json()["error"])
        self.assertEqual(GeneratedLesson.objects.count(), 0)

    def test_session_cannot_read_another_browser_s_lesson(self):
        page = self.client.get("/ai-tutor/")
        self.assertEqual(page.status_code, 200)
        lesson = GeneratedLesson.objects.create(
            session_key=self.client.session.session_key,
            topic="Wave propagation",
            tutor_answer="Waves transfer energy.",
        )
        job = VideoRenderJob.objects.create(lesson=lesson)
        response = self.client_class().get(f"/api/ai-tutor/jobs/{job.pk}/")
        self.assertEqual(response.status_code, 404)

    def test_plan_validation_covers_the_requested_science_topics_and_target_length(self):
        topics = (
            "Newton's Second Law",
            "Electromagnetic Induction",
            "Projectile Motion",
            "Quantum Mechanics",
            "Black Holes",
        )
        for topic in topics:
            with self.subTest(topic=topic):
                cleaned = validate_lesson_plan(sample_lesson_plan(topic), topic, target_minutes=2)
                self.assertEqual(len(cleaned["scenes"]), 3)
                self.assertEqual(sum(scene["duration_seconds"] for scene in cleaned["scenes"]), 120)
                self.assertTrue(all(scene["visual_type"] in {"force", "projectile", "wave", "orbit", "induction", "circuit", "atom", "quantum", "black_hole", "idea"} for scene in cleaned["scenes"]))

    def test_worker_persists_scene_plan_and_reports_missing_render_runtime(self):
        lesson = GeneratedLesson.objects.create(
            session_key="test-session",
            topic="Newton's Second Law",
            tutor_answer="A net force changes an object's momentum.",
            duration_minutes=2,
        )
        job = VideoRenderJob.objects.create(lesson=lesson)
        LessonGenerationStatus.objects.create(job=job)
        with patch("site_app.lesson_jobs.gemini_client", return_value=MagicMock()), \
             patch("site_app.lesson_jobs.request_lesson_plan", return_value=sample_lesson_plan()), \
             patch("site_app.lesson_jobs.renderer_status", return_value={"ready": False, "missing": ["Manim Community Edition", "FFmpeg"], "ffmpeg": ""}):
            run_lesson_job(job.pk)
        job.refresh_from_db()
        lesson.refresh_from_db()
        self.assertEqual(job.status, "failed")
        self.assertEqual(lesson.status, "failed")
        self.assertIn("Manim Community Edition", job.error_message)
        self.assertEqual(lesson.scenes.count(), 3)
        self.assertEqual(sum(lesson.scenes.values_list("duration_seconds", flat=True)), 120)
        self.assertEqual(job.generation_status.stage, "rendering")

    def test_worker_completes_when_render_audio_and_composition_services_succeed(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory

        lesson = GeneratedLesson.objects.create(
            session_key="test-session",
            topic="Projectile motion",
            tutor_answer="Horizontal and vertical motion combine into a curved path.",
            duration_minutes=2,
        )
        job = VideoRenderJob.objects.create(lesson=lesson)
        LessonGenerationStatus.objects.create(job=job)
        with TemporaryDirectory() as media_dir, override_settings(MEDIA_ROOT=media_dir, GEMINI_API_KEY="test-key"):
            def fake_render(scene, index, lesson, output_dir, cancel_check):
                path = Path(output_dir) / f"scene_{index}.mp4"
                path.write_bytes(b"test video bytes")
                return path

            def fake_narration(client, lesson, scene, output_dir, cancel_check):
                path = Path(output_dir) / f"narration_{scene.order}.mp3"
                path.write_bytes(b"test audio bytes")
                return path, 10.0

            def fake_compose(lesson, scene_videos, narration_paths, narrations, output_dir, cancel_check):
                video = Path(output_dir) / "physics-hub-lesson.mp4"
                captions = Path(output_dir) / "captions.vtt"
                video.write_bytes(b"test mp4 bytes")
                captions.write_text("WEBVTT\n", encoding="utf-8")
                return video, captions

            with patch("site_app.lesson_jobs.gemini_client", return_value=MagicMock()), \
                 patch("site_app.lesson_jobs.request_lesson_plan", return_value=sample_lesson_plan("Projectile motion")), \
                 patch("site_app.lesson_jobs.renderer_status", return_value={"ready": True, "missing": [], "ffmpeg": "ffmpeg"}), \
                 patch("site_app.lesson_jobs.render_scene", side_effect=fake_render), \
                 patch("site_app.lesson_jobs.create_narration", side_effect=fake_narration), \
                 patch("site_app.lesson_jobs.compose_video", side_effect=fake_compose), \
                 patch("site_app.lesson_jobs.verify_video_output"):
                run_lesson_job(job.pk)
        job.refresh_from_db()
        lesson.refresh_from_db()
        self.assertEqual(job.status, "completed")
        self.assertEqual(lesson.status, "completed")
        self.assertEqual(lesson.scenes.count(), 3)
        self.assertEqual(LessonNarration.objects.filter(lesson=lesson).count(), 3)
        self.assertTrue(LessonAsset.objects.filter(lesson=lesson, asset_type="video").exists())
        self.assertTrue(LessonAsset.objects.filter(lesson=lesson, asset_type="subtitles").exists())
        self.assertEqual(job.generation_status.stage, "completed")

    @override_settings(GEMINI_API_KEY="test-key")
    @patch("site_app.views._gemini_client", return_value=MagicMock())
    @patch("site_app.views.gemini_text", return_value="Gravity changes the vertical component in scene 2.")
    def test_lesson_tutor_receives_selected_scene_and_timestamp_context(self, gemini_text, client_factory):
        self.client.get("/ai-tutor/")
        lesson = GeneratedLesson.objects.create(
            session_key=self.client.session.session_key,
            topic="Projectile motion",
            tutor_answer="Horizontal and vertical motion combine into a curved path.",
            lesson_plan={"scientific_explanation": "The horizontal and vertical motions are independent."},
        )
        LessonScene.objects.create(
            lesson=lesson,
            order=1,
            title="Separate the motion",
            visual_type="projectile",
            description="Show horizontal and vertical velocity components.",
            formula="v_x = v_0 cos(θ)",
            narration="Horizontal velocity remains constant when air resistance is ignored.",
            duration_seconds=40,
        )
        LessonScene.objects.create(
            lesson=lesson,
            order=2,
            title="Trace the curve",
            visual_type="projectile",
            description="Trace the path under gravity.",
            formula="y = y_0 + v_{0y}t - 1/2 gt²",
            narration="Gravity changes the vertical velocity during flight.",
            duration_seconds=40,
        )
        response = self.client.post(
            f"/api/ai-tutor/lessons/{lesson.pk}/ask/",
            data=json.dumps({"question": "Why does the object curve?", "scene_order": 2}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("scene 2", response.json()["answer"])
        context = gemini_text.call_args.args[1]
        self.assertIn('"scene_number": 2', context)
        self.assertIn('"timestamp_seconds": 40', context)

