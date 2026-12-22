import os
import secrets
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent
LOCAL = os.environ.get("TOOBA_LOCAL") == "1"
DEBUG = LOCAL
SECRET_KEY = os.environ.get("TOOBA_SECRET_KEY") or (
    secrets.token_urlsafe(64) if LOCAL else ""
)
if not SECRET_KEY:
    raise ImproperlyConfigured("Set TOOBA_SECRET_KEY or enable TOOBA_LOCAL=1 for local development.")

ALLOWED_HOSTS = (
    ["localhost", "127.0.0.1", "[::1]", "testserver"]
    if LOCAL
    else os.environ["TOOBA_ALLOWED_HOSTS"].split()
)
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "tooba.panel",
    "tooba.catalog",
    "tooba.shop",
    "tooba.payments",
    "tooba.fulfillment",
    "tooba.cancellations",
    "tooba.guidance",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "tooba.panel.middleware.ClearInvalidSessionMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
TEMPLATES = [{
    "BACKEND": "django.template.backends.django.DjangoTemplates",
    "APP_DIRS": True,
    "OPTIONS": {
        "context_processors": [
            "django.template.context_processors.request",
            "django.contrib.auth.context_processors.auth",
            "django.contrib.messages.context_processors.messages",
        ],
    },
}]
ROOT_URLCONF = "tooba.urls"
WSGI_APPLICATION = "tooba.wsgi.application"
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": Path(os.environ.get("TOOBA_LOCAL_DB", BASE_DIR / "local.sqlite3")),
    } if LOCAL else {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ["TOOBA_DB_NAME"],
        "USER": os.environ["TOOBA_DB_USER"],
        "PASSWORD": os.environ["TOOBA_DB_PASSWORD"],
        "HOST": os.environ.get("TOOBA_DB_HOST", "127.0.0.1"),
        "PORT": os.environ.get("TOOBA_DB_PORT", "5432"),
    }
}
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": f"django.contrib.auth.password_validation.{validator}"}
    for validator in (
        "UserAttributeSimilarityValidator",
        "MinimumLengthValidator",
        "CommonPasswordValidator",
        "NumericPasswordValidator",
    )
]
LANGUAGE_CODE = "fa"
TIME_ZONE = "Asia/Tehran"
USE_TZ = True
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_ROOT = Path(os.environ.get("TOOBA_MEDIA_ROOT", BASE_DIR / "media"))
LOGIN_URL = "login"
LOGIN_REDIRECT_URL = "dashboard"
LOGOUT_REDIRECT_URL = "login"
SESSION_COOKIE_SECURE = not LOCAL
CSRF_COOKIE_SECURE = not LOCAL
SECURE_SSL_REDIRECT = not LOCAL
if not LOCAL and os.environ.get("TOOBA_TRUST_HTTPS_PROXY") == "1":
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_HSTS_SECONDS = 0 if LOCAL else 86400
SECURE_HSTS_INCLUDE_SUBDOMAINS = False
SESSION_COOKIE_AGE = 8 * 60 * 60
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
