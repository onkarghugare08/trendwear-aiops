# TrendWear

An online fashion store with a product catalogue, cart, coupons, Stripe checkout and an admin dashboard. It runs as three tiers with Docker Compose, has a full pipeline to AWS EKS, and uses a local AI model to explain incidents.

| Area | What is here |
|---|---|
| Containers | Three-tier Docker Compose stack: non-root, read-only, isolated data network |
| CI/CD | GitHub Actions: tests, Trivy scans, image builds, Argo CD release |
| Kubernetes | Helm chart with canary releases that roll back by themselves |
| Infrastructure | Terraform for AWS, Ansible for the cluster |
| Monitoring | Prometheus metrics, Grafana dashboard, alert rules |
| **AIOps** | Failure drills, runbook search (RAG) and AI-drafted incident reports: [aiops/](aiops/README.md) |

The shop code started from [GhugareSanika/Trend_Wear](https://github.com/GhugareSanika/Trend_Wear). The DevOps, AIOps, tests and security fixes were added on top.

**Stack:** React 18, Vite 8, Tailwind CSS · Node.js 24, Express 4, Mongoose 9 · MongoDB 8, Redis 8.2 · nginx

## Architecture

```mermaid
flowchart LR
    B[Browser] -->|localhost:8080| N
    subgraph web network
        N[frontend<br/>nginx + React]
    end
    N -->|/api| A[backend<br/>Express API]
    subgraph data network - no internet access
        M[(MongoDB)]
        R[(Redis)]
    end
    A --> M
    A --> R
    A --> S[Stripe / Cloudinary]
```

| Tier | Service | Role | Reachable from |
|---|---|---|---|
| Web | `frontend` | Serves the React app and forwards `/api` to the backend | Your computer, port 8080 |
| Application | `backend` | REST API, login, checkout | `frontend` only |
| Data | `mongo`, `redis` | Products, users and orders; login sessions and cache | `backend` only |

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) with Compose.

1. Create your settings file:

   ```bash
   cp .env.example .env
   ```

2. Fill in the empty values in `.env`. Generate a separate value for each password and secret:

   ```bash
   openssl rand -hex 32
   ```

3. Start everything:

   ```bash
   docker compose up -d --build
   ```

4. Open http://localhost:8080.

The database starts empty. Create an admin (below), then add products from the dashboard.

### Settings

| Variable | Required | Purpose |
|---|---|---|
| `MONGO_ROOT_PASSWORD`, `MONGO_APP_PASSWORD`, `REDIS_PASSWORD` | Yes | Database passwords. Use hex values, because they go into connection URLs. |
| `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET` | Yes | Sign login tokens. Use two different values. |
| `STRIPE_SECRET_KEY` | Yes | Checkout. The placeholder lets the app start, but payments need a real key. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | For product images | Image uploads |
| `CLIENT_URL` | No | Address Stripe sends customers back to. Default `http://localhost:8080`. |
| `WEB_PORT` | No | Port on your computer. Default `8080`; if you change it, change `CLIENT_URL` too. |

The Stripe publishable key is set in `frontend/src/components/OrderSummary.jsx`. It must be from the same Stripe account as `STRIPE_SECRET_KEY`.

MongoDB reads its passwords only the first time it starts. Changing them in `.env` later does not change them in an existing database.

### Create an admin

New accounts are customers. Sign up on the site, then run:

```bash
docker compose exec backend node scripts/make-admin.js you@example.com
```

Reload the page and a **Dashboard** link appears.

## Everyday commands

| Task | Command |
|---|---|
| Check status | `docker compose ps` |
| Follow API logs | `docker compose logs -f backend` |
| Apply code or `.env` changes | `docker compose up -d --build` |
| Stop, keeping data | `docker compose down` |

> **Warning:** `docker compose down -v` also deletes the database.

## Tests

The tests need MongoDB and Redis, and wipe the `trendwear_test` database. Start throwaway copies, then run them:

```bash
docker run -d --rm --name test-mongo -p 127.0.0.1:27017:27017 mongo:8.0
docker run -d --rm --name test-redis -p 127.0.0.1:6379:6379 redis:8.2-alpine
cd backend && npm ci && npm test
docker stop test-mongo test-redis
```

## AIOps: explain incidents with AI

Stop a service on purpose and get an incident report with a timeline, impact, likely cause and fix steps:

```powershell
.\aiops\drill.ps1 mongo
```

See [aiops/README.md](aiops/README.md) for how it works, and [aiops/reports](aiops/reports) for reports from real drills.

## Deploy to AWS

> The AWS setup passes validation, and the release and rollback were tested on a local Kubernetes cluster. The shop has not yet run on AWS itself.


GitHub Actions tests, scans and publishes each merge to `main`, and Argo CD releases it to AWS EKS as a canary that rolls back by itself if it fails. See [infra/README.md](infra/README.md). It costs money while it runs.

## Docker images

```bash
docker pull onkar1817/trendwear-backend:1.3.0
docker pull onkar1817/trendwear-frontend:1.3.0
```

The frontend image expects the API at the hostname `backend` on port 5000.

## Project layout

```
backend/            Express API
  controllers/      Request handling
  middleware/       Login checks and rate limits
  models/           Mongoose schemas
  scripts/          make-admin.js
  test/             API tests
frontend/           React app and nginx.conf
aiops/              Runbooks, failure drills and incident reports
deploy/trendwear/   Helm chart for Kubernetes
infra/              AWS setup (Terraform) and EKS setup (Ansible)
.github/workflows/  Test, scan and release pipeline
database/           Creates the MongoDB app user on first start
compose.yaml        The full stack
.env.example        Settings template
```

## Security

- App containers run as non-root with read-only filesystems, and only nginx has a published port.
- The API connects to MongoDB with its own account, not root.
- Checkout prices always come from the database, never the browser.
- Login is limited to 10 failed attempts per 15 minutes, and signup to 20 per hour, for each IP address.
- Error details go to the server log, not to users.

Scan for known vulnerabilities:

```bash
npm audit --prefix backend --package-lock-only
npm audit --prefix frontend --package-lock-only
docker scout cves local://trendwear-backend:latest
```

## Before going live

- Use HTTPS. Login cookies are marked secure, so over plain HTTP login only works on `localhost`.
- `compose.yaml` publishes on `127.0.0.1` only. Put an HTTPS proxy in front of it.
- Set `TRUST_PROXY_HOPS` for the backend to the number of proxies in front of it, or visitors may share one login limit.
- For an external Redis with TLS, use a `rediss://` URL.
- Make one real test purchase and one image upload with your own keys.
