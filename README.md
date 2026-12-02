# Babbo segreto

Il Secret Santa degli amici, Natale 2026: un Cloudflare Worker con un database D1, pagine in HTML e JavaScript
semplice, senza build e senza dipendenze npm.

## Le pagine

| Indirizzo | Chi | Cosa |
|---|---|---|
| `/<CODICE_GRUPPO>` | tutti | regole e iscrizione; dopo l'iscrizione il link personale |
| `/p/<token>` | ognuno | la propria pagina (regole, conto alla rovescia, lista dei desideri) |
| `/admin/<ADMIN_TOKEN>` | chi organizza | pannello: iscritti, regole, iscrizioni aperte o chiuse, link perso |

Nel pannello non c'è mai chi ha pescato chi: solo nomi e contatori.

## Provare in locale

Serve `wrangler` (4.168 sul Mac) e Node 20 o più nuovo.

```bash
npm test          # logica pura (node --test)
npm run prova     # D1 locale nuovo + wrangler dev + test delle API, poi chiude tutto
```

Per guardare le pagine nel browser:

```bash
STATO=$(mktemp -d)
wrangler d1 migrations apply DB --local --persist-to "$STATO"
wrangler dev --port 8787 --persist-to "$STATO" --var ADMIN_TOKEN:admin-prova --var CODICE_GRUPPO:gruppo-prova
# gruppo:  http://127.0.0.1:8787/gruppo-prova
# pannello: http://127.0.0.1:8787/admin/admin-prova
node scripts/finti.mjs http://127.0.0.1:8787 gruppo-prova 10   # 10 iscritti finti, stampa i loro link
```

## Segreti

Due secret del Worker, uno per ambiente (`prova` e produzione):

- `ADMIN_TOKEN`: il token del pannello;
- `CODICE_GRUPPO`: il codice nel link del gruppo.

Si generano con lo stesso generatore dei link personali e si salvano in un password manager:

```bash
node --input-type=module -e "import { nuovoToken } from './src/token.js'; console.log(nuovoToken())"
# il valore va nel password manager prima di passarlo a wrangler
wrangler secret put ADMIN_TOKEN --env prova     # e senza --env per la produzione
wrangler secret put CODICE_GRUPPO --env prova
```

## Pubblicare

Una volta sola:

```bash
wrangler d1 create babbo-segreto
wrangler d1 create babbo-segreto-prova
# copia i due database_id nel wrangler.toml (produzione e [env.prova])
wrangler d1 migrations apply DB --remote
wrangler d1 migrations apply DB --remote --env prova
```

A ogni rilascio, prima la prova e poi la produzione:

```bash
npm test && npm run prova
wrangler deploy --env prova
node scripts/finti.mjs https://babbo-segreto-prova.<account>.workers.dev <codice-prova> 10
wrangler deploy
```

L'ambiente `prova` ha `CONSENTI_ORA_FINTA=1` (data finta per gli indizi nei test); la produzione no.

## Spegnere (entro il 31/01/2027)

Finito il gioco si cancella tutto, Worker e database, in tutti e due gli ambienti:

```bash
wrangler delete
wrangler delete --env prova
wrangler d1 delete babbo-segreto
wrangler d1 delete babbo-segreto-prova
```

Poi si archiviano i segreti e il repo su GitHub.
