import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rndSicuro, valida, estrai, rimuovi, inserisci, scegliElfi, ErroreEstrazione } from '../../src/estrazione.js';
import { ELFI } from '../../src/elfi.js';

// LCG con seme: deterministico
function lcg(seme) {
  let s = seme >>> 0;
  return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); };
}
const chiave = (a, b) => `${Math.min(a, b)}-${Math.max(a, b)}`;
const escl = (...c) => new Set(c.map(([a, b]) => chiave(a, b)));
const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);

test('rndSicuro resta in [0,n)', () => {
  for (let i = 0; i < 1000; i++) { const v = rndSicuro(7); assert.ok(Number.isInteger(v) && v >= 0 && v < 7); }
});

test('1 persona -> ErroreEstrazione', () => {
  assert.throws(() => estrai([1], new Set(), lcg(1)), ErroreEstrazione);
});

test('2 persone -> 1->2, 2->1', () => {
  assert.deepEqual([...estrai([1, 2], new Set(), lcg(1))], [[1, 2], [2, 1]]);
});

test('10 persone con 3 coppie escluse -> valida (seme e rndSicuro x500)', () => {
  const e = escl([1, 2], [3, 4], [5, 6]);
  assert.ok(valida(estrai(ids(10), e, lcg(42)), e));
  for (let i = 0; i < 500; i++) assert.ok(valida(estrai(ids(10), e, rndSicuro), e));
});

test('esclusioni impossibili -> ErroreEstrazione in meno di 1 s', () => {
  const t = Date.now();
  assert.throws(() => estrai([1, 2, 3], escl([1, 2], [1, 3], [2, 3]), lcg(1)), ErroreEstrazione);
  assert.ok(Date.now() - t < 1000);
});

test('valida rifiuta punti fissi, non biiezioni e coppie escluse', () => {
  assert.equal(valida(new Map([[1, 1], [2, 1]]), new Set()), false);
  assert.equal(valida(new Map([[1, 3], [2, 3], [3, 1]]), new Set()), false);
  assert.equal(valida(new Map([[1, 2], [2, 3], [3, 1]]), escl([3, 2])), false);
});

test('rimuovi: ciclo 1->2->3->4->1 togliendo 2 -> 1->3, resto invariato', () => {
  const m = new Map([[1, 2], [2, 3], [3, 4], [4, 1]]);
  assert.deepEqual([...rimuovi(m, 2, new Set(), lcg(1))], [[1, 3], [3, 4], [4, 1]]);
});

// Nota: con soli {1,3,4} e 3-4 escluso non esiste alcuna estrazione, quindi il caso usa un 5o Babbo.
test('rimuovi con 1<->2 e 3<->4 escluse togliendo 2 -> valida su {1,3,4,5}', () => {
  const e = escl([1, 2], [3, 4]);
  for (let s = 1; s <= 50; s++) {
    const m = estrai([1, 2, 3, 4, 5], e, lcg(s));
    const r = rimuovi(m, 2, e, lcg(s));
    assert.deepEqual([...r.keys()].sort(), [1, 3, 4, 5]);
    assert.ok(valida(r, e));
  }
});

test('rimuovi che crea una coppia esclusa -> valida', () => {
  const m = new Map([[1, 2], [2, 3], [3, 4], [4, 5], [5, 1]]);
  const e = escl([1, 3]);
  const r = rimuovi(m, 2, e, lcg(3));
  assert.ok(valida(r, e));
  assert.deepEqual([...r.keys()].sort(), [1, 3, 4, 5]);
});

test('rimuovi fino a 2 persone -> valida', () => {
  let m = estrai(ids(6), new Set(), lcg(9));
  for (const x of [6, 5, 4, 3]) m = rimuovi(m, x, new Set(), lcg(x));
  assert.equal(m.size, 2);
  assert.ok(valida(m, new Set()));
});

test('inserisci: valida; tra i vecchi Babbo al massimo uno cambia destinatario (piu la voce nuovo->B)', () => {
  const e = escl([1, 2]);
  for (let s = 1; s <= 100; s++) {
    const vecchia = estrai(ids(5), e, lcg(s));
    const nuova = inserisci(vecchia, 6, e, lcg(s));
    assert.ok(valida(nuova, e));
    assert.equal(nuova.size, 6);
    let cambiati = 0;
    for (const [a, b] of vecchia) if (nuova.get(a) !== b) cambiati++;
    assert.ok(cambiati <= 1, `cambiati=${cambiati}`);
  }
});

test('scegliElfi: 60 Babbo senza doppioni, rispetta gli usati', () => {
  assert.ok(new Set(ELFI).size === ELFI.length && ELFI.length >= 60 && ELFI.every((x) => x.startsWith('Elfo ')));
  const r = scegliElfi(ids(60), new Set(), lcg(5));
  assert.equal(new Set(r.values()).size, 60);
  const usati = new Set(ELFI.slice(0, 10));
  const r2 = scegliElfi([1, 2, 3], usati, lcg(5));
  for (const el of r2.values()) assert.ok(!usati.has(el));
});

test('rimuovi: mappa con coppie reciproche 1<->2 e 3<->4 (nessuna esclusione), togliendo 2 -> valida su {1,3,4}', () => {
  const m = new Map([[1, 2], [2, 1], [3, 4], [4, 3]]);
  const controlla = (r) => {
    assert.deepEqual([...r.keys()].sort(), [1, 3, 4]);
    assert.ok(valida(r, new Set()));
  };
  controlla(rimuovi(m, 2, new Set(), lcg(7)));
  for (let i = 0; i < 500; i++) controlla(rimuovi(m, 2, new Set(), rndSicuro));
});

const diversi = (vecchia, nuova) => [...nuova].filter(([a, b]) => vecchia.get(a) !== b).map(([a]) => a);

test('rimuovi: coppia reciproca 1<->2 + ciclo di altri, togliendo 2 -> cambia solo il vecchio Babbo di 2 e un altro Babbo', () => {
  const m = new Map([[1, 2], [2, 1]]);
  for (let i = 3; i <= 12; i++) m.set(i, i === 12 ? 3 : i + 1);
  for (let s = 1; s <= 200; s++) {
    const r = rimuovi(m, 2, new Set(), s % 2 ? lcg(s) : rndSicuro);
    assert.ok(valida(r, new Set()));
    const c = diversi(m, r);
    assert.ok(c.includes(1) && c.length === 2, `cambiati=${c}`);
  }
});

test('rimuovi: coppia esclusa creata dal ritiro -> cambia al massimo un altro Babbo oltre al vecchio di X', () => {
  const m = new Map([[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 1]]);
  const e = escl([1, 3]);
  for (let s = 1; s <= 200; s++) {
    const r = rimuovi(m, 2, e, lcg(s));
    assert.ok(valida(r, e));
    assert.ok(diversi(m, r).filter((a) => a !== 1).length <= 1);
  }
});

test('rimuovi: ritiro che lascia 1 persona -> ErroreEstrazione', () => {
  assert.throws(() => rimuovi(new Map([[1, 2], [2, 1]]), 2, new Set(), lcg(1)), ErroreEstrazione);
});

test('rimuovi: x non presente -> errore; ErroreEstrazione ha name proprio', () => {
  assert.throws(() => rimuovi(new Map([[1, 2], [2, 1]]), 9, new Set(), lcg(1)));
  assert.equal(new ErroreEstrazione('x').name, 'ErroreEstrazione');
});
