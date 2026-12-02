// Quattro indizi (scambio -9, -6, -3, 0: 13, 16, 19, 22/12). Gira dopo gioco.test.js: riparte da un gruppo vuoto e fa una sua estrazione il 10/12/2026 (ora finta).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { BASE, iscrivi } from './aiuto.js';

const sql = (q, ...v) => {
  const d = new DatabaseSync(process.env.DB_FILE);
  try { return d.prepare(q).all(...v).map((r) => ({ ...r })); } finally { d.close(); }
};
const h = (p, ora) => ({ Authorization: 'Bearer ' + p.token, 'content-type': 'application/json', ...(ora && { 'X-Ora-Finta': ora }) });
const io = async (p, ora) => (await fetch(BASE + '/api/io', { headers: h(p, ora) })).json();
const put = (p, giorno, testo, ora) => fetch(`${BASE}/api/indizi/${giorno}`, { method: 'PUT', headers: h(p, ora), body: JSON.stringify({ testo }) });

const OGGI = '2026-12-10T10:00:00Z';
const P = [];
let A, B, C; // A è il Babbo di B; C è un terzo

test('setup: gruppo vuoto, estrazione il 10/12/2026', async () => {
  for (const t of ['abbinamenti', 'desideri', 'messaggi', 'indizi', 'ipotesi', 'esclusioni', 'persone']) sql(`DELETE FROM ${t}`);
  sql("UPDATE impostazioni SET valore = 'iscrizioni' WHERE chiave = 'fase'");
  sql("UPDATE impostazioni SET valore = '1' WHERE chiave = 'iscrizioni_aperte'");
  for (const nome of ['Giulia Alfa', 'Marco Beta', 'Sara Gamma', 'Luca Delta']) P.push({ ...(await iscrivi(nome)), nome });
  for (const p of P) {
    const r = await fetch(BASE + '/api/desideri', { method: 'POST', headers: h(p), body: JSON.stringify({ testo: 'x' }) });
    assert.equal(r.status, 201);
  }
  const r = await fetch(BASE + '/api/admin/estrazione', { method: 'POST', headers: { 'X-Admin': 'admin-prova', 'X-Ora-Finta': OGGI }, body: '{}' });
  assert.equal(r.status, 200);
  assert.equal(sql("SELECT valore FROM impostazioni WHERE chiave = 'data_estrazione'")[0].valore, '2026-12-10');
  const coppie = [[0, 1], [1, 2], [2, 3], [3, 0]];
  const elfi = new Map(sql('SELECT babbo, elfo FROM abbinamenti').map((x) => [x.babbo, x.elfo]));
  sql('DELETE FROM abbinamenti');
  for (const [b, d] of coppie) sql('INSERT INTO abbinamenti (babbo, destinatario, elfo) VALUES (?, ?, ?)', P[b].id, P[d].id, elfi.get(P[b].id));
  [A, B, C] = [P[0], P[1], P[2]];
});

test('indiziMiei: quattro elementi, 13/16/19/22 dicembre', async () => {
  const m = (await io(A, OGGI)).indiziMiei;
  assert.deepEqual(m.map((x) => x.giorno), ['2026-12-13', '2026-12-16', '2026-12-19', '2026-12-22']);
  assert.deepEqual(m[0], { giorno: '2026-12-13', testo: null, sbloccato: false });
});

test('un indizio per domani: il destinatario non lo vede oggi, lo vede domani alle 09:00', async () => {
  assert.equal((await put(A, '2026-12-13', '  Mi piace il blu  ', OGGI)).status, 204);
  assert.deepEqual((await io(A, OGGI)).indiziMiei[0], { giorno: '2026-12-13', testo: 'Mi piace il blu', sbloccato: false });
  assert.deepEqual((await io(B, OGGI)).babbo.indizi, []);
  assert.deepEqual((await io(B, '2026-12-13T07:59:00Z')).babbo.indizi, []);
  assert.deepEqual((await io(B, '2026-12-13T08:00:00Z')).babbo.indizi, [{ giorno: '2026-12-13', testo: 'Mi piace il blu' }]);
  assert.equal((await io(A, '2026-12-13T08:00:00Z')).indiziMiei[0].sbloccato, true);
  // un terzo non vede gli indizi di A per B
  assert.deepEqual((await io(C, '2026-12-13T08:00:00Z')).babbo.indizi, []);
  assert.ok(!JSON.stringify(await io(C, '2026-12-13T08:00:00Z')).includes('Mi piace il blu'));
});

test('modifica: ok finché è bloccato, 409 dopo lo sblocco; testo vuoto cancella', async () => {
  assert.equal((await put(A, '2026-12-13', 'Meglio il verde', '2026-12-13T07:00:00Z')).status, 204);
  assert.equal((await put(A, '2026-12-13', 'tardi', '2026-12-13T08:00:00Z')).status, 409);
  assert.equal((await put(A, '2026-12-13', '', '2026-12-13T08:00:00Z')).status, 409);
  assert.equal((await io(B, '2026-12-13T08:00:00Z')).babbo.indizi[0].testo, 'Meglio il verde');
  assert.equal((await put(A, '2026-12-16', 'uno', OGGI)).status, 204);
  assert.equal((await put(A, '2026-12-16', '   ', OGGI)).status, 204);
  assert.equal((await io(A, OGGI)).indiziMiei[1].testo, null);
  assert.equal(sql('SELECT * FROM indizi WHERE giorno = ?', '2026-12-16').length, 0);
});

test('giorno fuori finestra o formato/lunghezza sbagliati', async () => {
  for (const g of ['2026-12-23', '2026-12-14', '2026-12-10', '2026-12-09']) assert.equal((await put(A, g, 'x', OGGI)).status, 409, g);
  for (const g of ['domani', '2026-13-01', '20261212']) assert.equal((await put(A, g, 'x', OGGI)).status, 400, g);
  assert.equal((await put(A, '2026-12-19', 'x'.repeat(281), OGGI)).status, 400);
  assert.equal((await put(A, '2026-12-19', 'x'.repeat(280), OGGI)).status, 204);
  assert.equal((await put(A, '2026-12-19', 42, OGGI)).status, 400);
  assert.equal((await fetch(`${BASE}/api/indizi/2026-12-19`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"testo":"x"}' })).status, 401);
});

test('fuori dal gioco: 409', async () => {
  sql("UPDATE impostazioni SET valore = 'iscrizioni' WHERE chiave = 'fase'");
  try { assert.equal((await put(A, '2026-12-19', 'x', OGGI)).status, 409); }
  finally { sql("UPDATE impostazioni SET valore = 'gioco' WHERE chiave = 'fase'"); }
});

test('un indizio su un giorno che non è più uno slot non esce', async () => {
  sql('INSERT INTO indizi (babbo, destinatario, giorno, testo) VALUES (?, ?, ?, ?)', A.id, B.id, '2026-12-14', 'vecchio');
  assert.ok(!(await io(B, '2026-12-20T10:00:00Z')).babbo.indizi.some((i) => i.giorno === '2026-12-14'));
});
