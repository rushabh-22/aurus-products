FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN printf '\nprecedence ::ffff:0:0/96  100\n' >> /etc/gai.conf \
    && adduser --disabled-password --gecos '' appuser \
    && chmod +x entrypoint.sh \
    && mkdir -p /app/logs \
    && chmod 777 /app/logs \
    && chown -R appuser:appuser /app

USER appuser

ENV PORT=8000
EXPOSE 8000

ENTRYPOINT ["./entrypoint.sh"]
