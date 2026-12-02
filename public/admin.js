import { $, api, NIENTE_RETE, segmento, vestiPagina, fermo, copia, chiedi } from '/comune.js';

const H = { 'X-Admin': segmento(2) };
const main = $('#main');
const conferma = $('#dlg-conferma');
const msgErrore = (x, prima) => (x.stato === 0 ? NIENTE_RETE : x.dati?.errore ? `${prima}: ${x.dati.errore.toLowerCase()}.` : `${prima}. Riprova.`);
vestiPagina();

let regoleCaricate = false, fase = 'iscrizioni', persone = [], esclusioni = [];
async function carica() {
  const r = await api('/api/admin', { h: H });
  if (r.stato !== 200) return fermo(main, r.stato);
  // solo questi campi: il pannello non mostra mai chi ha pescato chi
  const { iscrizioniAperte, regole, codiceGruppo, contatori, rivelazione } = r.dati;
  ({ fase, persone, esclusioni } = r.dati);
  main.removeAttribute('aria-busy');
  $('#colonne').hidden = false;

  const link = location.origin + '/' + encodeURIComponent(codiceGruppo ?? '');
  $('#link-gruppo').textContent = link;
  $('#copia-gruppo').onclick = () => copia($('#copia-gruppo'), link);

  const st = $('#stato-iscr');
  st.textContent = iscrizioniAperte ? 'Aperte' : 'Chiuse';
  st.classList.toggle('chiuse', !iscrizioniAperte);
  const b = $('#cambia-iscr');
  b.hidden = fase !== 'iscrizioni';
  $('#stato-aiuto').textContent = fase !== 'iscrizioni'
    ? "Dopo l'estrazione non si iscrive più nessuno: per aggiungere qualcuno usa «Annulla l'estrazione», fallo iscrivere e rifai l'estrazione."
    : !iscrizioniAperte ? 'Nessuno può iscriversi finché non le riapri.' : 'Chi ha il link del gruppo può iscriversi.';
  b.textContent = iscrizioniAperte ? 'Chiudi le iscrizioni' : 'Riapri le iscrizioni';
  b.onclick = async () => {
    b.disabled = true;
    const x = await api('/api/admin/iscrizioni', { metodo: 'POST', corpo: { aperte: !iscrizioniAperte }, h: H });
    b.disabled = false;
    $('#iscr-err').textContent = x.stato === 200 ? '' : msgErrore(x, 'Non è cambiato niente');
    if (x.stato === 200) carica();
  };

  $('#quanti').textContent = persone.length;
  $('#quanti-u').textContent = persone.length === 1 ? 'iscritto' : 'iscritti';
  const ul = $('#persone');
  ul.replaceChildren(...persone.map(rigaPersona));
  if (!persone.length) ul.append(Object.assign(document.createElement('li'), { className: 'vuoto', textContent: 'Ancora nessuno: manda il link del gruppo.' }));

  const prima = fase === 'iscrizioni';
  $('#prima-est').hidden = !prima;
  $('#dopo-est').hidden = prima;
  $('#rifai-box').hidden = fase !== 'gioco';
  if (prima) mostraEsclusioni();
  else mostraContatori(contatori);
  serata(rivelazione);

  if (!regoleCaricate) { // non sovrascrivere quello che si sta scrivendo dopo un'altra azione
    for (const k of ['budget', 'quando', 'dove', 'testo']) $('#' + k).value = regole[k] ?? '';
    regoleCaricate = true;
  }
}

function rigaPersona(p) {
  const li = document.createElement('li');
  const nome = document.createElement('span'); nome.className = 'testo'; nome.textContent = p.nome;
  const comandi = document.createElement('span'); comandi.className = 'comandi';
  const bottone = (testo, classe, azione) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn piccolo px ' + classe; b.textContent = testo;
    b.setAttribute('aria-label', `${testo}: ${p.nome}`);
    b.onclick = azione;
    return b;
  };
  comandi.append(
    bottone('Nuovo link', 'panna', async () => {
      if (!(await chiedi(conferma, `Fare un link nuovo per ${p.nome}? Quello vecchio smette subito di funzionare.`, 'Fai il link'))) return;
      const x = await api(`/api/admin/persone/${p.id}/link`, { metodo: 'POST', h: H });
      if (x.stato !== 200) { $('#persone-err').textContent = msgErrore(x, 'Link non creato'); return; }
      $('#persone-err').textContent = '';
      const link = location.origin + '/p/' + x.dati.token;
      $('#link-per').textContent = `Mandalo a ${p.nome}: è la sua nuova chiave.`;
      $('#link-nuovo').textContent = link;
      $('#copia-nuovo').onclick = () => copia($('#copia-nuovo'), link, $('#annuncio'));
      $('#dlg-link').showModal();
    }),
    bottone('Togli', 'rosso', async () => {
      const dopoEst = fase === 'iscrizioni' ? '' : ' Chi l\'aveva pescato riceve un altro destinatario.';
      if (!(await chiedi(conferma, `Togliere ${p.nome} dal gioco? Il suo link smette di funzionare e la sua lista dei desideri sparisce.${dopoEst}`, 'Togli'))) return;
      const x = await api('/api/admin/persone/' + p.id, { metodo: 'DELETE', h: H });
      $('#persone-err').textContent = x.stato === 200 ? '' : msgErrore(x, 'Non tolto');
      carica();
    }),
  );
  li.append(nome, comandi);
  return li;
}

