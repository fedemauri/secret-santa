# Secret Santa

*[Leggi in italiano](README.it.md)*

A small web app for a Secret Santa among friends, built for Christmas 2026: one Cloudflare Worker, a D1 database,
and plain HTML and JavaScript pages. No build step and no npm dependencies.

> **The app itself is in Italian**: pages, guides, messages and code names. An English version is planned
> ([#1](https://github.com/fedemauri/secret-santa/issues/1)). This file explains what it does and how to run it
> for your own group.

## How the game works

- **Signing up**: organizers share one group link; everyone signs up with just their name (no email, no password,
  no app) and gets a personal link.
- **The draw**: organizers can set pairs that must not draw each other (e.g. couples), then run the draw. Nobody
  draws themselves, and the panel never shows who drew whom: only names and counters.
- **During the game**, each personal page shows:
  - the rules and a countdown to the exchange;
  - wishlists, so each Santa sees what their recipient wants and can mark items as already bought;
  - an anonymous chat with your Santa and with your recipient, where Santas appear under an elf name
    (e.g. *Elfo Zenzerino*);
  - four clues that each Santa writes for their recipient: one unlocks every 3 days at 9:00, the last one on the
    exchange day;
  - your guess about who your Santa is.
- **The exchange night**: organizers close the guesses and start the reveal on a TV. One person at a time: their
  guess, then a slot machine spins and stops on their real Santa. Then the leaderboard.
- **Scoring**: 1 point if you guess your Santa; 1 point as a Santa if your recipient does *not* guess you.

## The pages

| Path | Who | What |
|---|---|---|
| `/<CODICE_GRUPPO>` | everyone | rules and sign-up; after signing up, the personal link |
| `/p/<token>` | each player | their own page: rules, countdown, wishlists, chat, clues, guess; after the reveal, their Santa and the leaderboard |
| `/admin/<ADMIN_TOKEN>` | organizers | panel: players, rules, sign-ups, exclusions, draw, lost links, the exchange night |
| `/admin/<ADMIN_TOKEN>/rivela` | the TV | the reveal: one person per tap, then the leaderboard |
| `/guida` | everyone | the players' guide |
| `/admin/<ADMIN_TOKEN>/guida` | organizers | the organizers' guide |

Personal links are never stored: the database keeps only their SHA-256 hash. A player who loses their link gets
a new one from the panel.

After the draw nobody else can sign up. To add someone, **cancel the draw** in the panel (only while the game is
running, with a double confirmation): the new person signs up with the group link, then you **run the draw**
again. Cancelling deletes the pairs, chats, clues, guesses and "already bought" marks; players, wishlists and
exclusions stay, and everyone sees a notice on their page.

## Run it for your group

You need a Cloudflare account (the free plan is enough), [Wrangler](https://developers.cloudflare.com/workers/wrangler/)
4 and Node 20 or newer.

### Try it locally

```bash
npm test          # pure logic (node --test)
npm run prova     # fresh local D1 + wrangler dev + API tests, then shuts everything down
```

To click through the pages in a browser:

```bash
STATO=$(mktemp -d)
wrangler d1 migrations apply DB --local --persist-to "$STATO"
wrangler dev --port 8787 --persist-to "$STATO" --var ADMIN_TOKEN:admin-prova --var CODICE_GRUPPO:gruppo-prova
# group:  http://127.0.0.1:8787/gruppo-prova
# panel:  http://127.0.0.1:8787/admin/admin-prova
# TV:     http://127.0.0.1:8787/admin/admin-prova/rivela
node scripts/finti.mjs http://127.0.0.1:8787 gruppo-prova 10   # 10 fake players, prints their links
```

### Deploy

Two environments: `prova` (staging) and production. Once:

```bash
wrangler d1 create babbo-segreto
wrangler d1 create babbo-segreto-prova
# put the two database_id values in wrangler.toml (production and [env.prova])
wrangler d1 migrations apply DB --remote
wrangler d1 migrations apply DB --remote --env prova
```

Two Worker secrets per environment:

- `ADMIN_TOKEN`: the panel token. Whoever has it runs the game;
- `CODICE_GRUPPO`: the code in the group link.

Generate them with the same generator used for personal links and keep them in a password manager:

```bash
node --input-type=module -e "import { nuovoToken } from './src/token.js'; console.log(nuovoToken())"
wrangler secret put ADMIN_TOKEN --env prova     # and without --env for production
wrangler secret put CODICE_GRUPPO --env prova
```

Every release, staging first:

```bash
npm test && npm run prova
wrangler deploy --env prova
node scripts/finti.mjs https://secret-santa-prova.<account>.workers.dev <staging-group-code> 10
wrangler deploy
```

The `prova` environment has `CONSENTI_ORA_FINTA=1`, which lets tests fake the current date for the clues;
production does not.

Then open the panel at `/admin/<ADMIN_TOKEN>`, set the rules (budget, date and time, place) and send the group link.
To watch errors live: `wrangler tail secret-santa`.

### Things to adapt before using it

- **Dates in the guides**: `public/guida.html` and `public/guida-admin.html` mention the 2026 dates by hand
  (exchange on 22/12, clues on 13, 16, 19 and 22/12, shutdown by 31/01/2027). The app itself follows the exchange
  date set in the panel; only the guides' text needs editing.
- **Time zone**: clue unlocking and dates use `Europe/Rome` (`src/tempo.js`, `public/`).

### Shutting it down

When the game is over, delete everything in both environments:

```bash
wrangler delete
wrangler delete --env prova
wrangler d1 delete babbo-segreto
wrangler d1 delete babbo-segreto-prova
```

Deleting the databases deletes chats, clues, wishlists and the leaderboard: save anything you want to keep first.

## License

[MIT](LICENSE)
