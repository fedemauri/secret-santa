import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, iscrivi } from './aiuto.js';

const chiama = (t, metodo, percorso, corpo) => fetch(BASE + percorso, {
  method: metodo,
  headers: { ...(t ? { Authorization: 'Bearer ' + t } : {}), 'content-type': 'application/json' },
  body: corpo ? JSON.stringify(corpo) : undefined,
});

test('senza token o con token inventato: 401', async () => {
  assert.equal((await chiama(null, 'GET', '/api/io')).status, 401);
  assert.equal((await chiama('inventato', 'GET', '/api/io')).status, 401);
  assert.equal((await chiama('inventato', 'POST', '/api/desideri', { testo: 'x' })).status, 401);
  assert.equal((await chiama('inventato', 'POST', '/api/avviso/visto')).status, 401);
});

test('aggiunta, lettura e cancellazione; B non cancella quello di A', async () => {
  const a = await iscrivi('Ada Desideri');
  const b = await iscrivi('Bob Desideri');
  const r = await chiama(a.token, 'POST', '/api/desideri', { testo: 'Calzini', link: 'https://esempio.it/x' });
  assert.equal(r.status, 201);
  const { id } = await r.json();
  const r2 = await chiama(a.token, 'POST', '/api/desideri', { testo: 'Libro', link: '' });
  assert.equal(r2.status, 201);

  const io = await (await chiama(a.token, 'GET', '/api/io')).json();
  assert.equal(io.io.nome, 'Ada Desideri');
  assert.equal(io.fase, 'iscrizioni');
  assert.equal(io.avviso, null);
  assert.deepEqual(io.desideri.map((d) => [d.testo, d.link]), [['Calzini', 'https://esempio.it/x'], ['Libro', null]]);
  assert.ok(io.desideri.every((d) => !('preso' in d)));

  assert.equal((await chiama(b.token, 'DELETE', '/api/desideri/' + id)).status, 404);
  assert.equal((await chiama(a.token, 'DELETE', '/api/desideri/' + id)).status, 204);
  assert.equal((await chiama(a.token, 'DELETE', '/api/desideri/' + id)).status, 404);
  assert.equal((await (await chiama(a.token, 'GET', '/api/io')).json()).desideri.length, 1);
  assert.equal((await chiama(a.token, 'POST', '/api/avviso/visto')).status, 204);
});

test('desideri non validi: 400', async () => {
  const { token } = await iscrivi('Cleo Desideri');
  for (const corpo of [
    { testo: 'x', link: 'javascript:alert(1)' },
    { testo: 'x'.repeat(201) },
    { testo: '   ' },
    { testo: 5 },
    { testo: 'x', link: 'https://e.it/' + 'a'.repeat(500) },
    { testo: 'x', link: 5 },
  ]) assert.equal((await chiama(token, 'POST', '/api/desideri', corpo)).status, 400, JSON.stringify(corpo).slice(0, 60));
  assert.equal((await chiama(token, 'POST', '/api/desideri', { testo: 'x'.repeat(200) })).status, 201);
});
