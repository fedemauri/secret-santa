// La guardia si prova qui, non con le API: tra la lettura e il batch di una richiesta non si riesce a
// infilare un cambio in modo ripetibile, e il codice di produzione non ha agganci per i test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { annullaEstrazione } from '../../src/api/admin.js';
import { guardia, batchConGuardia, elfiPer, statoAbbinamenti, applicaAbbinamenti, StatoCambiato } from '../../src/db.js';
import { ELFI } from '../../src/elfi.js';

function nuovoDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../migrations/0001_schema.sql', import.meta.url), 'utf8'));
  return db;
}
const passa = (db, stato) => { const [sql, v] = guardia(stato); db.prepare(sql).run(...v); };
const blocca = (db, stato) => assert.throws(() => passa(db, stato), /CHECK constraint failed/);

function conTre() {
  const db = nuovoDb();
  for (const n of [1, 2, 3]) db.prepare("INSERT INTO persone (id, nome, nome_norm, token_hash, creata) VALUES (?, 'x', ?, ?, 't')").run(n, 'n' + n, 'h' + n);
  for (const [b, d, e] of [[3, 1, ELFI[2]], [1, 2, ELFI[0]], [2, 3, ELFI[1]]]) db.prepare('INSERT INTO abbinamenti VALUES (?, ?, ?)').run(b, d, e);
  db.exec("UPDATE impostazioni SET valore = 'gioco' WHERE chiave = 'fase'");
  // l'ordine della Map non conta: la guardia ordina per Babbo
  return [db, { fase: 'gioco', persone: [1, 2, 3], mappa: new Map([[2, 3], [3, 1], [1, 2]]) }];
}

test('guardia: stato uguale a quello letto, non scrive niente', () => {
  const db = nuovoDb();
  passa(db, { fase: 'iscrizioni', persone: [], mappa: new Map() });
  const [db3, stato] = conTre();
  passa(db3, stato);
  assert.equal(db3.prepare('SELECT COUNT(*) AS n FROM esclusioni').get().n, 0);
});

test('guardia: fallisce se nel frattempo cambia la fase', () => {
  const [db, stato] = conTre();
  db.exec("UPDATE impostazioni SET valore = 'ipotesi_chiuse' WHERE chiave = 'fase'");
  blocca(db, stato);
});

test('guardia: fallisce se nel frattempo cambia una coppia', () => {
  const [db, stato] = conTre();
  db.exec('DELETE FROM abbinamenti');
  for (const [b, d, e] of [[1, 3, ELFI[0]], [3, 2, ELFI[2]], [2, 1, ELFI[1]]]) db.prepare('INSERT INTO abbinamenti VALUES (?, ?, ?)').run(b, d, e);
  blocca(db, stato);
});

test('guardia: fallisce se nel frattempo qualcuno si iscrive o se ne va', () => {
  const [db, stato] = conTre();
  db.exec("INSERT INTO persone (id, nome, nome_norm, token_hash, creata) VALUES (4, 'y', 'n4', 'h4', 't')");
  blocca(db, stato);
  db.exec('DELETE FROM persone WHERE id IN (3, 4)');
  blocca(db, stato);
});

test('guardia: con la prima estrazione fatta nel frattempo, la seconda fallisce', () => {
  const db = nuovoDb();
  const letto = { fase: 'iscrizioni', persone: [], mappa: new Map() };
  db.exec("UPDATE impostazioni SET valore = 'gioco' WHERE chiave = 'fase'");
  blocca(db, letto);
});

