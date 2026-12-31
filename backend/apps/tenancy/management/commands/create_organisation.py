from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from apps.accounts.models import User, clean_email
from apps.tenancy.models import Organisation
from apps.tenancy.services import create_organisation


class Command(BaseCommand):
    help = "Create an organisation and make an existing account its first administrator."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("name")
        parser.add_argument("admin_email")

    def handle(self, *args: Any, **options: Any) -> None:
        name = options["name"].strip()
        longest = Organisation._meta.get_field("name").max_length or 0
        if not 0 < len(name) <= longest:
            raise CommandError(f"The name needs 1 to {longest} characters.")
        admin = User.objects.filter(email=clean_email(options["admin_email"])).first()
        if admin is None:
            raise CommandError("No account has this address. Run create_account first.")
        create_organisation(name, admin)
        self.stdout.write(self.style.SUCCESS(f"Created {name}, with {admin.email} in charge"))
