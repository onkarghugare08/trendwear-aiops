# TrendWear: DevOps + AIOps

A MERN clothing store taken from "runs on a laptop" to a tested, scanned, deployable system with
AI-assisted incident analysis. The original shop code is by GhugareSanika (Trend_Wear).

## Working rules

- **No code is written without a plan** that the user approves. Plans and decisions go in this file.
- Build only the current phase.
- Record real results, including what failed.
- Never commit secrets. `.env` stays git-ignored.
- Platform: Windows 11, PowerShell 7. The laptop has 8 GB RAM: few, small containers.

## Decisions

| # | Decision | Why |
|---|----------|-----|
| D1 | Restore the earlier DevOps work instead of rebuilding it (approved 2026-12-26) | The GitHub repo was deleted; a clean copy and the session records were still on the laptop |
| D2 | New repo `trendwear-aiops`, not `Trend_Wear` | The deleted repo can only be restored while its name is free |
| D3 | Compose project is called `trendwear-aiops` | The old `trendwear` containers and volumes hold existing data |
| D4 | Incident Helper stays a separate project; `aiops/incident.ps1` points it here | It already works for more than one app |
| D5 | Own runbook collection (`trendwear`) in Chroma | Runbooks of other projects can't be matched by mistake |
| D6 | AIOps only reads logs; a person runs the fix | A 1.5B model is not reliable enough to act on a system |

## Status

| Part | State |
|---|---|
| Docker stack, CI workflows, Helm, Terraform, Ansible | Restored 2026-12-26 |
| AIOps: runbooks, drills, reports | Added 2026-12-26 |
| AWS | First full run on 2026-12-26, with `m7i-flex.large` servers. Deleted on 2026-12-27 |

## Next

- Send the AI model only the runbook of the service that failed first.
- CloudWatch as a log source for Incident Helper.

## Alert to incident report on AWS (STATUS: RUN ON AWS 2026-12-26)

The user asked for AWS, GitOps, Helm and Argo CD instead of a local cluster (2026-12-26).

```
Git -> Argo CD -> Helm chart (app, alert rules, read-only role) on EKS
Prometheus -> Alertmanager <- asked every 30 s by Incident Helper on the laptop (kubectl, read-only)
  -> pod state, events, logs -> runbook -> AI draft -> aiops/reports -> a person runs the fix
```

| # | Decision | Why |
|---|----------|-----|
| D7 | Incident Helper asks Alertmanager; there is no webhook | EKS can't reach the laptop, and nothing has to be opened to the internet |
| D8 | It reads as `incident-reader`: pods, logs, events and alerts only | The cluster itself enforces D6 |
| D9 | The cluster is named explicitly, from `infra/.kubeconfig` | kubectl's current context was another EKS cluster |
| D10 | One report per incident, until no alert is active. Saved in `aiops/reports/.watch.json` | No duplicates after repeats or a restart |
| D11 | New alert `BackendNotReady` | Without MongoDB or Redis, `/readyz` fails and the pods get no requests, so the old rules stay quiet (confirmed on EKS) |
| D12 | Separate runbooks and collection for Kubernetes | The others contain `docker compose` commands |
| D13 | The MongoDB and Redis drills turn Argo CD's automatic sync off, then on again | Self-heal would end the outage before the alert fires |
| D14 | 2 x `m7i-flex.large`, On-Demand | The only 8 GB type the Free plan allows |

Checked 2026-12-26: Incident Helper tests (126 passed, 5 skipped), Helm lint and render, `terraform validate`
and `plan` (68 to add), script syntax, and the right runbook first for 6 of 6 sample errors.
Not tested locally: a real cluster, because the laptop had only 1 GB of RAM free.

First AWS run, 2026-12-26:

- [x] Argo CD reports the app as Synced and Healthy; the smoke test passed
- [x] `kubectl auth can-i` as `incident-reader`: no for Secrets, exec, delete and patch
- [x] MongoDB (twice), Redis and backend drills: one report each. `BackendNotReady` fired for MongoDB and Redis, `BackendDown` for the backend. `BackendHighErrorRate` never fired, which confirms D11
- [x] Results in `aiops/README.md`, including what the AI got wrong
- [x] Everything deleted afterwards, and AWS checked for leftovers (2026-12-27)
- [ ] A canary release on AWS: not done. The second release was still waiting when the cluster was deleted

Found on the way: the EKS firewall blocked port 9093 (fixed in `infra/cluster/main.tf`); autoscaler warnings gave
the first report the wrong name (fixed in Incident Helper); the AI draft repeats the cause of a second runbook (open).

Known limits: the laptop must be on; a report is written during the outage, so it has no recovery time;
the ALB's failed requests are not counted.
