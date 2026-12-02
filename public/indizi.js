// Indizi: quelli usciti del proprio Babbo e quelli da scrivere per il destinatario.
import { $, $$, el, api, NIENTE_RETE } from '/comune.js';
import { H, stop, cambiato, chiediAggiornamento } from '/sessione.js';

const giornoBreve = (g) => `${g.slice(8, 10)}/${g.slice(5, 7)}`;
const GIORNO = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const giornoLungo = (g) => { const s = GIORNO.format(new Date(g + 'T12:00:00Z')); return s[0].toUpperCase() + s.slice(1); };

const numero = (giorni, g) => giorni.includes(g) ? `Indizio ${giorni.indexOf(g) + 1} di ${giorni.length}` : 'Indizio';
const SETT = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'short' });
const giornoCorto = (g) => `${SETT.format(new Date(g + 'T12:00:00Z')).replace('.', '')} ${giornoBreve(g)}`;

// una casella: bottone con numero grande, data breve e un segno di stato
function casella(n, g, segno, { sel, spenta, etichetta, clic }) {
  const li = el('li'), b = el('button', 'casella px' + (spenta ? ' chiusa' : ''));
  b.type = 'button'; b.setAttribute('aria-label', etichetta);
  b.append(el('span', 'num', String(n)), el('span', 'data', giornoCorto(g)), el('span', 'segno', segno));
  if (clic) { b.setAttribute('aria-pressed', String(sel)); b.addEventListener('click', clic); } else b.disabled = true;
  if (sel) b.classList.add('scelta');
  li.append(b);
  return li;
}

// quelli del proprio Babbo: caselle per gli indizi usciti con testo e per i giorni ancora chiusi; i giorni aperti
// senza indizio non si mostrano (non si vede se il Babbo ne ha saltato uno)
let selBabbo = null;
export function indiziBabbo(usciti, giorni, chiusi) {
  const ultimo = usciti.at(-1)?.giorno ?? null;
  if (!usciti.some((u) => u.giorno === selBabbo)) selBabbo = ultimo;
  if (!cambiato('indiziBabbo', [usciti, giorni, chiusi, selBabbo])) return;
  const ul = $('#indizi-babbo'), box = $('#testo-babbo');
  const scegli = (g) => () => { selBabbo = g; indiziBabbo(usciti, giorni, chiusi); };
  // numeri progressivi sulle caselle mostrate: i "buchi" dei giorni saltati non si vedono
  const tutti = [...usciti.map((u) => u.giorno), ...chiusi], nr = (g) => tutti.indexOf(g) + 1;
  ul.replaceChildren(
    ...usciti.map((u) => casella(nr(u.giorno), u.giorno, '🔓 aperto', { sel: u.giorno === selBabbo, etichetta: `Indizio ${nr(u.giorno)}, aperto, ${giornoLungo(u.giorno)}`, clic: scegli(u.giorno) })),
    ...chiusi.map((g) => casella(nr(g), g, '🔒 alle 9', { spenta: true, etichetta: `Indizio ${nr(g)}, si apre ${giornoLungo(g).toLowerCase()} alle 9` })),
  );
  const u = usciti.find((x) => x.giorno === selBabbo);
  box.replaceChildren(...(u
    ? [el('p', 'giorno', `Indizio ${nr(u.giorno)} · ${giornoCorto(u.giorno)}`), el('p', 'testo-indizio', u.testo)]
    : [el('p', 'vuoto', chiusi.length ? 'Il primo indizio arriva alle 9 del suo giorno.' : 'Nessun indizio.')]));
}

