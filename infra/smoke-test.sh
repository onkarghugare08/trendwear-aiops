#!/usr/bin/env bash
# Checks the public site:  ./smoke-test.sh https://xxxx.cloudfront.net
set -euo pipefail
url=${1:?Usage: smoke-test.sh <url>}
failed=0
check() {
  local got
  got=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 --retry 5 --retry-delay 5 --retry-all-errors "$url$1") || true
  if [ "$got" = "$2" ]; then echo "PASS $1 $got"; else echo "FAIL $1 got $got, expected $2"; failed=1; fi
}
check / 200
check /category/jeans 200
check /api/products/featured 200
check /api/auth/profile 401
# Internal endpoints: visitors must get the web page, never the metrics
if curl -s --max-time 15 "$url/metrics" | grep -q http_request_duration; then echo "FAIL /metrics is public"; failed=1; else echo "PASS /metrics is not public"; fi
exit $failed
