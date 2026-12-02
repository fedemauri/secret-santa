// Ipotesi, chiusura, rivelazione e classifica. Gira per ultimo, da solo: riparte da un gruppo vuoto e porta la fase a 'finito'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { BASE, GRUPPO, iscrivi } from './aiuto.js';

const sql = (q, ...v) => {
  const d = new DatabaseSync(process.env.DB_FILE);
  try { return d.prepare(q).all(...v).map((r) => ({ ...r })); } finally { d.close(); }
};
const fase = () => sql("SELECT valore FROM impostazioni WHERE chiave = 'fase'")[0].valore;
const h = (p) => ({ Authorization: 'Bearer ' + p.token, 'content-type': 'application/json' });
const io = async (p) => (await fetch(BASE + '/api/io', { headers: h(p) })).json();
const ipotesi = (p, sospetto) => fetch(BASE + '/api/ipotesi', { method: 'PUT', headers: h(p), body: JSON.stringify({ sospetto }) });
const adm = (percorso, metodo = 'POST', corpo = {}, admin = 'admin-prova') => fetch(BASE + '/api/admin' + percorso,
  { method: metodo, headers: { 'X-Admin': admin, 'X-Ora-Finta': '2026-12-22T20:00:00Z' }, body: metodo === 'GET' || corpo === undefined ? undefined : JSON.stringify(corpo) });
const avanti = (indice) => adm('/rivelazione/avanti', 'POST', { indice });
const ricarica = () => adm('/rivelazione', 'GET', undefined);
// il pannello: solo a che punto è la rivelazione, nessuna coppia, nessun ordine, nessun passo
async function pannello() {
  const t = await (await adm('', 'GET', undefined)).text(), j = JSON.parse(t);
  assert.deepEqual(Object.keys(j).sort(), ['codiceGruppo', 'contatori', 'esclusioni', 'fase', 'iscrizioniAperte', 'persone', 'regole', 'rivelazione']);
  for (const p of j.persone) assert.deepEqual(Object.keys(p).sort(), ['id', 'nome']);
  const senzaRegole = JSON.stringify({ ...j, regole: undefined }); // le regole sono testo libero di chi organizza
  assert.ok(!/babbo|destinatario|ordine|passo|classifica|"ipotesi"/i.test(senzaRegole), senzaRegole);
  return j;
}

const P = [];
const nome = (id) => P.find((p) => p.id === id).nome;
let babboDi; // id -> id

test('setup: gruppo vuoto, 4 persone in ciclo fisso', async () => {
  for (const t of ['abbinamenti', 'desideri', 'messaggi', 'indizi', 'ipotesi', 'esclusioni', 'persone']) sql(`DELETE FROM ${t}`);
  sql("DELETE FROM impostazioni WHERE chiave = 'rivelazione'");
  sql("UPDATE impostazioni SET valore = 'iscrizioni' WHERE chiave = 'fase'");
  sql("UPDATE impostazioni SET valore = '1' WHERE chiave = 'iscrizioni_aperte'");
  // testo libero di chi organizza: può contenere le parole che il controllo delle fughe cerca
  sql("UPDATE impostazioni SET valore = ? WHERE chiave = 'regole'",
    JSON.stringify({ budget: '', quando: '2026-12-22T20:30', dove: '', testo: 'Chi è il tuo Babbo? Lo scopri con la classifica.' }));
  for (const n of ['Giulia Alfa', 'Marco Beta', 'Sara Gamma', 'Luca Delta']) P.push({ ...(await iscrivi(n)), nome: n });
  assert.equal((await adm('/estrazione')).status, 200);
  const elfi = new Map(sql('SELECT babbo, elfo FROM abbinamenti').map((r) => [r.babbo, r.elfo]));
  sql('DELETE FROM abbinamenti');
  const coppie = [[0, 1], [1, 2], [2, 3], [3, 0]];
  for (const [b, d] of coppie) sql('INSERT INTO abbinamenti VALUES (?, ?, ?)', P[b].id, P[d].id, elfi.get(P[b].id));
  babboDi = new Map(coppie.map(([b, d]) => [P[d].id, P[b].id]));
});

test('nuove rotte admin senza X-Admin: 403', async () => {
  for (const r of ['/ipotesi/chiudi', '/rivelazione/avvia', '/rivelazione/avanti']) assert.equal((await adm(r, 'POST', {}, 'no')).status, 403, r);
  assert.equal((await adm('/rivelazione', 'GET', undefined, 'no')).status, 403);
});

test('ipotesi in gioco: 204, si cambia, sé stesso o non iscritto 400', async () => {
  const [G, M, S, L] = P;
  assert.equal((await io(M)).babbo.ipotesi, null);
  assert.equal((await ipotesi(M, S.id)).status, 204);
  assert.equal((await io(M)).babbo.ipotesi, S.id);
  assert.equal((await ipotesi(M, G.id)).status, 204); // giusta
  assert.equal((await io(M)).babbo.ipotesi, G.id);
  assert.equal((await ipotesi(S, M.id)).status, 204); // giusta
  assert.equal((await ipotesi(L, G.id)).status, 204); // sbagliata: era Sara
  for (const s of [L.id, 999999, '1', null, 1.5]) assert.equal((await ipotesi(L, s)).status, 400, String(s));
  assert.equal((await io(L)).babbo.ipotesi, G.id);
  assert.equal((await fetch(BASE + '/api/ipotesi', { method: 'PUT', body: JSON.stringify({ sospetto: G.id }) })).status, 401);
});

test('avvia e avanti fuori fase: 409', async () => {
  assert.equal((await adm('/rivelazione/avvia')).status, 409);
  assert.equal((await avanti(-1)).status, 409);
  assert.equal((await ricarica()).status, 409);
  assert.equal((await pannello()).rivelazione, null);
});