// quelli da scrivere per il destinatario: la griglia e un solo editor sotto, per la casella scelta
let selMiei = null, destMiei = null;
const bozze = new Map(); // giorno -> testo scritto e non salvato
export function indiziPerDest(lista, dest) {
  if (destMiei !== dest) { destMiei = dest; bozze.clear(); selMiei = null; }
  if (!lista.some((i) => i.giorno === selMiei)) selMiei = (lista.find((i) => !i.sbloccato) ?? lista.at(-1))?.giorno ?? null;
  if (!cambiato('miei', [dest, selMiei, lista])) return;
  const ul = $('#indizi-miei'), box = $('#editor-miei'), fuoco = document.activeElement?.id === 'ind-testo';
  const giorni = lista.map((i) => i.giorno);
  const scegli = (g) => () => { selMiei = g; indiziPerDest(lista, dest); };
  ul.replaceChildren(...lista.map((i, k) => casella(k + 1, i.giorno,
    i.sbloccato ? '🔓 aperto' : (bozze.get(i.giorno) ?? i.testo) ? 'scritto ✓' : 'da scrivere',
    { sel: i.giorno === selMiei, etichetta: `${numero(giorni, i.giorno)}, ${giornoLungo(i.giorno)}, ${i.sbloccato ? 'già aperto' : i.testo ? 'scritto' : 'da scrivere'}`, clic: scegli(i.giorno) })));
  const i = lista.find((x) => x.giorno === selMiei);
  if (!i) { box.replaceChildren(el('p', 'vuoto', 'Nessun indizio da scrivere: i giorni degli indizi sono passati.')); return; }
  box.replaceChildren(i.sbloccato ? apertoLetto(i, giorni) : editor(i, giorni));
  if (fuoco) $('#ind-testo')?.focus({ preventScroll: true });
}
function apertoLetto(i, giorni) {
  const d = el('div');
  d.append(el('p', 'giorno', `${numero(giorni, i.giorno)} · ${giornoCorto(i.giorno)} · uscito`), el('p', 'testo-indizio', i.testo ?? 'Nessun indizio quel giorno.'));
  return d;
}
function editor(i, giorni) {
  const f = el('form'); f.noValidate = true;
  const lab = el('label', 'giorno', `${numero(giorni, i.giorno)} · si apre ${giornoCorto(i.giorno)} alle 9`); lab.htmlFor = 'ind-testo';
  const ta = el('textarea', 'ingresso px'); ta.id = 'ind-testo'; ta.maxLength = 280; ta.rows = 3;
  ta.placeholder = 'Per esempio: ho una passione per i formaggi';
  ta.dataset.salvato = i.testo ?? ''; ta.value = bozze.get(i.giorno) ?? i.testo ?? '';
  const conta = el('span', 'conta', `${ta.value.length}/280`);
  const fila = el('div', 'riga-salva'), btn = el('button', 'btn verde piccolo px', 'Salva'), err = el('p', 'errore');
  err.setAttribute('role', 'alert');
  fila.append(btn, conta, err);
  f.append(lab, ta, fila);
  ta.addEventListener('input', () => {
    conta.textContent = `${ta.value.length}/280`;
    if (ta.value !== ta.dataset.salvato) bozze.set(i.giorno, ta.value); else bozze.delete(i.giorno);
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const testo = ta.value.trim();
    btn.disabled = true;
    const x = await api('/api/indizi/' + i.giorno, { metodo: 'PUT', corpo: { testo }, h: H });
    btn.disabled = false;
    if (x.stato === 401) return stop(401);
    if (x.stato !== 204) {
      err.textContent = x.stato === 409 ? 'Questo indizio è già uscito: non si cambia più.'
        : x.stato === 400 ? 'Indizio non valido: al massimo 280 caratteri.' : x.stato ? 'Non salvato. Riprova.' : NIENTE_RETE;
      if (x.stato === 409) chiediAggiornamento();
      return;
    }
    err.textContent = '';
    bozze.delete(i.giorno);
    ta.dataset.salvato = ta.value = testo; conta.textContent = `${testo.length}/280`;
    btn.textContent = testo ? 'Salvato!' : 'Tolto';
    $('#annuncio').textContent = testo ? 'Indizio salvato' : 'Indizio tolto';
    setTimeout(() => { btn.textContent = 'Salva'; $('#annuncio').textContent = ''; }, 1800);
  });
  return f;
}
