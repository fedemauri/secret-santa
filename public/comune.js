// Parti comuni alle pagine: lana a pixel, neve, chiamate all'API, date e regole.
export const $ = (s, el = document) => el.querySelector(s);
export const RM = matchMedia('(prefers-reduced-motion: reduce)');

/* ===== Lana a pixel: ogni carattere di una bitmap diventa una maglia a V in SVG ===== */
export const C = { rosso: '#B3202A', rossoVivo: '#D9433F', verde: '#174A29', panna: '#F4E9D0', oro: '#E8B23A', oroScuro: '#9A6A12', bianco: '#FFF8E8', inchiostro: '#2A0E12' };
const ombra = (hex) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.66).toString(16).padStart(2, '0')).join('');
function maglia(bitmap, pal) {
  const h = bitmap.length, w = bitmap[0].length;
  let s = `<svg xmlns='http://www.w3.org/2000/svg' width='${w * 10}' height='${h * 10}' viewBox='0 0 ${w * 10} ${h * 10}' shape-rendering='crispEdges'><defs><path id='v' d='M.5 .5 4.6 4V9.6L.5 6.1ZM9.5 .5 5.4 4V9.6L9.5 6.1Z'/></defs>`;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = pal[bitmap[y][x]]; if (!c) continue;
    s += `<rect x='${x * 10}' y='${y * 10}' width='10' height='10' fill='${ombra(c)}'/><use href='#v' x='${x * 10}' y='${y * 10}' fill='${c}'/>`;
  }
  return { url: `url("data:image/svg+xml,${encodeURIComponent(s + '</svg>')}")`, w, h };
}
const MOTIVI = {
  renna: ['x.x.x........', '.xxx.........', '..x..........', '.xx..........', 'xxx..........', '..xxxxxxxxx.x', '..xxxxxxxxxx.', '...xxxxxxxxx.', '...x.x...x.x.', '...x.x...x.x.', '...x.x...x.x.'],
  fiocco: ['x..x..x', '.x.x.x.', '..xxx..', 'xxx.xxx', '..xxx..', '.x.x.x.', 'x..x..x'],
  abete: ['....x....', '...xxx...', '..xxxxx..', '...xxx...', '..xxxxx..', '.xxxxxxx.', 'xxxxxxxxx', '....x....', '....x....'],
};
// fascia jacquard: scacchi, riga piena, motivi centrati in 11 righe, riga piena, scacchi
function fascia(motivi) {
  const H = 11, cols = [];
  motivi.forEach(([nome, spazio]) => {
    const bm = MOTIVI[nome], off = Math.floor((H - bm.length) / 2);
    for (let x = 0; x < bm[0].length; x++) cols.push(Array.from({ length: H }, (_, y) => ((bm[y - off] || '')[x] === 'x' ? 'm' : '.')));
    for (let g = 0; g < spazio; g++) cols.push(Array(H).fill('.'));
  });
  const W = cols.length, scacchi = (o) => Array.from({ length: W }, (_, x) => ((x + o) % 2 ? 'b' : 'k')).join('');
  return [scacchi(0), 'b'.repeat(W), '.'.repeat(W), ...Array.from({ length: H }, (_, y) => cols.map((c) => c[y]).join('')), '.'.repeat(W), 'b'.repeat(W), scacchi(1)];
}
const FASCE = {
  renne: () => maglia(fascia([['renna', 3], ['fiocco', 3]]), { '.': C.rosso, m: C.panna, b: C.verde, k: C.panna }),
  abeti: () => maglia(fascia([['abete', 2], ['fiocco', 2]]), { '.': C.verde, m: C.panna, b: C.rosso, k: C.oro }),
};
const ICONE = {
  moneta: () => maglia(['..gggg..', '.gggggg.', 'gggddggg', 'ggdggggg', 'ggdggggg', 'gggddggg', '.gggggg.', '..gggg..'], { g: C.oro, d: C.oroScuro }),
  calendario: () => maglia(['.d....d.', 'rrrrrrrr', 'rrrrrrrr', 'cccccccc', 'cdcdcdcc', 'cccccccc', 'cdcdcccc', 'cccccccc'], { r: C.rossoVivo, c: C.panna, d: C.inchiostro }),
  casa: () => maglia(['...rr...', '..rrrr..', '.rrrrrr.', 'rrrrrrrr', '.cccccc.', '.cggcoc.', '.cggccc.', '.cggccc.'], { r: C.rossoVivo, c: C.panna, g: C.oroScuro, o: C.oro }),
  pacco: () => maglia([
    '....g......g....', '...gGg....gGg...', '...g.gg..gg.g...', '....g.gggg.g....', '.....gggggg.....',
    'rrrrrrrggrrrrrrr', 'rcrrrrrggrrrrrrr', 'RRRRRRRggRRRRRRR', '.rrrrrrggrrrrrR.', '.rcrrrrggrrrrrR.',
    '.rrrrrrggrrrrrR.', '.rrrrrrggrrrrrR.', '.rrrrrrggrrrrrR.', '.rrrrrrggrrrrrR.', '.RRRRRRggRRRRRR.'],
  { r: C.rossoVivo, R: '#A3242C', g: C.oro, G: C.oroScuro, c: C.bianco }),
};

