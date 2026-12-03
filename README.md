# Secret Santa

*[Read in English](README.en.md)*

Il Secret Santa degli amici, Natale 2026: un Cloudflare Worker con un database D1, pagine in HTML e JavaScript
semplice, senza build e senza dipendenze npm.

## Le pagine

| Indirizzo | Chi | Cosa |
|---|---|---|
| `/<CODICE_GRUPPO>` | tutti | regole e iscrizione; dopo l'iscrizione il link personale |
| `/p/<token>` | ognuno | la propria pagina: regole, conto alla rovescia, liste dei desideri, chat, i quattro indizi (uno ogni 3 giorni, l'ultimo il giorno dello scambio), l'ipotesi sul proprio Babbo; dopo la rivelazione il proprio Babbo e la classifica |
| `/admin/<ADMIN_TOKEN>` | chi organizza | pannello: iscritti, regole, iscrizioni, estrazione, link perso, la serata (chiudi le ipotesi, avvia la rivelazione) |
| `/admin/<ADMIN_TOKEN>/rivela` | il televisore | la rivelazione: una persona per tocco, poi la classifica |
| `/guida` | tutti | la guida per chi gioca (pulsante «Come si gioca» nelle pagine del gruppo e personale, «Leggi la guida completa» nella pagina base) |
| `/admin/<ADMIN_TOKEN>/guida` | chi organizza | la guida per chi organizza (pulsante nel pannello) |

Nel pannello non c'è mai chi ha pescato chi: solo nomi e contatori.

Se cambia una regola, si aggiornano `public/guida.html` / `public/guida-admin.html`.

Dopo l'estrazione non si iscrive più nessuno (403, e il pannello non offre di riaprire le iscrizioni): per aggiungere
qualcuno: **Annulla l'estrazione** nel pannello (solo a gioco aperto, doppia conferma) → la persona nuova si iscrive
col link del gruppo → **Fai l'estrazione** di nuovo. L'annullamento cancella abbinamenti, chat, indizi, ipotesi e
«già preso»; restano iscritti, liste dei desideri ed esclusioni, e tutti trovano un avviso sulla loro pagina.

## La sera dello scambio (22/12)

1. Dal pannello, quando siete tutti insieme: **Chiudi le ipotesi**. Da lì nessuno cambia più la sua.
2. **Avvia la rivelazione**: si apre la pagina per il televisore (o un telefono girato). *Schermo intero* in alto a
   destra, dove il browser lo permette.
3. A ogni tocco, barra spaziatrice o freccia a destra: prima il nome e la sua ipotesi, poi lo slot gira e si ferma sul
   vero Babbo, poi la persona dopo. Alla fine la tabella dei record.
4. Se la pagina si chiude o si ricarica, si riprende dal pannello (*Riprendi la rivelazione*): torna sulla persona a
   cui eravate, col Babbo ancora coperto. Un doppio tocco non salta nessuno.

Per vedere gli errori mentre succedono: `wrangler tail secret-santa`.

Durante la rivelazione le pagine personali dicono solo «guarda la TV»: il proprio Babbo compare lì dopo l'ultima
persona, con la classifica.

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
# televisore: http://127.0.0.1:8787/admin/admin-prova/rivela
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
node scripts/finti.mjs https://secret-santa-prova.<account>.workers.dev <codice-prova> 10
wrangler deploy
```

L'ambiente `prova` ha `CONSENTI_ORA_FINTA=1` (data finta per gli indizi nei test); la produzione no.

## Spegnere (entro il 31/01/2027, promemoria)

Finito il gioco si cancella tutto, Worker e database, in tutti e due gli ambienti:

```bash
wrangler delete
wrangler delete --env prova
wrangler d1 delete babbo-segreto
wrangler d1 delete babbo-segreto-prova
```

Poi si archiviano i segreti e il repo su GitHub.