/* ===== Coppie da tenere separate (solo prima dell'estrazione) ===== */
function mostraEsclusioni() {
  const nomeDi = new Map(persone.map((p) => [p.id, p.nome]));
  const ul = $('#esclusioni');
  ul.replaceChildren(...esclusioni.map(([a, b], i) => {
    const li = document.createElement('li');
    const testo = `${nomeDi.get(a)} e ${nomeDi.get(b)}`;
    const t = document.createElement('span'); t.className = 'testo'; t.textContent = testo;
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'btn panna piccolo px'; x.textContent = 'Togli';
    x.setAttribute('aria-label', 'Togli la coppia ' + testo);
    x.onclick = () => salvaEsclusioni(esclusioni.filter((_, j) => j !== i));
    li.append(t, x);
    return li;
  }));
  if (!esclusioni.length) ul.append(Object.assign(document.createElement('li'), { className: 'vuoto', textContent: 'Nessuna: chiunque può pescare chiunque.' }));
  for (const sel of [$('#esc-a'), $('#esc-b')]) {
    const prima = sel.value;
    sel.replaceChildren(...[...persone].sort((x, y) => x.nome.localeCompare(y.nome, 'it')).map((p) => new Option(p.nome, p.id)));
    if (persone.some((p) => String(p.id) === prima)) sel.value = prima;
  }
  if (!$('#esc-b').value || $('#esc-b').value === $('#esc-a').value) $('#esc-b').selectedIndex = persone.length > 1 ? 1 : 0;
}

$('#esc-aggiungi').onclick = () => {
  const a = Number($('#esc-a').value), b = Number($('#esc-b').value), err = $('#esc-err');
  if (persone.length < 2) { err.textContent = 'Servono almeno due iscritti.'; return; }
  if (a === b) { err.textContent = 'Scegli due persone diverse.'; return $('#esc-b').focus(); }
  if (esclusioni.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) { err.textContent = 'Questa coppia c\'è già.'; return; }
  salvaEsclusioni([...esclusioni, [a, b]]);
};

async function salvaEsclusioni(lista) {
  const x = await api('/api/admin/esclusioni', { metodo: 'PUT', corpo: lista, h: H });
  $('#esc-err').textContent = x.stato === 200 ? '' : msgErrore(x, 'Coppie non salvate');
  if (x.stato !== 0) carica();
}

/* ===== Estrazione: una volta sola; rifarla cancella il gioco di tutti ===== */
$('#estrai').onclick = async () => {
  if (!(await chiedi(conferma, `Fare l'estrazione adesso tra ${persone.length} persone? Le iscrizioni si chiudono e ognuno scopre a chi fa il regalo.`, 'Fai l\'estrazione'))) return;
  await estrai({}, $('#estrai'), $('#est-err'), 'Estrazione non fatta');
};
$('#rifai').onclick = async () => {
  if (!(await chiedi(conferma, 'Rifare l\'estrazione da capo? Tutti ricevono un destinatario, un Babbo e un nome da elfo nuovi.', 'Sì, da capo'))) return;
  if (!(await chiedi(conferma, 'Si perdono tutte le chat, tutti gli indizi, le ipotesi e le spunte «già preso». Non si torna indietro.', 'Rifai l\'estrazione'))) return;
  await estrai({ rifai: true }, $('#rifai'), $('#rifai-err'), 'Estrazione non rifatta');
};
$('#annulla').onclick = async () => {
  if (!(await chiedi(conferma, 'Annullare l\'estrazione per far entrare qualcuno? Si torna alle iscrizioni e poi si rifà l\'estrazione da capo.', 'Sì, continua'))) return;
  if (!(await chiedi(conferma, 'Si perdono gli abbinamenti, tutte le chat, gli indizi, le ipotesi e le spunte «già preso». Restano gli iscritti, le liste dei desideri e le esclusioni. Non si torna indietro.', 'Annulla l\'estrazione'))) return;
  const btn = $('#annulla');
  btn.disabled = true;
  const x = await api('/api/admin/estrazione/annulla', { metodo: 'POST', corpo: {}, h: H });
  btn.disabled = false;
  $('#annulla-err').textContent = x.stato === 200 ? '' : msgErrore(x, 'Estrazione non annullata');
  if (x.stato !== 0) carica();
};
async function estrai(corpo, btn, err, prima) {
  btn.disabled = true;
  const x = await api('/api/admin/estrazione', { metodo: 'POST', corpo, h: H }); // sempre un corpo JSON: vuoto dà 400
  btn.disabled = false;
  err.textContent = x.stato === 200 ? '' : msgErrore(x, prima);
  if (x.stato !== 0) carica();
}