test('chiudi: solo da gioco; poi le ipotesi danno 409', async () => {
  const r = await adm('/ipotesi/chiudi');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.equal(fase(), 'ipotesi_chiuse');
  assert.equal((await adm('/ipotesi/chiudi')).status, 409);
  assert.equal((await ipotesi(P[0], P[3].id)).status, 409);
  assert.equal((await avanti(-1)).status, 409);
  assert.equal((await io(P[3])).babbo.ipotesi, P[0].id);
});

test('avvia: ordine casuale di tutti, indice -1; nessun Babbo nelle risposte', async () => {
  const r = await adm('/rivelazione/avvia');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.equal(fase(), 'rivelazione');
  const { ordine, indice } = JSON.parse(sql("SELECT valore FROM impostazioni WHERE chiave = 'rivelazione'")[0].valore);
  assert.equal(indice, -1);
  assert.deepEqual([...ordine].sort((a, b) => a - b), P.map((p) => p.id).sort((a, b) => a - b));
  assert.equal((await adm('/rivelazione/avvia')).status, 409);
  assert.equal((await adm('/ipotesi/chiudi')).status, 409);
  assert.deepEqual((await pannello()).rivelazione, { indice: -1, totale: 4 });
  assert.equal((await ricarica()).status, 409, 'nessuno ancora rivelato');
  for (const p of P) {
    const j = await io(p);
    assert.deepEqual(Object.keys(j.babbo).sort(), ['chat', 'elfo', 'indizi', 'ipotesi', 'nonLetti']);
    assert.ok(!('classifica' in j));
  }
});

test('in rivelazione: estrazione, esclusioni, ritiro e iscrizione rifiutati', async () => {
  assert.equal((await adm('/estrazione', 'POST', { rifai: true })).status, 409);
  assert.equal((await adm('/esclusioni', 'PUT', [])).status, 409);
  assert.equal((await adm('/persone/' + P[0].id, 'DELETE', undefined)).status, 409);
  sql("UPDATE impostazioni SET valore = '1' WHERE chiave = 'iscrizioni_aperte'");
  const r = await fetch(BASE + '/api/iscrizione', { method: 'POST', headers: { ...GRUPPO, 'content-type': 'application/json' }, body: JSON.stringify({ nome: 'Tardi Assai' }) });
  assert.equal(r.status, 403); // il gate esistente: iscrizioni solo in 'iscrizioni' e 'gioco'
  assert.equal(sql('SELECT COUNT(*) AS n FROM persone')[0].n, 4);
});

test('avanti: una persona alla volta, il doppio tocco dà 409; dopo l\'ultima la classifica e fase finito', async () => {
  const { ordine } = JSON.parse(sql("SELECT valore FROM impostazioni WHERE chiave = 'rivelazione'")[0].valore);
  const ipo = new Map(sql('SELECT persona, sospetto FROM ipotesi').map((r) => [r.persona, r.sospetto]));
  for (let i = -1; i < ordine.length - 1; i++) {
    const r = await avanti(i);
    assert.equal(r.status, 200);
    const id = ordine[i + 1];
    const atteso = { passo: { nome: nome(id), ipotesi: ipo.has(id) ? nome(ipo.get(id)) : null,
      babbo: nome(babboDi.get(id)), indovinato: ipo.get(id) === babboDi.get(id) } };
    assert.deepEqual(await r.json(), atteso);
    const rr = await ricarica();
    assert.equal(rr.status, 200);
    assert.deepEqual(await rr.json(), atteso, 'dopo un ricaricamento, la stessa persona');
    assert.deepEqual((await pannello()).rivelazione, { indice: i + 1, totale: 4 });
    assert.equal((await avanti(i)).status, 409, 'doppio tocco');
    assert.equal((await avanti(i + 5)).status, 409);
    assert.equal(fase(), 'rivelazione');
    assert.ok(!('classifica' in (await io(P[0]))));
  }
  const r = await avanti(ordine.length - 1);
  assert.equal(r.status, 200);
  const { classifica } = await r.json();
  assert.equal(fase(), 'finito');
  assert.deepEqual(await (await ricarica()).json(), { classifica });
  assert.deepEqual((await pannello()).rivelazione, { indice: 3, totale: 4 });
  // Marco e Sara indovinano; Luca sbaglia (Sara Babbo perfetto); Giulia non risponde (Luca Babbo perfetto)
  assert.deepEqual(classifica.map((c) => [c.nome, c.punti, c.indovinato, c.babboPerfetto]), [
    ['Sara Gamma', 2, true, true], ['Luca Delta', 1, false, true], ['Marco Beta', 1, true, false], ['Giulia Alfa', 0, false, false]]);
  assert.equal((await avanti(ordine.length - 1)).status, 409);
  assert.equal((await avanti(ordine.length)).status, 409);
});

test('finito: /api/io ha babbo.nome e classifica; il resto resta chiuso', async () => {
  for (const p of P) {
    const j = await io(p);
    assert.equal(j.babbo.nome, nome(babboDi.get(p.id)));
    assert.equal(j.classifica.length, 4);
    assert.equal(j.classifica[0].nome, 'Sara Gamma');
  }
  assert.equal((await adm('/estrazione', 'POST', { rifai: true })).status, 409);
  assert.equal((await adm('/esclusioni', 'PUT', [])).status, 409);
  assert.equal((await adm('/persone/' + P[0].id, 'DELETE', undefined)).status, 409);
  assert.equal((await ipotesi(P[0], P[3].id)).status, 409);
  for (const r of ['/ipotesi/chiudi', '/rivelazione/avvia']) assert.equal((await adm(r)).status, 409, r);
});
