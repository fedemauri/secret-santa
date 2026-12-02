// Cambia la fase del gioco: prova.sh lo fa girare da solo, dopo gli altri file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { BASE, GRUPPO, iscrivi } from './aiuto.js';

// Chat, indizi e ipotesi non hanno ancora le loro API (Task 8-11): si scrivono e si leggono nel D1 locale.
const sql = (q, ...v) => {
  const d = new DatabaseSync(process.env.DB_FILE);
  try { return d.prepare(q).all(...v).map((r) => ({ ...r })); } finally { d.close(); }
};
const conta = (q, ...v) => sql(`SELECT COUNT(*) AS n FROM ${q}`, ...v)[0].n;

const OK = '{"ok":true}';
const IMPOSSIBILE = JSON.stringify({ errore: "con queste esclusioni non c'è un'estrazione possibile" });
const adm = (percorso, metodo = 'GET', corpo, h = {}) => fetch(BASE + '/api/admin' + percorso, {
  method: metodo, headers: { 'X-Admin': 'admin-prova', 'content-type': 'application/json', ...h },
  body: corpo === undefined ? undefined : JSON.stringify(corpo),
});
const io = (t) => fetch(BASE + '/api/io', { headers: { Authorization: 'Bearer ' + t } });
const iscr = (nome) => fetch(BASE + '/api/iscrizione', {
  method: 'POST', headers: { ...GRUPPO, 'content-type': 'application/json' }, body: JSON.stringify({ nome }),
});

const coppie = () => sql('SELECT babbo, destinatario, elfo FROM abbinamenti');
const mappa = () => new Map(coppie().map((r) => [r.babbo, r.destinatario]));
const elfi = () => new Map(coppie().map((r) => [r.babbo, r.elfo]));
const babbi = (m) => new Map([...m].map(([b, d]) => [d, b]));
const impostazione = (k) => sql('SELECT valore FROM impostazioni WHERE chiave = ?', k)[0]?.valore;

function controllaValida(m) {
  const ids = sql('SELECT id FROM persone').map((r) => r.id).sort();
  assert.deepEqual([...m.keys()].sort(), ids);
  assert.deepEqual([...m.values()].sort(), ids);
  const esclusi = new Set(sql('SELECT a, b FROM esclusioni').map((e) => `${e.a}-${e.b}`));
  for (const [b, d] of m) {
    assert.notEqual(b, d);
    assert.ok(!esclusi.has(`${Math.min(b, d)}-${Math.max(b, d)}`), `${b}-${d} esclusi`);
  }
  assert.equal(new Set(elfi().values()).size, m.size);
}

const P = []; // {id, token, nome}

test('prima dell\'estrazione DELETE toglie la persona e i suoi desideri', async () => {
  const c = await iscrivi('Cascata Prova');
  const r = await fetch(BASE + '/api/desideri', {
    method: 'POST', headers: { Authorization: 'Bearer ' + c.token, 'content-type': 'application/json' },
    body: JSON.stringify({ testo: 'un libro' }),
  });
  assert.equal(r.status, 201);
  assert.equal(conta('desideri WHERE persona = ?', c.id), 1);
  assert.equal(await (await adm('/persone/' + c.id, 'DELETE')).text(), OK);
  assert.equal(conta('desideri WHERE persona = ?', c.id), 0);
  // si riparte con il gruppo vuoto: gli iscritti degli altri file escono
  for (const p of (await (await adm('')).json()).persone) assert.equal(await (await adm('/persone/' + p.id, 'DELETE')).text(), OK);
  assert.equal(conta('persone'), 0);
  assert.equal(conta('desideri'), 0);
});

test('esclusioni: solo coppie di due iscritti diversi', async () => {
  for (const nome of ['Anna Uno', 'Bruno Due', 'Carla Tre', 'Dario Quattro', 'Elena Cinque', 'Fabio Sei'])
    P.push({ ...(await iscrivi(nome)), nome });
  const [a, b] = P.map((p) => p.id);
  for (const corpo of [{}, [[a, a]], [[a, 999999]], [[a, String(b)]], [[a, b, a]], [a, b]])
    assert.equal((await adm('/esclusioni', 'PUT', corpo)).status, 400, JSON.stringify(corpo));
  assert.equal(await (await adm('/esclusioni', 'PUT', [[b, a], [a, b]])).text(), OK);
  assert.deepEqual((await (await adm('')).json()).esclusioni, [[a, b]]);
});

test('esclusioni impossibili: 422 con il messaggio, nessuna estrazione', async () => {
  const [a, ...altri] = P.map((p) => p.id);
  assert.equal(await (await adm('/esclusioni', 'PUT', altri.map((x) => [a, x]))).text(), OK);
  const r = await adm('/estrazione', 'POST', {});
  assert.equal(r.status, 422);
  assert.equal(await r.text(), IMPOSSIBILE);
  assert.equal(impostazione('fase'), 'iscrizioni');
  assert.equal(conta('abbinamenti'), 0);
});

