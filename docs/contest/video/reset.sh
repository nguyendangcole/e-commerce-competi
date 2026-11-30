#!/usr/bin/env bash
# A fresh recording instance (README §1): container moda-video-storefront on
# 127.0.0.1:${PORT:-3100}, its own volume moda-video-data, demo data seeded.
# It never touches the moda-local stack or its volumes.
#   ./reset.sh                    from the image moda-local-storefront:latest
#   IMAGE=… PORT=… ./reset.sh
#   ./reset.sh --remove           remove the container and the volume, nothing else
set -euo pipefail
cd "$(dirname "$0")/../../.."
IMAGE="${IMAGE:-moda-local-storefront:latest}"
PORT="${PORT:-3100}"
docker rm -f moda-video-storefront >/dev/null 2>&1 || true
docker volume rm moda-video-data >/dev/null 2>&1 || true
if [ "${1:-}" = "--remove" ]; then echo "removed moda-video-storefront and moda-video-data"; exit 0; fi
docker volume create moda-video-data >/dev/null
docker run -d --name moda-video-storefront --env-file infra/deploy/.env \
  -e NEXT_PUBLIC_SITE_URL=https://localhost -e CONVERSATIONS_DB=/app/.data/conversations.db \
  -v moda-video-data:/app/.data -p "127.0.0.1:${PORT}:3000" --restart no "$IMAGE" >/dev/null
for _ in $(seq 1 60); do curl -fs -o /dev/null -m 3 "http://localhost:${PORT}/" && break; sleep 1; done
seeded="$(docker exec ${DEMO_PASSWORD:+-e DEMO_PASSWORD="$DEMO_PASSWORD"} moda-video-storefront node scripts/seed-demo.mjs)"
echo "${seeded%%$'\n'*}"
echo "ready: http://localhost:${PORT} (image ${IMAGE})"
