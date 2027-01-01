from argparse import ArgumentParser
from typing import Any

from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError

from apps.core.database import prepare_server_account
from config.env import env_str


class Command(BaseCommand):
    help = "Apply the migrations as the owner, then set up the account that the server uses."

    def add_arguments(self, parser: ArgumentParser) -> None:
        parser.add_argument("--demo", action="store_true", help="Also create the demo, once.")

    def handle(self, *args: Any, **options: Any) -> None:
        call_command("migrate", interactive=False, verbosity=options["verbosity"])
        name = env_str("APP_DB_USER")
        try:
            prepare_server_account(name, env_str("APP_DB_PASSWORD"))
        except ValueError as error:
            raise CommandError(str(error)) from None
        if options["demo"]:
            call_command("create_demo")
        self.stdout.write(self.style.SUCCESS(f"Ready. The server connects as {name}."))
