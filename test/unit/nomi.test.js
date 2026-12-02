import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizzaNome } from '../../src/nomi.js';

test('normalizzaNome toglie accenti, maiuscole e spazi doppi', () => {
  assert.equal(normalizzaNome('  Mário   ROSSI '), 'mario rossi');
  assert.equal(normalizzaNome("D'Angelo"), "d'angelo");
});
