# Incident: trendwear-aiops-frontend-1, 2026-12-26 15:37 UTC

- **Containers:** trendwear-aiops-frontend-1, trendwear-aiops-backend-1
- **Errors from / to:** 2026-12-26 15:37:33 / 2026-12-26 15:38:10 UTC
- **Owner:** TODO

## Summary

*AI draft (qwen2.5:1.5b), check before sharing.*

Users noticed HTTP 5xx errors from the frontend, with the backend container stopped or crashed. The frontend was unable to connect to the backend API, and users experienced issues with fetching product features.

## Impact

- **Duration (first to last error):** 37 s
- **Failed requests:** 21 of 26 in the trendwear-aiops-frontend-1 access log (HTTP 5xx), 15:37:33 to 15:38:10
- **Users affected:** TODO

## Timeline (UTC)

- 2026-12-26 15:37:28 **trendwear-aiops-backend-1** container stopped
- 2026-12-26 15:37:33 **trendwear-aiops-frontend-1** first error: `[error] 22#22: *85 backend could not be resolved (3: Host not found), client: 172.23.0.1, server: , request: "GET /api/p`
- 2026-12-26 15:37:33 **trendwear-aiops-frontend-1** first error: `172.23.0.1 - - "GET /api/products/featured HTTP/1.1" 502 150 "-" "curl/8.11.0" "-"`
- 2026-12-26 15:37:37 **trendwear-aiops-frontend-1** first error: `[error] 23#23: *79 connect() failed (113: Host is unreachable) while connecting to upstream, client: 172.23.0.1, server:`
- 2026-12-26 15:37:37 **trendwear-aiops-frontend-1** last of 7: `[error] 23#23: *79 connect() failed (113: Host is unreachable) while connecting to upstream, client: 172.23.0.1, server:`
- 2026-12-26 15:37:41 **trendwear-aiops-frontend-1** last of 13: `[error] 22#22: *85 backend could not be resolved (3: Host not found), client: 172.23.0.1, server: , request: "GET /api/p`
- 2026-12-26 15:38:10 **trendwear-aiops-backend-1** container started
- 2026-12-26 15:38:10 **trendwear-aiops-frontend-1** last of 21: `172.23.0.1 - - "GET /api/products/featured HTTP/1.1" 502 150 "-" "curl/8.11.0" "-"`
- 2026-12-26 15:38:12 **trendwear-aiops-frontend-1** failed requests work again

## Likely cause

*AI draft (qwen2.5:1.5b), check before sharing.*

The `trendwear-aiops-backend-1` container was stopped, likely due to a missing `.env` value or MongoDB being unreachable while the backend starts.

## Evidence

### trendwear-aiops-frontend-1

- **ERROR** x21: `172.23.0.1 - - [26/Dec/2026:15:37:33 +0000] "GET /api/products/featured HTTP/1.1" 502 150 "-" "curl/8.11.0" "-"`
- **ERROR** x13: `2026/12/26 15:37:33 [error] 22#22: *85 backend could not be resolved (3: Host not found), client: 172.23.0.1, server: , request: "GET /api/products/featured HTTP/1.1", host: "localhost:8080"`
- **ERROR** x7: `2026/12/26 15:37:37 [error] 23#23: *79 connect() failed (113: Host is unreachable) while connecting to upstream, client: 172.23.0.1, server: , request: "GET /api/products/featured HTTP/1.1", upstream: "http://172.23.0.2:5000/api/products/featured", host: "localhost:8080"`
- **ERROR** x1: `2026/12/26 15:38:10 [error] 23#23: *102 connect() failed (111: Connection refused) while connecting to upstream, client: 172.23.0.1, server: , request: "GET /api/products/featured HTTP/1.1", upstream: "http://172.23.0.2:5000/api/products/featured", host: "localhost:8080"`

### trendwear-aiops-backend-1

No errors found.

## Actions

From runbook `backend-down.md` (exact text):

- [ ] Check the container: `docker compose ps -a backend`.
- [ ] Read its last lines: `docker compose logs --tail 50 backend`.
- [ ] If it is stopped, start it with `docker compose start backend`.
- [ ] Check that `curl -i http://localhost:8080/api/products/featured` returns 200.

Follow-ups: TODO
