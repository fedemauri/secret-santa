// La guardia si prova qui, non con le API: tra la lettura e il batch di una richiesta non si riesce a
// infilare un cambio in modo ripetibile, e il codice di produzione non ha agganci per i test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { guardia } from '../../src/db.js';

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
  for (const [b, d, e] of [[3, 1, 'E3'], [1, 2, 'E1'], [2, 3, 'E2']]) db.prepare('INSERT INTO abbinamenti VALUES (?, ?, ?)').run(b, d, e);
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
  for (const [b, d, e] of [[1, 3, 'E1'], [3, 2, 'E3'], [2, 1, 'E2']]) db.prepare('INSERT INTO abbinamenti VALUES (?, ?, ?)').run(b, d, e);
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
