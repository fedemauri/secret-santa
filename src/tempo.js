// Logica pura del tempo: nessun I/O, gira uguale in Node e nei Workers.

// L'ora finta serve solo alle prove: in produzione CONSENTI_ORA_FINTA non c'è.
export function adesso(request, env) {
  const finta = env.CONSENTI_ORA_FINTA === '1' && new Date(request.headers.get('X-Ora-Finta') ?? NaN);
  return finta && !isNaN(finta) ? finta : new Date();
}

const roma = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' });
export const giornoRoma = (date) => roma.format(date);

const INDIZI = 4, PASSO = 3; // quattro indizi, uno ogni 3 giorni, l'ultimo il giorno dello scambio
const SCAMBIO_DEFAULT = '2026-12-22';
const SBLOCCO_ORA = 9; // ora di Roma
const oraRoma = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' });

// Giorni (YYYY-MM-DD) degli indizi: scambio -9, -6, -3, 0 (`quando` è l'ora locale "2026-12-22T20:30");
// restano solo quelli dopo il giorno dell'estrazione. `quando` assente o non valido: 22/12/2026.
export function giorniIndizi(dataEstrazione, quando) {
  let scambio = String(quando ?? '').slice(0, 10);
  if (!/^\d{4}-\d\d-\d\d$/.test(scambio) || isNaN(new Date(scambio + 'T00:00:00Z')) || new Date(scambio + 'T00:00:00Z').toISOString().slice(0, 10) !== scambio) scambio = SCAMBIO_DEFAULT;
  return Array.from({ length: INDIZI }, (_, k) => {
    const d = new Date(scambio + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - PASSO * (INDIZI - 1 - k));
    return d.toISOString().slice(0, 10);
  }).filter((g) => g > dataEstrazione);
}

// Vero da `giorno` alle 09:00 di Roma; il fuso lo risolve Intl, niente offset fisso.
export function sbloccato(giorno, date) {
  const oggi = giornoRoma(date);
  return oggi > giorno || (oggi === giorno && Number(oraRoma.format(date)) >= SBLOCCO_ORA);
}
