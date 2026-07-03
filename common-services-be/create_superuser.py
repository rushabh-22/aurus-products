import os

import django


os.environ.setdefault("DJANGO_SETTINGS_MODULE", "dokrunch_platform.settings")
django.setup()

from django.contrib.auth import get_user_model


DEFAULT_SUPERUSER_USERNAME = "admin"
DEFAULT_SUPERUSER_EMAIL = "admin@example.com"
DEFAULT_SUPERUSER_PASSWORD = "admin"
PLATFORM_ADMIN_ROLE_NAME = "dokrunch_admin"


def _get_bootstrap_credentials():
    return {
        "username": os.environ.get("DJANGO_SUPERUSER_USERNAME", DEFAULT_SUPERUSER_USERNAME),
        "email": os.environ.get("DJANGO_SUPERUSER_EMAIL", DEFAULT_SUPERUSER_EMAIL),
        "password": os.environ.get("DJANGO_SUPERUSER_PASSWORD", DEFAULT_SUPERUSER_PASSWORD),
    }


def create_superuser():
    user_model = get_user_model()
    role_model = user_model.roles.field.related_model

    if user_model.objects.filter(is_superuser=True).exists():
        print("Superuser bootstrap skipped: at least one superuser already exists.")
        return

    credentials = _get_bootstrap_credentials()
    username = credentials["username"]
    email = credentials["email"]
    password = credentials["password"]

    try:
        superuser = user_model.objects.filter(username=username).first()
        if superuser is None:
            superuser = user_model.objects.create_superuser(
                username=username,
                email=email,
                password=password,
            )
        else:
            superuser.email = email
            superuser.is_staff = True
            superuser.is_superuser = True
            superuser.is_active = True
            superuser.set_password(password)
            superuser.save()

        platform_admin_role, _ = role_model.objects.get_or_create(
            product=None,
            name=PLATFORM_ADMIN_ROLE_NAME,
            defaults={"code": PLATFORM_ADMIN_ROLE_NAME, "priority": 0, "is_seed": True},
        )
        superuser.roles.add(platform_admin_role)
        print(
            "Superuser bootstrap completed:",
            f"username={username}",
            f"password={password}",
        )
    except Exception as exc:
        raise RuntimeError(f"Could not create bootstrap superuser '{username}': {exc}") from exc


if __name__ == "__main__":
    create_superuser()
