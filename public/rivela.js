// La rivelazione sul televisore: a ogni tocco una persona (prima la sua ipotesi, poi il vero Babbo allo slot), alla fine la classifica.
import { $, el, api, segmento, vestiPagina, fermo, esplosione, slot, tabellaRecord } from '/comune.js';

const H = { 'X-Admin': segmento(2) };
const aChi = (nome) => (/^[aàá]/i.test(nome) ? 'ad ' : 'a ') + nome; // «+1 ad Anna», «+1 a Elena»
const main = $('#main'), btn = $('#tv-avanti'), PANNELLO = location.pathname.replace(/\/rivela\/?$/, '');
vestiPagina();

// indice: l'ultima persona uscita (-1 nessuna), come la conosce il server; occupato: richiesta o animazione in corso
let indice = -1, totale = 0, nomi = [], passo = null, svelato = false, fine = false, occupato = false;

// pagina ferma (link sbagliato, niente rete all'apertura): i tocchi non chiamano più l'API
const ferma = (stato) => { fine = true; fermo(main, stato); };
const vedi = (id) => ['#tv-intro', '#tv-persona', '#tv-classifica', '#tv-msg'].forEach((s) => { $(s).hidden = s !== id; });
const annuncia = (t) => { $('#tv-annuncio').textContent = t; };
const aiuto = (t) => { $('#aiuto-tv').textContent = t || 'Tocca lo schermo, oppure premi la barra spaziatrice o la freccia a destra.'; };
function lampo() {
  const l = $('#lampo');
  l.classList.remove('via'); void l.offsetWidth; l.classList.add('via');
}
function contatore() {
  $('#tv-giocatore').textContent = fine ? 'Partita finita' : indice < 0 ? `${totale} persone` : `Persona ${indice + 1} di ${totale}`;
  $('#pips').replaceChildren(...Array.from({ length: totale }, (_, j) => el('i', fine || j < indice ? 'fatto' : j === indice ? 'ora' : '')));
}

/* ===== Stato dal server: all'apertura, dopo un ricaricamento o un 409 ===== */
async function sincronizza() {
  const a = await api('/api/admin', { h: H });
  if (a.stato !== 200) return a.stato;
  const { fase, persone, rivelazione: riv } = a.dati;
  main.removeAttribute('aria-busy');
  nomi = persone.map((p) => p.nome);
  passo = null; svelato = false; fine = false;
  btn.hidden = $('#aiuto-tv').hidden = false;
  if (!riv) { // ancora in gioco o con le ipotesi chiuse
    fine = true;
    messaggio('Non è ancora il momento', fase === 'ipotesi_chiuse' ? 'Avvia la rivelazione dal pannello.' : 'Prima chiudi le ipotesi dal pannello, poi avvia la rivelazione.');
    return 200;
  }
  ({ indice, totale } = riv);
  if (fase === 'rivelazione' && indice < 0) { intro(); return 200; }
  const r = await api('/api/admin/rivelazione', { h: H });
  if (r.stato !== 200) return r.stato;
  if (r.dati.classifica) classifica(r.dati.classifica, false);
  else mostraPasso(r.dati.passo); // la persona attuale di nuovo, col Babbo ancora coperto
  return 200;
}

function messaggio(titolo, testo) {
  vedi('#tv-msg');
  $('#msg-titolo').textContent = titolo;
  $('#msg-testo').textContent = testo;
  Object.assign($('#msg-link'), { href: PANNELLO, hidden: false });
  btn.hidden = true;
  $('#aiuto-tv').hidden = true;
  $('#tv-giocatore').textContent = '';
}

function intro() {
  vedi('#tv-intro');
  $('#intro-testo').textContent = `${totale} persone, una alla volta: prima la sua ipotesi, poi il vero Babbo.`;
  btn.textContent = 'Comincia';
  contatore();
}

/* ===== Una persona: nome e ipotesi; il Babbo resta coperto fino al tocco dopo ===== */
function mostraPasso(p) {
  passo = p; svelato = false;
  vedi('#tv-persona');
  const box = $('#tv-persona');
  box.classList.remove('entra'); void box.offsetWidth; box.classList.add('entra');
  $('#tv-nome').textContent = p.nome;
  const pv = $('#tv-pensava');
  if (p.ipotesi) pv.replaceChildren('Pensava che il suo Babbo fosse ', el('b', '', p.ipotesi));
  else pv.textContent = 'Non ha dato nessuna ipotesi';
  $('#slot').className = 'slot px';
  $('#tv-elfo').textContent = 'Il suo vero Babbo era…';
  $('#slot-nome').textContent = '? ? ?';
  Object.assign($('#tv-verdetto'), { className: 'verdetto px coperto', textContent: '\u00a0' }); // tiene il posto: il palco non salta
  btn.textContent = 'Svela';
  annuncia(`${p.nome}. ${pv.textContent}.`);
  contatore();
}