export function vestiPagina() {
  const r = document.documentElement.style;
  r.setProperty('--maglia-rossa', maglia(['.'], { '.': C.rosso }).url);
  r.setProperty('--maglia-verde', maglia(['.'], { '.': C.verde }).url);
  r.setProperty('--maglia-panna', maglia(['.'], { '.': C.panna }).url);
  document.querySelectorAll('[data-fascia]').forEach((el) => {
    const f = FASCE[el.dataset.fascia]();
    el.style.cssText = `--img:${f.url};--cw:${f.w};--ch:${f.h}`;
  });
  document.querySelectorAll('[data-icona]').forEach((i) => i.style.setProperty('--img', ICONE[i.dataset.icona]().url));
  neve();
}

/* ===== Neve a pixel: cade a scatti, su una griglia di 4 px; ferma con movimento ridotto ===== */
function neve() {
  const c = document.createElement('canvas');
  c.className = 'neve'; c.setAttribute('aria-hidden', 'true');
  document.body.append(c);
  const ctx = c.getContext('2d');
  let w, h, fiocchi = [];
  const disegna = () => {
    ctx.clearRect(0, 0, w, h); ctx.fillStyle = 'rgba(255,248,232,.8)';
    for (const f of fiocchi) ctx.fillRect(Math.round(f.x / 4) * 4, Math.round(f.y / 4) * 4, f.r, f.r);
  };
  const misura = () => {
    w = c.width = innerWidth; h = c.height = innerHeight;
    fiocchi = Array.from({ length: Math.round(w / 14) }, () => ({ x: Math.random() * w, y: Math.random() * h, r: Math.random() < 0.3 ? 8 : 4, v: Math.random() < 0.5 ? 4 : 8 }));
    disegna();
  };
  setInterval(() => {
    if (document.hidden || RM.matches) return;
    for (const f of fiocchi) {
      f.y += f.v; if (Math.random() < 0.2) f.x += Math.random() < 0.5 ? -4 : 4;
      if (f.y > h) { f.y = -8; f.x = Math.random() * w; }
    }
    disegna();
  }, 140);
  addEventListener('resize', misura); misura();
}

