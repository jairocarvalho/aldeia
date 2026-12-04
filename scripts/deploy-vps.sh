#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
SERVICE_NAME="${SERVICE_NAME:-aldeia-trader}"
KEEP_BACKUPS="${KEEP_BACKUPS:-8}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3847/api/health}"
SCAN_META_URL="${SCAN_META_URL:-http://127.0.0.1:3847/api/scan}"

cd "$APP_DIR"

if [[ ! -d data ]]; then
  echo "ERRO: pasta data/ não existe em $APP_DIR"
  exit 1
fi

DB="data/aldeia-trader.db"
BACKUP_DIR="data/backups"
mkdir -p "$BACKUP_DIR"

SCORES_BEFORE=0
if [[ -f "$DB" ]] && command -v sqlite3 >/dev/null 2>&1; then
  SCORES_BEFORE="$(sqlite3 "$DB" "SELECT COUNT(*) FROM alt_scores;" 2>/dev/null || echo 0)"
fi

echo "==> Parando $SERVICE_NAME"
systemctl stop "$SERVICE_NAME"

if [[ -f "$DB" ]]; then
  STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
  BACKUP="$BACKUP_DIR/aldeia-trader.db.$STAMP"
  echo "==> Backup $BACKUP"
  cp -a "$DB" "$BACKUP"
  ls -1t "$BACKUP_DIR"/aldeia-trader.db.* 2>/dev/null | tail -n +"$((KEEP_BACKUPS + 1))" | xargs -r rm -f
fi

rm -f data/aldeia-trader.db-wal data/aldeia-trader.db-shm

echo "==> git pull"
git pull

echo "==> build"
# shellcheck source=/dev/null
if [[ -f /root/.nvm/nvm.sh ]]; then
  source /root/.nvm/nvm.sh
fi
npm run build

echo "==> Iniciando $SERVICE_NAME"
systemctl start "$SERVICE_NAME"
sleep 2

if ! systemctl is-active --quiet "$SERVICE_NAME"; then
  echo "ERRO: serviço não está active"
  exit 1
fi

HTTP="$(curl -s -o /dev/null -w '%{http_code}' "$HEALTH_URL" || true)"
if [[ "$HTTP" != "200" ]]; then
  echo "ERRO: health check falhou (HTTP $HTTP)"
  exit 1
fi

SCORES_AFTER=0
if command -v sqlite3 >/dev/null 2>&1 && [[ -f "$DB" ]]; then
  SCORES_AFTER="$(sqlite3 "$DB" "SELECT COUNT(*) FROM alt_scores;" 2>/dev/null || echo 0)"
fi

echo "==> Scan alt_scores: antes=$SCORES_BEFORE depois=$SCORES_AFTER"
if [[ "$SCORES_BEFORE" -gt 0 && "$SCORES_AFTER" -eq 0 ]]; then
  echo "AVISO: alt_scores zerou após deploy. Restaure o backup mais recente em $BACKUP_DIR se necessário."
fi

curl -s "$SCAN_META_URL" | head -c 400 || true
echo ""
echo "Deploy concluído."