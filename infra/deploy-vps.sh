#!/usr/bin/env bash
set -euo pipefail

# One-shot deployment script for Ubuntu/Debian VPS (Backend WSS + Caddy TLS + coturn STUN/TURN)
# Usage: DOMAIN=ptt.example.com TURN_SECRET=my-32-char-secret bash infra/deploy-vps.sh

DOMAIN="${DOMAIN:?Set DOMAIN (e.g. ptt.yourdomain.com) pointing to this VPS IP}"
TURN_SECRET="${TURN_SECRET:-$(openssl rand -hex 24)}"
REPO_DIR="${REPO_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi

cd "$REPO_DIR"
sed -i "s/^static-auth-secret=.*/static-auth-secret=${TURN_SECRET}/" infra/coturn/turnserver.conf
sed -i "s/^realm=.*/realm=${DOMAIN}/" infra/coturn/turnserver.conf

cat > apps/backend/.env <<EOF
PORT=8443
HOST=0.0.0.0
STUN_URLS=stun:stun.l.google.com:19302,stun:${DOMAIN}:3478
TURN_URLS=turn:${DOMAIN}:3478?transport=udp,turn:${DOMAIN}:3478?transport=tcp,turns:${DOMAIN}:5349?transport=tcp
TURN_SHARED_SECRET=${TURN_SECRET}
FLOOR_LEASE_MS=45000
FLOOR_MAX_LEASE_MS=60000
EOF

export DOMAIN
export PUBLIC_HOST="$DOMAIN"
export TURN_SHARED_SECRET="$TURN_SECRET"

docker compose -f infra/docker-compose.yml --env-file apps/backend/.env up -d --build

echo ""
echo "=== SAM WALKIE TALKIE 24/7 SERVER READY ==="
echo "Health check: https://${DOMAIN}/health"
echo "WSS URL:      wss://${DOMAIN}/ws"
