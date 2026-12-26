# TrendWear: DevOps and AIOps

An online clothing shop, taken from "runs on a laptop" to a tested, scanned and monitored system on AWS. Git controls every release. When the shop breaks, an AI-assisted tool writes the incident report by itself, and a person decides on the fix.

![TrendWear home page](docs/screenshots/shop-live.png)

> **Want every detail?** Read the [complete project guide](docs/PROJECT_GUIDE.md): how each part works, why it was built that way, test results, and problems solved.

**Contents:** [About](#about-the-project) · [Tools](#tools) · [Architecture](#architecture) · [Requirements](#requirements) · [Setup](#set-up-on-your-computer) · [Workflow](#workflow-from-code-to-production) · [Argo CD](#how-argo-cd-works-here) · [AIOps](#the-role-of-aiops) · [AWS](#deploy-to-aws)

## About the project

**How it started.** The shop is a MERN app (MongoDB, Express, React, Node.js) from [GhugareSanika/Trend_Wear](https://github.com/GhugareSanika/Trend_Wear). It has a product catalogue, cart, coupons, Stripe checkout and an admin dashboard, and it ran on one computer.

**What was added**, step by step:

1. **Tests and security fixes** for the API.
2. **Containers:** the whole shop starts with one Docker Compose command.
3. **CI/CD:** GitHub Actions tests, scans and builds every change.
4. **AWS:** Terraform creates the servers and network, and Ansible sets up the cluster.
5. **GitOps:** Argo CD deploys the Helm chart from this repository.
6. **Monitoring:** Prometheus, Grafana and alerts.
7. **AIOps:** alerts turn into incident reports automatically.

**Problem it solves.** During an outage, people lose time searching logs in several places. Here, the engineer gets a timeline, the evidence and the right fix steps a few minutes after the shop breaks.

## Tools

| Area | Tools | Used for |
|---|---|---|
| Shop | React 18, Vite 8, Tailwind CSS, Node.js 24, Express 4 | Website and API |
| Data | MongoDB 8, Redis 8.2 | Products, users and orders; login sessions and cache |
| Containers | Docker, Docker Compose, nginx | Running the shop the same way everywhere |
| CI/CD | GitHub Actions, Trivy; SonarQube and OWASP Dependency-Check are optional | Tests, security scans, image builds |
| Images | Amazon ECR, Docker Hub | Storing the built images |
| Infrastructure | Terraform, Ansible | Creating AWS services and setting up the cluster |
| Cloud | AWS EKS, load balancer (ALB), CloudFront, CloudWatch | Running the shop, HTTPS, alarms |
| GitOps | Helm, Argo CD, Argo Rollouts | Deploying from Git, canary releases, rollback |
| Monitoring | Prometheus, Alertmanager, Grafana | Metrics, alerts, dashboards |
| AIOps | [Incident Helper](https://github.com/onkarghugare08/incident-helper), LangGraph, Ollama, Chroma | Finding the runbook and drafting the report |

## Architecture

On your computer, Docker Compose runs four containers:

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

On AWS, the same containers run on Kubernetes (EKS):

```mermaid
flowchart LR
    V[Visitor] -->|HTTPS| C[CloudFront] --> L[Load balancer]
    subgraph EKS
        L -->|/| F[frontend]
        L -->|/api| A[backend]
        A --> M[(MongoDB)]
        A --> R[(Redis)]
        P[Prometheus and Grafana] -.->|metrics| A
    end
```

## Requirements

| To do this | You need |
|---|---|
| Run the shop | [Docker](https://docs.docker.com/get-docker/) with Compose |
| Use real payments and product images | Stripe and Cloudinary keys |
| Run the API tests | Node.js 24 |
| Use AIOps | PowerShell 7, [Ollama](https://ollama.com), [uv](https://docs.astral.sh/uv/) and [Incident Helper](https://github.com/onkarghugare08/incident-helper) |
| Deploy to AWS | An AWS account, AWS CLI, Terraform, kubectl, GitHub CLI, and Ansible with Helm on Linux or WSL |

This was built on Windows 11 with 8 GB of RAM. The shop and AIOps fit on that; the full Kubernetes setup runs on AWS.

## Set up on your computer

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

## Workflow: from code to production

```mermaid
flowchart LR
    D[Push to main] --> T[Test] --> S[Security scan] --> B[Build and scan images]
    B --> E[Push to ECR] --> G[Update image tag in Git]
    G --> A[Argo CD] --> K[Canary release on EKS]
    K -->|healthy| OK[All traffic on the new version]
    K -->|errors| RB[Back to the old version]
```

| Step | What happens |
|---|---|
| 1. Test | API tests run against real MongoDB and Redis, and the website is built |
| 2. Scan | Trivy looks for vulnerable packages, leaked secrets and unsafe settings |
| 3. Build | Both images are built and scanned. A serious finding stops the pipeline |
| 4. Publish | On `main` only, the images go to ECR. GitHub signs in with a short-lived token, so no AWS keys are stored |
| 5. Release | The pipeline writes the new image tag to `deploy/trendwear/values-eks.yaml` and commits it |
| 6. Deploy | Argo CD sees the commit and updates the cluster |

A pull request runs steps 1 to 3 only, and publishes nothing.

![GitHub Actions pipeline with all enabled jobs passed](docs/screenshots/pipeline.png)

## How Argo CD works here

Argo CD runs inside the cluster and keeps it the same as this repository. This is called GitOps: **to change the shop, you change Git, not the servers.**

1. **It watches** the Helm chart in `deploy/trendwear` on the `main` branch.
2. **It compares** the chart with what is running. *Synced* means they match; *OutOfSync* means they don't.
3. **It applies** the difference by itself, and removes what was deleted from Git.
4. **It repairs** manual changes. For example, if someone stops MongoDB by hand, Argo CD starts it again.
5. **Argo Rollouts releases** a new backend in steps: 10% of visitors, then 50%, then everyone. If the smoke test or the error rate is bad, all traffic returns to the old version.

To undo a release, revert its commit on `main`.

| Tool | Its job |
|---|---|
| Helm | Describes everything the shop needs in one chart |
| Argo CD | Makes the cluster match the chart in Git |
| Argo Rollouts | Moves traffic to a new version step by step |
| Ansible | Installs these tools once, and points Argo CD at this repository |

![Argo CD showing TrendWear as Synced and Healthy](docs/screenshots/argocd-healthy.png)

## The role of AIOps

Monitoring says **that** something is broken. AIOps helps explain **what** broke and **how to fix it**.

```mermaid
flowchart LR
    X[Something breaks] --> P[Prometheus alert]
    P --> W[Incident Helper<br/>reads pods, events and logs]
    W --> C[Code finds and<br/>orders the errors]
    C --> R[Search finds<br/>the runbook]
    R --> M[Local AI model<br/>drafts the summary]
    M --> O[Incident report]
    O --> H[A person checks it<br/>and runs the fix]
```

| Part | Done by |
|---|---|
| Times, counts, order of events, fix commands | Code, because they must be exact |
| Finding the matching runbook | Embedding model and Chroma |
| Summary and likely cause | Local AI model, always marked "AI draft" |
| The fix | A person |

- **Private:** the AI model runs on your computer, so logs are not sent to an AI service. Known kinds of passwords and keys are masked first.
- **Read-only:** on Kubernetes it uses an account that can't read Secrets or change anything.
- **One report per incident**, even when an alert repeats.

### Results on AWS

Each service was stopped on purpose on 2026-12-26, and nobody ran a command to get the report.

| Stopped | Alert (time after the stop) | Report ready after the alert | Service named first | Right runbook first | AI draft |
|---|---|---|---|---|---|
| [MongoDB](aiops/reports/2026-12-26-1726-backend.md) | `BackendNotReady`, 2 min 46 s | 83 s | No: backend | No: second | Wrong cause |
| [MongoDB, after a fix](aiops/reports/2026-12-26-1743-mongo.md) | `BackendNotReady`, 2 min 46 s | 93 s | Yes | Yes | Wrong cause |
| [Redis](aiops/reports/2026-12-26-1757-redis.md) | `BackendNotReady`, 3 min 3 s | 64 s | Yes | Yes | Wrong cause |
| [Backend](aiops/reports/2026-12-26-1811-backend.md) | `BackendDown`, 2 min 53 s | 78 s | Yes | Yes | Partly right: it was scaled to zero, but did not crash |

Visitors got HTTP 503 during each outage. Each drill gave exactly one report, about 4 minutes after the stop. The first MongoDB report blamed the wrong service, so the ordering was fixed and the drill repeated.

![Grafana dashboard during the drills](docs/screenshots/grafana-outage.png)

The drills in Grafana. MongoDB's memory line stops while it is down, yet the 5xx error rate stays at 0%, although visitors got HTTP 503. An alert on the error rate alone would have missed every outage. Requests came only from the test, so the graph is also at zero between drills.

**What we learned:** the facts and runbooks were reliable, but the small AI model often was not. That is why its text is marked as a draft and a person runs the fix. Details are in [aiops/README.md](aiops/README.md), and all reports are in [aiops/reports](aiops/reports).

Try it on your computer:

```powershell
.\aiops\incident.ps1 ingest    # once: index the runbooks
.\aiops\drill.ps1 mongo        # stop MongoDB, then get the report
```

## Deploy to AWS

The full steps are in [infra/README.md](infra/README.md). In short:

1. **Terraform** creates the network, EKS cluster and image registry.
2. **GitHub Actions** publishes the first images.
3. **Ansible** installs Argo CD, Argo Rollouts and Prometheus. Argo CD then deploys the shop.
4. **Terraform** creates the HTTPS address and alarms.
5. A **smoke test** checks the public site.

> **Cost:** roughly $0.40 per hour ($9-10 per day) while it runs. Follow [Stop](infra/README.md#stop) when you finish.

The shop ran this way on 2026-12-26 and passed the smoke test. It is not kept online, so there is no permanent link.

![Shopping bag with two products](docs/screenshots/shop-cart.png)

## Docker images

```bash
docker pull onkar1817/trendwear-backend:1.4.0
docker pull onkar1817/trendwear-frontend:1.4.0
```

The frontend image expects the API at the hostname `backend` on port 5000.

## Tests

The tests need MongoDB and Redis, and wipe the `trendwear_test` database. Start throwaway copies, then run them:

```bash
docker run -d --rm --name test-mongo -p 127.0.0.1:27017:27017 mongo:8.0
docker run -d --rm --name test-redis -p 127.0.0.1:6379:6379 redis:8.2-alpine
cd backend && npm ci && npm test
docker stop test-mongo test-redis
```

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
docs/screenshots/   Pictures used in this file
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
