from rest_framework import serializers

from .models import User

# Hashing a very long password takes long, which would let anyone keep the server busy.
LONGEST_PASSWORD = 128


class UserSerializer(serializers.ModelSerializer[User]):
    class Meta:
        model = User
        fields = ("id", "email", "name", "is_demo")
        read_only_fields = fields


class SessionSerializer(serializers.Serializer[None]):
    """Without a user, the visitor isn't signed in."""

    user = UserSerializer(allow_null=True)


class SignedInSerializer(serializers.Serializer[None]):
    user = UserSerializer()


class EndedSerializer(serializers.Serializer[None]):
    ended = serializers.IntegerField()


class SignInSerializer(serializers.Serializer[None]):
    # Any text is accepted as an address: a wrong one gets the same answer as a wrong password.
    email = serializers.CharField(max_length=254)
    password = serializers.CharField(max_length=LONGEST_PASSWORD, trim_whitespace=False)


class PasswordChangeSerializer(serializers.Serializer[None]):
    current_password = serializers.CharField(max_length=LONGEST_PASSWORD, trim_whitespace=False)
    new_password = serializers.CharField(max_length=LONGEST_PASSWORD, trim_whitespace=False)


class ResetTokenSerializer(serializers.Serializer[None]):
    token = serializers.CharField(max_length=100)


class ResetPreviewSerializer(serializers.Serializer[None]):
    email = serializers.EmailField()


class PasswordResetSerializer(ResetTokenSerializer):
    password = serializers.CharField(max_length=LONGEST_PASSWORD, trim_whitespace=False)
