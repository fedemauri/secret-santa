// Pagina personale dopo l'estrazione. Gira da solo dopo estrazione.test.js: riparte da un gruppo vuoto e fa una sua estrazione.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { BASE, iscrivi } from './aiuto.js';

const sql = (q, ...v) => {
  const d = new DatabaseSync(process.env.DB_FILE);
  try { return d.prepare(q).all(...v).map((r) => ({ ...r })); } finally { d.close(); }
};
const h = (t) => ({ Authorization: 'Bearer ' + t, 'content-type': 'application/json' });
const io = async (p) => (await fetch(BASE + '/api/io', { headers: h(p.token) })).json();
const post = (p, percorso, corpo) => fetch(BASE + percorso, { method: 'POST', headers: h(p.token), body: JSON.stringify(corpo) });

const P = [];
const per = (id) => P.find((p) => p.id === id);
let babboDi, destDi; // id -> id

test('setup: gruppo vuoto, 4 persone con desideri, estrazione', async () => {
  for (const t of ['abbinamenti', 'desideri', 'messaggi', 'indizi', 'ipotesi', 'esclusioni', 'persone']) sql(`DELETE FROM ${t}`);
  sql("UPDATE impostazioni SET valore = 'iscrizioni' WHERE chiave = 'fase'");
  sql("UPDATE impostazioni SET valore = '1' WHERE chiave = 'iscrizioni_aperte'");
  for (const nome of ['Giulia Alfa', 'Marco Beta', 'Sara Gamma', 'Luca Delta']) P.push({ ...(await iscrivi(nome)), nome });
  for (const p of P) assert.equal((await post(p, '/api/desideri', { testo: 'regalo di ' + p.nome })).status, 201);
  const r = await fetch(BASE + '/api/admin/estrazione', { method: 'POST', headers: { 'X-Admin': 'admin-prova' }, body: '{}' });
  assert.equal(r.status, 200);
  const c = sql('SELECT babbo, destinatario FROM abbinamenti');
  destDi = new Map(c.map((r) => [r.babbo, r.destinatario]));
  babboDi = new Map(c.map((r) => [r.destinatario, r.babbo]));
});

test('il corpo di /api/io non contiene mai il nome del Babbo, per nessuno', async () => {
  for (const x of P) {
    const r = await fetch(BASE + '/api/io', { headers: h(x.token) });
    const j = await r.json();
    const babbo = per(babboDi.get(x.id));
    // `iscritti` elenca per forza tutti gli altri (serve all'ipotesi), Babbo compreso: il resto del corpo no
    const { iscritti, ...resto } = j;
    // se due persone si sono pescate a vicenda (l'estrazione lo ammette) il Babbo è anche il destinatario e il nome si vede per forza
    if (babbo.id !== destDi.get(x.id)) assert.ok(!JSON.stringify(resto).includes(babbo.nome), `${x.nome} vede ${babbo.nome}`);
    assert.deepEqual(Object.keys(j.babbo).sort(), ['chat', 'elfo', 'indizi', 'ipotesi', 'nonLetti']);
    assert.equal(j.destinatario.nome, per(destDi.get(x.id)).nome);
    assert.ok(j.iscritti.every((i) => i.id !== x.id) && j.iscritti.length === 3);
    assert.deepEqual(j.indiziMiei, []);
    assert.ok(j.mioElfo && j.babbo.elfo);
  }
});

test('"preso": solo il Babbo, visibile a lui e mai al proprietario', async () => {
  const a = per(babboDi.get(P[0].id)), d = P[0];
  const dest = per(destDi.get(a.id));
  const desiderio = (await io(a)).destinatario.desideri[0];
  assert.equal(desiderio.preso, false);
  assert.equal((await post(a, `/api/desideri/${desiderio.id}/preso`, { preso: true })).status, 204);
  assert.equal((await io(a)).destinatario.desideri[0].preso, true);
  assert.ok(!JSON.stringify((await io(dest)).desideri).includes('preso'));
  const b = P.find((p) => p.id !== a.id && p.id !== dest.id);
  assert.equal((await post(b, `/api/desideri/${desiderio.id}/preso`, { preso: true })).status, 404);
  assert.equal((await post(a, `/api/desideri/${desiderio.id}/preso`, { preso: 'si' })).status, 400);
  assert.equal(d.id, P[0].id);
});

