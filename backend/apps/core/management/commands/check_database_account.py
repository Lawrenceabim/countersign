from typing import Any

from django.core.management.base import BaseCommand, CommandError

from apps.core.database import escapes_row_security


class Command(BaseCommand):
    help = "Fail if this account is exempt from row-level security. Runs before the server starts."

    def handle(self, *args: Any, **options: Any) -> None:
        if escapes_row_security():
            raise CommandError(
                "This database account can see every organisation, because it owns the tables or "
                "is a superuser. Run prepare_database and connect with the account it makes."
            )
        self.stdout.write("The database keeps organisations apart for this account.")
