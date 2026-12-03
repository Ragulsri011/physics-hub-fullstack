import os

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from site_app.lesson_jobs import run_lesson_job
from site_app.models import VideoRenderJob


class Command(BaseCommand):
    help = "Run one Physics Hub animated lesson render job."

    def add_arguments(self, parser):
        parser.add_argument("job_id")

    def handle(self, *args, **options):
        try:
            job = VideoRenderJob.objects.get(pk=options["job_id"])
        except VideoRenderJob.DoesNotExist as error:
            raise CommandError("Lesson render job was not found.") from error
        if job.status in ("completed", "failed", "cancelled"):
            return
        job.worker_pid = os.getpid()
        job.save(update_fields=("worker_pid", "updated_at"))
        self.stdout.write(f"Starting lesson render job {job.pk} at {timezone.now().isoformat()}")
        run_lesson_job(job.pk)
