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
| AWS | Never run end to end. An earlier attempt was stopped when the Free plan refused the server sizes |

## Next

- Use a server size the AWS Free plan allows (`m7i-flex.large`) before the next AWS attempt.
- `kubectl logs` and CloudWatch as log sources for Incident Helper.
