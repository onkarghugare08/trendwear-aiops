# TrendWear on Kubernetes: the backend API is down

## Symptoms
`no pods are running for backend` or `container backend stopped`, with events such as `BackOff`,
`Failed` or `ErrImagePull` for a backend pod. MongoDB and Redis are running.

## Cause
The backend was scaled to zero, crashes at startup, or its image can't be pulled. A crash at startup is
often a missing value in the `trendwear-secrets` Secret.

## Fix
1. Check the pods: `kubectl -n trendwear get pods -l app=backend`.
2. If there are none, check the wanted number: `kubectl -n trendwear get rollout backend`. If it is 0, run `kubectl -n trendwear scale rollout backend --replicas=2`.
3. If they crash, read the last log: `kubectl -n trendwear logs -l app=backend --previous --tail=50`.
4. If the problem started with a release, revert that commit on `main`. Argo CD deploys the old version.
