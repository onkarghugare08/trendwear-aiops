# Incident: trendwear-aiops-backend-1, 2026-12-26 15:38 UTC

- **Containers:** trendwear-aiops-frontend-1, trendwear-aiops-backend-1, trendwear-aiops-redis-1
- **Errors from / to:** 2026-12-26 15:38:33 / 2026-12-26 15:39:50 UTC
- **Owner:** TODO

## Summary

*AI draft (qwen2.5:1.5b), check before sharing.*

TrendWear's frontend and backend services experienced issues due to the Redis container being stopped. The backend was unable to connect to Redis, causing requests to hang. The frontend also encountered 504 Gateway Timeouts. Cause: The `trendwear-aiops-redis-1` container was stopped, preventing the backend from reaching Redis.

## Impact

- **Duration (first to last error):** 1 min 18 s
- **Failed requests:** 20 of 30 in the trendwear-aiops-frontend-1 access log (HTTP 5xx), 15:39:34 to 15:39:43
- **Users affected:** TODO

## Timeline (UTC)

- 2026-12-26 15:38:33 **trendwear-aiops-redis-1** container stopped
- 2026-12-26 15:38:33 **trendwear-aiops-backend-1** first error: `❌ Redis Error: Error: connect ECONNREFUSED 172.22.0.2:6379`
- 2026-12-26 15:38:33 **trendwear-aiops-backend-1** first error: `❌ Redis Error: Error: getaddrinfo ENOTFOUND redis`
- 2026-12-26 15:39:34 **trendwear-aiops-frontend-1** first error: `[error] 23#23: *110 upstream timed out (110: Operation timed out) while reading response header from upstream, client: 1`
- 2026-12-26 15:39:34 **trendwear-aiops-frontend-1** first error: `172.23.0.1 - - "GET /api/products/featured HTTP/1.1" 504 160 "-" "curl/8.11.0" "-"`
- 2026-12-26 15:39:43 **trendwear-aiops-frontend-1** last of 20: `[error] 23#23: *110 upstream timed out (110: Operation timed out) while reading response header from upstream, client: 1`
- 2026-12-26 15:39:43 **trendwear-aiops-frontend-1** last of 20: `172.23.0.1 - - "GET /api/products/featured HTTP/1.1" 504 160 "-" "curl/8.11.0" "-"`
- 2026-12-26 15:39:50 **trendwear-aiops-backend-1** last of 48: `❌ Redis Error: Error: getaddrinfo ENOTFOUND redis`
- 2026-12-26 15:39:50 **trendwear-aiops-redis-1** container started
- 2026-12-26 15:39:50 **trendwear-aiops-redis-1** first error: `1:M 26 Dec 2026 15:39:50.949 * <bf> 	{ bf-error-rate       :      0.01 }`
- 2026-12-26 15:39:52 **trendwear-aiops-frontend-1** failed requests work again

## Likely cause

TODO

## Evidence

### trendwear-aiops-frontend-1

- **ERROR** x20: `2026/12/26 15:39:34 [error] 23#23: *110 upstream timed out (110: Operation timed out) while reading response header from upstream, client: 172.23.0.1, server: , request: "GET /api/products/featured HTTP/1.1", upstream: "http://172.23.0.2:5000/api/products/featured", host: "localhost:8080"`
- **ERROR** x20: `172.23.0.1 - - [26/Dec/2026:15:39:34 +0000] "GET /api/products/featured HTTP/1.1" 504 160 "-" "curl/8.11.0" "-"`

### trendwear-aiops-backend-1

- **ERROR** x48: `❌ Redis Error: Error: getaddrinfo ENOTFOUND redis`
- **ERROR** x1: `❌ Redis Error: Error: connect ECONNREFUSED 172.22.0.2:6379`
  - cause: `❌ Redis Error: Error: getaddrinfo ENOTFOUND redis`

### trendwear-aiops-redis-1

- **ERROR** x1: `1:M 26 Dec 2026 15:39:50.949 * <bf> 	{ bf-error-rate       :      0.01 }`

## Actions

From runbook `redis-down.md` (exact text):

- [ ] Check the container: `docker compose ps -a redis`.
- [ ] If it is stopped, start it with `docker compose start redis`; the backend reconnects by itself.
- [ ] Check that `curl -i http://localhost:8080/api/products/featured` returns 200.
- [ ] Find out why it stopped: `docker compose logs --since 1h redis`.

From runbook `backend-down.md` (exact text):

- [ ] Check the container: `docker compose ps -a backend`.
- [ ] Read its last lines: `docker compose logs --tail 50 backend`.
- [ ] If it is stopped, start it with `docker compose start backend`.
- [ ] Check that `curl -i http://localhost:8080/api/products/featured` returns 200.

Follow-ups: TODO
