# TrendWear on Kubernetes: MongoDB is down

## Symptoms
`no pods are running for mongo` or `container mongo stopped`. The backend log shows
`buffering timed out after 10000ms`, `MongoServerSelectionError` or `connect ECONNREFUSED` on port 27017.

## Cause
The `mongo-0` pod is missing, crashed or can't start. The backend's readiness check then fails, so the
load balancer has no API pod to send requests to. Argo CD normally restores a deleted or scaled-down
MongoDB by itself, unless its automatic sync is off.

## Fix
1. Check the pod: `kubectl -n trendwear get pods -l app=mongo`.
2. If there is no pod, check that automatic sync is on: `kubectl -n argocd get application trendwear -o jsonpath='{.spec.syncPolicy.automated}'`. Empty means off.
3. To turn it on again, run in Ubuntu: `ansible-playbook infra/ansible/install.yml --tags app`. Argo CD then starts MongoDB.
4. If the pod exists but is not ready, find the reason: `kubectl -n trendwear describe pod mongo-0`.
5. Check that the API is ready again: `kubectl -n trendwear get pods -l app=backend`.
