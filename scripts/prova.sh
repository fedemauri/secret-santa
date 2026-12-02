#!/usr/bin/env bash
# D1 locale nuovo + wrangler dev + test API; chiude wrangler anche se i test falliscono.
set -u
cd "$(dirname "$0")/.."
STATO=$(mktemp -d)
PORTA=${PORTA:-8788}
BASE=http://127.0.0.1:$PORTA
PID=
trap 'kill $PID 2>/dev/null; wait $PID 2>/dev/null; rm -rf "$STATO"' EXIT
wrangler d1 migrations apply DB --local --persist-to "$STATO" >"$STATO/migra.log" 2>&1 || { cat "$STATO/migra.log"; exit 1; }
wrangler dev --ip 127.0.0.1 --port $PORTA --persist-to "$STATO" \
  --var ADMIN_TOKEN:admin-prova --var CODICE_GRUPPO:gruppo-prova --var CONSENTI_ORA_FINTA:1 \
  >"$STATO/dev.log" 2>&1 &
PID=$!
for _ in $(seq 60); do curl -s -o /dev/null "$BASE/api/nulla" && break; sleep 1; done
curl -s -o /dev/null "$BASE/api/nulla" || { echo "wrangler non risponde"; cat "$STATO/dev.log"; exit 1; }
BASE=$BASE node --test "test/api/*.test.js"
