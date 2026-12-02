import { $, api, NIENTE_RETE, segmento, vestiPagina, fermo, copia, chiedi } from '/comune.js';

const H = { 'X-Admin': segmento(2) };
const main = $('#main');
const conferma = $('#dlg-conferma');
const msgErrore = (x, prima) => (x.stato === 0 ? NIENTE_RETE : x.dati?.errore ? `${prima}: ${x.dati.errore.toLowerCase()}.` : `${prima}. Riprova.`);
vestiPagina();

let regoleCaricate = false;
async function carica() {
  const r = await api('/api/admin', { h: H });
  if (r.stato !== 200) return fermo(main, r.stato);
  // solo questi campi: il pannello non mostra mai chi ha pescato chi
  const { iscrizioniAperte, regole, persone, codiceGruppo } = r.dati;
  main.removeAttribute('aria-busy');
  $('#colonne').hidden = false;

  const link = location.origin + '/' + encodeURIComponent(codiceGruppo ?? '');
  $('#link-gruppo').textContent = link;
  $('#copia-gruppo').onclick = () => copia($('#copia-gruppo'), link);

  const st = $('#stato-iscr');
  st.textContent = iscrizioniAperte ? 'Aperte' : 'Chiuse';
  st.classList.toggle('chiuse', !iscrizioniAperte);
  $('#stato-aiuto').textContent = iscrizioniAperte ? 'Chi ha il link del gruppo può iscriversi.' : 'Nessuno può iscriversi finché non le riapri.';
  const b = $('#cambia-iscr');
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
      if (!(await chiedi(conferma, `Togliere ${p.nome} dal gioco? Il suo link smette di funzionare e la sua lista dei desideri sparisce.`, 'Togli'))) return;
      const x = await api('/api/admin/persone/' + p.id, { metodo: 'DELETE', h: H });
      $('#persone-err').textContent = x.stato === 200 ? '' : msgErrore(x, 'Non tolto');
      carica();
    }),
  );
  li.append(nome, comandi);
  return li;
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

carica();
