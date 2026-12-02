import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, GRUPPO } from './aiuto.js';

const iscr = (nome, h = GRUPPO) => fetch(BASE + '/api/iscrizione', {
  method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ nome }),
});

test('X-Gruppo sbagliato o assente: 403', async () => {
  assert.equal((await fetch(BASE + '/api/gruppo', { headers: { 'X-Gruppo': 'no' } })).status, 403);
  assert.equal((await iscr('Zeta', {})).status, 403);
});

test('GET /api/gruppo', async () => {
  const r = await fetch(BASE + '/api/gruppo', { headers: GRUPPO });
  assert.equal(r.status, 200);
  const g = await r.json();
  assert.equal(g.fase, 'iscrizioni');
  assert.equal(g.iscrizioniAperte, true);
  assert.equal(typeof g.regole, 'object');
});

test('iscrizione, doppione e nomi non validi', async () => {
  const r = await iscr('Mario Rossi');
  assert.equal(r.status, 201);
  assert.equal((await r.json()).token.length, 43);
  const d = await iscr('mario  rossi');
  assert.equal(d.status, 409);
  assert.equal((await d.json()).errore, 'doppione');
  assert.equal((await iscr('   ')).status, 400);
  assert.equal((await iscr('x'.repeat(61))).status, 400);
  assert.equal((await iscr(5)).status, 400);
});
