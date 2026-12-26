# TrendWear backend cannot reach Redis

## Symptoms
The backend log repeats `Redis Error: Error: getaddrinfo ENOTFOUND redis`,
`connect ECONNREFUSED` on port 6379 or `connect ETIMEDOUT` from ioredis. nginx logs
`upstream timed out` and HTTP 504 for `/api/products/featured`. Login and the home page hang.

## Cause
The `trendwear-aiops-redis-1` container is stopped. The API keeps Redis commands waiting until the
connection is back, so requests that need the cache or a login session hang instead of failing.

## Fix
1. Check the container: `docker compose ps -a redis`.
2. If it is stopped, start it with `docker compose start redis`; the backend reconnects by itself.
3. Check that `curl -i http://localhost:8080/api/products/featured` returns 200.
4. Find out why it stopped: `docker compose logs --since 1h redis`.
