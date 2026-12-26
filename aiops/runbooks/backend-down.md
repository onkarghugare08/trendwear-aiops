# TrendWear nginx cannot reach the backend API

## Symptoms
The frontend (nginx) log shows `backend could not be resolved`, `connect() failed (111: Connection
refused) while connecting to upstream` or `no live upstreams`. Every `/api/` request returns HTTP 502,
while the static pages still load.

## Cause
The `trendwear-aiops-backend-1` container is stopped, crashed or restarting. A common reason is a
missing value in `.env`, or MongoDB being unreachable while the backend starts (it then exits with code 1).

## Fix
1. Check the container: `docker compose ps -a backend`.
2. Read its last lines: `docker compose logs --tail 50 backend`.
3. If it is stopped, start it with `docker compose start backend`.
4. Check that `curl -i http://localhost:8080/api/products/featured` returns 200.
