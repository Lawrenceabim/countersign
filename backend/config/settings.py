"""Django settings. Everything that differs between places comes from the environment."""

import certifi

from .env import env_bool, env_int, env_list, env_str

DEBUG = env_bool("DJANGO_DEBUG", default=False)

# Outside debug mode the key is mandatory, so a wrong deployment fails at once
# instead of running with a key that anybody can read on GitHub.
SECRET_KEY = env_str("DJANGO_SECRET_KEY", default="insecure-development-key" if DEBUG else None)

# Vercel says that it runs this server, and under which public address. See ADR 0014.
ON_VERCEL = env_bool("VERCEL", default=False)
ALLOWED_HOSTS = env_list(
    "DJANGO_ALLOWED_HOSTS",
    default=env_str("VERCEL_PROJECT_PRODUCTION_URL", default="localhost,127.0.0.1"),
)

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.postgres",
    "rest_framework",
    "drf_spectacular",
    "apps.core",
    "apps.accounts",
    "apps.tenancy",
    "apps.audit",
    "apps.registry",
    "apps.reviews",
    "apps.demo",
]

MIDDLEWARE = [
    "apps.core.request_context.RequestContext",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.accounts.sessions.SessionLimits",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
ASGI_APPLICATION = "config.asgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env_str("POSTGRES_DB", default="countersign"),
        # The restricted account from `prepare_database`, never the owner of the tables.
        "USER": env_str("POSTGRES_USER", default="countersign_app"),
        "PASSWORD": env_str("POSTGRES_PASSWORD", default="countersign_app" if DEBUG else None),
        "HOST": env_str("POSTGRES_HOST", default="localhost"),
        "PORT": env_int("POSTGRES_PORT", default=5432),
        "OPTIONS": {
            # A database that does not answer must not hold a request for long, but one that
            # sleeps needs a moment to wake up.
            "connect_timeout": 5,
            # Online, the database must prove who it is before it gets our password.
            "sslmode": env_str("POSTGRES_SSLMODE", default="prefer" if DEBUG else "verify-full"),
            "sslrootcert": certifi.where(),
        },
    }
}

LANGUAGE_CODE = "en-gb"
TIME_ZONE = "UTC"
USE_TZ = True

AUTH_USER_MODEL = "accounts.User"
PASSWORD_HASHERS = ["django.contrib.auth.hashers.Argon2PasswordHasher"]
_VALIDATORS = "django.contrib.auth.password_validation."
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": _VALIDATORS + "MinimumLengthValidator", "OPTIONS": {"min_length": 12}},
    {"NAME": _VALIDATORS + "CommonPasswordValidator"},
    {
        "NAME": _VALIDATORS + "UserAttributeSimilarityValidator",
        "OPTIONS": {"user_attributes": ("email", "name")},
    },
]

# How many of our own proxies stand in front of this server. Only they may say who the visitor
# is and whether the visitor uses HTTPS. If this is too high, visitors can fake their address.
# Vercel replaces whatever a visitor sends in these headers, so there it is always one.
TRUSTED_PROXIES = env_int("DJANGO_TRUSTED_PROXIES", default=1 if ON_VERCEL else 0)
if TRUSTED_PROXIES:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

SESSION_ENGINE = "apps.accounts.sessions"
SESSION_COOKIE_AGE = 60 * 60  # ends after an hour without use
SESSION_ABSOLUTE_AGE = 12 * 60 * 60  # ends 12 hours after sign-in, even in use
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = not DEBUG
# Browsers accept the __Host- prefix only from HTTPS and only for this exact site,
# so another subdomain can't plant a cookie.
SESSION_COOKIE_NAME = "session" if DEBUG else "__Host-session"
CSRF_COOKIE_NAME = "csrf" if DEBUG else "__Host-csrf"

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    # Closed by default: a view that is open to everyone has to say so.
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.accounts.authentication.CookieSession"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "EXCEPTION_HANDLER": "apps.core.errors.problem_handler",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
}

# The server doesn't publish the description. It is a file in the repository, `openapi.yaml`.
SPECTACULAR_SETTINGS = {
    "TITLE": "Countersign API",
    "VERSION": "1",
    "OAS_VERSION": "3.1.0",
    "COMPONENT_SPLIT_PATCH": False,
    "ENUM_GENERATE_CHOICE_DESCRIPTION": False,
    "ENUM_NAME_OVERRIDES": {
        "Answering": ["ok", "unavailable"],
        "Role": "apps.tenancy.permissions.Role.choices",
        "Action": "apps.tenancy.serializers.ACTIONS",
        "Stage": "apps.registry.models.Stage.choices",
        "ReviewState": "apps.reviews.models.State.choices",
        "StepKind": "apps.reviews.models.Kind.choices",
        "Outcome": "apps.reviews.models.Outcome.choices",
        "SafeguardStatus": "apps.reviews.serializers.STATUSES",
        "AnyLevel": "apps.reviews.serializers.LEVELS",
        "Level": "apps.reviews.serializers.CONFIRMED",
        "Severity": "apps.reviews.models.Severity.choices",
    },
    "POSTPROCESSING_HOOKS": [
        "drf_spectacular.hooks.postprocess_schema_enums",
        "apps.core.schema.add_problems",
    ],
}

# Everything goes through one formatter, which decides what a log line may contain.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"json": {"()": "apps.core.logs.JsonFormatter", "debug": DEBUG}},
    "handlers": {
        "stdout": {
            "class": "logging.StreamHandler",
            "stream": "ext://sys.stdout",
            "formatter": "json",
        }
    },
    "root": {"handlers": ["stdout"], "level": "INFO"},
    "loggers": {
        "django": {"handlers": [], "propagate": True},
        # Our own line for each request replaces these. Theirs contain the full address.
        "django.request": {"level": "ERROR"},
        "django.server": {"handlers": [], "level": "ERROR", "propagate": True},
        "uvicorn": {"handlers": [], "propagate": True},
        "uvicorn.access": {"handlers": [], "propagate": False},
    },
}