function svela() {
  occupato = true; svelato = true;
  const p = passo, s = $('#slot'), n = $('#slot-nome'), v = $('#tv-verdetto');
  s.className = 'slot px gira';
  btn.textContent = '…';
  slot(n, nomi, p.babbo ?? 'Nessuno', () => {
    s.className = 'slot px vinto';
    v.className = 'verdetto px entra ' + (p.indovinato ? 'si' : 'no');
    v.textContent = p.indovinato ? `Indovinato! +1 ${aChi(p.nome)}` : p.babbo ? `Babbo perfetto! +1 ${aChi(p.babbo)}` : 'Nessun punto';
    lampo();
    esplosione(n, p.indovinato ? 80 : 56);
    annuncia(`Il suo Babbo era ${p.babbo ?? 'nessuno'}. ${v.textContent}`);
    btn.textContent = indice + 1 < totale ? 'Prossimo' : 'Classifica';
    occupato = false;
  });
}

function classifica(lista, festa) {
  fine = true; passo = null;
  vedi('#tv-classifica');
  const ol = $('#tabella');
  tabellaRecord(ol, lista);
  ol.classList.toggle('due', lista.length > 8); // in due colonne sul televisore, per stare in uno schermo
  ol.style.setProperty('--righe', Math.ceil(lista.length / 2));
  btn.hidden = true;
  aiuto('');
  $('#aiuto-tv').hidden = true;
  contatore();
  annuncia('Tabella dei record. ' + lista.slice(0, 3).map((p) => `${p.nome}, ${p.punti} ${p.punti === 1 ? 'punto' : 'punti'}`).join('; ') + '.');
  if (festa) { lampo(); esplosione($('#tv-classifica h2'), 96); }
}

/* ===== Avanti: tocco, barra spaziatrice, freccia; un passo alla volta, mai due ===== */
async function avanti() {
  if (occupato || fine) return;
  if (passo && !svelato) return svela();
  occupato = true;
  aiuto('');
  const x = await api('/api/admin/rivelazione/avanti', { metodo: 'POST', corpo: { indice }, h: H });
  if (x.stato === 200 && x.dati?.passo) { indice++; mostraPasso(x.dati.passo); }
  else if (x.stato === 200 && x.dati?.classifica) classifica(x.dati.classifica, true);
  else if (x.stato === 403) ferma(403);
  else {
    // 409: un altro schermo è andato avanti, o un tocco è arrivato due volte; si riparte da quello che sa il server
    const s = x.stato === 409 ? await sincronizza() : x.stato;
    if (s === 403) ferma(403);
    else if (s !== 200) aiuto(s ? 'Qualcosa non è andato: tocca di nuovo per riprovare.' : 'Niente rete: controlla il Wi-Fi e tocca di nuovo.');
  }
  occupato = false;
}

document.addEventListener('click', (e) => { if (!e.target.closest('#schermo, a')) avanti(); });
document.addEventListener('keydown', (e) => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target.closest('button, a') && (e.key === ' ' || e.key === 'Enter')) return; // il pulsante manda già il suo click
  if ([' ', 'Enter', 'ArrowRight', 'PageDown'].includes(e.key)) { e.preventDefault(); avanti(); }
});

const sch = $('#schermo');
sch.hidden = !document.fullscreenEnabled; // l'iPhone non lo permette: lì basta girare il telefono
sch.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
document.addEventListener('fullscreenchange', () => { sch.textContent = document.fullscreenElement ? 'Esci dallo schermo intero' : 'Schermo intero'; });

// il telefono usato come televisore non si spegne tra una persona e l'altra; il blocco cade quando la pagina si nasconde
const sveglio = () => navigator.wakeLock?.request('screen').catch(() => {});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sveglio(); });
sveglio();

occupato = true; // un tocco durante il primo caricamento manderebbe avanti con un indice non ancora letto
const s = await sincronizza();
occupato = false;
if (s !== 200) ferma(s);
