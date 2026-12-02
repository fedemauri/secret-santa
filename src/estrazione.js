import { ELFI } from './elfi.js';

// Logica pura dell'estrazione: nessun I/O, gira uguale in Node e nei Workers.
export class ErroreEstrazione extends Error { name = 'ErroreEstrazione'; }

export function rndSicuro(n) {
  const max = Math.floor(2 ** 32 / n) * n; // scarto per evitare la distorsione del modulo
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0] >= max);
  return b[0] % n;
}

const chiave = (a, b) => `${Math.min(a, b)}-${Math.max(a, b)}`;
const ok = (a, b, esclusi) => a !== b && !esclusi.has(chiave(a, b));

export function valida(mappa, esclusi) {
  const dest = new Set(mappa.values());
  if (dest.size !== mappa.size) return false;
  for (const [a, b] of mappa) if (!mappa.has(b) || !ok(a, b, esclusi)) return false;
  return true;
}

export function estrai(ids, esclusi, rnd = rndSicuro) {
  if (ids.length < 2) throw new ErroreEstrazione('servono almeno 2 persone');
  for (let t = 0; t < 10000; t++) {
    const p = [...ids];
    for (let i = p.length - 1; i > 0; i--) { const j = rnd(i + 1); [p[i], p[j]] = [p[j], p[i]]; }
    const m = new Map(ids.map((a, i) => [a, p[i]]));
    if (valida(m, esclusi)) return m;
  }
  throw new ErroreEstrazione("con queste esclusioni non c'è un'estrazione possibile");
}

export function rimuovi(mappa, x, esclusi, rnd = rndSicuro) {
  const m = new Map(mappa);
  if (!m.has(x)) throw new Error(`rimuovi: ${x} non è nella mappa`);
  const dx = m.get(x);
  m.delete(x);
  for (const [a, b] of m) if (b === x) m.set(a, dx);
  if (m.size >= 2 && valida(m, esclusi)) return m;
  const k = [...m.keys()];
  // riparazione minima: chi ha un abbinamento rotto scambia con un solo altro Babbo, gli altri restano
  const rotti = k.filter((a) => !ok(a, m.get(a), esclusi));
  for (const a of rotti) {
    const altri = k.filter((b) => b !== a);
    for (let i = altri.length - 1; i > 0; i--) { const j = rnd(i + 1); [altri[i], altri[j]] = [altri[j], altri[i]]; }
    for (const b of altri) {
      const da = m.get(a), db = m.get(b);
      m.set(a, db); m.set(b, da);
      if (valida(m, esclusi)) return m;
      m.set(a, da); m.set(b, db);
    }
  }
  return estrai(k, esclusi, rnd);
}

export function inserisci(mappa, nuovo, esclusi, rnd = rndSicuro) {
  const cand = [...mappa].filter(([a, b]) => ok(a, nuovo, esclusi) && ok(nuovo, b, esclusi));
  if (!cand.length) return estrai([...mappa.keys(), nuovo], esclusi, rnd);
  const [a, b] = cand[rnd(cand.length)];
  const m = new Map(mappa);
  m.set(a, nuovo);
  m.set(nuovo, b);
  return m;
}

export function scegliElfi(babbi, usati, rnd = rndSicuro) {
  const liberi = ELFI.filter((e) => !usati.has(e));
  if (liberi.length < babbi.length) throw new ErroreEstrazione('nomi da elfo esauriti');
  for (let i = liberi.length - 1; i > 0; i--) { const j = rnd(i + 1); [liberi[i], liberi[j]] = [liberi[j], liberi[i]]; }
  return new Map(babbi.map((b, i) => [b, liberi[i]]));
}
