# TrendWear backend cannot reach MongoDB

## Symptoms
The backend log shows `Error in getProductsByCategory controller`, `Error in login controller` or
`Error in getAllProducts controller` with `buffering timed out after 10000ms`,
`MongoServerSelectionError`, `connect ECONNREFUSED` on port 27017 or `getaddrinfo ENOTFOUND mongo`.
Category pages, login and signup return HTTP 500.

## Cause
The `trendwear-aiops-mongo-1` container is stopped or still starting, so the API has no database.
The home page can look healthy, because featured products are served from the Redis cache.

## Fix
1. Check the container: `docker compose ps -a mongo`.
2. If it is stopped, start it with `docker compose start mongo`; the backend reconnects by itself.
3. Check that `curl -i http://localhost:8080/api/products/category/jeans` returns 200.
4. Find out why it stopped: `docker compose logs --since 1h mongo`.
