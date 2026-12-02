// Indizi: quelli usciti del proprio Babbo e quelli da scrivere per il destinatario.
import { $, el, api, NIENTE_RETE } from '/comune.js';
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

// quelli del proprio Babbo: tutte le caselle, come dal lato di chi li scrive; un giorno saltato resta una casella "vuoto"
let selBabbo = null;
export function indiziBabbo(usciti, giorni, chiusi) {
  if (!usciti.some((u) => u.giorno === selBabbo)) selBabbo = usciti.at(-1)?.giorno ?? null;
  if (!cambiato('indiziBabbo', [usciti, giorni, chiusi, selBabbo])) return;
  const ul = $('#indizi-babbo'), box = $('#testo-babbo');
  const scegli = (g) => () => { selBabbo = g; indiziBabbo(usciti, giorni, chiusi); };
  ul.replaceChildren(...giorni.map((g, k) => {
    const n = k + 1, u = usciti.find((x) => x.giorno === g);
    if (chiusi.includes(g)) return casella(n, g, '🔒 alle 9', { spenta: true, etichetta: `${numero(giorni, g)}, si apre ${giornoLungo(g).toLowerCase()} alle 9` });
    if (!u) { const li = casella(n, g, 'vuoto', { etichetta: `${numero(giorni, g)}, nessun indizio` }); li.firstChild.classList.add('vuota'); return li; }
    return casella(n, g, '🔓 aperto', { sel: g === selBabbo, etichetta: `${numero(giorni, g)}, aperto, ${giornoLungo(g)}`, clic: scegli(g) });
  }));
  const u = usciti.find((x) => x.giorno === selBabbo);
  box.replaceChildren(...(u
    ? [el('p', 'giorno', `${numero(giorni, u.giorno)} · ${giornoCorto(u.giorno)}`), el('p', 'testo-indizio', u.testo)]
    : []));
}

// quelli da scrivere per il destinatario: la griglia e un solo editor sotto, per la casella scelta
let selMiei = null, destMiei = null;
const bozze = new Map(); // giorno -> testo scritto e non salvato
export function indiziPerDest(lista, dest) {
  if (destMiei !== dest) { destMiei = dest; bozze.clear(); selMiei = null; }
  if (!lista.some((i) => i.giorno === selMiei)) selMiei = (lista.find((i) => !i.sbloccato) ?? lista.at(-1))?.giorno ?? null;
  if (!cambiato('miei', [dest, selMiei, lista])) return;
  const ul = $('#indizi-miei'), box = $('#editor-miei'), a = document.activeElement, fuoco = a?.id === 'ind-testo' ? [a.selectionStart, a.selectionEnd] : null;
  const giorni = lista.map((i) => i.giorno);
  const scegli = (g) => () => { selMiei = g; indiziPerDest(lista, dest); };
  ul.replaceChildren(...lista.map((i, k) => {
    const base = `${numero(giorni, i.giorno)}, ${giornoLungo(i.giorno)}`;
    const vuota = i.sbloccato && !i.testo;
    const li = casella(k + 1, i.giorno, vuota ? 'vuoto' : i.sbloccato ? '🔓 aperto' : segnoScritto(i.giorno, i.testo),
      { sel: i.giorno === selMiei, etichetta: `${base}, ${vuota ? 'uscito senza indizio' : i.sbloccato ? 'già aperto' : parola(i.giorno, i.testo)}`, clic: scegli(i.giorno) });
    li.firstChild.dataset.base = base;
    if (vuota) li.firstChild.classList.add('vuota');
    return li;
  }));
  const i = lista.find((x) => x.giorno === selMiei);
  if (!i) { box.replaceChildren(el('p', 'vuoto', 'Nessun indizio da scrivere: i giorni degli indizi sono passati.')); return; }
  box.replaceChildren(i.sbloccato ? apertoLetto(i, giorni) : editor(i, giorni));
  if (fuoco) { const t = $('#ind-testo'); t?.focus({ preventScroll: true }); t?.setSelectionRange(...fuoco); }
}
const segnoScritto = (g, salvato) => bozze.has(g) ? 'bozza' : salvato ? 'scritto ✓' : 'da scrivere';
const parola = (g, salvato) => bozze.has(g) ? 'bozza non salvata' : salvato ? 'scritto' : 'da scrivere';
// il segno della casella scelta si aggiorna mentre si scrive o dopo il salvataggio
const aggiornaSegno = (g, salvato) => {
  const b = $('#indizi-miei .casella.scelta');
  if (!b) return;
  b.querySelector('.segno').textContent = segnoScritto(g, salvato);
  b.setAttribute('aria-label', `${b.dataset.base}, ${parola(g, salvato)}`);
};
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
    aggiornaSegno(i.giorno, ta.dataset.salvato);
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
    i.testo = testo || null; // la lista che i click sulle caselle ridisegnano resta aggiornata fino al prossimo giro
    ta.dataset.salvato = ta.value = testo; aggiornaSegno(i.giorno, testo); conta.textContent = `${testo.length}/280`;
    btn.textContent = testo ? 'Salvato!' : 'Tolto';
    $('#annuncio').textContent = testo ? 'Indizio salvato' : 'Indizio tolto';
    setTimeout(() => { btn.textContent = 'Salva'; $('#annuncio').textContent = ''; }, 1800);
  });
  return f;
}
