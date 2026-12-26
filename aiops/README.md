# AIOps for TrendWear

When something breaks, [Incident Helper](https://github.com/onkarghugare08/incident-helper) reads the container logs, finds the errors that matter, looks up the matching runbook, and drafts an incident report. The AI model runs locally, so no log leaves the computer.

```mermaid
flowchart LR
    D[drill.ps1<br/>stops a service] --> S[TrendWear containers]
    S -->|docker logs, read-only| P[Group and rank errors<br/>plain Python]
    P --> R[Find the runbook<br/>Chroma + nomic-embed-text]
    B[aiops/runbooks] --> R
    R --> L[Draft summary and cause<br/>LangGraph + Ollama qwen2.5:1.5b]
    L --> O[aiops/reports]
    O --> H[A person checks it<br/>and runs the fix]
```

## Who does what

| Part | Done by | Why |
|---|---|---|
| Times, counts, failed requests, fix commands | Code | Must be exact |
| Matching an error to a runbook | Embedding model | Finds the meaning, not just the same words |
| Summary and likely cause | Language model, marked "AI draft" | Saves writing time, but can be wrong |
| Running the fix | A person | The tool can only read logs |

Passwords, tokens and keys are masked before the model sees a log.

## Drill results

Run on 2026-12-26 on an 8 GB laptop. Each drill sent 20 requests while the service was stopped.

| Stopped | What users got | Right runbook first | Named the broken service | What the AI draft got wrong |
|---|---|---|---|---|
| [MongoDB](reports/2026-12-26-1536-trendwear-aiops-backend-1.md) | 20 x HTTP 500 | Yes | Yes | Nothing important |
| [Backend](reports/2026-12-26-1537-trendwear-aiops-frontend-1.md) | 20 x HTTP 502 | Yes | Yes | Guessed a reason for the stop (`.env` or MongoDB) that was not true. It came from the runbook, not the logs |
| [Redis](reports/2026-12-26-1538-trendwear-aiops-backend-1.md) | 20 x HTTP 504 after 60 s | Yes | Yes | Put the cause inside the summary, so "Likely cause" was left as TODO |

The Redis report also lists one harmless startup setting (`bf-error-rate`) as an error, and adds the backend runbook, which was not needed. The reports are kept exactly as they were written.

## Run it

You need PowerShell 7, the TrendWear stack running, [Ollama](https://ollama.com) with `qwen2.5:1.5b` and `nomic-embed-text`, [uv](https://docs.astral.sh/uv/), and the separate [Incident Helper](https://github.com/onkarghugare08/incident-helper) project next to this folder (or set `INCIDENT_HELPER` to its path).

```powershell
.\aiops\incident.ps1 ingest                     # index the runbooks, once and after each edit
.\aiops\drill.ps1 mongo                         # or redis, backend
.\aiops\incident.ps1 analyze backend            # explain one service's errors
.\aiops\incident.ps1 report frontend backend    # report on a real problem, no drill
```

A drill only stops one local container and starts it again. It deletes no data.

## On AWS EKS

```mermaid
flowchart LR
    G[Git] --> C[Argo CD] -->|Helm chart| E[Shop and alert rules on EKS]
    E --> P[Prometheus] --> A[Alertmanager]
    W[incident.ps1 watch<br/>on your computer] -->|asks every 30 s| A
    W -->|read-only| E
    W --> O[aiops/reports] --> H[A person runs the fix]
```

When an alert fires, `watch` reads pod states, events and logs and writes one report per incident. It uses the account `incident-reader`, which can't read Secrets or change anything. The commands are in [infra/README.md](../infra/README.md#automatic-incident-reports).

## Limits

- It explains problems after they happen. It does not predict them or raise alerts; Prometheus does the alerting on Kubernetes.
- It reads Docker and Kubernetes logs, not CloudWatch yet.
- The Kubernetes part has not run on a real cluster yet.
- `watch` works only while this computer is on.
- The model is very small, so always check its draft against the evidence in the report.