function mostraContatori(c) {
  const n = persone.length;
  const righe = [[c.conIndizi, 'ha scritto almeno un indizio', 'hanno scritto almeno un indizio'],
    [c.conMessaggi, 'ha scritto almeno un messaggio', 'hanno scritto almeno un messaggio'],
    [c.conIpotesi, 'ha dato la sua ipotesi sul Babbo', 'hanno dato la loro ipotesi sul Babbo']];
  $('#contatori').replaceChildren(...righe.map(([k, uno, tanti]) => {
    const li = document.createElement('li');
    const num = document.createElement('span'); num.className = 'contatore'; num.textContent = k;
    li.append(num, ` su ${n} ${k === 1 ? uno : tanti}`);
    return li;
  }));
}

/* ===== La serata: chiusura delle ipotesi e rivelazione sul televisore ===== */
const RIVELA = location.pathname.replace(/\/$/, '') + '/rivela';
const SERATA = {
  gioco: ['Ipotesi aperte', 'Quando siete tutti insieme, chiudi le ipotesi: nessuno potrà più cambiare la sua.'],
  ipotesi_chiuse: ['Ipotesi chiuse', 'Apri il televisore e avvia la rivelazione: una persona alla volta, poi la classifica.'],
  rivelazione: ['Rivelazione in corso', ''],
  finito: ['Finita', 'Le pagine personali mostrano a tutti il proprio Babbo e la classifica.'],
};
function serata(riv) {
  $('#serata').hidden = !SERATA[fase];
  if (!SERATA[fase]) return;
  const [stato, testo] = SERATA[fase];
  $('#serata-stato').textContent = stato;
  $('#serata-testo').textContent = fase === 'rivelazione'
    ? `Sul televisore: ${riv.indice < 0 ? 'non è ancora uscito nessuno' : `persona ${riv.indice + 1} di ${riv.totale}`}. Se hai chiuso quella pagina, riprendila da qui.`
    : testo;
  $('#chiudi-ipotesi').hidden = fase !== 'gioco';
  $('#avvia-riv').hidden = fase !== 'ipotesi_chiuse';
  const vai = $('#vai-riv');
  vai.hidden = !['rivelazione', 'finito'].includes(fase);
  vai.href = RIVELA;
  vai.textContent = fase === 'finito' ? 'Rivedi la classifica' : 'Riprendi la rivelazione';
}
$('#chiudi-ipotesi').onclick = async () => {
  if (!(await chiedi(conferma, 'Chiudere le ipotesi adesso? Da qui in poi nessuno può più cambiare la sua.', 'Chiudi le ipotesi'))) return;
  await azioneSerata('/api/admin/ipotesi/chiudi', $('#chiudi-ipotesi'), 'Ipotesi non chiuse');
};
$('#avvia-riv').onclick = async () => {
  if (!(await chiedi(conferma, 'Avviare la rivelazione? Si apre la pagina per il televisore: a ogni tocco una persona, prima la sua ipotesi e poi il vero Babbo.', 'Avvia'))) return;
  if (await azioneSerata('/api/admin/rivelazione/avvia', $('#avvia-riv'), 'Rivelazione non avviata')) location.assign(RIVELA);
};
async function azioneSerata(percorso, btn, prima) {
  btn.disabled = true;
  const x = await api(percorso, { metodo: 'POST', corpo: {}, h: H });
  btn.disabled = false;
  $('#serata-err').textContent = x.stato === 200 ? '' : msgErrore(x, prima);
  if (x.stato !== 0) carica();
  return x.stato === 200;
}

$('#form-regole').addEventListener('submit', async (e) => {
  e.preventDefault();
  const corpo = {};
  for (const k of ['budget', 'quando', 'dove', 'testo']) corpo[k] = $('#' + k).value.trim();
  const btn = $('button[type=submit]', e.target);
  btn.disabled = true;
  const x = await api('/api/admin/regole', { metodo: 'PUT', corpo, h: H });
  btn.disabled = false;
  $('#regole-err').textContent = x.stato === 200 ? '' : msgErrore(x, 'Regole non salvate');
  if (x.stato !== 200) return;
  $('#regole-ok').textContent = 'Regole salvate';
  btn.textContent = 'Salvate!';
  setTimeout(() => { btn.textContent = 'Salva le regole'; $('#regole-ok').textContent = ''; }, 1800);
});

// il pannello non si aggiorna da solo: tornando qui dalla pagina del televisore si rilegge a che punto è la rivelazione
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && fase === 'rivelazione') carica(); });
carica();
