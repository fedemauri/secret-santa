import { json, Errore, leggiJson } from '../http.js';
import { nuovoToken, impronta, uguali } from '../token.js';
import { impostazione } from '../db.js';

async function richiediAdmin(request, env) {
  if (!env.ADMIN_TOKEN || !(await uguali(request.headers.get('X-Admin') ?? '', env.ADMIN_TOKEN)))
    throw new Errore(403, 'Non autorizzato');
}

export async function leggiAdmin(request, env) {
  await richiediAdmin(request, env);
  const [fase, aperte, regole, persone, esclusioni] = await Promise.all([
    impostazione(env, 'fase'), impostazione(env, 'iscrizioni_aperte'), impostazione(env, 'regole'),
    env.DB.prepare('SELECT id, nome FROM persone ORDER BY id').all(),
    env.DB.prepare('SELECT a, b FROM esclusioni ORDER BY a, b').all(),
  ]);
  return json({ fase, iscrizioniAperte: aperte === '1', codiceGruppo: env.CODICE_GRUPPO, regole: JSON.parse(regole),
    persone: persone.results, esclusioni: esclusioni.results.map((e) => [e.a, e.b]),
    contatori: {} }); // shortcut: i contatori li riempie il Task 7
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
  // shortcut: dopo l'estrazione serve ritira(env, id) del Task 7; per ora 409
  if ((await impostazione(env, 'fase')) !== 'iscrizioni') throw new Errore(409, 'Estrazione già fatta');
  const q = (sql) => env.DB.prepare(sql).bind(id, id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM persone WHERE id = ?').bind(id),
    env.DB.prepare('DELETE FROM desideri WHERE persona = ?').bind(id),
    q('DELETE FROM esclusioni WHERE a = ? OR b = ?'),
    q('DELETE FROM ipotesi WHERE persona = ? OR sospetto = ?'),
  ]);
  return json({ ok: true });
}

export async function nuovoLink(request, env, m) {
  await richiediAdmin(request, env);
  const token = nuovoToken();
  const r = await env.DB.prepare('UPDATE persone SET token_hash = ? WHERE id = ?').bind(await impronta(token), Number(m[1])).run();
  if (!r.meta.changes) throw new Errore(404, 'Non trovato');
  return json({ token });
}
