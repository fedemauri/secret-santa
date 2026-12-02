import { json, Errore, leggiJson } from '../http.js';
import { nuovoToken, impronta, uguali } from '../token.js';
import { impostazione, statoAbbinamenti, applicaAbbinamenti } from '../db.js';
import { estrai, rimuovi, inserisci } from '../estrazione.js';
import { adesso, giornoRoma } from '../tempo.js';

async function richiediAdmin(request, env) {
  if (!env.ADMIN_TOKEN || !(await uguali(request.headers.get('X-Admin') ?? '', env.ADMIN_TOKEN)))
    throw new Errore(403, 'Non autorizzato');
}

export async function leggiAdmin(request, env) {
  await richiediAdmin(request, env);
  const [fase, aperte, regole, persone, esclusioni, contatori] = await Promise.all([
    impostazione(env, 'fase'), impostazione(env, 'iscrizioni_aperte'), impostazione(env, 'regole'),
    env.DB.prepare('SELECT id, nome FROM persone ORDER BY id').all(),
    env.DB.prepare('SELECT a, b FROM esclusioni ORDER BY a, b').all(),
    // solo numeri: quante persone hanno scritto indizi, messaggi, ipotesi
    env.DB.prepare(`SELECT (SELECT COUNT(DISTINCT babbo) FROM indizi) AS conIndizi,
      (SELECT COUNT(DISTINCT CASE WHEN da_babbo THEN babbo ELSE destinatario END) FROM messaggi) AS conMessaggi,
      (SELECT COUNT(*) FROM ipotesi) AS conIpotesi`).first(),
  ]);
  return json({ fase, iscrizioniAperte: aperte === '1', codiceGruppo: env.CODICE_GRUPPO, regole: JSON.parse(regole),
    persone: persone.results, esclusioni: esclusioni.results.map((e) => [e.a, e.b]),
    contatori });
}

export async function salvaRegole(request, env) {
  await richiediAdmin(request, env);
  const d = await leggiJson(request);
  const regole = {};
  for (const k of ['budget', 'quando', 'dove', 'testo']) {
    if (typeof d[k] !== 'string' || d[k].length > 2000) throw new Errore(400, 'Regole non valide');
    regole[k] = d[k];
  }
  await env.DB.prepare("UPDATE impostazioni SET valore = ? WHERE chiave = 'regole'").bind(JSON.stringify(regole)).run();
  return json({ ok: true });
}

export async function aperteIscrizioni(request, env) {
  await richiediAdmin(request, env);
  const { aperte } = await leggiJson(request);
  if (typeof aperte !== 'boolean') throw new Errore(400, 'Valore non valido');
  await env.DB.prepare("UPDATE impostazioni SET valore = ? WHERE chiave = 'iscrizioni_aperte'").bind(aperte ? '1' : '0').run();
  return json({ ok: true });
}

export async function togliPersona(request, env, m) {
  await richiediAdmin(request, env);
  const id = Number(m[1]);
  if (!(await env.DB.prepare('SELECT 1 FROM persone WHERE id = ?').bind(id).first())) throw new Errore(404, 'Non trovato');
  if (!['iscrizioni', 'gioco'].includes(await impostazione(env, 'fase'))) throw new Errore(409, 'Troppo tardi');
  await ritira(env, id);
  return json({ ok: true });
}

// Prima dell'estrazione la mappa è vuota e resta vuota: serve a tutte e due le fasi.
export async function ritira(env, id) {
  const { mappa, esclusi, elfi } = await statoAbbinamenti(env);
  const dopo = mappa.has(id) ? rimuovi(mappa, id, esclusi) : mappa; // senza abbinamento: ingresso tardivo fallito a metà
  const q = (sql) => env.DB.prepare(sql).bind(id, id);
  await applicaAbbinamenti(env, mappa, dopo, elfi, [
    env.DB.prepare('DELETE FROM persone WHERE id = ?').bind(id),
    env.DB.prepare('DELETE FROM desideri WHERE persona = ?').bind(id),
    q('DELETE FROM esclusioni WHERE a = ? OR b = ?'),
    q('DELETE FROM ipotesi WHERE persona = ? OR sospetto = ?'),
    q('DELETE FROM messaggi WHERE babbo = ? OR destinatario = ?'),
    q('DELETE FROM indizi WHERE babbo = ? OR destinatario = ?'),
  ]);
}

export async function inserisciTardivo(env, id) {
  const { mappa, esclusi, elfi } = await statoAbbinamenti(env);
  await applicaAbbinamenti(env, mappa, inserisci(mappa, id, esclusi), elfi);
}

export async function salvaEsclusioni(request, env) {
  await richiediAdmin(request, env);
  const lista = await leggiJson(request, true);
  if ((await impostazione(env, 'fase')) !== 'iscrizioni') throw new Errore(409, 'Estrazione già fatta');
  const ids = new Set((await env.DB.prepare('SELECT id FROM persone').all()).results.map((r) => r.id));
  if (!lista.every((c) => Array.isArray(c) && c.length === 2 && c[0] !== c[1] && c.every((x) => ids.has(x))))
    throw new Errore(400, 'Esclusioni non valide');
  await env.DB.batch([env.DB.prepare('DELETE FROM esclusioni'), ...lista.map(([a, b]) =>
    env.DB.prepare('INSERT OR IGNORE INTO esclusioni (a, b) VALUES (?, ?)').bind(Math.min(a, b), Math.max(a, b)))]);
  return json({ ok: true });
}

export async function estrazione(request, env) {
  await richiediAdmin(request, env);
  const { rifai } = await leggiJson(request);
  const fase = await impostazione(env, 'fase');
  if (fase !== 'iscrizioni' && !(fase === 'gioco' && rifai === true)) throw new Errore(409, 'Estrazione già fatta');
  const [{ mappa, esclusi }, persone] = await Promise.all([
    statoAbbinamenti(env), env.DB.prepare('SELECT id FROM persone').all()]);
  const dopo = estrai(persone.results.map((r) => r.id), esclusi);
  const s = (sql) => env.DB.prepare(sql);
  const imposta = (k, v) => s('INSERT OR REPLACE INTO impostazioni (chiave, valore) VALUES (?, ?)').bind(k, v);
  const daCapo = fase === 'gioco' ? ['DELETE FROM messaggi', 'DELETE FROM indizi', 'DELETE FROM ipotesi',
    'UPDATE desideri SET preso = 0', 'UPDATE persone SET letto_da_babbo = 0, letto_da_dest = 0'].map(s) : [];
  // rifare = elfi nuovi per tutti
  await applicaAbbinamenti(env, mappa, dopo, new Map(), [...daCapo,
    imposta('fase', 'gioco'), imposta('iscrizioni_aperte', '0'), imposta('data_estrazione', giornoRoma(adesso(request, env)))]);
  return json({ ok: true });
}

export async function nuovoLink(request, env, m) {
  await richiediAdmin(request, env);
  const token = nuovoToken();
  const r = await env.DB.prepare('UPDATE persone SET token_hash = ? WHERE id = ?').bind(await impronta(token), Number(m[1])).run();
  if (!r.meta.changes) throw new Errore(404, 'Non trovato');
  return json({ token });
}
