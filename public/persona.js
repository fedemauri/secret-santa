import { $, api, NIENTE_RETE, segmento, vestiPagina, mostraRegole, fermo, istanteRoma, quandoLeggibile, RM, C } from '/comune.js';

const H = { Authorization: 'Bearer ' + segmento(2) };
const main = $('#main');
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const el = (tag, classe, testo) => Object.assign(document.createElement(tag), classe ? { className: classe } : {}, testo === undefined ? {} : { textContent: testo });
const nome1 = (n) => n.split(' ')[0];
vestiPagina();

const AVVISI = {
  destinatario_cambiato: 'Il tuo destinatario è cambiato: qui sotto trovi a chi fai il regalo adesso.',
  babbo_nuovo: 'Hai un Babbo nuovo, con un nome da elfo nuovo: la chat di prima non c\'è più.',
  tutti_e_due: 'Sono cambiati il tuo destinatario e il tuo Babbo: chat e indizi di prima non ci sono più.',
};

// una sezione si ridisegna solo se i suoi dati sono cambiati: così l'aggiornamento non ruba il fuoco a chi scrive
const firme = {};
const cambiato = (k, v) => { const f = JSON.stringify(v); if (firme[k] === f) return false; firme[k] = f; return true; };

let pronta = false, fermato = false;
function stop(stato) { fermato = true; fermo(main, stato); }

function mostra(d) {
  const { io, fase, regole, desideri, avviso, destinatario } = d;
  main.removeAttribute('aria-busy');
  if (!pronta) {
    $('#ciao').textContent = 'Ciao ' + nome1(io.nome);
    document.title = 'Secret Santa · ' + io.nome;
    $('#colonne').hidden = false;
    desideri.forEach((x) => riga(x));
    vuota();
    pronta = true;
  }
  if (cambiato('quando', regole.quando)) conto(regole.quando);
  mostraRegole($('#regole'), regole);
  $('#avviso-testo').textContent = AVVISI[avviso] ?? 'Qualcosa è cambiato nel gioco: dai un\'occhiata qui sotto.';
  $('#avviso').hidden = !avviso;
  $('#attesa').hidden = !!destinatario;
  if (!destinatario && fase !== 'iscrizioni') {
    $('#t-attesa').textContent = 'L\'estrazione è fatta';
    $('#attesa-testo').textContent = 'Il tuo posto nel giro non è ancora pronto. Se resta così, scrivi a chi organizza.';
  }
  $('#gioco').hidden = $('#sono').hidden = !destinatario;
  if (destinatario) gioco(d, avviso);
}

/* ===== Dopo l'estrazione ===== */
function gioco({ io, destinatario: de, babbo, mioElfo, indiziMiei }, avviso) {
  // dopo un ritiro o un'estrazione rifatta gli id dei messaggi possono ripartire da capo: le chat si ridisegnano intere
  if (cambiato('coppie', [avviso, mioElfo, babbo.elfo])) {
    for (const v of VERSI) { Object.assign(chat[v], { lista: [], primo: true }); $(`.chat[data-verso=${v}] .messaggi`).replaceChildren(); }
  }
  $$('#mio-elfo, [data-mio-elfo]').forEach((b) => { b.textContent = mioElfo; });
  $('#dest-nome').textContent = de.nome;
  $$('[data-nome-dest]').forEach((s) => { s.textContent = nome1(de.nome); });
  $$('[data-elfo-babbo]').forEach((s) => { s.textContent = babbo.elfo; });
  $('#in-dest').placeholder = 'Scrivi come ' + mioElfo;
  $('#in-babbo').placeholder = 'Scrivi a ' + babbo.elfo;
  desideriDest(de.desideri);
  aggiornaChat('destinatario', de.chat, de.nonLetti, (m) => (m.mio ? mioElfo : nome1(de.nome)));
  aggiornaChat('babbo', babbo.chat, babbo.nonLetti, (m) => (m.mio ? nome1(io.nome) : babbo.elfo));
  indiziBabbo(babbo.indizi, indiziMiei.filter((i) => !i.sbloccato).map((i) => i.giorno));
  indiziPerDest(indiziMiei, de.nome);
  scoperta(io.id, de.nome);
}

