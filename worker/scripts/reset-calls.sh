#!/bin/sh
# 今上がっている挙手を全部取り下げる。
# Usage: RESET_TOKEN=... scripts/reset-calls.sh [WORKER_URL]
#   WORKER_URL は省略時 http://127.0.0.1:8787 (npm run dev)
set -eu
url=${1:-${WORKER_URL:-http://127.0.0.1:8787}}
: "${RESET_TOKEN:?RESET_TOKEN を設定してください}"
curl -fsS -X POST "${url%/}/api/reset" -H "Authorization: Bearer $RESET_TOKEN"
echo
