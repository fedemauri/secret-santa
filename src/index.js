import { errore, Errore } from './http.js';
import { leggiGruppo, iscrivi } from './api/gruppo.js';
import { leggiIo, aggiungiDesiderio, cancellaDesiderio, avvisoVisto, segnaPreso, scriviMessaggio, segnaLetto, scriviIndizio, salvaIpotesi } from './api/persona.js';
import { leggiAdmin, salvaRegole, aperteIscrizioni, togliPersona, nuovoLink, salvaEsclusioni, estrazione, annullaEstrazione,
  chiudiIpotesi, avviaRivelazione, avantiRivelazione, leggiRivelazione } from './api/admin.js';
import { ErroreEstrazione } from './estrazione.js';

// [metodo, RegExp, handler(request, env, match)]: i Task successivi aggiungono le rotte /api/*
const rotte = [
  ['GET', /^\/api\/gruppo$/, leggiGruppo],
  ['POST', /^\/api\/iscrizione$/, iscrivi],
  ['GET', /^\/api\/io$/, leggiIo],
  ['POST', /^\/api\/desideri$/, aggiungiDesiderio],
  ['DELETE', /^\/api\/desideri\/(\d+)$/, cancellaDesiderio],
  ['POST', /^\/api\/desideri\/(\d+)\/preso$/, segnaPreso],
  ['POST', /^\/api\/messaggi$/, scriviMessaggio],
  ['POST', /^\/api\/letto$/, segnaLetto],
  ['PUT', /^\/api\/indizi\/([^/]+)$/, scriviIndizio],
  ['POST', /^\/api\/avviso\/visto$/, avvisoVisto],
  ['PUT', /^\/api\/ipotesi$/, salvaIpotesi],
  ['GET', /^\/api\/admin$/, leggiAdmin],
  ['PUT', /^\/api\/admin\/regole$/, salvaRegole],
  ['POST', /^\/api\/admin\/iscrizioni$/, aperteIscrizioni],
  ['DELETE', /^\/api\/admin\/persone\/(\d+)$/, togliPersona],
  ['POST', /^\/api\/admin\/persone\/(\d+)\/link$/, nuovoLink],
  ['PUT', /^\/api\/admin\/esclusioni$/, salvaEsclusioni],
  ['POST', /^\/api\/admin\/estrazione$/, estrazione],
  ['POST', /^\/api\/admin\/estrazione\/annulla$/, annullaEstrazione],
  ['POST', /^\/api\/admin\/ipotesi\/chiudi$/, chiudiIpotesi],
  ['POST', /^\/api\/admin\/rivelazione\/avvia$/, avviaRivelazione],
  ['POST', /^\/api\/admin\/rivelazione\/avanti$/, avantiRivelazione],
  ['GET', /^\/api\/admin\/rivelazione$/, leggiRivelazione],
];

const PAGINE = [
  [/^\/p\/[^/]+$/, '/persona.html'],
  [/^\/admin\/[^/]+$/, '/admin.html'],
  [/^\/admin\/[^/]+\/rivela$/, '/rivela.html'],
  [/^\/admin\/[^/]+\/guida$/, '/guida-admin.html'],
  [/^\/guida$/, '/guida.html'],
];

async function instrada(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;

  if (pathname.startsWith('/api/')) {
    for (const [metodo, re, handler] of rotte) {
      const m = request.method === metodo && pathname.match(re);
      if (m) return await handler(request, env, m);
    }
    return errore(404, 'Non trovato');
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') return errore(404, 'Non trovato');

  let pagina = null;
  if (env.CODICE_GRUPPO && pathname === '/' + env.CODICE_GRUPPO) pagina = '/gruppo.html';
  else if (pathname === '/stile.css' || /^\/[\w-]+\.js$/.test(pathname)) pagina = pathname;
  else for (const [re, file] of PAGINE) if (re.test(pathname)) pagina = file;

  const asset = (file, stato) => env.ASSETS.fetch(new Request(new URL(file, url), request))
    .then((r) => (stato ? new Response(r.body, { status: stato, headers: r.headers }) : r));
  if (pathname === '/') return asset('/home.html');
  if (!pagina) return asset('/home.html', 404); // pagina base, anche per i percorsi sbagliati
  const r = await asset(pagina);
  return r.status === 404 ? asset('/home.html', 404) : r;
}

export default {
  async fetch(request, env) {
    let r;
    try {
      r = await instrada(request, env);
    } catch (e) {
      r = e instanceof Errore ? errore(e.stato, e.message)
        : e instanceof ErroreEstrazione ? errore(422, e.message) : (console.error(e), errore(500, 'Errore interno'));
    }
    const h = new Headers(r.headers);
    h.set('Referrer-Policy', 'no-referrer');
    h.set('X-Robots-Tag', 'noindex, nofollow');
    if (new URL(request.url).pathname.startsWith('/api/')) h.set('Cache-Control', 'no-store');
    return new Response(r.body, { status: r.status, headers: h });
  },
};