/* ----- Lista del destinatario con «già preso» ----- */
let listaDest = [];
function desideriDest(lista) {
  if (!cambiato('desideri', lista)) return;
  listaDest = lista;
  const ul = $('#dest-desideri');
  ul.replaceChildren(...lista.map(rigaPreso));
  if (!lista.length) ul.append(el('li', 'vuoto', 'La sua lista è ancora vuota. Chiedi in chat: da elfo puoi farlo.'));
}
function rigaPreso(d) {
  const li = el('li');
  const tx = el('span', 'testo');
  if (d.link) {
    const a = el('a', '', d.testo);
    a.href = d.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
    tx.append(a);
  } else tx.textContent = d.testo;
  const b = el('button', 'preso-btn px');
  b.type = 'button';
  b.setAttribute('aria-label', 'Già preso: ' + d.testo);
  const casella = el('span', 'casella'), scritta = el('span', '', 'Già preso');
  casella.setAttribute('aria-hidden', 'true'); scritta.setAttribute('aria-hidden', 'true');
  b.append(casella, scritta);
  const metti = (v) => { li.classList.toggle('preso', v); b.setAttribute('aria-pressed', v); };
  metti(d.preso);
  b.onclick = async () => {
    const nuovo = !d.preso, err = $('#preso-err');
    metti(nuovo); b.disabled = true;
    const x = await api(`/api/desideri/${d.id}/preso`, { metodo: 'POST', corpo: { preso: nuovo }, h: H });
    b.disabled = false;
    if (x.stato === 401) return stop(401);
    if (x.stato === 204) {
      d.preso = nuovo; firme.desideri = JSON.stringify(listaDest);
      err.textContent = '';
      return;
    }
    metti(d.preso);
    err.textContent = x.stato === 404 ? 'Questo desiderio non c\'è più.' : x.stato ? 'Non sono riuscito a segnarlo. Riprova.' : NIENTE_RETE;
  };
  li.append(tx, b);
  return li;
}

