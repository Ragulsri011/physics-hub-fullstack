import json
from collections import Counter
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils.text import slugify

from site_app.models import PhysicsProject, ProjectCategory


REQUIRED_LIST_FIELDS = (
    "materials", "principles", "formulas", "construction_steps",
    "experiment_procedure", "expected_observations", "safety_precautions",
    "improvements", "applications", "controlled_variables",
)
REQUIRED_TEXT_FIELDS = (
    "project_id", "slug", "title", "short_description", "description",
    "research_question", "independent_variable", "dependent_variable",
    "project_method", "difficulty", "student_level", "reference_url", "reference_title",
)


def validate_catalog(catalog):
    errors = []
    if not isinstance(catalog, dict) or not isinstance(catalog.get("categories"), list) or not isinstance(catalog.get("projects"), list):
        raise CommandError("Catalog must contain category and project lists.")
    category_slugs = [item.get("slug") for item in catalog["categories"] if isinstance(item, dict)]
    if len(category_slugs) != len(set(category_slugs)):
        errors.append("Category slugs must be unique.")
    project_ids = [item.get("project_id") for item in catalog["projects"] if isinstance(item, dict)]
    slugs = [item.get("slug") for item in catalog["projects"] if isinstance(item, dict)]
    for label, values in (("Project IDs", project_ids), ("Project slugs", slugs)):
        duplicates = [value for value, count in Counter(values).items() if count > 1]
        if duplicates:
            errors.append(f"{label} are duplicated: {', '.join(str(value) for value in duplicates)}")
    for position, project in enumerate(catalog["projects"], start=1):
        if not isinstance(project, dict):
            errors.append(f"Project record {position} must be an object.")
            continue
        for field in REQUIRED_TEXT_FIELDS:
            if not isinstance(project.get(field), str) or not project[field].strip():
                errors.append(f"Project {project.get('project_id', position)} is missing {field}.")
        if project.get("category") not in category_slugs:
            errors.append(f"Project {project.get('project_id', position)} references an unknown category.")
        if project.get("difficulty") not in ("Beginner", "Intermediate", "Advanced"):
            errors.append(f"Project {project.get('project_id', position)} has an invalid difficulty.")
        for field in REQUIRED_LIST_FIELDS:
            value = project.get(field)
            if not isinstance(value, list) or not all(isinstance(part, str) and part.strip() for part in value):
                errors.append(f"Project {project.get('project_id', position)} needs a non-empty string list for {field}.")
        if not isinstance(project.get("estimated_hours"), int) or project["estimated_hours"] < 1:
            errors.append(f"Project {project.get('project_id', position)} needs a positive estimated_hours.")
        if not isinstance(project.get("estimated_budget_inr"), int) or project["estimated_budget_inr"] < 0:
            errors.append(f"Project {project.get('project_id', position)} needs a non-negative estimated_budget_inr.")
        if not isinstance(project.get("reference_url"), str) or not project["reference_url"].startswith("https://"):
            errors.append(f"Project {project.get('project_id', position)} needs an HTTPS reference_url.")
        if project.get("slug") and slugify(project["slug"]) != project["slug"]:
            errors.append(f"Project {project.get('project_id', position)} slug must be URL-safe.")
    if errors:
        raise CommandError("Catalog validation failed:\n- " + "\n- ".join(errors))


class Command(BaseCommand):
    help = "Validate and safely import the Physics Hub project catalog JSON."

    def add_arguments(self, parser):
        parser.add_argument("--file", help="Optional path to a catalog JSON file.")
        parser.add_argument("--dry-run", action="store_true", help="Validate the file without changing the database.")

    def handle(self, *args, **options):
        source = Path(options["file"]) if options.get("file") else Path(__file__).resolve().parents[3] / "data" / "project_library.json"
        try:
            catalog = json.loads(source.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise CommandError(f"Could not read project catalog at {source}: {error}") from error
        validate_catalog(catalog)
        if options["dry_run"]:
            self.stdout.write(self.style.SUCCESS(f"Catalog is valid: {len(catalog['categories'])} categories and {len(catalog['projects'])} projects."))
            return

        created_categories = created_projects = updated_projects = 0
        with transaction.atomic():
            for category in catalog["categories"]:
                _, created = ProjectCategory.objects.update_or_create(
                    slug=category["slug"],
                    defaults={key: category[key] for key in ("name", "description", "icon", "display_order")}
                    if "display_order" in category else {
                        "name": category["name"], "description": category["description"],
                        "icon": category.get("icon", "✦"), "display_order": catalog["categories"].index(category),
                    },
                )
                created_categories += int(created)
            category_by_slug = {item.slug: item for item in ProjectCategory.objects.all()}
            for record in catalog["projects"]:
                data = {key: value for key, value in record.items() if key != "category"}
                data["category"] = category_by_slug[record["category"]]
                _, created = PhysicsProject.objects.update_or_create(project_id=record["project_id"], defaults=data)
                created_projects += int(created)
                updated_projects += int(not created)
        self.stdout.write(self.style.SUCCESS(
            f"Imported {len(catalog['projects'])} projects across {len(catalog['categories'])} categories "
            f"({created_categories} categories created; {created_projects} projects created, {updated_projects} updated)."
        ))
