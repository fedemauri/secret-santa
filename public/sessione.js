// Stato condiviso dai moduli della pagina personale: token, firme dei dati, pagina ferma.
import { $, fermo, segmento } from '/comune.js';

export const H = { Authorization: 'Bearer ' + segmento(2) };

// una sezione si ridisegna solo se i suoi dati sono cambiati: così l'aggiornamento non ruba il fuoco a chi scrive
export const firme = {};
export const cambiato = (k, v) => { const f = JSON.stringify(v); if (firme[k] === f) return false; firme[k] = f; return true; };

export let fermato = false;
export function stop(stato) { fermato = true; fermo($('#main'), stato); }

// un modulo che ha visto un 409 chiede di rileggere /api/io subito, senza aspettare il giro dei 10 s
export const chiediAggiornamento = () => dispatchEvent(new Event('ss-aggiorna'));