test('estrazione con 6 iscritti: {"ok":true}, fase gioco, giorno a Roma', async () => {
  const [a, b] = P.map((p) => p.id);
  assert.equal(await (await adm('/esclusioni', 'PUT', [[a, b]])).text(), OK);
  // due POST insieme: uno solo scrive, l'altro ha 409 (dalla guardia o dalla fase già cambiata)
  const due = await Promise.all([1, 2].map(() => adm('/estrazione', 'POST', {}, { 'X-Ora-Finta': '2026-12-10T23:30:00Z' })));
  const testi = await Promise.all(due.map((r) => r.text()));
  assert.deepEqual(due.map((r) => r.status).sort(), [200, 409]);
  assert.equal(testi[due.findIndex((r) => r.status === 200)], OK);
  assert.ok([JSON.stringify({ errore: 'Estrazione già fatta' }), JSON.stringify({ errore: 'Riprova tra un attimo' })]
    .includes(testi[due.findIndex((r) => r.status === 409)]));
  controllaValida(mappa());
  assert.equal(impostazione('fase'), 'gioco');
  assert.equal(impostazione('iscrizioni_aperte'), '0');
  assert.equal(impostazione('data_estrazione'), '2026-12-11');
  for (const p of P) {
    const x = await (await io(p.token)).json();
    assert.equal(x.fase, 'gioco');
    assert.equal(x.avviso, null);
    assert.notEqual(mappa().get(p.id), p.id); // shortcut: destinatario in /api/io arriva col Task 8, qui dal D1
  }
  assert.equal((await adm('/esclusioni', 'PUT', [])).status, 409);
});

test('secondo POST senza rifai: 409 e niente cambia', async () => {
  const prima = mappa();
  const r = await adm('/estrazione', 'POST', {});
  assert.equal(r.status, 409);
  assert.equal(await r.text(), JSON.stringify({ errore: 'Estrazione già fatta' }));
  assert.deepEqual(mappa(), prima);
});

test('ritiro: {"ok":true}, coppie sparite senza chat e indizi, avvisi, le altre restano', async () => {
  const [a, b, x, y, e, f] = P.map((p) => p.id);
  // x e y si sono pescati a vicenda: y pescherebbe sé stesso, quindi cambiano anche altre coppie
  const el = elfi();
  const imposta = new Map([[x, y], [y, x], [a, e], [e, b], [b, f], [f, a]]);
  sql('DELETE FROM abbinamenti');
  for (const [bb, d] of imposta) {
    sql('INSERT INTO abbinamenti VALUES (?, ?, ?)', bb, d, el.get(bb));
    sql("INSERT INTO messaggi (babbo, destinatario, da_babbo, testo, creato) VALUES (?, ?, 1, 'ciao', 't')", bb, d);
    sql("INSERT INTO indizi VALUES (?, ?, '2026-12-12', 'indizio')", bb, d);
    sql("INSERT INTO desideri (persona, testo, preso) VALUES (?, 'regalo', 1)", d);
  }
  sql('UPDATE persone SET letto_da_babbo = 7, letto_da_dest = 7, avviso = NULL');
  sql('INSERT INTO ipotesi VALUES (?, ?), (?, ?)', e, x, f, a);
  assert.deepEqual((await (await adm('')).json()).contatori, { conIndizi: 6, conMessaggi: 6, conIpotesi: 2 });

  const r = await adm('/persone/' + x, 'DELETE');
  assert.equal(r.status, 200);
  assert.equal(await r.text(), OK);

  const dopo = mappa();
  controllaValida(dopo);
  // elfo uguale solo per chi tiene il destinatario; chi ne ha uno nuovo ha un elfo mai usato prima
  for (const [bb, elfo] of elfi()) {
    if (dopo.get(bb) === imposta.get(bb)) assert.equal(elfo, el.get(bb));
    else assert.ok(![...el.values()].includes(elfo), `elfo di ${bb} già usato`);
  }
  assert.ok([...dopo].some(([bb, d]) => imposta.get(bb) !== d && bb !== y), 'la riparazione ha cambiato altre coppie');
  for (const [bb, d] of imposta) {
    const resta = dopo.get(bb) === d ? 1 : 0;
    assert.equal(conta('messaggi WHERE babbo = ? AND destinatario = ?', bb, d), resta);
    assert.equal(conta('indizi WHERE babbo = ? AND destinatario = ?', bb, d), resta);
    if (bb === x || d === x) continue;
    assert.equal(sql('SELECT letto_da_babbo AS lb FROM persone WHERE id = ?', bb)[0].lb, dopo.get(bb) === d ? 7 : 0); // bb come Babbo
    assert.equal(sql('SELECT letto_da_dest AS ld FROM persone WHERE id = ?', d)[0].ld, babbi(dopo).get(d) === bb ? 7 : 0); // d con il suo Babbo
    assert.equal(conta('desideri WHERE persona = ? AND preso = 1', d), babbi(dopo).get(d) === bb ? 1 : 0);
  }
  const bp = babbi(imposta), bd = babbi(dopo);
  for (const p of P.filter((p) => p.id !== x)) {
    const dest = imposta.get(p.id) !== dopo.get(p.id), nuovo = bp.get(p.id) !== bd.get(p.id);
    const atteso = dest && nuovo ? 'tutti_e_due' : dest ? 'destinatario_cambiato' : nuovo ? 'babbo_nuovo' : null;
    assert.equal((await (await io(p.token)).json()).avviso, atteso, p.nome);
  }
  assert.ok(['destinatario_cambiato', 'tutti_e_due'].includes(sql('SELECT avviso FROM persone WHERE id = ?', y)[0].avviso));
  // l'ipotesi di f resta solo se il suo Babbo non è cambiato (riguardava un'altra persona)
  assert.deepEqual(sql('SELECT persona, sospetto FROM ipotesi'), bp.get(f) === bd.get(f) ? [{ persona: f, sospetto: a }] : []);
  assert.equal((await io(P[2].token)).status, 401);
  for (const q of ['persone WHERE id = ?1', 'desideri WHERE persona = ?1', 'esclusioni WHERE a = ?1 OR b = ?1',
    'abbinamenti WHERE babbo = ?1 OR destinatario = ?1', 'messaggi WHERE babbo = ?1 OR destinatario = ?1',
    'indizi WHERE babbo = ?1 OR destinatario = ?1', 'ipotesi WHERE persona = ?1 OR sospetto = ?1'])
    assert.equal(conta(q, x), 0, q);
  assert.ok(!(await (await adm('')).text()).includes('Carla Tre'));
});

