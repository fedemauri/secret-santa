import { $, vestiPagina } from './comune.js';

vestiPagina();
if (location.pathname !== '/') $('#non-esiste').hidden = false;

// giorni a Natale (25/12), nel fuso del browser
const oggi = new Date(); oggi.setHours(0, 0, 0, 0);
let natale = new Date(oggi.getFullYear(), 11, 25);
if (natale < oggi) natale = new Date(oggi.getFullYear() + 1, 11, 25);
const g = Math.round((natale - oggi) / 864e5);
const el = $('#natale');
el.textContent = '';
if (g === 0) el.append('Buon Natale!');
else {
  const n = document.createElement('span'); n.textContent = g;
  el.append(n, g === 1 ? ' giorno a Natale' : ' giorni a Natale');
}
el.hidden = false;
