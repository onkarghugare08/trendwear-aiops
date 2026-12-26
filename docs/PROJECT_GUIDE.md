# TrendWear: complete project guide

How the project works from start to finish, and why it is built this way. For a short overview, see the [README](../README.md).

**In one sentence:** an online clothing shop that is tested, scanned, deployed to AWS from Git, monitored, and able to write its own incident reports when something breaks.

**Contents**

1. [The problem and the solution](#1-the-problem-and-the-solution)
2. [Who made what](#2-who-made-what)
3. [How the shop works](#3-how-the-shop-works)
4. [Containers](#4-containers)
5. [The CI/CD pipeline](#5-the-cicd-pipeline)
6. [AWS infrastructure](#6-aws-infrastructure)
7. [Setting up the cluster](#7-setting-up-the-cluster)
8. [GitOps with Helm and Argo CD](#8-gitops-with-helm-and-argo-cd)
9. [Canary releases and rollback](#9-canary-releases-and-rollback)
10. [Monitoring and alerts](#10-monitoring-and-alerts)
11. [AIOps: from alert to incident report](#11-aiops-from-alert-to-incident-report)
12. [Test results on AWS](#12-test-results-on-aws)
13. [Problems found and how they were solved](#13-problems-found-and-how-they-were-solved)
14. [Security](#14-security)
15. [All commands, step by step](#15-all-commands-step-by-step)
16. [Cost and limits](#16-cost-and-limits)

## The whole system

```mermaid
flowchart TB
    DEV[Developer] -->|push| GIT[(GitHub)]
    GIT --> CI[GitHub Actions<br/>test, scan, build]
    CI -->|images| ECR[(Amazon ECR)]
    CI -->|new image tag| GIT
    subgraph AWS EKS
        ARGO[Argo CD] --> SHOP[Shop<br/>frontend, backend, MongoDB, Redis]
        SHOP -->|metrics| PROM[Prometheus]
        PROM --> AM[Alertmanager]
        PROM --> GRAF[Grafana]
    end
    GIT -->|Helm chart| ARGO
    ECR --> SHOP
    USER[Visitor] -->|HTTPS| CF[CloudFront] --> ALB[Load balancer] --> SHOP
    AM -->|alerts| IH[Incident Helper<br/>on a laptop]
    SHOP -->|logs, events, read-only| IH
    IH --> REP[Incident report] --> ENG[Engineer runs the fix]
```

## 1. The problem and the solution

| Problem | Solution here |
|---|---|
| The shop ran on one computer only | Containers that run the same everywhere |
| Nobody knew if a change broke something | Automatic tests on every change |
| Security problems were found late or never | Every build is scanned, and serious findings stop it |
| Servers were set up by hand | Terraform and Ansible create everything from code |
| Deploying was manual and risky | Argo CD deploys from Git, first to 10% of visitors |
| An outage meant searching through logs | A report with a timeline, evidence and fix steps is written automatically |

## 2. Who made what

- **The shop** (website and API) started from [GhugareSanika/Trend_Wear](https://github.com/GhugareSanika/Trend_Wear).
- **Added in this project:** tests, security fixes, containers, pipeline, AWS infrastructure, GitOps, monitoring and AIOps.
- **[Incident Helper](https://github.com/onkarghugare08/incident-helper)** is a separate project that this one uses.

## 3. How the shop works

| Part | Technology | Job |
|---|---|---|
| Frontend | React, served by nginx | The pages a visitor sees |
| Backend | Node.js and Express | Login, products, cart, coupons, checkout |
| MongoDB | Database | Users, products, orders, coupons |
| Redis | In-memory store | Login sessions and the featured products cache |
| Stripe, Cloudinary | Outside services | Payments, product images |

**Login**

1. The API checks the password and creates two tokens: an access token for 15 minutes and a refresh token for 7 days.
2. Both are stored in cookies that page scripts can't read. The refresh token is also kept in Redis.
3. When the access token expires, the refresh token gets a new one, but only if it matches the copy in Redis. Logging out deletes that copy.

**Checkout**

1. The browser sends only product IDs, quantities and the coupon code.
2. The API reads the real prices from MongoDB, so a visitor can't change a price.
3. Stripe takes the payment.
4. The API asks Stripe whether the session was paid before it saves the order. Refreshing the page doesn't create a second order.

**Featured products** are read from Redis first, and from MongoDB only when Redis doesn't have them.

## 4. Containers

`docker compose up -d --build` starts four containers in the right order: MongoDB and Redis, then the backend, then the frontend. Each one waits until the previous ones are healthy.

| Choice | Reason |
|---|---|
| Two-stage builds | Build tools stay out of the final image |
| Non-root users, read-only files for the app containers | An attacker who gets in can do less |
| Two networks | MongoDB and Redis have no internet access, and only the backend can reach them |
| Only nginx has an open port | One entry point |

## 5. The CI/CD pipeline

The order is set in [pipeline.yml](../.github/workflows/pipeline.yml). Each step has its own file.

```mermaid
flowchart LR
    A[test.yml] --> B[security-scan.yml]
    A -.optional.-> S[sonarqube.yml]
    B --> C[docker-build.yml]
    S -.-> C
    C -->|main only| D[deploy.yml]
```

| Step | Details |
|---|---|
| **Test** | 14 API tests run against real MongoDB and Redis. They cover login, admin rights, cart, checkout prices, coupons and login limits. The website is built too |
| **Security scan** | Trivy checks packages, secrets and configuration. HIGH and CRITICAL problems that have a fix stop the pipeline |
| **Build** | Both images are built and scanned again as finished images |
| **Publish** | On `main`, images are pushed to ECR with the commit ID as their tag. A tag can't be overwritten |
| **Deploy** | The new tag is written to `values-eks.yaml` and committed. Argo CD does the rest |

- **No stored AWS keys:** GitHub gets a short-lived AWS login (OIDC). It works only for the `main` branch of this repository and can only push images.
- **Pull requests** run the tests, scans and builds, but publish nothing.
- **SonarQube and OWASP Dependency-Check** are prepared but switched off, because they need their own accounts or keys.

## 6. AWS infrastructure

Terraform creates it in two parts, because the second one needs the load balancer that Kubernetes makes in between.

| Part | Creates |
|---|---|
| [infra/cluster](../infra/cluster) (69 resources) | Network with public and private subnets in two zones, EKS cluster, two `m7i-flex.large` servers, image registries, access roles |
| [infra/edge](../infra/edge) (5 resources) | CloudFront for HTTPS, three CloudWatch alarms and their notification topic |

**The path of a request**

1. The visitor opens the HTTPS address, which belongs to CloudFront.
2. CloudFront sends the request to the load balancer. The load balancer accepts traffic from CloudFront only.
3. `/api` goes to the backend, and everything else goes to the frontend.
4. The backend uses MongoDB and Redis inside the cluster.

The servers are in private subnets, so they can't be reached directly from the internet.

## 7. Setting up the cluster

[install.yml](../infra/ansible/install.yml) prepares a new cluster with one command, and is safe to run again:

1. Connect, using a separate kubeconfig so that other clusters are never touched.
2. Install the load balancer controller.
3. Install Argo Rollouts, Argo CD, Prometheus and Grafana, each in a fixed version.
4. Copy the passwords and keys from the local `.env` file into a Kubernetes Secret. They are never in Git.
5. Tell Argo CD which repository to follow.
6. Wait until the shop is healthy.

## 8. GitOps with Helm and Argo CD

**GitOps means that Git describes how the system should look, and a tool makes it so.** Nobody deploys by hand.

- **Helm** holds the description: one chart in [deploy/trendwear](../deploy/trendwear) with the shop, scaling, network entry, alerts, dashboard and access rules.
- **Argo CD** compares the chart on `main` with the cluster, again and again, and corrects every difference.

```mermaid
sequenceDiagram
    participant P as Pipeline
    participant G as Git (main)
    participant A as Argo CD
    participant K as Cluster
    P->>G: commit the new image tag
    A->>G: check for changes
    A->>A: OutOfSync: Git and cluster differ
    A->>K: apply the Helm chart
    K-->>A: Synced and Healthy
```

| Setting | Effect |
|---|---|
| Automatic sync | A commit is deployed without a click |
| Prune | What is removed from Git is removed from the cluster |
| Self-heal | Manual changes are undone |

**Why not deploy straight from the pipeline?** The pipeline needs no access to the cluster this way, Git keeps the full history of releases, and a release can be undone with `git revert`.

## 9. Canary releases and rollback

A new backend version doesn't reach everyone at once:

1. 10% of traffic goes to the new version.
2. A smoke test calls the new version. After 2 minutes, its error rate is checked in Prometheus.
3. 50% of traffic goes to it, followed by the same wait and error check.
4. Everyone gets the new version.

If a check fails, for example because more than 5% of requests fail, all traffic goes back to the old version automatically. The frontend uses a normal rolling update.

Canary release and rollback were tested on a local Kubernetes cluster. The AWS run had only one version, so a canary has not run there yet.

## 10. Monitoring and alerts

The API publishes its own metrics: number of requests, status codes and response times. Prometheus collects them every 15 seconds.

| Alert | Fires when | Report? |
|---|---|---|
| `BackendHighErrorRate` | More than 5% of requests fail for 5 minutes | Yes |
| `BackendDown` | No backend answers Prometheus for 2 minutes | Yes |
| `BackendNotReady` | No backend is ready to take requests for 2 minutes | Yes |
| `BackendSlow` | The slowest 5% of requests take over 1 second for 10 minutes | No |

CloudWatch watches from outside the cluster too: app errors, load balancer errors and slow responses.

![Grafana dashboard during the drills](screenshots/grafana-outage.png)

The drills in Grafana. MongoDB's memory line stops while it is down, yet the 5xx error rate stays at 0%, although visitors got HTTP 503. An alert on the error rate alone would have missed every outage. Requests came only from the test, so the graph is also at zero between drills.

## 11. AIOps: from alert to incident report

Prometheus says **that** something is wrong. Incident Helper finds out **what** broke and **how to fix it**.

1. **Ask.** `incident.ps1 watch` asks Alertmanager for alerts every 30 seconds, through the Kubernetes API. The cluster never needs to reach the laptop, so nothing is opened to the internet.
2. **Collect.** When an alert fires, it reads pod states, events and logs, starting 10 minutes before the alert.
3. **Clean.** Known kinds of passwords, tokens and keys are masked.
4. **Order.** Code groups equal errors, counts them, and puts first the service that failed first.
5. **Find the runbook.** The errors are compared by meaning with the [runbooks](../aiops/runbooks-k8s), using embeddings stored in Chroma. This is called RAG: searching your own documents before the AI writes.
6. **Draft.** A small local model (`qwen2.5:1.5b`, run by Ollama) writes the summary and likely cause, marked "AI draft".
7. **Save.** The report goes to [aiops/reports](../aiops/reports), once per incident.
8. **Act.** A person checks it and runs the fix.

| Design choice | Reason |
|---|---|
| Code does the facts, AI does the text | A small model makes up numbers and commands |
| Fix steps are copied word for word from the runbook | A wrong command can make an outage worse |
| Read-only account, without access to Secrets | The tool can't cause damage |
| Local model | Logs are not sent to an AI service |
| A person runs the fix | The AI draft was wrong in several tests |

## 12. Test results on AWS

Run on 2026-12-26. Each service was stopped on purpose while requests were sent to the public address.

| Stopped | Alert (time after the stop) | Report ready after the alert | Service named first | Right runbook first | AI draft |
|---|---|---|---|---|---|
| [MongoDB](../aiops/reports/2026-12-26-1726-backend.md) | `BackendNotReady`, 2 min 46 s | 83 s | No: backend | No: second | Wrong cause |
| [MongoDB, after a fix](../aiops/reports/2026-12-26-1743-mongo.md) | `BackendNotReady`, 2 min 46 s | 93 s | Yes | Yes | Wrong cause |
| [Redis](../aiops/reports/2026-12-26-1757-redis.md) | `BackendNotReady`, 3 min 3 s | 64 s | Yes | Yes | Wrong cause |
| [Backend](../aiops/reports/2026-12-26-1811-backend.md) | `BackendDown`, 2 min 53 s | 78 s | Yes | Yes | Partly right: it was scaled to zero, but did not crash |

Visitors got HTTP 503 during each outage. Each drill gave exactly one report, about 4 minutes after the stop. The first MongoDB report blamed the wrong service, so the ordering was fixed and the drill repeated.

![Pod list in Grafana without the MongoDB pod](screenshots/grafana-mongo-missing.png)

Grafana during the second MongoDB drill: `mongo-0` is missing from the list of pods.

Also checked:

- The public site passed the smoke test, and `/metrics` is not public.
- The reader account can read pods, logs, events and alerts. It can't read Secrets, open a shell, delete pods or change MongoDB and Redis.
- After the MongoDB and Redis drills, Argo CD brought the service back by itself when automatic sync was turned on again.

## 13. Problems found and how they were solved

| Problem | Cause | Solution |
|---|---|---|
| **The existing alerts missed a full outage** | Without MongoDB or Redis, the backend is "not ready", so Kubernetes sends it no requests. No requests means no counted errors | New alert `BackendNotReady` |
| Alerts could not be read from the laptop | The firewall between the EKS control plane and the servers blocked port 9093 | One Terraform rule, for the control plane only |
| The first report blamed the wrong service | A harmless autoscaler warning came before the outage | Such warnings no longer count as a cause. A test covers it |
| Argo CD would end a drill within seconds | Self-heal restarts what was stopped | The drill pauses automatic sync, then turns it on again |
| AWS refused the servers in an earlier attempt | The Free plan allows only certain sizes | `m7i-flex.large` |
| Terraform wanted to delete a working CloudFront address | The laptop lost its connection while waiting, so Terraform marked it as broken | Checked it in AWS, then removed the mark with `terraform untaint` |
| The AI draft names a wrong cause | The model copies a cause from a second, less relevant runbook | Not solved. The draft is marked, and the evidence stands next to it |

## 14. Security

| Area | Protection |
|---|---|
| Passwords and keys | Only in `.env` and Kubernetes Secrets, never in Git. Every pipeline run scans for leaks |
| Login | Limited attempts, short-lived tokens, cookies that scripts can't read |
| Payments | Prices from the database, and payment confirmed with Stripe |
| Containers | Non-root, no extra rights, scanned |
| AWS | Private servers, no stored keys in GitHub, load balancer reachable through CloudFront only |
| Admin tools | Argo CD and Grafana are not on the internet; they open through a private tunnel |

Risks that were accepted to keep the cost low are listed with reasons in [.trivyignore](../.trivyignore).

## 15. All commands, step by step

### A. Run the shop on your computer

```bash
git clone https://github.com/onkarghugare08/trendwear-aiops.git
cd trendwear-aiops
cp .env.example .env                  # then fill in the empty values
openssl rand -hex 32                  # run once for each password and secret
docker compose up -d --build          # start all four containers
docker compose ps                     # all should be "healthy"
```

Open http://localhost:8080 and sign up. Then make yourself an admin:

```bash
docker compose exec backend node scripts/make-admin.js you@example.com
```

| Task | Command |
|---|---|
| Follow the API log | `docker compose logs -f backend` |
| Stop, and keep the data | `docker compose down` |

### B. Run the tests

They wipe the `trendwear_test` database, so use throwaway copies of MongoDB and Redis:

```bash
docker run -d --rm --name test-mongo -p 127.0.0.1:27017:27017 mongo:8.0
docker run -d --rm --name test-redis -p 127.0.0.1:6379:6379 redis:8.2-alpine
cd backend
npm ci
npm test
docker stop test-mongo test-redis
```

### C. Try AIOps on your computer (PowerShell)

Put [Incident Helper](https://github.com/onkarghugare08/incident-helper) in a folder of your choice, and start the shop first (A).

```powershell
ollama pull qwen2.5:1.5b
ollama pull nomic-embed-text
git clone https://github.com/onkarghugare08/incident-helper.git ..\incident-helper
$env:INCIDENT_HELPER = (Resolve-Path ..\incident-helper).Path

.\aiops\incident.ps1 ingest           # index the runbooks, once
.\aiops\drill.ps1 mongo               # stop MongoDB, start it again, write the report
```

The report is in `aiops/reports`.

### D. Deploy to AWS

This costs money from the first `apply` until section G is finished. Install the tools first: [infra/README.md, one-time setup](../infra/README.md#one-time-setup). To use your own copy of the repository, also change its name in `infra/ansible/vars.yml`, `github_oidc_subject` in `infra/cluster/variables.tf`, and the `--repo` options below.

**1. Create the network, cluster and image registry** (PowerShell, about 15 minutes)

```powershell
terraform "-chdir=infra/cluster" init
terraform "-chdir=infra/cluster" plan      # look before you create
terraform "-chdir=infra/cluster" apply
```

**2. Let GitHub publish images, and run the pipeline** (PowerShell)

```powershell
gh variable set AWS_ROLE_ARN --repo onkarghugare08/trendwear-aiops --body (terraform "-chdir=infra/cluster" output -raw github_role_arn)
gh workflow run pipeline.yml --repo onkarghugare08/trendwear-aiops --ref main
gh run watch --repo onkarghugare08/trendwear-aiops
```

**3. Install Argo CD and monitoring, and deploy the shop** (Ubuntu)

```bash
source ~/trendwear-ansible/bin/activate
ansible-playbook infra/ansible/install.yml
```

**4. Create the HTTPS address and alarms** (PowerShell, about 5 minutes)

```powershell
terraform "-chdir=infra/edge" init
terraform "-chdir=infra/edge" apply
```

**5. Give the shop its address, and test it** (Ubuntu; use the `url` from step 4)

```bash
ansible-playbook infra/ansible/install.yml --tags settings
./infra/smoke-test.sh https://xxxx.cloudfront.net
```

### E. Look inside (PowerShell)

```powershell
$env:KUBECONFIG = "$PWD\infra\.kubeconfig"
kubectl get nodes                                  # the servers
kubectl -n trendwear get pods                      # the shop
kubectl -n argocd get applications.argoproj.io     # Synced and Healthy?
kubectl -n trendwear get rollout backend           # progress of a release
```

Each tunnel needs its own terminal:

```powershell
kubectl -n argocd port-forward svc/argocd-server 8081:80                            # http://localhost:8081
kubectl -n monitoring port-forward svc/kube-prometheus-stack-grafana 3000:80        # http://localhost:3000
```

The user name is `admin` for both. This copies a password to the clipboard without showing it:

```powershell
function Copy-Password($ns, $name) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((kubectl -n $ns get secret $name -o jsonpath='{.data.password}'))) | Set-Clipboard }
Copy-Password argocd argocd-initial-admin-secret
Copy-Password monitoring grafana-admin
```

### F. Automatic incident reports, releases and rollback

**Reports** (PowerShell, two terminals). The shop is down for about 6 minutes during a drill.

```powershell
.\aiops\incident.ps1 ingest -Kubernetes     # once
.\aiops\incident.ps1 watch                  # terminal 1: keep it running
.\aiops\drill-k8s.ps1 mongo                 # terminal 2: or redis, backend
```

**Check that the reader account is harmless:**

```powershell
kubectl auth can-i get pods -n trendwear --as=system:serviceaccount:trendwear:incident-reader        # yes
kubectl auth can-i get secrets -n trendwear --as=system:serviceaccount:trendwear:incident-reader     # no
```

**Release a new version:** push to `main`. The pipeline and Argo CD do the rest.

```bash
git add .
git commit -m "Describe the change"
git push
```

**Undo a release:** revert the commit that caused the problem. The pipeline builds the earlier code again, and Argo CD deploys it.

```bash
git pull
git log --oneline
git revert <commit id>
git push
```

### G. Delete everything on AWS

**This also deletes all shop data.** Keep the order, or the load balancer and disks stay behind and keep costing money.

```powershell
# 1. PowerShell
gh variable delete AWS_ROLE_ARN --repo onkarghugare08/trendwear-aiops
terraform "-chdir=infra/edge" destroy
```

```bash
# 2. Ubuntu
ansible-playbook infra/ansible/uninstall.yml
```

```powershell
# 3. PowerShell
terraform "-chdir=infra/cluster" destroy
```

### The order on AWS

```mermaid
flowchart LR
    A[Terraform<br/>cluster] --> B[GitHub Actions<br/>first images] --> C[Ansible<br/>tools and Argo CD] --> D[Terraform<br/>HTTPS and alarms] --> E[Smoke test] --> F[Watcher<br/>and drills] --> G[Delete<br/>everything]
```

## 16. Cost and limits

AWS costs roughly **$0.40 per hour ($9-10 per day)** while it runs, so it is not kept online.

This is a learning setup. Real production would also need:

- a managed database with backups, because MongoDB and Redis are single copies here
- network gateways in every zone, not just one
- secrets in AWS Secrets Manager, and Terraform state in S3
- an own domain
- the alert watcher on a server, because it works only while the laptop is on
- a larger AI model

**Next ideas:** send reports to Slack, read CloudWatch logs, and stop unrelated runbooks from reaching the AI model.
