import uuid
from typing import Any, ClassVar

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.sessions.base_session import AbstractBaseSession
from django.db import models
from django.db.models.functions import Lower


def clean_email(email: str) -> str:
    """People type the same address in different ways, so it is stored in one way."""
    return email.strip().lower()


class UserManager(BaseUserManager["User"]):
    def create_user(self, email: str, name: str, password: str) -> "User":
        user = self.model(email=clean_email(email), name=name.strip())
        user.set_password(password)
        user.save(using=self._db)
        return user

    def get_by_natural_key(self, username: str | None) -> "User":
        return self.get(email=clean_email(username or ""))


class User(AbstractBaseUser):
    """A person who can sign in. What they may do comes from their membership of an organisation.

    There is no `is_staff` or `is_superuser` on purpose: nobody can see every organisation.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)
    # The one account that every visitor of the demo shares. It can read and never change anything.
    is_demo = models.BooleanField(default=False, db_default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    objects: ClassVar[UserManager] = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: ClassVar[list[str]] = ["name"]

    class Meta:
        constraints: ClassVar[list[models.BaseConstraint]] = [
            models.CheckConstraint(
                condition=models.Q(email=Lower("email")), name="accounts_user_email_lowercase"
            ),
            models.UniqueConstraint(
                fields=["is_demo"], condition=models.Q(is_demo=True), name="accounts_user_one_demo"
            ),
        ]

    def __str__(self) -> str:
        return self.email


class Session(AbstractBaseSession):
    """Django's session with its owner beside it, so that all sessions of a person can end."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, null=True, related_name="sessions")

    class Meta:
        db_table = "accounts_session"

    @classmethod
    def get_session_store_class(cls) -> Any:
        from .sessions import SessionStore

        return SessionStore


class SignInAttempt(models.Model):
    """A password that was tried. `key` is a keyed hash, so this table holds no addresses."""

    key = models.CharField(max_length=64)
    at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        indexes: ClassVar[list[models.Index]] = [
            models.Index(fields=["key", "at"], name="accounts_attempt_key_at"),
        ]

    def __str__(self) -> str:
        return f"{self.key[:8]} at {self.at}"


class PasswordReset(models.Model):
    """A link with which a person chooses a new password. It is deleted when it is used.

    Only the owner of the database can add one, with the function `password_reset_link`. The
    server's own account can't, so no mistake in the API can open somebody's account.
    Only a hash of the link's secret is stored.
    """

    # One at a time: a new link replaces the old one.
    user = models.OneToOneField(User, on_delete=models.CASCADE, primary_key=True, related_name="+")
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()

    def __str__(self) -> str:
        return f"for {self.user_id}"
