from io import StringIO
from pathlib import Path

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError, CommandParser

SCHEMA = Path("openapi") / "openapi.yaml"


class Command(BaseCommand):
    help = (
        "Write openapi/openapi.yaml from the API code with drf-spectacular, failing on any schema "
        "warning. With --check, write nothing and fail when the committed file is out of date."
    )

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--check",
            action="store_true",
            help="Fail when openapi/openapi.yaml differs from the schema the code describes.",
        )

    def handle(self, *args: object, **options: object) -> None:
        output = StringIO()
        # --fail-on-warn turns every drf-spectacular warning or error into a failure, so the
        # committed schema never silently drops a view it could not describe.
        call_command("spectacular", "--validate", "--fail-on-warn", stdout=output)
        schema = output.getvalue()
        target = Path(settings.BASE_DIR) / SCHEMA
        if options["check"]:
            current = target.read_text(encoding="utf-8") if target.exists() else None
            if current != schema:
                raise CommandError(
                    f"{SCHEMA} is out of date. Run `pdm run schema` and commit the result."
                )
            self.stdout.write(f"{SCHEMA} is up to date.")
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(schema, encoding="utf-8")
        self.stdout.write(f"Wrote {SCHEMA}.")
