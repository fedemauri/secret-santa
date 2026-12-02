import { $, $$, el, api, NIENTE_RETE, vestiPagina, mostraRegole, istanteRoma, quandoLeggibile, RM, esplosione } from '/comune.js';
import { H, firme, cambiato, stop, fermato } from '/sessione.js';
import { VERSI, svuotaChat, aggiornaChat, leggi } from '/chat.js';
import { indiziBabbo, indiziPerDest } from '/indizi.js';
import { ipotesi } from '/ipotesi.js';

const main = $('#main');
const nome1 = (n) => n.split(' ')[0];
vestiPagina();

const AVVISI = {
  destinatario_cambiato: 'Il tuo destinatario è cambiato: qui sotto trovi a chi fai il regalo adesso.',
  babbo_nuovo: 'Hai un Babbo nuovo, con un nome da elfo nuovo: la chat di prima non c\'è più.',
  tutti_e_due: 'Sono cambiati il tuo destinatario e il tuo Babbo: chat e indizi di prima non ci sono più.',
  estrazione_rifatta: 'L\'estrazione è stata rifatta da capo: guarda chi hai pescato adesso (può anche essere la stessa persona). Chat e indizi ripartono da zero.',
  estrazione_annullata: 'L\'estrazione è stata annullata per far entrare qualcun altro: tra poco si rifà. Chat e indizi ripartono da zero.',
};
const AVVISO_RIFATTA = 'L\'estrazione è stata rifatta per far entrare qualcun altro: chat e indizi ripartono da zero.';

let pronta = false;
const TITOLO_ATTESA = $('#t-attesa').textContent, TESTO_ATTESA = $('#attesa-testo').textContent;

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
  $('#avviso-testo').textContent = (avviso === 'estrazione_annullata' && destinatario ? AVVISO_RIFATTA : AVVISI[avviso]) ?? 'Qualcosa è cambiato nel gioco: dai un\'occhiata qui sotto.';
  $('#avviso').hidden = !avviso;
  $('#attesa').hidden = !!destinatario;
  if (!destinatario) { // anche dopo un'estrazione annullata: niente chat e coppie di prima, la scoperta si rifà
    delete firme.coppie; scopertaPer = null;
    $('#t-attesa').textContent = TITOLO_ATTESA; $('#attesa-testo').textContent = TESTO_ATTESA;
  }
  // la scoperta ricordata riguardava l'estrazione di prima: dopo un'annullata si rivede
  if (!destinatario && avviso === 'estrazione_annullata') try { localStorage.removeItem('ss-scoperta-' + io.id); } catch {}
  if (!destinatario && fase !== 'iscrizioni') {
    $('#t-attesa').textContent = 'L\'estrazione è fatta';
    $('#attesa-testo').textContent = 'Il tuo posto nel giro non è ancora pronto. Se resta così, scrivi a chi organizza.';
  }
  $('#gioco').hidden = $('#sono').hidden = !destinatario;
  if (destinatario) gioco(d, avviso);
}

/* ===== Dopo l'estrazione ===== */
function gioco(d, avviso) {
  const { io, destinatario: de, babbo, mioElfo, indiziMiei } = d;
  if (cambiato('coppie', [avviso, mioElfo, babbo.elfo])) svuotaChat();
  $$('#mio-elfo, [data-mio-elfo]').forEach((b) => { b.textContent = mioElfo; });
  $('#dest-nome').textContent = de.nome;
  $$('[data-nome-dest]').forEach((s) => { s.textContent = nome1(de.nome); });
  $$('[data-elfo-babbo]').forEach((s) => { s.textContent = babbo.elfo; });
  $('#in-dest').placeholder = 'Scrivi come ' + mioElfo;
  $('#in-babbo').placeholder = 'Scrivi a ' + babbo.elfo;
  desideriDest(de.desideri);
  aggiornaChat('destinatario', de.chat, de.nonLetti, (m) => (m.mio ? mioElfo : nome1(de.nome)));
  aggiornaChat('babbo', babbo.chat, babbo.nonLetti, (m) => (m.mio ? nome1(io.nome) : babbo.elfo));
  indiziBabbo(babbo.indizi, indiziMiei.map((i) => i.giorno), indiziMiei.filter((i) => !i.sbloccato).map((i) => i.giorno));
  indiziPerDest(indiziMiei, de.nome);
  ipotesi(d);
  scoperta(io.id, de.nome, mioElfo, avviso);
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

/* ----- Scoperta: la prima volta (e a ogni destinatario nuovo) il pacco si apre ----- */
const dlg = $('#dlg-scoperta'), arena = $('#arena'), rivela = $('#rivela'), premi = $('#premi');
let timer = [], scopertaPer = null, chiave = null, nomeDest = null;
const dopo = (ms, f) => timer.push(setTimeout(f, ms));
function scoperta(id, nome, elfo, avviso) {
  chiave = 'ss-scoperta-' + id; nomeDest = nome + '|' + elfo; // l'elfo cambia a ogni estrazione: la scoperta si rivede
  let visto = null;
  try { visto = localStorage.getItem(chiave); } catch {}
  if (visto === nomeDest || scopertaPer === nomeDest) return;
  scopertaPer = nomeDest;
  // dopo un rifai o un annullamento il destinatario può essere lo stesso di prima: niente "nuovo"
  $('#t-sco').textContent = !visto ? 'L\'estrazione è fatta!' : ['estrazione_rifatta', 'estrazione_annullata'].includes(avviso) ? 'Nuova estrazione!' : 'Hai un destinatario nuovo!';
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
    esplosione($('#apri-regalo'), 56, dlg); // dentro il dialogo: sta sopra a tutto
    apri(); rivela.classList.add('cuci');
  });
};
dlg.addEventListener('close', () => { timer.forEach(clearTimeout); timer = []; VERSI.forEach(leggi); });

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
  const testo = $('#testo').value.trim(), err = $('#des-err');
  let link = $('#link').value.trim();
  if (link && !/^[a-z][\w+.-]*:/i.test(link) && /\.\S/.test(link)) link = 'https://' + link; // «www.amazon.it/…» scritto a mano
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
addEventListener('ss-aggiorna', aggiorna);
document.addEventListener('visibilitychange', () => { aggiorna(); VERSI.forEach(leggi); });

// per ultimo: i gestori qui sopra sono già agganciati quando la pagina compare
const r = await api('/api/io', { h: H });
if (r.stato !== 200) stop(r.stato);
else mostra(r.dati);
