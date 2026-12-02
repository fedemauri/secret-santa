import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifica } from '../../src/classifica.js';

// ciclo 1 → 2 → 3 → 4 → 1 (Babbo → destinatario): il Babbo di 2 è 1, di 3 è 2, di 4 è 3, di 1 è 4
const mappa = new Map([[1, 2], [2, 3], [3, 4], [4, 1]]);
const nomi = new Map([[1, 'Giulia'], [2, 'Marco'], [3, 'Sara'], [4, 'Luca']]);

test('2 indovinano: punti a chi indovina e ai Babbo che nessuno ha indovinato', () => {
  // 2 e 3 indovinano; 4 sbaglia (dice 1, era 3); 1 non risponde
  const c = classifica(mappa, new Map([[2, 1], [3, 2], [4, 1]]), nomi);
  assert.deepEqual(c, [
    { id: 3, nome: 'Sara', punti: 2, indovinato: true, babboPerfetto: true }, // indovina, e 4 non indovina lei
    { id: 4, nome: 'Luca', punti: 1, indovinato: false, babboPerfetto: true }, // 1 non ha risposto
    { id: 2, nome: 'Marco', punti: 1, indovinato: true, babboPerfetto: false }, // a pari punti, per nome
    { id: 1, nome: 'Giulia', punti: 0, indovinato: false, babboPerfetto: false },
  ]);
});

test('nessuna ipotesi: tutti Babbo perfetti, un punto a testa, in ordine di nome', () => {
  const c = classifica(mappa, new Map(), nomi);
  assert.deepEqual(c.map((r) => [r.nome, r.punti, r.indovinato, r.babboPerfetto]),
    [['Giulia', 1, false, true], ['Luca', 1, false, true], ['Marco', 1, false, true], ['Sara', 1, false, true]]);
});
