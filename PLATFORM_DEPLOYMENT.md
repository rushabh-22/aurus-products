# Aurus Platform Deployment

This workspace now has five active app folders at the repo root:

- `aurus-admin`
- `dockrunch-concord-fe`
- `dockrunch-provenza-fe`
- `dockrunch-nexus-fe`
- `common-services-be`

The shared backend owns auth, Google login plumbing, RBAC, pricing, client approval, product registry, documents, billing, and platform bootstrap. Product frontends are deployed separately and point to the same backend URL.

## Product Slugs

- Concord frontend uses backend product slug `loan`.
- Nexus frontend uses backend product slug `nexus`.
- Provenza frontend uses backend product slug `provenza`.
- Backend compatibility aliases map `concord -> loan` and `supply -> provenza`.

## Backend Server

Use the root `docker-compose.yml` as the canonical stack. It starts one shared backend, document processing, Aurus Admin, and all three product frontends.

Required production environment values:

```env
DEBUG=False
DJANGO_SECRET_KEY=<strong-secret>
ALLOWED_HOSTS=api.yourdomain.com,localhost,127.0.0.1
CORS_ALLOW_ALL_ORIGINS=False
CORS_ALLOWED_ORIGINS=https://admin.yourdomain.com,https://concord.yourdomain.com,https://nexus.yourdomain.com,https://provenza.yourdomain.com
CSRF_TRUSTED_ORIGINS=https://api.yourdomain.com,https://admin.yourdomain.com,https://concord.yourdomain.com,https://nexus.yourdomain.com,https://provenza.yourdomain.com
CSRF_COOKIE_SECURE=True
SESSION_COOKIE_SECURE=True
USE_X_FORWARDED_PROTO=True
USE_X_FORWARDED_HOST=True
DATABASE_URL=postgresql://<user>:<password>@db:5432/<database>
REDIS_URL=redis://redis:6379/0
CHANNEL_LAYERS_REDIS_URL=redis://redis:6379/2
FASTAPI_SHARED_TOKEN=<shared-doc-service-token>
NEXT_PUBLIC_API_URL=https://api.yourdomain.com
PLATFORM_APP_ORIGIN=https://admin.yourdomain.com
DOKRUNCH_BACKEND_URL=https://api.yourdomain.com
DOCUMENT_STORAGE_PROVIDER=<provider>
AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT=<azure-endpoint>
AZURE_DOCUMENT_INTELLIGENCE_KEY=<azure-key>
STRIPE_SECRET_KEY=<stripe-secret>
STRIPE_PUBLISHABLE_KEY=<stripe-publishable>
GOOGLE_DRIVE_CLIENT_ID=<google-client-id>
GOOGLE_DRIVE_CLIENT_SECRET=<google-client-secret>
```

If you are accessing the backend directly over HTTP by server IP, use `http://YOUR_SERVER_IP:8120` in `CSRF_TRUSTED_ORIGINS` and set `CSRF_COOKIE_SECURE=False` and `SESSION_COOKIE_SECURE=False`. Keep both cookie settings `True` when serving through HTTPS.

Start the whole platform:

```bash
cd "/home/rushabhbelani/Aurus Products"
docker compose up -d --build
```

The backend entrypoint runs schema repair, migrations, `seed_platform_baseline`, and bootstrap superuser creation. That seed now creates `loan`, `nexus`, and `provenza`, plus baseline RBAC menus and pricing entitlements.

Local URLs from the root `.env`:

- Common backend: `http://localhost:8120`
- Document processing: `http://localhost:8121`
- Aurus Admin: `http://localhost:3221`
- Concord FE: `http://localhost:3200`
- Provenza FE: `http://localhost:3220`
- Nexus FE: `http://localhost:3222`

Database and Redis are internal-only in Docker Compose. They are intentionally not published to host ports.

Health checks:

```bash
docker compose ps
docker compose exec -T common-services-be python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health/', timeout=5).read().decode())"
docker compose exec -T document-processing-service python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8001/health', timeout=5).read().decode())"
```

## Frontend Deployments

For local Docker, the root compose builds each frontend independently and points all of them to the same backend. Use the standalone commands below only if you are deploying each image separately outside the root compose.

