import os
from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "dokrunch_platform.settings")

app = Celery("dokrunch_platform")

app.config_from_object("django.conf:settings", namespace="CELERY")

app.autodiscover_tasks()