// D1 sopra node:sqlite: prepare/bind/batch, il batch in una transazione come su D1
function envDi(db) {
  const prepare = (sql) => ({ sql, v: [], bind(...v) { return { ...this, v }; } });
  return { DB: { prepare, async batch(st) {
    db.exec('BEGIN');
    try {
      const r = st.map(({ sql, v }) => ({ results: db.prepare(sql).all(...v).map((x) => ({ ...x })) }));
      db.exec('COMMIT');
      return r;
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  } } };
}
const coppie = (db) => db.prepare('SELECT babbo, destinatario, elfo FROM abbinamenti ORDER BY babbo').all().map((r) => ({ ...r }));

test('applicaAbbinamenti: un cambio arrivato dopo la lettura dà StatoCambiato e non scrive niente', async () => {
  const [db] = conTre();
  const env = envDi(db);
  const stato = await statoAbbinamenti(env);
  db.exec("INSERT INTO persone (id, nome, nome_norm, token_hash, creata) VALUES (4, 'y', 'n4', 'h4', 't')");
  const prima = coppie(db);
  await assert.rejects(applicaAbbinamenti(env, stato, new Map([[1, 3], [3, 2], [2, 1]])), StatoCambiato);
  assert.deepEqual(coppie(db), prima);
});

test('applicaAbbinamenti: un altro errore del batch non diventa "Riprova"', async () => {
  const [db] = conTre();
  const env = envDi(db);
  const stato = await statoAbbinamenti(env);
  const doppione = env.DB.prepare("INSERT INTO persone (nome, nome_norm, token_hash, creata) VALUES ('z', 'n1', 'hz', 't')");
  await assert.rejects(applicaAbbinamenti(env, stato, stato.mappa, [doppione]),
    (e) => !(e instanceof StatoCambiato) && /UNIQUE/.test(e.message));
});

test('applicaAbbinamenti: stato invariato, scrive; elfo nuovo solo a chi cambia destinatario', async () => {
  const [db] = conTre();
  const env = envDi(db);
  db.exec("INSERT INTO persone (id, nome, nome_norm, token_hash, creata) VALUES (4, 'y', 'n4', 'h4', 't')");
  const stato = await statoAbbinamenti(env);
  await applicaAbbinamenti(env, stato, new Map([[1, 2], [2, 3], [3, 4], [4, 1]]));
  const [c1, c2, c3, c4] = coppie(db);
  assert.deepEqual([c1.elfo, c2.elfo], ELFI.slice(0, 2));
  for (const c of [c3, c4]) assert.ok(!ELFI.slice(0, 3).includes(c.elfo), c.elfo); // E3 non torna, nemmeno a 4
});

test('elfiPer: nomi mai in uso; se non bastano, vecchi ma mai il proprio né uno tenuto', () => {
  const pochi = elfiPer([1, 2, 3], new Map(), new Map([[1, ELFI[0]], [2, ELFI[1]], [3, ELFI[2]]]));
  assert.ok([...pochi.values()].every((e) => !ELFI.slice(0, 3).includes(e)));

  const babbi = Array.from({ length: 50 }, (_, i) => i + 1);
  const elfi = new Map(babbi.map((b, i) => [b, ELFI[i]]));
  const tenuti = new Map(babbi.slice(0, 10).map((b) => [b, elfi.get(b)]));
  const altri = babbi.slice(10);
  for (let giro = 0; giro < 20; giro++) {
    const m = elfiPer(altri, tenuti, elfi);
    assert.equal(new Set(m.values()).size, altri.length);
    for (const b of altri) {
      assert.notEqual(m.get(b), elfi.get(b));
      assert.ok(![...tenuti.values()].includes(m.get(b)));
    }
  }
});

test('applicaAbbinamenti: chi ha un Babbo nuovo perde la sua ipotesi, gli altri la tengono', async () => {
  const [db] = conTre(); // 3 → 1, 1 → 2, 2 → 3
  const env = envDi(db);
  db.exec("UPDATE impostazioni SET valore = 'ipotesi_chiuse' WHERE chiave = 'fase'");
  db.exec('INSERT INTO ipotesi VALUES (1, 3), (3, 1)');
  const stato = await statoAbbinamenti(env);
  // via 2: 1 → 3 e 3 → 1; il Babbo di 1 resta 3, quello di 3 era 2 e diventa 1
  await applicaAbbinamenti(env, stato, new Map([[1, 3], [3, 1]]), [env.DB.prepare('DELETE FROM persone WHERE id = 2')]);
  assert.deepEqual(db.prepare('SELECT persona, sospetto FROM ipotesi').all().map((r) => ({ ...r })), [{ persona: 1, sospetto: 3 }]);
});

test('batchConGuardia: stato vecchio dà StatoCambiato e non scrive; stato giusto scrive', async () => {
  const [db] = conTre();
  const env = envDi(db);
  const stato = await statoAbbinamenti(env);
  const via = [env.DB.prepare('DELETE FROM abbinamenti')];
  db.exec("INSERT INTO persone (id, nome, nome_norm, token_hash, creata) VALUES (4, 'y', 'n4', 'h4', 't')");
  await assert.rejects(batchConGuardia(env, stato, via), StatoCambiato);
  assert.equal(coppie(db).length, 3);
  await batchConGuardia(env, await statoAbbinamenti(env), via);
  assert.equal(coppie(db).length, 0);
});

test('annullaEstrazione: un cambio arrivato dopo la lettura dà StatoCambiato', async () => {
  const [db] = conTre();
  const env = { ...envDi(db), ADMIN_TOKEN: 't' };
  let letta = false;
  const base = env.DB.batch;
  // la prima lettura (statoAbbinamenti) è quella dell'handler: subito dopo arriva un nuovo iscritto
  env.DB.batch = async (st) => { const r = await base(st);
    if (!letta) { letta = true; db.exec("INSERT INTO persone (id, nome, nome_norm, token_hash, creata) VALUES (4, 'y', 'n4', 'h4', 't')"); }
    return r; };
  const req = new Request('http://x/', { method: 'POST', headers: { 'X-Admin': 't', 'content-type': 'application/json' }, body: '{}' });
  await assert.rejects(annullaEstrazione(req, env), StatoCambiato);
  assert.equal(coppie(db).length, 3);
});
