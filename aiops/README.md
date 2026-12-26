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

## Limits

- It explains problems after they happen. It does not predict them or raise alerts; Prometheus does the alerting on Kubernetes.
- It reads Docker logs only, not Kubernetes or CloudWatch yet.
- The model is very small, so always check its draft against the evidence in the report.