Concord FE:

```bash
cd "/home/rushabhbelani/Aurus Products/dockrunch-concord-fe"
docker build \
  --build-arg NEXT_PUBLIC_API_URL=https://api.yourdomain.com \
  --build-arg NEXT_PUBLIC_PRODUCT_SLUG=loan \
  --build-arg NEXT_PUBLIC_COMMON_SERVICES_API_URL=https://api.yourdomain.com \
  --build-arg NEXT_PUBLIC_AUTH_API_URL=https://api.yourdomain.com \
  --build-arg NEXT_PUBLIC_PRICING_API_URL=https://api.yourdomain.com \
  -t dockrunch-concord-fe .
docker run -d --name dockrunch-concord-fe -p 3001:8080 dockrunch-concord-fe
```

Provenza FE:

```bash
cd "/home/rushabhbelani/Aurus Products/dockrunch-provenza-fe"
docker build --build-arg VITE_API_URL=https://api.yourdomain.com -t dockrunch-provenza-fe .
docker run -d --name dockrunch-provenza-fe -p 3002:80 dockrunch-provenza-fe
```

Nexus FE:

```bash
cd "/home/rushabhbelani/Aurus Products/dockrunch-nexus-fe"
docker build -t dockrunch-nexus-fe .
docker run -d --name dockrunch-nexus-fe -p 3003:80 dockrunch-nexus-fe
```

Aurus Admin:

```bash
cd "/home/rushabhbelani/Aurus Products/aurus-admin"
docker build \
  --build-arg VITE_COMMON_SERVICES_API=https://api.yourdomain.com \
  --build-arg VITE_API_BASE_URL=https://api.yourdomain.com \
  --build-arg VITE_API_URL=https://api.yourdomain.com \
  --build-arg VITE_DEFAULT_PRODUCT=loan \
  --build-arg VITE_CONCORD_COMMON_SERVICES_API=https://api.yourdomain.com \
  --build-arg VITE_NEXUS_COMMON_SERVICES_API=https://api.yourdomain.com \
  --build-arg VITE_PROVENZA_COMMON_SERVICES_API=https://api.yourdomain.com \
  --build-arg VITE_CONCORD_APP_URL=https://concord.yourdomain.com \
  --build-arg VITE_NEXUS_APP_URL=https://nexus.yourdomain.com \
  --build-arg VITE_PROVENZA_APP_URL=https://provenza.yourdomain.com \
  -t aurus-admin .
docker run -d --name aurus-admin -p 3004:80 aurus-admin
```

## Reverse Proxy

Point domains to the running services:

- `api.yourdomain.com` -> backend host port from `COMMON_SERVICES_HOST_PORT`, local default `8120`
- `admin.yourdomain.com` -> Aurus Admin host port from `AURUS_ADMIN_FRONTEND_HOST_PORT`, local default `3221`
- `concord.yourdomain.com` -> Concord FE host port from `CONCORD_FRONTEND_HOST_PORT`, local default `3200`
- `provenza.yourdomain.com` -> Provenza FE host port from `PROVENZA_FRONTEND_HOST_PORT`, local default `3220`
- `nexus.yourdomain.com` -> Nexus FE host port from `NEXUS_FRONTEND_HOST_PORT`, local default `3222`

Use HTTPS at the proxy layer and pass `Host`, `X-Forwarded-Proto`, and `X-Forwarded-For` headers to Django.

## Post-Deploy Checks

Run these after the first deployment:

```bash
curl -fsS https://api.yourdomain.com/health/
curl -fsS "https://api.yourdomain.com/api/billing/plans/featured/?product_slug=loan"
curl -fsS "https://api.yourdomain.com/api/billing/plans/featured/?product_slug=nexus"
curl -fsS "https://api.yourdomain.com/api/billing/plans/featured/?product_slug=provenza"
```

In Aurus Admin, verify:

- Pricing plan edits can target `loan`, `nexus`, and `provenza`.
- RBAC menus/roles exist for all three products.
- Client approval gates can enable or disable product access per client.
- The product frontend links open the separate hosted domains.
