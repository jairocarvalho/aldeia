#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
SERVICE_NAME="${SERVICE_NAME:-aldeia-trader}"
KEEP_BACKUPS="${KEEP_BACKUPS:-8}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3847/api/health}"
SCAN_META_URL="${SCAN_META_URL:-http://127.0.0.1:3847/api/scan}"

cd "$APP_DIR"

# shellcheck source=/dev/null
if [[ -f /root/.nvm/nvm.sh ]]; then
  source /root/.nvm/nvm.sh
fi

if [[ ! -d data ]]; then
  echo "ERRO: pasta data/ não existe em $APP_DIR"
  exit 1
fi

DB="data/aldeia-trader.db"
BACKUP_DIR="data/backups"
mkdir -p "$BACKUP_DIR"
COOKIE_JAR=""

load_dashboard_password() {
  if [[ -n "${DASHBOARD_PASSWORD:-}" ]]; then return 0; fi
  if [[ -f .env ]]; then
    local line val
    line="$(grep -E '^DASHBOARD_PASSWORD=' .env | tail -1 || true)"
    if [[ -n "$line" ]]; then
      val="${line#DASHBOARD_PASSWORD=}"
      val="${val%\"}"
      val="${val#\"}"
      val="${val%\'}"
      val="${val#\'}"
      DASHBOARD_PASSWORD="$val"
    fi
  fi
}

api_login_for_curl() {
  load_dashboard_password
  [[ -n "${DASHBOARD_PASSWORD:-}" ]] || return 0
  export DASHBOARD_PASSWORD
  COOKIE_JAR="$(mktemp)"
  curl -sf -c "$COOKIE_JAR" -b "$COOKIE_JAR" -X POST \
    -H "Content-Type: application/json" \
    -d "$(node -e "console.log(JSON.stringify({password:process.env.DASHBOARD_PASSWORD}))")" \
    "http://127.0.0.1:3847/api/auth/login" >/dev/null 2>&1 || true
}

read_scan_api() {
  local curl_args=()
  if [[ -n "${COOKIE_JAR:-}" ]]; then
    curl_args=(-b "$COOKIE_JAR" -c "$COOKIE_JAR")
  fi
  curl -sf "${curl_args[@]}" "$SCAN_META_URL" 2>/dev/null | node -e "
    let d = '';
    process.stdin.on('data', (c) => { d += c; });
    process.stdin.on('end', () => {
      try {
        const j = JSON.parse(d);
        const stored = j.persistence?.altScoresCount ?? 0;
        const visible = j.filterStats?.visibleCount ?? 0;
        process.stdout.write(stored + ' ' + visible);
      } catch {
        process.stdout.write('0 0');
      }
    });
  " 2>/dev/null || echo "0 0"
}

scan_count_api() {
  read_scan_api | awk '{print $1}'
}

SCORES_BEFORE_API=0
if systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null; then
  api_login_for_curl
  SCORES_BEFORE_API="$(scan_count_api)"
  rm -f "${COOKIE_JAR:-}"
  COOKIE_JAR=""
fi

echo "==> Parando $SERVICE_NAME"
systemctl stop "$SERVICE_NAME"

if [[ -f "$DB" ]]; then
  if command -v sqlite3 >/dev/null 2>&1; then
    echo "==> WAL checkpoint"
    sqlite3 "$DB" "PRAGMA wal_checkpoint(TRUNCATE);"
  fi
  STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
  BACKUP="$BACKUP_DIR/aldeia-trader.db.$STAMP"
  echo "==> Backup $BACKUP"
  if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 "$DB" ".backup '$BACKUP'"
  else
    cp -a "$DB" "$BACKUP"
    [[ -f data/aldeia-trader.db-wal ]] && cp -a data/aldeia-trader.db-wal "$BACKUP-wal" || true
    [[ -f data/aldeia-trader.db-shm ]] && cp -a data/aldeia-trader.db-shm "$BACKUP-shm" || true
  fi
  ls -1t "$BACKUP_DIR"/aldeia-trader.db.* 2>/dev/null | tail -n +"$((KEEP_BACKUPS + 1))" | xargs -r rm -f
fi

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

api_login_for_curl
read -r SCORES_AFTER_API VISIBLE_AFTER <<< "$(read_scan_api | awk '{print $1, $2}')"

echo "==> Scan alt_scores (API): antes=$SCORES_BEFORE_API depois=$SCORES_AFTER_API visíveis=$VISIBLE_AFTER"
if [[ "$SCORES_BEFORE_API" -gt 0 && "$SCORES_AFTER_API" -eq 0 ]]; then
  echo "ERRO: alt_scores zerou após deploy. Restaure: cp $BACKUP_DIR/aldeia-trader.db.* $DB (com serviço parado)"
  exit 1
fi

if [[ -n "${COOKIE_JAR:-}" ]]; then
  curl -s -b "$COOKIE_JAR" "$SCAN_META_URL" | head -c 500 || true
else
  curl -s "$SCAN_META_URL" | head -c 500 || true
fi
rm -f "${COOKIE_JAR:-}"
echo ""
echo "Deploy concluído."