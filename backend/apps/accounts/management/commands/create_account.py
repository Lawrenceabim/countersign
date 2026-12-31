from getpass import getpass
from typing import Any

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError, CommandParser

from apps.accounts.models import User, clean_email


class Command(BaseCommand):
    help = "Create an account. There is no public sign-up: later, people join by invitation."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("email")
        parser.add_argument("name")

    def handle(self, *args: Any, **options: Any) -> None:
        user = User(email=clean_email(options["email"]), name=options["name"].strip())
        try:
            user.full_clean(exclude=["password"])
            # Asked for and not an argument, because arguments stay in the shell's history.
            password = getpass("Password: ")
            validate_password(password, user)
        except ValidationError as error:
            raise CommandError(" ".join(error.messages)) from None
        if getpass("Repeat it: ") != password:
            raise CommandError("The two passwords differ.")
        User.objects.create_user(user.email, user.name, password)
        self.stdout.write(self.style.SUCCESS(f"Created an account for {user.email}"))