/* ===== API: { stato, dati }; stato 0 = rete giù ===== */
export async function api(percorso, { metodo = 'GET', corpo, h = {} } = {}) {
  let r;
  try {
    r = await fetch(percorso, {
      method: metodo,
      headers: corpo === undefined ? h : { ...h, 'content-type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    return { stato: 0, dati: null };
  }
  let dati = null; // corpo illeggibile: si tiene lo stato vero, non "rete giù"
  if ((r.headers.get('content-type') ?? '').includes('json')) try { dati = await r.json(); } catch {}
  return { stato: r.status, dati };
}
export const NIENTE_RETE = 'Non riesco a collegarmi. Controlla la connessione e riprova.';

/* il segmento n del percorso, per leggere token e codice dall'indirizzo */
// un % rovinato (link spezzato in chat) dà '' e quindi "Link non valido" dall'API, non una pagina bianca
export function segmento(n) {
  try { return decodeURIComponent(location.pathname.split('/')[n] ?? ''); } catch { return ''; }
}

/* ===== Date: regole.quando è un'ora locale di Roma come "2026-12-22T20:30" ===== */
const RE_QUANDO = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/;
export function istanteRoma(s) {
  if (!RE_QUANDO.test(s ?? '')) return null;
  const prova = new Date(s + 'Z');
  const off = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Rome', timeZoneName: 'longOffset' })
    .formatToParts(prova).find((p) => p.type === 'timeZoneName').value; // "GMT+01:00" o "GMT"
  return new Date(s + (/[+-]\d\d:\d\d/.exec(off)?.[0] ?? 'Z'));
}
const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
export function quandoLeggibile(s) {
  const m = RE_QUANDO.exec(s ?? '');
  if (!m) return '';
  const [, a, me, g, hh, mm] = m;
  const giorno = GIORNI[new Date(Date.UTC(+a, me - 1, +g)).getUTCDay()];
  return `${giorno[0].toUpperCase() + giorno.slice(1)} ${g}/${me}, ore ${hh}:${mm}`;
}

/* ===== Regole: riempie .regole e .nota già presenti nella pagina ===== */
export function mostraRegole(box, regole) {
  const vals = { budget: regole.budget, quando: quandoLeggibile(regole.quando), dove: regole.dove };
  box.querySelectorAll('[data-regola]').forEach((b) => { b.textContent = vals[b.dataset.regola]?.trim() || 'Da decidere'; });
  const nota = box.querySelector('.nota');
  nota.textContent = regole.testo ?? '';
  nota.hidden = !regole.testo?.trim();
}

/* ===== Copia negli appunti con conferma sul pulsante ===== */
export async function copia(btn, testo, annuncio) {
  const s = btn.querySelector('span') ?? btn, prima = s.textContent;
  let ok = true;
  try { await navigator.clipboard.writeText(testo); } catch { ok = false; }
  s.textContent = ok ? 'Copiato!' : 'Copialo a mano';
  if (annuncio) annuncio.textContent = ok ? 'Link copiato' : 'Copia non riuscita: seleziona il link e copialo a mano';
  setTimeout(() => { s.textContent = prima; }, 1800);
}

/* ===== Pagina che non si apre: al posto del contenuto, una toppa sola ===== */
export function fermo(main, stato) {
  const [titolo, testo] = stato === 401 || stato === 403 ? ['Questo link non va', 'Link non valido: scrivi a chi organizza.']
    : stato === 0 ? ['Niente rete', NIENTE_RETE] : ['Qualcosa non va', 'La pagina non si è caricata. Riprova tra poco.'];
  main.replaceChildren();
  main.removeAttribute('aria-busy');
  const t = document.createElement('div'); t.className = 'toppa px compari';
  const h = document.createElement('h2'); h.textContent = titolo;
  const p = document.createElement('p'); p.className = 'sotto'; p.textContent = testo;
  t.append(h, p); main.append(t);
}

/* ===== Conferma in stile maglione; risolve true o false ===== */
export function chiedi(dlg, testo, si) {
  dlg.querySelector('[data-domanda]').textContent = testo;
  dlg.querySelector('[value=si]').textContent = si;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((ok) => dlg.addEventListener('close', () => ok(dlg.returnValue === 'si'), { once: true }));
}