test('ritiro impossibile: 422 con il messaggio, la persona resta e niente cambia', async () => {
  const [a, , , y, e, f] = P.map((p) => p.id);
  // a non può regalare a nessuno degli altri tre: senza f non c'è un'estrazione valida
  sql('INSERT INTO esclusioni VALUES (?, ?), (?, ?)', a, y, a, e);
  try {
    const prima = mappa(), messaggi = conta('messaggi');
    const r = await adm('/persone/' + f, 'DELETE');
    assert.equal(r.status, 422);
    assert.equal(await r.text(), IMPOSSIBILE);
    assert.equal(conta('persone WHERE id = ?', f), 1);
    assert.deepEqual(mappa(), prima);
    assert.equal(conta('messaggi'), messaggi);
  } finally {
    sql('DELETE FROM esclusioni WHERE a = ? AND b IN (?, ?)', a, y, e);
  }
});

test('ingresso tardivo: il nuovo ha destinatario ed elfo, cambia una coppia sola', async () => {
  assert.equal((await iscr('Gino Tardi')).status, 403);
  assert.equal(await (await adm('/iscrizioni', 'POST', { aperte: true })).text(), OK);
  sql('UPDATE persone SET avviso = NULL');
  const prima = mappa(), elfiPrima = elfi();
  const g = await iscrivi('Gino Tardi');
  P.push({ ...g, nome: 'Gino Tardi' });
  const dopo = mappa();
  controllaValida(dopo);
  assert.ok(dopo.has(g.id) && dopo.get(g.id) !== g.id);
  const cambiati = [...prima].filter(([bb, d]) => dopo.get(bb) !== d);
  assert.equal(cambiati.length, 1);
  const [[aa, bb]] = cambiati;
  assert.deepEqual([dopo.get(aa), dopo.get(g.id)], [g.id, bb]);
  const el = elfi(), usati = [...elfiPrima.values()];
  for (const nuovo of [g.id, aa]) assert.ok(el.get(nuovo) && !usati.includes(el.get(nuovo)), `elfo di ${nuovo} non nuovo`);
  assert.notEqual(el.get(g.id), el.get(aa));
  for (const [b2, e2] of el) if (b2 !== g.id && b2 !== aa) assert.equal(e2, elfiPrima.get(b2));
  const avvisi = Object.fromEntries(sql('SELECT id, avviso FROM persone WHERE avviso IS NOT NULL').map((r) => [r.id, r.avviso]));
  assert.deepEqual(avvisi, { [aa]: 'destinatario_cambiato', [bb]: 'babbo_nuovo' });
  assert.equal((await (await io(g.token)).json()).fase, 'gioco');
});

