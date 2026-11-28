#!/usr/bin/env bash
# Safer deploy for ~4GB RAM VPS (2 vCPU, no swap by default).
# Does NOT rebuild/restart mysql or phpmyadmin unless you pass --with-infra.
#
# Usage (on server, from repo root):
#   bash scripts/deploy.sh              # app tier: build backend+frontend, up nginx
#   bash scripts/deploy.sh quick       # no build â€” restart backend, frontend, nginx only
#   bash scripts/deploy.sh backend     # API only
#   bash scripts/deploy.sh frontend    # UI only (stops frontend during build to save RAM)
#   bash scripts/deploy.sh --with-infra # also recreate mysql + phpmyadmin (rare)
#
# Avoid: docker compose up -d --build  (rebuilds everything, long downtime, OOM risk)

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if docker compose version &>/dev/null; then
  COMPOSE=(docker compose)
elif command -v docker-compose &>/dev/null; then
  COMPOSE=(docker-compose)
else
  echo "Docker Compose not found. Install plugin (docker compose) or docker-compose package."
  exit 1
fi
echo "Using: ${COMPOSE[*]}"
echo ""

MODE="app"
WITH_INFRA=0

for arg in "$@"; do
  case "$arg" in
    --with-infra) WITH_INFRA=1 ;;
    quick | backend | frontend | app) MODE="$arg" ;;
    -h | --help)
      sed -n '3,12p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown argument: $arg"
      sed -n '3,12p' "$0"
      exit 1
      ;;
  esac
done

echo "=== QC Dashboard deploy [${MODE}] ==="
echo "Memory before:"
free -h | head -2
echo ""

avail_kb=$(awk '/MemAvailable/ { print $2 }' /proc/meminfo 2>/dev/null || echo 0)
if [[ "${avail_kb}" -lt 800000 ]]; then
  echo "âš ï¸  Less than ~800MB RAM available. Consider: sudo bash scripts/setup-swap.sh"
  echo ""
fi

build_backend() {
  echo "â†’ Building backend..."
  "${COMPOSE[@]}" build backend
}

build_frontend() {
  if command -v node &>/dev/null; then
    echo "â†’ Updating public/avatars/manifest.json..."
    node scripts/generate-avatar-manifest.mjs || true
  fi
  echo "â†’ Stopping frontend temporarily (frees RAM for npm build)..."
  "${COMPOSE[@]}" stop frontend 2>/dev/null || true
  echo "â†’ Building frontend (2â€“5 min on 2 vCPU)..."
  DOCKER_BUILDKIT=1 "${COMPOSE[@]}" build frontend
}

up_app() {
  echo "â†’ Starting backend, frontend, nginx..."
  "${COMPOSE[@]}" up -d backend frontend nginx
}

case "$MODE" in
  quick)
    up_app
    ;;
  backend)
    build_backend
    "${COMPOSE[@]}" up -d backend
    ;;
  frontend)
    build_frontend
    "${COMPOSE[@]}" up -d frontend nginx
    ;;
  app)
    build_backend
    build_frontend
    up_app
    ;;
esac

if [[ "$WITH_INFRA" -eq 1 ]]; then
  echo "â†’ Starting mysql + phpmyadmin..."
  "${COMPOSE[@]}" up -d mysql phpmyadmin
fi

echo ""
echo "Memory after:"
free -h | head -2
echo ""
"${COMPOSE[@]}" ps
echo ""
echo "Done. Site may show 502 for ~30s while frontend starts."
