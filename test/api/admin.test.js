import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, GRUPPO, iscrivi } from './aiuto.js';

const ADM = { 'X-Admin': 'admin-prova' };
const adm = (percorso, metodo = 'GET', corpo, h = ADM) => fetch(BASE + '/api/admin' + percorso, {
  method: metodo, headers: { ...h, 'content-type': 'application/json' },
  body: corpo === undefined ? undefined : JSON.stringify(corpo),
});
const io = (token) => fetch(BASE + '/api/io', { headers: { Authorization: 'Bearer ' + token } });

test('X-Admin sbagliato o assente: 403 su ogni rotta', async () => {
  for (const h of [{}, { 'X-Admin': 'no' }]) {
    assert.equal((await adm('', 'GET', undefined, h)).status, 403);
    assert.equal((await adm('/regole', 'PUT', {}, h)).status, 403);
    assert.equal((await adm('/iscrizioni', 'POST', { aperte: true }, h)).status, 403);
    assert.equal((await adm('/persone/1', 'DELETE', undefined, h)).status, 403);
    assert.equal((await adm('/persone/1/link', 'POST', undefined, h)).status, 403);
  }
});

test('regole salvate e lette da /api/gruppo', async () => {
  const regole = { budget: '15 euro', quando: '2026-12-22T20:30', dove: 'Da noi', testo: 'Ciao' };
  assert.equal((await adm('/regole', 'PUT', regole)).status, 200);
  const g = await (await fetch(BASE + '/api/gruppo', { headers: GRUPPO })).json();
  assert.deepEqual(g.regole, regole);
  assert.equal((await adm('/regole', 'PUT', { budget: 5 })).status, 400);
});

test('iscrizioni chiuse: 403, poi riaperte', async () => {
  assert.equal((await adm('/iscrizioni', 'POST', { aperte: false })).status, 200);
  try {
    const r = await fetch(BASE + '/api/iscrizione', {
      method: 'POST', headers: { ...GRUPPO, 'content-type': 'application/json' }, body: JSON.stringify({ nome: 'Tardivo' }),
    });
    assert.equal(r.status, 403);
    assert.equal((await (await adm('')).json()).iscrizioniAperte, false);
  } finally {
    await adm('/iscrizioni', 'POST', { aperte: true });
  }
  assert.equal((await (await adm('')).json()).iscrizioniAperte, true);
  assert.equal((await adm('/iscrizioni', 'POST', { aperte: 'si' })).status, 400);
});

test('persona tolta: il suo token dà 401', async () => {
  const { token, id } = await iscrivi('Da Togliere');
  const a = await (await adm('')).json();
  assert.ok(a.persone.some((p) => p.id === id && p.nome === 'Da Togliere'));
  assert.equal((await adm('/persone/' + id, 'DELETE')).status, 200);
  assert.equal((await io(token)).status, 401);
  assert.equal((await adm('/persone/' + id, 'DELETE')).status, 404);
});

test('link rigenerato: vecchio 401, nuovo 200', async () => {
  const { token, id } = await iscrivi('Link Nuovo');
  const r = await adm(`/persone/${id}/link`, 'POST');
  assert.equal(r.status, 200);
  const { token: nuovo } = await r.json();
  assert.equal((await io(token)).status, 401);
  assert.equal((await io(nuovo)).status, 200);
  assert.equal((await adm('/persone/999999/link', 'POST')).status, 404);
});

test('GET /api/admin non espone token, abbinamenti o desideri', async () => {
  await iscrivi('Spia');
  const testo = await (await adm('')).text();
  const a = JSON.parse(testo);
  assert.equal(a.fase, 'iscrizioni');
  assert.deepEqual(a.contatori, { conIndizi: 0, conMessaggi: 0, conIpotesi: 0 });
  assert.ok(Array.isArray(a.esclusioni));
  for (const k of ['token_hash', 'abbinamenti', 'desideri']) assert.ok(!testo.includes(k), k);
});

test('GET /api/admin dà il codice del gruppo, per il link da copiare', async () => {
  assert.equal((await (await adm('')).json()).codiceGruppo, 'gruppo-prova');
});
