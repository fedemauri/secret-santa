// Logica pura del tempo: nessun I/O, gira uguale in Node e nei Workers.

// L'ora finta serve solo alle prove: in produzione CONSENTI_ORA_FINTA non c'è.
export function adesso(request, env) {
  const finta = env.CONSENTI_ORA_FINTA === '1' && new Date(request.headers.get('X-Ora-Finta') ?? NaN);
  return finta && !isNaN(finta) ? finta : new Date();
}

const roma = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' });
export const giornoRoma = (date) => roma.format(date);
