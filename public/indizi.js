// Indizi: quelli usciti del proprio Babbo e quelli da scrivere per il destinatario.
import { $, $$, el, api, NIENTE_RETE } from '/comune.js';
import { H, stop, cambiato, chiediAggiornamento } from '/sessione.js';

const giornoBreve = (g) => `${g.slice(8, 10)}/${g.slice(5, 7)}`;
const GIORNO = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const giornoLungo = (g) => { const s = GIORNO.format(new Date(g + 'T12:00:00Z')); return s[0].toUpperCase() + s.slice(1); };

const numero = (giorni, g) => giorni.includes(g) ? `Indizio ${giorni.indexOf(g) + 1} di ${giorni.length}` : 'Indizio';

// quelli del proprio Babbo: usciti a tutta riga, i giorni da venire come caselle chiuse (non dicono se c'è un indizio)
// `mancano`: solo i giorni ancora chiusi, così non si vede se un giorno già aperto è stato saltato
export function indiziBabbo(usciti, giorni, mancano) {
  if (!cambiato('indiziBabbo', [usciti, giorni, mancano])) return;
  const ul = $('#indizi-babbo');
  ul.replaceChildren(
    ...usciti.map((i) => { const li = el('li', 'aperto px'); li.append(el('span', 'giorno', `${numero(giorni, i.giorno)} (${giornoBreve(i.giorno)})`), el('span', '', i.testo)); return li; }),
    ...(mancano > 0 ? [el('li', 'chiuso resto px', mancano === 1 ? 'Ne manca ancora 1, alle 9 del suo giorno.' : `Ne mancano ancora ${mancano}, alle 9 del loro giorno.`)] : []),
  );
  if (!usciti.length && !mancano) ul.append(el('li', 'vuoto', 'Nessun indizio.'));
}

// quelli da scrivere per il destinatario, uno per giorno
export function indiziPerDest(lista, dest) {
  if (!cambiato('miei', [dest, lista.map((i) => [i.giorno, i.sbloccato])])) return;
  const ul = $('#indizi-miei'), fuoco = document.activeElement?.id;
  // testo scritto e non salvato: resta, se il destinatario è lo stesso
  const bozze = ul.dataset.dest === dest ? new Map($$('textarea', ul).filter((t) => t.value !== t.dataset.salvato).map((t) => [t.id, t.value])) : new Map();
  ul.dataset.dest = dest;
  ul.replaceChildren(...lista.map((i) => rigaIndizio(i, numero(lista.map((x) => x.giorno), i.giorno))));
  $$('textarea', ul).forEach((t) => { if (bozze.has(t.id)) t.value = bozze.get(t.id); });
  if (fuoco && bozze.has(fuoco)) document.getElementById(fuoco)?.focus({ preventScroll: true });
  const primo = $('textarea', ul);
  if (primo) primo.placeholder = 'Per esempio: ho una passione per i formaggi';
  if (!lista.length) ul.append(el('li', 'uscito', 'Nessun indizio da scrivere: i giorni degli indizi sono passati.'));
}
function rigaIndizio(i, n) {
  const li = el('li');
  if (i.sbloccato) {
    li.className = 'uscito';
    li.append(el('span', 'giorno', `${n} — ${giornoLungo(i.giorno)}`), el('span', '', i.testo ?? 'Nessun indizio quel giorno.'));
    return li;
  }
  const f = el('form'); f.noValidate = true;
  const id = 'ind-' + i.giorno;
  const lab = el('label', '', `${n} — si apre ${giornoLungo(i.giorno).toLowerCase()} alle 9`); lab.htmlFor = id;
  const ta = el('textarea', 'ingresso px'); ta.id = id; ta.maxLength = 280; ta.rows = 2; ta.value = ta.dataset.salvato = i.testo ?? '';
  const fila = el('div', 'riga-salva'), btn = el('button', 'btn verde piccolo px', 'Salva'), err = el('p', 'errore');
  err.setAttribute('role', 'alert');
  fila.append(btn, err);
  f.append(lab, ta, fila);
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
    ta.dataset.salvato = ta.value = testo;
    btn.textContent = testo ? 'Salvato!' : 'Tolto';
    $('#annuncio').textContent = testo ? 'Indizio salvato' : 'Indizio tolto';
    setTimeout(() => { btn.textContent = 'Salva'; $('#annuncio').textContent = ''; }, 1800);
  });
  li.append(f);
  return li;
}
