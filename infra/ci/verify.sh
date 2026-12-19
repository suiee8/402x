#!/bin/sh
set -eu
case "${1:-debian}" in
  debian) image=phase1-check:local ;;
  alpine) image=phase1-check-alpine:local ;;
  forky) image=phase1-check-forky:local ;;
  *) exit 2 ;;
esac
# No bind mounts, named volumes, host environment passthrough or external network.
# Vitest creates a per-run API token under XDG_DATA_HOME on the disposable tmpfs.
exec docker run --rm --pull=never --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --user 1000:1000 --pids-limit 128 --memory 1536m \
  --env XDG_DATA_HOME=/tmp/xdg-data \
  --tmpfs /tmp:rw,nosuid,nodev,size=128m \
  --tmpfs /app/dist:rw,nosuid,nodev,size=16m,uid=1000 \
  --tmpfs /app/coverage:rw,nosuid,nodev,size=32m,uid=1000 \
  --tmpfs /app/artifacts:rw,nosuid,nodev,size=16m,uid=1000 \
  --tmpfs /app/node_modules/.vite:rw,nosuid,nodev,size=16m,uid=1000 \
  --tmpfs /app/node_modules/.vite-temp:rw,nosuid,nodev,size=16m,uid=1000 \
  "$image"
