#!/bin/sh

set -eu

RUN_PLATFORM_BOOTSTRAP=${RUN_PLATFORM_BOOTSTRAP:-true}

if [ "$RUN_PLATFORM_BOOTSTRAP" = "true" ] || [ "$RUN_PLATFORM_BOOTSTRAP" = "1" ]; then
  echo "🛠️ Repairing legacy schema drift..."
  python bootstrap_schema.py

  echo "🔁 Running migrations..."
  python manage.py migrate --noinput

  echo "🌱 Seeding platform baseline..."
  python manage.py seed_platform_baseline

  echo "👤 Ensuring bootstrap superuser exists..."
  python create_superuser.py
fi

if [ "$#" -gt 0 ]; then
  echo "Starting custom command: $*"
  exec "$@"
fi

echo "📦 Collecting static files..."
python manage.py collectstatic --noinput

# Use Railway's assigned PORT, fallback to 8000
PORT=${PORT:-8000}

echo "Starting Django on port: $PORT"

USE_ASGI=${USE_ASGI:-true}

if [ "$USE_ASGI" = "true" ] || [ "$USE_ASGI" = "1" ]; then
  echo "Starting ASGI server (daphne)..."
  daphne -b 0.0.0.0 -p "$PORT" dokrunch_platform.asgi:application
else
  echo "Starting WSGI server (gunicorn)..."
  gunicorn dokrunch_platform.wsgi:application --bind 0.0.0.0:$PORT
fi