/* ----- Le due chat ----- */
const chat = { destinatario: { lista: [], nonLetti: 0, primo: true }, babbo: { lista: [], nonLetti: 0, primo: true } };
const VUOTA = { destinatario: 'Ancora nessun messaggio. Scrivi tu: non saprà chi sei.', babbo: 'Il tuo Babbo non ha ancora scritto. Puoi fargli una domanda tu.' };
const ORA = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function aggiornaChat(verso, lista, nonLetti, chi) {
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
function leggi(verso) {
  const st = chat[verso];
  clearTimeout(st.timer);
  if (!st.inVista || document.visibilityState !== 'visible' || !st.nonLetti || dlg.open) return; // non dietro la scoperta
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
const tabs = $$('[role=tab]'), pannelli = [$('#p-dest'), $('#p-babbo')], VERSI = ['destinatario', 'babbo'];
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

/* ----- Indizi ----- */
const giornoBreve = (g) => `${g.slice(8, 10)}/${g.slice(5, 7)}`;
const GIORNO = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const giornoLungo = (g) => { const s = GIORNO.format(new Date(g + 'T12:00:00Z')); return s[0].toUpperCase() + s.slice(1); };

// quelli del proprio Babbo: usciti a tutta riga, i giorni da venire come caselle chiuse (non dicono se c'è un indizio)
function indiziBabbo(usciti, futuri) {
  if (!cambiato('indiziBabbo', [usciti, futuri])) return;
  const ul = $('#indizi-babbo');
  ul.replaceChildren(
    ...usciti.map((i) => { const li = el('li', 'aperto px'); li.append(el('span', 'giorno', 'Indizio del ' + giornoBreve(i.giorno)), el('span', '', i.testo)); return li; }),
    ...futuri.map((g) => { const li = el('li', 'chiuso px'); li.append(el('span', 'giorno', giornoBreve(g)), el('span', '', 'alle 9')); return li; }),
  );
  if (!ul.children.length) ul.append(el('li', 'vuoto', 'Nessun indizio.'));
}

// quelli da scrivere per il destinatario, uno per giorno
function indiziPerDest(lista, dest) {
  if (!cambiato('miei', [dest, lista.map((i) => [i.giorno, i.sbloccato])])) return;
  const ul = $('#indizi-miei'), fuoco = document.activeElement?.id;
  // testo scritto e non salvato: resta, se il destinatario è lo stesso
  const bozze = ul.dataset.dest === dest ? new Map($$('textarea', ul).filter((t) => t.value !== t.dataset.salvato).map((t) => [t.id, t.value])) : new Map();
  ul.dataset.dest = dest;
  ul.replaceChildren(...lista.map(rigaIndizio));
  $$('textarea', ul).forEach((t) => { if (bozze.has(t.id)) t.value = bozze.get(t.id); });
  if (fuoco && bozze.has(fuoco)) document.getElementById(fuoco)?.focus({ preventScroll: true });
  const primo = $('textarea', ul);
  if (primo) primo.placeholder = 'Per esempio: ho una passione per i formaggi';
  if (!lista.length) ul.append(el('li', 'uscito', 'I giorni degli indizi sono finiti: l\'ultimo era il 21/12.'));
}
function rigaIndizio(i) {
  const li = el('li');
  if (i.sbloccato) {
    li.className = 'uscito';
    li.append(el('span', 'giorno', giornoLungo(i.giorno)), el('span', '', i.testo ?? 'Nessun indizio quel giorno.'));
    return li;
  }
  const f = el('form'); f.noValidate = true;
  const id = 'ind-' + i.giorno;
  const lab = el('label', '', giornoLungo(i.giorno)); lab.htmlFor = id;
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
      if (x.stato === 409) aggiorna();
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

/* ----- Scoperta: la prima volta (e a ogni destinatario nuovo) il pacco si apre ----- */
const dlg = $('#dlg-scoperta'), arena = $('#arena'), rivela = $('#rivela'), premi = $('#premi');
let timer = [], scopertaPer = null, chiave = null, nomeDest = null;
const dopo = (ms, f) => timer.push(setTimeout(f, ms));
function scoperta(id, nome) {
  chiave = 'ss-scoperta-' + id; nomeDest = nome;
  let visto = null;
  try { visto = localStorage.getItem(chiave); } catch {}
  if (visto === nome || scopertaPer === nome) return;
  scopertaPer = nome;
  $('#t-sco').textContent = visto ? 'Hai un destinatario nuovo!' : 'L\'estrazione è fatta!';
  const [n1, ...resto] = nome.split(' '), righe = $$('.riga', rivela);
  righe[0].textContent = n1; righe[1].textContent = resto.join(' ');
  arena.className = 'arena'; rivela.hidden = true; rivela.classList.remove('cuci');
  premi.className = 'premi';
  dlg.showModal();
  if (RM.matches) { premi.textContent = 'Tocca il pacco per aprirlo.'; return; }
  void arena.offsetWidth; arena.classList.add('sferruzza');
  premi.textContent = 'Sto lavorando il tuo pacco a maglia…';
  dopo(1900, () => { arena.classList.replace('sferruzza', 'pronto'); premi.textContent = 'Tocca il pacco per aprirlo'; premi.classList.add('lampeggia'); });
}
$('#apri-regalo').onclick = () => {
  if (arena.classList.contains('trema') || arena.classList.contains('esploso')) return;
  timer.forEach(clearTimeout); timer = [];
  premi.textContent = ''; premi.className = 'premi';
  try { localStorage.setItem(chiave, nomeDest); } catch {}
  const apri = () => { arena.className = 'arena esploso'; rivela.hidden = false; $('.dopo button', rivela).focus({ preventScroll: true }); };
  if (RM.matches) return apri();
  arena.className = 'arena trema';
  dopo(500, () => {
    const l = $('#lampo'); l.classList.remove('via'); void l.offsetWidth; l.classList.add('via');
    esplosione($('#apri-regalo'));
    apri(); rivela.classList.add('cuci');
  });
};
dlg.addEventListener('close', () => { timer.forEach(clearTimeout); timer = []; VERSI.forEach(leggi); });

// esplosione a 8 bit: quadratini che saltano a scatti, dentro il dialogo (sta sopra a tutto)
function esplosione(dove, n = 56) {
  const r = dove.getBoundingClientRect(), col = [C.oro, C.panna, C.rossoVivo, C.bianco, '#3E9B5A'];
  for (let i = 0; i < n; i++) {
    const s = el('span', 'scheggia'), lato = [8, 12, 16][i % 3];
    Object.assign(s.style, { width: lato + 'px', height: lato + 'px', background: col[i % col.length],
      left: r.left + r.width / 2 - lato / 2 + 'px', top: r.top + r.height / 2 - lato / 2 + 'px' });
    dlg.append(s);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.3, d = 110 + Math.random() * 200;
    const dx = Math.round((Math.cos(a) * d) / 8) * 8, dy = Math.round((Math.sin(a) * d) / 8) * 8;
    s.animate([{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${dx}px,${dy}px)`, opacity: 1, offset: 0.7 }, { transform: `translate(${dx}px,${dy + 64}px)`, opacity: 0 }],
      { duration: 1100 + Math.random() * 500, easing: 'steps(9, end)' }).onfinish = () => s.remove();
  }
}

/* ===== La propria lista dei desideri ===== */
const lista = $('#desideri');
function vuota() {
  const v = $('.vuoto', lista);
  if (lista.children.length === (v ? 1 : 0)) {
    if (!v) lista.append(el('li', 'vuoto', 'Ancora niente: scrivi la prima idea qui sotto.'));
  } else v?.remove();
}
function riga(d, nuovo = false) {
  const li = el('li', nuovo ? 'nuovo' : '');
  const tx = el('span', 'testo');
  if (d.link) {
    const a = el('a', '', d.testo);
    a.href = d.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
    tx.append(a);
  } else tx.textContent = d.testo;
  const b = el('button', 'btn panna piccolo px', 'Togli');
  b.type = 'button';
  b.setAttribute('aria-label', 'Togli: ' + d.testo);
  b.onclick = async () => {
    b.disabled = true;
    const x = await api('/api/desideri/' + d.id, { metodo: 'DELETE', h: H });
    if (x.stato === 401) return stop(401); // link rigenerato o persona tolta mentre la pagina era aperta
    if (x.stato === 204 || x.stato === 404) { li.remove(); vuota(); $('#testo').focus(); }
    else { b.disabled = false; $('#des-err').textContent = x.stato ? 'Non sono riuscito a toglierlo. Riprova.' : NIENTE_RETE; }
  };
  li.append(tx, b);
  lista.append(li);
}

$('#form-desiderio').addEventListener('submit', async (e) => {
  e.preventDefault();
  const testo = $('#testo').value.trim(), link = $('#link').value.trim(), err = $('#des-err');
  if (!testo) { err.textContent = 'Scrivi prima il desiderio.'; return $('#testo').focus(); }
  if (link && !/^https?:\/\/\S+$/i.test(link)) { err.textContent = 'Il link deve cominciare con https://'; return $('#link').focus(); }
  const btn = $('button[type=submit]', e.target);
  btn.disabled = true;
  const x = await api('/api/desideri', { metodo: 'POST', corpo: { testo, link: link || null }, h: H });
  btn.disabled = false;
  if (x.stato === 401) return stop(401);
  if (x.stato !== 201) {
    err.textContent = x.stato === 400 ? (x.dati?.errore ?? 'Desiderio non valido') + '.' : x.stato ? 'Non sono riuscito a salvarlo. Riprova.' : NIENTE_RETE;
    return;
  }
  err.textContent = '';
  riga({ id: x.dati.id, testo, link: link || null }, true);
  vuota();
  $('#testo').value = $('#link').value = '';
  $('#testo').focus();
});

/* ===== Avviso (per esempio "il tuo destinatario è cambiato") ===== */
$('#avviso-ok').onclick = async () => {
  const x = await api('/api/avviso/visto', { metodo: 'POST', h: H });
  if (x.stato === 401) return stop(401);
  if (x.stato === 204) $('#avviso').hidden = true;
};

$('#home').onclick = () => $('#dlg-home').showModal();

/* ===== Conto alla rovescia allo scambio ===== */
const CIFRE = [...$('#conto').children].map((n) => n.cloneNode(true)); // per riarmare il conto dopo la festa
let tConto;
function conto(quando) {
  clearInterval(tConto);
  const box = $('#conto'), fine = istanteRoma(quando);
  box.hidden = !fine;
  if (!fine) return;
  box.replaceChildren(...CIFRE.map((n) => n.cloneNode(true)));
  $('#conto-titolo').textContent = `Allo scambio di ${quandoLeggibile(quando).toLowerCase()}, mancano`;
  const tic = () => {
    const ms = fine - Date.now();
    if (ms <= 0) {
      clearInterval(tConto);
      box.replaceChildren(el('p', 'festa', 'È il momento dello scambio!'));
      return;
    }
    const v = { g: Math.floor(ms / 864e5), h: Math.floor(ms / 36e5) % 24, m: Math.floor(ms / 6e4) % 60, s: Math.floor(ms / 1e3) % 60 };
    box.querySelectorAll('.n').forEach((n) => {
      const nv = String(v[n.dataset.u]).padStart(2, '0');
      if (n.textContent === nv) return;
      n.textContent = nv;
      n.classList.remove('scatta'); void n.offsetWidth; n.classList.add('scatta');
    });
  };
  tConto = setInterval(tic, 1000);
  tic();
}

/* ===== Aggiornamento ogni 10 s, solo a pagina visibile ===== */
let inCorso = false;
async function aggiorna() {
  if (fermato || inCorso || document.visibilityState !== 'visible') return;
  inCorso = true;
  const r = await api('/api/io', { h: H });
  inCorso = false;
  if (r.stato === 401) return stop(401);
  if (r.stato === 200 && !fermato) mostra(r.dati); // rete giù o errore passeggero: si riprova al giro dopo
}
setInterval(aggiorna, 10000);
document.addEventListener('visibilitychange', () => { aggiorna(); VERSI.forEach(leggi); });

// per ultimo: i gestori qui sopra sono già agganciati quando la pagina compare
const r = await api('/api/io', { h: H });
if (r.stato !== 200) stop(r.stato);
else mostra(r.dati);
