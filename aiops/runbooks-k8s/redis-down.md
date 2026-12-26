# TrendWear on Kubernetes: Redis is down

## Symptoms
`no pods are running for redis` or `container redis stopped`. The backend log repeats `Redis Error` with
`connect ECONNREFUSED` on port 6379, `ENOTFOUND redis` or `connect ETIMEDOUT`.

## Cause
The `redis-0` pod is missing, crashed or can't start. The backend's readiness check then fails, so the
load balancer has no API pod to send requests to. Argo CD normally restores a deleted or scaled-down
Redis by itself, unless its automatic sync is off.

## Fix
1. Check the pod: `kubectl -n trendwear get pods -l app=redis`.
2. If there is no pod, check that automatic sync is on: `kubectl -n argocd get application trendwear -o jsonpath='{.spec.syncPolicy.automated}'`. Empty means off.
3. To turn it on again, run in Ubuntu: `ansible-playbook infra/ansible/install.yml --tags app`. Argo CD then starts Redis.
4. If the pod exists but is not ready, find the reason: `kubectl -n trendwear describe pod redis-0`.
5. Check that the API is ready again: `kubectl -n trendwear get pods -l app=backend`.
