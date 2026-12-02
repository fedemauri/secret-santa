// Le due guide (per chi gioca e per chi organizza): indice, sezioni apribili, ritorno alla pagina di prima.
import { $, api, segmento, vestiPagina, fermo } from '/comune.js';

vestiPagina();
const main = $('#main'), admin = location.pathname.startsWith('/admin/');

// la guida di chi organizza si legge solo col link del pannello
const r = admin ? await api('/api/admin', { h: { 'X-Admin': segmento(2) } }) : { stato: 200 };
main.hidden = false; // la guida di chi organizza parte nascosta finché il link non è controllato
if (r.stato !== 200) fermo(main, r.stato);
else prepara();

function prepara() {
  const torna = $('#torna');
  if (admin) torna.href = location.pathname.replace(/\/guida\/?$/, '');
  // dalla pagina personale si torna con la cronologia: il link personale non passa mai di qui
  else torna.addEventListener('click', (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } });

  // un link dell'indice (o un indirizzo con #sezione) apre la sezione chiusa
  const apri = () => {
    const d = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (d?.tagName === 'DETAILS') { d.open = true; d.scrollIntoView({ block: 'start' }); }
  };
  addEventListener('hashchange', apri);
  apri();
  // i link dell'indice non lasciano tappe nella cronologia: «Torna indietro» deve uscire dalla guida
  document.querySelector('.indice').addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    e.preventDefault();
    history.replaceState(null, '', a.getAttribute('href'));
    apri();
  });

  const tutte = $('#tutte');
  tutte.addEventListener('click', () => {
    const sezioni = [...document.querySelectorAll('details.sezione')];
    const aprire = sezioni.some((d) => !d.open);
    sezioni.forEach((d) => { d.open = aprire; });
    tutte.textContent = aprire ? 'Chiudi tutto' : 'Apri tutto';
  });
  main.removeAttribute('aria-busy');
}
