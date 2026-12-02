#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="/home/project/antigravity-skin"
IMAGE_TAR="${PROJECT_DIR}/antigravity-skin-web.tar.gz"
NGINX_SRC="${PROJECT_DIR}/nginx/skin.aigpt4.top.conf"
CERT_PEM="/etc/ssl/cloudflare/skin.aigpt4.top.pem"
CERT_KEY="/etc/ssl/cloudflare/skin.aigpt4.top.key"

cd "${PROJECT_DIR}"

if [[ ! -f "${PROJECT_DIR}/.env" ]]; then
  echo "[ERROR] Missing ${PROJECT_DIR}/.env. Copy .env.production.example to .env and fill secrets first." >&2
  exit 1
fi
chmod 600 "${PROJECT_DIR}/.env"

if [[ -f "${IMAGE_TAR}" ]]; then
  echo "==> Loading Docker image from ${IMAGE_TAR}..."
  gunzip -c "${IMAGE_TAR}" | docker load
else
  echo "==> No ${IMAGE_TAR} found; assuming antigravity-skin-web:latest is already loaded."
fi

echo "==> Starting container via docker compose..."
docker compose up -d --force-recreate

echo "==> Waiting for container healthcheck on 127.0.0.1:18081/api/health..."
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:18081/api/health >/dev/null 2>&1; then
    echo "    App is healthy."
    break
  fi
  if [[ "$i" -eq 30 ]]; then
    echo "[ERROR] App failed to become healthy. Recent logs:" >&2
    docker compose logs --tail=50 >&2
    exit 1
  fi
  sleep 1
done

if [[ -f "${NGINX_SRC}" ]]; then
  if [[ ! -f "${CERT_PEM}" || ! -f "${CERT_KEY}" ]]; then
    echo "[WARN] Cloudflare Origin Certificate not found at ${CERT_PEM} / ${CERT_KEY}."
    echo "       Save your Cloudflare Origin Cert & Key there (chmod 600 on key), then re-run this script or reload Nginx."
  else
    chmod 644 "${CERT_PEM}"
    chmod 600 "${CERT_KEY}"
    if [[ -d /etc/nginx/sites-available && -d /etc/nginx/sites-enabled ]]; then
      install -m 644 "${NGINX_SRC}" /etc/nginx/sites-available/skin.aigpt4.top.conf
      ln -sf /etc/nginx/sites-available/skin.aigpt4.top.conf /etc/nginx/sites-enabled/skin.aigpt4.top.conf
    elif [[ -d /etc/nginx/conf.d ]]; then
      install -m 644 "${NGINX_SRC}" /etc/nginx/conf.d/skin.aigpt4.top.conf
    else
      echo "[ERROR] Could not locate /etc/nginx/sites-available or /etc/nginx/conf.d." >&2
      exit 1
    fi
    nginx -t
    systemctl reload nginx
    echo "==> Nginx reloaded for skin.aigpt4.top."
  fi
fi

echo "==> Deployment complete. Container status:"
docker compose ps
