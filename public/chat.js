// Le due chat (col destinatario e col proprio Babbo), il "letto" e le schede sul telefono.
import { $, $$, el, api, NIENTE_RETE } from '/comune.js';
import { H, stop } from '/sessione.js';

export const VERSI = ['destinatario', 'babbo'];
const chat = { destinatario: { lista: [], nonLetti: 0, primo: true }, babbo: { lista: [], nonLetti: 0, primo: true } };
const VUOTA = { destinatario: 'Ancora nessun messaggio. Scrivi tu: non saprà chi sei.', babbo: 'Il tuo Babbo non ha ancora scritto. Puoi fargli una domanda tu.' };
const ORA = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// dopo un ritiro o un'estrazione rifatta gli id dei messaggi possono ripartire da capo: le chat si ridisegnano intere
export function svuotaChat() {
  for (const v of VERSI) { Object.assign(chat[v], { lista: [], primo: true }); $(`.chat[data-verso=${v}] .messaggi`).replaceChildren(); }
}

export function aggiornaChat(verso, lista, nonLetti, chi) {
  const st = chat[verso], ul = $(`.chat[data-verso=${verso}] .messaggi`);
  const ids = lista.map((m) => m.id);
  const coda = st.lista.every((m, i) => ids[i] === m.id); // solo messaggi nuovi in fondo: si aggiungono senza ridisegnare
  const nuovi = coda ? lista.slice(st.lista.length) : lista;
  if (!coda || !lista.length) ul.replaceChildren();
  $('.vuoto', ul)?.remove();
  const daLeggere = new Set(nonLetti ? lista.filter((m) => !m.mio).slice(-nonLetti).map((m) => m.id) : []);
  for (const m of nuovi) {
    const li = el('li', `msg px ${m.mio ? 'mio' : 'suo'}${coda && !st.primo ? ' nuovo' : ''}${daLeggere.has(m.id) ? ' da-leggere' : ''}`);
    const s = el('small');
    const t = el('time', '', ORA.format(new Date(m.creato)).replace(',', ''));
    t.dateTime = m.creato;
    s.append(el('span', '', chi(m)), t);
    li.append(s, document.createTextNode(m.testo));
    ul.append(li);
  }
  if (!lista.length) ul.append(el('li', 'vuoto', VUOTA[verso]));
  if (nuovi.length) ul.scrollTop = ul.scrollHeight;
  Object.assign(st, { lista, nonLetti, chi, primo: false });
  pallini();
  leggi(verso);
}

$$('.chat').forEach((box) => {
  const verso = box.dataset.verso, form = $('form', box), inp = $('input', form), btn = $('button', form), err = $('.errore', box);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const testo = inp.value.trim();
    if (!testo) return inp.focus();
    btn.disabled = true;
    const x = await api('/api/messaggi', { metodo: 'POST', corpo: { verso, testo }, h: H });
    btn.disabled = false;
    if (x.stato === 401) return stop(401);
    if (x.stato !== 201) {
      err.textContent = x.stato === 400 ? 'Messaggio non valido: al massimo 500 caratteri.'
        : x.stato === 409 ? 'Questa chat adesso non c\'è: ricarica la pagina.' : x.stato ? 'Messaggio non inviato. Riprova.' : NIENTE_RETE;
      return;
    }
    err.textContent = '';
    inp.value = '';
    const st = chat[verso];
    aggiornaChat(verso, [...st.lista, { id: x.dati.id, mio: true, testo, creato: new Date().toISOString() }], st.nonLetti, st.chi);
    inp.focus();
  });
});

// "letto" quando la chat è sullo schermo da un attimo, a pagina visibile
const vista = new IntersectionObserver((voci) => voci.forEach((v) => {
  const verso = v.target.closest('.chat').dataset.verso;
  chat[verso].inVista = v.isIntersecting;
  leggi(verso);
}), { threshold: 0.4 });
$$('.messaggi').forEach((ul) => vista.observe(ul));
export function leggi(verso) {
  const st = chat[verso];
  clearTimeout(st.timer);
  if (!st.inVista || document.visibilityState !== 'visible' || !st.nonLetti || $('#dlg-scoperta').open) return; // non dietro la scoperta
  st.timer = setTimeout(async () => {
    const x = await api('/api/letto', { metodo: 'POST', corpo: { verso, id: st.lista.at(-1).id }, h: H });
    if (x.stato === 401) return stop(401);
    if (x.stato === 204) {
      st.nonLetti = 0; pallini();
      $$(`.chat[data-verso=${verso}] .da-leggere`).forEach((m) => m.classList.remove('da-leggere'));
    }
  }, 1500);
}

/* ----- Schede sul telefono (sul desktop le due parti stanno affiancate) ----- */
const tabs = $$('[role=tab]'), pannelli = [$('#p-dest'), $('#p-babbo')];
let scheda = 0;
function selTab(i, fuoco) {
  scheda = i;
  tabs.forEach((t, j) => { t.setAttribute('aria-selected', i === j); t.tabIndex = i === j ? 0 : -1; pannelli[j].classList.toggle('via', i !== j); });
  $('.schede').dataset.sel = i;
  if (fuoco) tabs[i].focus();
  pallini();
}
tabs.forEach((t, i) => {
  t.onclick = () => selTab(i);
  t.onkeydown = (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') selTab(1 - i, true); };
});
function pallini() {
  VERSI.forEach((v, i) => {
    const n = chat[v].nonLetti;
    $(`.chat[data-verso=${v}] .pallino`).hidden = !n;
    $('.pallino', tabs[i]).hidden = !n || scheda === i;
  });
}
