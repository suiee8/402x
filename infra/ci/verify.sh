#!/bin/sh
set -eu
# No bind mounts, named volumes, host environment passthrough or external network.
exec docker run --rm --pull=never --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --user 1000:1000 --pids-limit 128 --memory 1536m \
  --tmpfs /tmp:rw,nosuid,nodev,size=128m \
  --tmpfs /app/dist:rw,nosuid,nodev,size=16m,uid=1000 \
  --tmpfs /app/coverage:rw,nosuid,nodev,size=32m,uid=1000 \
  --tmpfs /app/artifacts:rw,nosuid,nodev,size=16m,uid=1000 \
  --tmpfs /app/node_modules/.vite:rw,nosuid,nodev,size=16m,uid=1000 \
  --tmpfs /app/node_modules/.vite-temp:rw,nosuid,nodev,size=16m,uid=1000 \
  phase1-check:local