test('due ingressi tardivi insieme: entrano tutti e due nel giro', async () => {
  const nomi = ['Ilaria Insieme', 'Luca Insieme'];
  const nuovi = await Promise.all(nomi.map((n) => iscrivi(n)));
  nuovi.forEach((n, i) => P.push({ ...n, nome: nomi[i] }));
  const m = mappa();
  controllaValida(m);
  for (const n of nuovi) assert.ok(m.has(n.id));
});

test('rifai: 409 senza conferma, con rifai:true rifà tutto e cancella chat, indizi, ipotesi e "preso"', async () => {
  const [a, b] = P.map((p) => p.id);
  sql("INSERT INTO messaggi (babbo, destinatario, da_babbo, testo, creato) VALUES (?, ?, 0, 'ehi', 't')", a, b);
  sql("INSERT INTO indizi VALUES (?, ?, '2026-12-13', 'altro')", a, b);
  sql('INSERT OR REPLACE INTO ipotesi VALUES (?, ?)', b, a);
  sql('UPDATE desideri SET preso = 1');
  assert.equal((await adm('/estrazione', 'POST', {})).status, 409);
  const vecchi = [...elfi().values()];
  const r = await adm('/estrazione', 'POST', { rifai: true });
  assert.equal(r.status, 200);
  assert.equal(await r.text(), OK);
  for (const t of ['messaggi', 'indizi', 'ipotesi', 'desideri WHERE preso = 1']) assert.equal(conta(t), 0, t);
  assert.deepEqual([...new Set(sql('SELECT avviso FROM persone').map((r) => r.avviso))], ['tutti_e_due']);
  controllaValida(mappa());
  for (const e of elfi().values()) assert.ok(!vecchi.includes(e), `${e} era già in uso`);
  assert.equal(impostazione('fase'), 'gioco');
  assert.equal(impostazione('iscrizioni_aperte'), '0');
  const testo = await (await adm('')).text();
  assert.deepEqual(JSON.parse(testo).contatori, { conIndizi: 0, conMessaggi: 0, conIpotesi: 0 });
  for (const k of ['Elfo ', 'abbinamenti', 'destinatario']) assert.ok(!testo.includes(k), k);
});

test('ritiro: possibile fino a ipotesi_chiuse, 409 in rivelazione e finito', async () => {
  const [a, b] = P.map((p) => p.id);
  try {
    for (const fase of ['rivelazione', 'finito']) {
      sql("UPDATE impostazioni SET valore = ? WHERE chiave = 'fase'", fase);
      const r = await adm('/persone/' + a, 'DELETE');
      assert.equal(r.status, 409, fase);
      assert.equal(await r.text(), JSON.stringify({ errore: 'Troppo tardi' }));
    }
    sql("UPDATE impostazioni SET valore = 'ipotesi_chiuse' WHERE chiave = 'fase'");
    assert.equal(await (await adm('/persone/' + b, 'DELETE')).text(), OK);
    assert.equal(conta('persone WHERE id = ?', b), 0);
    controllaValida(mappa());
  } finally {
    sql("UPDATE impostazioni SET valore = 'gioco' WHERE chiave = 'fase'");
  }
});

test('ritiro in un ciclo 1→2→3→4→1: il puntatore di 1 verso il suo Babbo resta, quello da Babbo riparte da 0', async () => {
  const ids = sql('SELECT id FROM persone ORDER BY id').map((r) => r.id).slice(0, 4);
  const el = elfi();
  const [c1, c2, c3, c4] = ids;
  for (const t of ['abbinamenti', 'messaggi', 'indizi', 'ipotesi', 'esclusioni']) sql(`DELETE FROM ${t}`);
  sql(`DELETE FROM desideri WHERE persona NOT IN (${ids.join(',')})`);
  sql(`DELETE FROM persone WHERE id NOT IN (${ids.join(',')})`);
  for (const [b, d] of [[c1, c2], [c2, c3], [c3, c4], [c4, c1]]) sql('INSERT INTO abbinamenti (babbo, destinatario, elfo) VALUES (?, ?, ?)', b, d, el.get(b));
  sql('UPDATE persone SET letto_da_babbo = 7, letto_da_dest = 7, avviso = NULL');
  const tok = P.find((p) => p.id === c1).token;
  assert.equal(await (await adm('/persone/' + c2, 'DELETE')).text(), OK);
  const [r1] = sql('SELECT letto_da_babbo AS lb, letto_da_dest AS ld FROM persone WHERE id = ?', c1);
  assert.deepEqual(r1, { lb: 0, ld: 7 });
  const nuovo = mappa().get(c1);
  sql("INSERT INTO messaggi (babbo, destinatario, da_babbo, testo, creato) VALUES (?, ?, 0, 'ciao', 't')", c1, nuovo);
  assert.equal((await (await io(tok)).json()).destinatario.nonLetti, 1);
});
