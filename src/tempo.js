// Logica pura del tempo: nessun I/O, gira uguale in Node e nei Workers.

// L'ora finta serve solo alle prove: in produzione CONSENTI_ORA_FINTA non c'è.
export function adesso(request, env) {
  const finta = env.CONSENTI_ORA_FINTA === '1' && new Date(request.headers.get('X-Ora-Finta') ?? NaN);
  return finta && !isNaN(finta) ? finta : new Date();
}

const roma = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' });
export const giornoRoma = (date) => roma.format(date);

const ULTIMO_INDIZIO = '2026-12-21';
const SBLOCCO_ORA = 9; // ora di Roma
const oraRoma = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' });

// Giorni (YYYY-MM-DD) in cui si può scrivere un indizio: dal giorno dopo l'estrazione al 21/12 compreso.
export function giorniIndizi(dataEstrazione) {
  const out = [];
  const d = new Date(dataEstrazione + 'T00:00:00Z');
  for (d.setUTCDate(d.getUTCDate() + 1); d.toISOString().slice(0, 10) <= ULTIMO_INDIZIO; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

// Vero da `giorno` alle 09:00 di Roma; il fuso lo risolve Intl, niente offset fisso.
export function sbloccato(giorno, date) {
  const oggi = giornoRoma(date);
  return oggi > giorno || (oggi === giorno && Number(oraRoma.format(date)) >= SBLOCCO_ORA);
}