test('chat: arriva con mio:false, nonLetti scende con /api/letto, limiti e permessi', async () => {
  const a = P[0], dest = per(destDi.get(a.id)), babboA = per(babboDi.get(a.id));
  const r = await post(a, '/api/messaggi', { verso: 'destinatario', testo: 'ciao' });
  assert.equal(r.status, 201);
  const { id } = await r.json();
  const vD = await io(dest);
  assert.deepEqual(vD.babbo.chat.map((m) => [m.id, m.mio, m.testo]), [[id, false, 'ciao']]);
  assert.match(vD.babbo.chat[0].creato, /^\d{4}-\d\d-\d\dT.*Z$/);
  assert.equal(vD.babbo.nonLetti, 1);
  assert.equal((await io(a)).destinatario.chat[0].mio, true);
  assert.equal((await io(a)).destinatario.nonLetti, 0);
  // risposta dal destinatario verso il suo Babbo (A)
  assert.equal((await post(dest, '/api/messaggi', { verso: 'babbo', testo: 'chi sei?' })).status, 201);
  assert.equal((await io(a)).destinatario.nonLetti, 1);
  // /api/letto: id di un'altra chat o inesistente = 400; avanti sì, indietro no
  assert.equal((await post(dest, '/api/letto', { verso: 'destinatario', id })).status, 400);
  assert.equal((await post(dest, '/api/letto', { verso: 'babbo', id: 999999 })).status, 400);
  assert.equal((await post(dest, '/api/letto', { verso: 'babbo', id })).status, 204);
  assert.equal((await io(dest)).babbo.nonLetti, 0);
  assert.equal(sql('SELECT letto_da_dest AS l FROM persone WHERE id = ?', dest.id)[0].l, id);
  const ultimo = (await io(a)).destinatario.chat.at(-1).id;
  assert.equal((await post(a, '/api/letto', { verso: 'destinatario', id: ultimo })).status, 204);
  assert.equal((await io(a)).destinatario.nonLetti, 0);
  assert.equal((await post(a, '/api/letto', { verso: 'destinatario', id })).status, 204);
  assert.equal(sql('SELECT letto_da_babbo AS l FROM persone WHERE id = ?', a.id)[0].l, ultimo);
  // limiti
  assert.equal((await post(a, '/api/messaggi', { verso: 'destinatario', testo: 'x'.repeat(501) })).status, 400);
  assert.equal((await post(a, '/api/messaggi', { verso: 'destinatario', testo: '  ' })).status, 400);
  assert.equal((await post(a, '/api/messaggi', { verso: 'altro', testo: 'x' })).status, 400);
  assert.equal((await post(a, '/api/messaggi', { verso: 'destinatario', testo: 'x'.repeat(500) })).status, 201);
  // il Babbo di A non vede la chat di A con il suo destinatario
  if (babboA.id !== dest.id) assert.ok(!JSON.stringify(await io(babboA)).includes('chi sei?'));
});

test('prima dell\'estrazione: forma della fase 1 e POST con 409', async () => {
  sql("UPDATE impostazioni SET valore = 'iscrizioni' WHERE chiave = 'fase'");
  try {
    const j = await io(P[0]);
    assert.ok(!('destinatario' in j) && !('babbo' in j));
    assert.equal((await post(P[0], '/api/messaggi', { verso: 'babbo', testo: 'x' })).status, 409);
    assert.equal((await post(P[0], '/api/letto', { verso: 'babbo', id: 1 })).status, 409);
    assert.equal((await post(P[0], '/api/desideri/1/preso', { preso: true })).status, 409);
  } finally {
    sql("UPDATE impostazioni SET valore = 'gioco' WHERE chiave = 'fase'");
  }
});
