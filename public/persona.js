import { $, api, NIENTE_RETE, segmento, vestiPagina, mostraRegole, fermo, istanteRoma, quandoLeggibile } from '/comune.js';

const H = { Authorization: 'Bearer ' + segmento(2) };
const main = $('#main');
vestiPagina();

function mostra({ io, fase, regole, desideri, avviso }) {
  main.removeAttribute('aria-busy');
  $('#ciao').textContent = 'Ciao ' + io.nome.split(' ')[0];
  document.title = 'Babbo segreto · ' + io.nome;
  if (avviso) { $('#avviso-testo').textContent = avviso; $('#avviso').hidden = false; }
  if (fase !== 'iscrizioni') {
    $('#t-attesa').textContent = 'L\'estrazione è fatta';
    $('#attesa-testo').textContent = 'Il resto della pagina arriva a breve: torna qui tra poco.';
  }
  mostraRegole($('#regole'), regole);
  $('#colonne').hidden = false;
  desideri.forEach((d) => riga(d));
  vuota();
  conto(regole.quando);
}

/* ===== Lista dei desideri ===== */
const lista = $('#desideri');
function vuota() {
  const v = $('.vuoto', lista);
  if (lista.children.length === (v ? 1 : 0)) {
    if (!v) lista.append(Object.assign(document.createElement('li'), { className: 'vuoto', textContent: 'Ancora niente: scrivi la prima idea qui sotto.' }));
  } else v?.remove();
}
function riga(d, nuovo = false) {
  const li = document.createElement('li');
  if (nuovo) li.className = 'nuovo';
  const tx = document.createElement('span'); tx.className = 'testo';
  if (d.link) {
    const a = document.createElement('a');
    a.href = d.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = d.testo;
    tx.append(a);
  } else tx.textContent = d.testo;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn panna piccolo px'; b.textContent = 'Togli';
  b.setAttribute('aria-label', 'Togli: ' + d.testo);
  b.onclick = async () => {
    b.disabled = true;
    const x = await api('/api/desideri/' + d.id, { metodo: 'DELETE', h: H });
    if (x.stato === 401) return fermo(main, 401); // link rigenerato o persona tolta mentre la pagina era aperta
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
  if (x.stato === 401) return fermo(main, 401);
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
  if (x.stato === 401) return fermo(main, 401);
  if (x.stato === 204) $('#avviso').hidden = true;
};

$('#home').onclick = () => $('#dlg-home').showModal();

/* ===== Conto alla rovescia allo scambio ===== */
function conto(quando) {
  const fine = istanteRoma(quando);
  if (!fine) return;
  const box = $('#conto');
  $('#conto-titolo').textContent = `Allo scambio di ${quandoLeggibile(quando).toLowerCase()}, mancano`;
  box.hidden = false;
  const tic = () => {
    const ms = fine - Date.now();
    if (ms <= 0) {
      clearInterval(t);
      const p = document.createElement('p'); p.className = 'festa'; p.textContent = 'È il momento dello scambio!';
      box.replaceChildren(p);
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
  const t = setInterval(tic, 1000);
  tic();
}

// per ultimo: i gestori qui sopra sono già agganciati quando la pagina compare
const r = await api('/api/io', { h: H });
if (r.stato !== 200) fermo(main, r.stato);
else mostra(r.dati);
