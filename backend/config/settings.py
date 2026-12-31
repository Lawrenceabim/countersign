"""Django settings. Everything that differs between places comes from the environment."""

from .env import env_bool, env_int, env_list, env_str

DEBUG = env_bool("DJANGO_DEBUG", default=False)

# Outside debug mode the key is mandatory, so a wrong deployment fails at once
# instead of running with a key that anybody can read on GitHub.
SECRET_KEY = env_str("DJANGO_SECRET_KEY", default="insecure-development-key" if DEBUG else None)

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", default="localhost,127.0.0.1")

# Accounts are missing on purpose. Django's user table is hard to replace after its
# first migration, so task 1.2 adds our own user model before anything uses it.
INSTALLED_APPS = [
    "rest_framework",
    "apps.core",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
ASGI_APPLICATION = "config.asgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env_str("POSTGRES_DB", default="countersign"),
        "USER": env_str("POSTGRES_USER", default="countersign"),
        "PASSWORD": env_str("POSTGRES_PASSWORD", default="countersign" if DEBUG else None),
        "HOST": env_str("POSTGRES_HOST", default="localhost"),
        "PORT": env_int("POSTGRES_PORT", default=5432),
        # A database that does not answer must not hold a request for long.
        "OPTIONS": {"connect_timeout": 3},
    }
}

LANGUAGE_CODE = "en-gb"
TIME_ZONE = "UTC"
USE_TZ = True

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    # Nobody can sign in yet. Task 1.2 adds sessions and closes the API by default.
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": [],
    "UNAUTHENTICATED_USER": None,
}
