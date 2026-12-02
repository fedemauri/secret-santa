import { $, api, NIENTE_RETE, segmento, vestiPagina, mostraRegole, copia, fermo } from '/comune.js';

const H = { 'X-Gruppo': segmento(1) };
const main = $('#main');
vestiPagina();

const nome = $('#nome'), err = $('#nome-err');
function sbagliato(testo) {
  err.textContent = testo;
  nome.setAttribute('aria-invalid', 'true');
  nome.focus();
}

$('#iscr-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = nome.value.trim().replace(/\s+/g, ' ');
  if (v.split(' ').length < 2) return sbagliato('Scrivi nome e cognome, per esempio «Chiara Esposito».');
  const btn = $('button[type=submit]', e.target);
  btn.disabled = true;
  const r = await api('/api/iscrizione', { metodo: 'POST', corpo: { nome: v }, h: H });
  btn.disabled = false;
  if (r.stato === 409 || r.stato === 422) return sbagliato(r.dati?.errore === 'doppione'
    ? `C'è già un ${v}: se sei tu e hai perso il link, scrivi a chi organizza.`
    : r.dati?.errore || 'Riprova tra un attimo.');
  if (r.stato === 403) { $('#iscr-form').hidden = true; $('#iscr-chiuse').hidden = false; return; }
  if (r.stato === 400) return sbagliato('Questo nome non va: usa al massimo 60 caratteri.');
  if (r.stato !== 201) return sbagliato(r.stato ? 'Qualcosa non ha funzionato. Riprova tra poco.' : NIENTE_RETE);

  err.textContent = ''; nome.removeAttribute('aria-invalid');
  const link = location.origin + '/p/' + r.dati.token;
  const primo = v.split(' ')[0], ricamo = $('#ok-nome');
  ricamo.textContent = primo + '!';
  ricamo.style.setProperty('--n', [...primo].length + 1);
  $('#link-personale').textContent = link;
  $('#apri').href = $('#dlg-apri').href = link;
  $('#iscr-form').hidden = true;
  const ok = $('#iscr-ok'); ok.hidden = false; ok.classList.add('compari');
  $('#ok-titolo').focus({ preventScroll: true });
  $('#copia').onclick = () => copia($('#copia'), link, $('#annuncio'));
});
$('#home').onclick = () => $('#dlg-home').showModal();

// per ultimo: i gestori qui sopra sono già agganciati quando la pagina compare
const g = await api('/api/gruppo', { h: H });
if (g.stato !== 200) fermo(main, g.stato);
else {
  main.removeAttribute('aria-busy');
  mostraRegole($('#regole'), g.dati.regole);
  $('#regole').hidden = false;
  $('#iscr-box').hidden = false;
  const aperte = g.dati.iscrizioniAperte && g.dati.fase === 'iscrizioni';
  $('#iscr-form').hidden = !aperte;
  $('#iscr-chiuse').hidden = aperte;
  if (g.dati.fase !== 'iscrizioni') $('#iscr-chiuse .sotto').textContent = "Le iscrizioni sono chiuse: l'estrazione è già fatta";
}
