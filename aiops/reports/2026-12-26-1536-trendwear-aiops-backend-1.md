# Incident: trendwear-aiops-backend-1, 2026-12-26 15:36 UTC

- **Containers:** trendwear-aiops-frontend-1, trendwear-aiops-backend-1, trendwear-aiops-mongo-1
- **Errors from / to:** 2026-12-26 15:36:29 / 2026-12-26 15:36:38 UTC
- **Owner:** TODO

## Summary

*AI draft (qwen2.5:1.5b), check before sharing.*

Users noticed HTTP 5xx errors on the frontend, and the backend started with issues. The frontend was affected by the backend's first error, which was related to the database connection. The cause was the `trendwear-aiops-mongo-1` container being stopped or still starting, preventing the backend from accessing the database.

## Impact

- **Duration (first to last error):** 10 s
- **Failed requests:** 20 of 38 in the trendwear-aiops-frontend-1 access log (HTTP 5xx), 15:36:29 to 15:36:38
- **Users affected:** TODO

## Timeline (UTC)

- 2026-12-26 15:34:51 **trendwear-aiops-backend-1** container started
- 2026-12-26 15:34:57 **trendwear-aiops-frontend-1** container started
- 2026-12-26 15:35:58 **trendwear-aiops-mongo-1** container stopped
- 2026-12-26 15:36:29 **trendwear-aiops-backend-1** first error: `Error in getProductsByCategory controller getaddrinfo ENOTFOUND mongo`
- 2026-12-26 15:36:29 **trendwear-aiops-frontend-1** first error: `172.23.0.1 - - "GET /api/products/category/jeans HTTP/1.1" 500 26 "-" "curl/8.11.0" "-"`
- 2026-12-26 15:36:38 **trendwear-aiops-backend-1** last of 19: `Error in getProductsByCategory controller getaddrinfo ENOTFOUND mongo`
- 2026-12-26 15:36:38 **trendwear-aiops-mongo-1** container started
- 2026-12-26 15:36:38 **trendwear-aiops-backend-1** first error: `Error in getProductsByCategory controller connect ECONNREFUSED 172.22.0.3:27017`
- 2026-12-26 15:36:38 **trendwear-aiops-frontend-1** last of 20: `172.23.0.1 - - "GET /api/products/category/jeans HTTP/1.1" 500 26 "-" "curl/8.11.0" "-"`
- 2026-12-26 15:36:39 **trendwear-aiops-frontend-1** failed requests work again

## Likely cause

*AI draft (qwen2.5:1.5b), check before sharing.*

The `trendwear-aiops-mongo-1` container was stopped or still starting, preventing the backend from accessing the database.

## Evidence

### trendwear-aiops-frontend-1

- **ERROR** x20: `172.23.0.1 - - [26/Dec/2026:15:36:29 +0000] "GET /api/products/category/jeans HTTP/1.1" 500 26 "-" "curl/8.11.0" "-"`
- **WARN** x1: `2026/12/26 15:34:57 [warn] 1#1: the "user" directive makes sense only if the master process runs with super-user privileges, ignored in /etc/nginx/nginx.conf:2`
- **WARN** x1: `nginx: [warn] the "user" directive makes sense only if the master process runs with super-user privileges, ignored in /etc/nginx/nginx.conf:2`

### trendwear-aiops-backend-1

- **ERROR** x19: `Error in getProductsByCategory controller getaddrinfo ENOTFOUND mongo`
- **ERROR** x1: `Error in getProductsByCategory controller connect ECONNREFUSED 172.22.0.3:27017`

### trendwear-aiops-mongo-1

- **WARN** x12: `WARN CONTROL: Use of deprecated server parameter name`
- **WARN** x3: `WARN NETWORK: Overriding max connections to honor 'capMemoryConsumptionForPreAuthBuffers' settings`
- **WARN** x3: `WARN CONTROL: For customers running the current memory allocator, we suggest changing the contents of the following sysfsFile`
- **WARN** x3: `WARN CONTROL: We suggest setting the contents of sysfsFile to 0.`
- **WARN** x3: `WARN CONTROL: We suggest setting swappiness to 0 or 1, as swapping can cause performance problems.`

## Actions

From runbook `mongodb-down.md` (exact text):

- [ ] Check the container: `docker compose ps -a mongo`.
- [ ] If it is stopped, start it with `docker compose start mongo`; the backend reconnects by itself.
- [ ] Check that `curl -i http://localhost:8080/api/products/category/jeans` returns 200.
- [ ] Find out why it stopped: `docker compose logs --since 1h mongo`.

Follow-ups: TODO
