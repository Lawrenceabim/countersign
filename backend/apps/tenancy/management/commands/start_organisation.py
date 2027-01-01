from typing import Any

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError, CommandParser
from django.core.validators import validate_email

from apps.tenancy.models import Organisation
from apps.tenancy.services import INVITATION_LIFE, start_organisation


class Command(BaseCommand):
    help = (
        "Create an organisation and print a link with which its first administrator joins. "
        "No password passes through the command, so it can run where others read along."
    )

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("name")
        parser.add_argument("admin_email")
        parser.add_argument("site", help="The site's address, such as https://example.com")

    def handle(self, *args: Any, **options: Any) -> None:
        name = options["name"].strip()
        longest = Organisation._meta.get_field("name").max_length or 0
        if not 0 < len(name) <= longest:
            raise CommandError(f"The name needs 1 to {longest} characters.")
        site = options["site"].strip().rstrip("/")
        if not site.startswith(("https://", "http://localhost")):
            raise CommandError("The site's address must start with https://")
        email = options["admin_email"].strip()
        try:
            validate_email(email)
        except ValidationError:
            raise CommandError("That is not an email address.") from None
        token = start_organisation(name, email)
        self.stdout.write(f"{site}/invitation#{token}")
        self.stdout.write(f"It works once, for {INVITATION_LIFE.days} days.")
