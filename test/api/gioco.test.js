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
  const r = await fetch(BASE + '/api/admin/estrazione', { method: 'POST', headers: { 'X-Admin': 'admin-prova', 'X-Ora-Finta': '2026-12-10T10:00:00Z' }, body: '{}' });
  assert.equal(r.status, 200);
  assigna([[0, 1], [1, 2], [2, 3], [3, 0]]); // ciclo fisso: i controlli di anonimato girano sempre
});

// Sovrascrive le coppie [indice babbo, indice destinatario] tenendo l'elfo di ogni Babbo
function assigna(coppie) {
  const elfi = new Map(sql('SELECT babbo, elfo FROM abbinamenti').map((r) => [r.babbo, r.elfo]));
  sql('DELETE FROM abbinamenti');
  for (const [b, d] of coppie) sql('INSERT INTO abbinamenti (babbo, destinatario, elfo) VALUES (?, ?, ?)', P[b].id, P[d].id, elfi.get(P[b].id));
  sql('DELETE FROM messaggi');
  sql('UPDATE persone SET letto_da_babbo = 0, letto_da_dest = 0');
  sql('UPDATE desideri SET preso = 0');
  destDi = new Map(coppie.map(([b, d]) => [P[b].id, P[d].id]));
  babboDi = new Map(coppie.map(([b, d]) => [P[d].id, P[b].id]));
}

test('il corpo di /api/io non contiene mai il nome del Babbo, per nessuno', async () => {
  for (const x of P) {
    const r = await fetch(BASE + '/api/io', { headers: h(x.token) });
    const j = await r.json();
    const babbo = per(babboDi.get(x.id));
    // `iscritti` elenca per forza tutti gli altri (serve all'ipotesi), Babbo compreso: il resto del corpo no
    const { iscritti, ...resto } = j;
    assert.ok(!JSON.stringify(resto).includes(babbo.nome), `${x.nome} vede ${babbo.nome}`);
    assert.deepEqual(Object.keys(j.babbo).sort(), ['chat', 'elfo', 'indizi', 'ipotesi', 'nonLetti']);
    assert.equal(j.destinatario.nome, per(destDi.get(x.id)).nome);
    assert.ok(j.iscritti.every((i) => i.id !== x.id) && j.iscritti.length === 3);
    assert.ok(j.indiziMiei.length === 11 && j.indiziMiei.every((i) => i.testo === null)); // il resto in indizi.test.js
    assert.deepEqual(j.babbo.indizi, []);
    assert.ok(j.mioElfo && j.babbo.elfo);
  }
});

test('"preso": solo il Babbo, visibile a lui e mai al proprietario', async () => {
  const a = per(babboDi.get(P[0].id));
  const dest = per(destDi.get(a.id));
  const desiderio = (await io(a)).destinatario.desideri[0];
  assert.equal(desiderio.preso, false);
  assert.equal((await post(a, `/api/desideri/${desiderio.id}/preso`, { preso: true })).status, 204);
  assert.equal((await io(a)).destinatario.desideri[0].preso, true);
  const { destinatario, ...corpo } = await io(dest); // il proprio destinatario ha il suo `preso`, non è questo
  assert.ok(!JSON.stringify(corpo).includes('preso'));
  const b = P.find((p) => p.id !== a.id && p.id !== dest.id);
  assert.equal((await post(b, `/api/desideri/${desiderio.id}/preso`, { preso: true })).status, 404);
  assert.equal((await post(a, `/api/desideri/${desiderio.id}/preso`, { preso: 'si' })).status, 400);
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
  assert.ok(!JSON.stringify(await io(babboA)).includes('chi sei?'));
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

test('coppie reciproche (l\'estrazione le ammette): il nome si vede, ma elfo e chat restano separati e senza id', async () => {
  assigna([[0, 1], [1, 0], [2, 3], [3, 2]]);
  const [a, b] = P;
  assert.equal((await post(a, '/api/messaggi', { verso: 'destinatario', testo: 'da babbo' })).status, 201);
  assert.equal((await post(a, '/api/messaggi', { verso: 'babbo', testo: 'da dest' })).status, 201);
  const j = await io(a);
  assert.deepEqual(Object.keys(j.babbo).sort(), ['chat', 'elfo', 'indizi', 'ipotesi', 'nonLetti']);
  assert.deepEqual(j.destinatario.chat.map((m) => [m.testo, m.mio]), [['da babbo', true]]);
  assert.deepEqual(j.babbo.chat.map((m) => [m.testo, m.mio]), [['da dest', true]]);
  assert.deepEqual((await io(b)).destinatario.chat.map((m) => m.testo), ['da dest']);
  assert.equal((await io(b)).babbo.nonLetti, 1);
});
