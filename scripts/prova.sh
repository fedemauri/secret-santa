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
for _ in $(seq 60); do curl -s -m 2 -o /dev/null "$BASE/api/nulla" && break; sleep 1; done
curl -s -m 2 -o /dev/null "$BASE/api/nulla" || { echo "wrangler non risponde"; cat "$STATO/dev.log"; exit 1; }
# i test leggono e scrivono il D1 locale dove le API non esistono ancora
DB_FILE=$(find "$STATO/v3/d1" -name '*.sqlite' ! -name metadata.sqlite)
[ -n "$DB_FILE" ] && [ "$(printf '%s\n' "$DB_FILE" | wc -l)" -eq 1 ] \
  || { echo "serve un solo file del D1 locale in $STATO/v3/d1, trovati: ${DB_FILE:-nessuno}"; exit 1; }
export BASE DB_FILE
# i file girano in parallelo; admin.test.js chiude le iscrizioni per un attimo, quindi va da solo; estrazione.test.js cambia la fase per tutti, quindi va dopo, da solo; gioco.test.js, indizi.test.js e rivelazione.test.js ripartono da un gruppo vuoto e stanno in coda
node --test $(ls test/api/*.test.js | grep -v -e /admin.test.js -e /estrazione.test.js -e /gioco.test.js -e /indizi.test.js -e /rivelazione.test.js) \
  && node --test test/api/admin.test.js && node --test test/api/estrazione.test.js && node --test test/api/gioco.test.js \
  && node --test test/api/indizi.test.js && node --test test/api/rivelazione.test.js
