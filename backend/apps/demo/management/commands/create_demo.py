from typing import Any

from django.core.management.base import BaseCommand

from apps.demo.content import create_demo


class Command(BaseCommand):
    help = "Create the invented organisation that visitors can look around in. Only once."

    def handle(self, *args: Any, **options: Any) -> None:
        made = create_demo()
        self.stdout.write("The demo is ready." if made else "The demo is already there.")
