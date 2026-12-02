import { json, Errore, leggiJson } from '../http.js';
import { personaDaRichiesta } from './gruppo.js';

async function richiediPersona(request, env) {
  const p = await personaDaRichiesta(request, env);
  if (!p) throw new Errore(401, 'Non autorizzato');
  return p;
}

const impostazione = async (env, chiave) =>
  (await env.DB.prepare('SELECT valore FROM impostazioni WHERE chiave = ?').bind(chiave).first())?.valore;

export async function leggiIo(request, env) {
  const io = await richiediPersona(request, env);
  const [fase, regole, desideri, p] = await Promise.all([
    impostazione(env, 'fase'),
    impostazione(env, 'regole'),
    env.DB.prepare('SELECT id, testo, link FROM desideri WHERE persona = ? ORDER BY id').bind(io.id).all(),
    env.DB.prepare('SELECT avviso FROM persone WHERE id = ?').bind(io.id).first(),
  ]);
  return json({ io: { id: io.id, nome: io.nome }, fase, regole: JSON.parse(regole),
    desideri: desideri.results, avviso: p.avviso });
}

export async function aggiungiDesiderio(request, env) {
  const io = await richiediPersona(request, env);
  const { testo, link } = await leggiJson(request);
  const t = typeof testo === 'string' ? testo.trim() : '';
  if (!t || t.length > 200) throw new Errore(400, 'Desiderio non valido');
  let l = null;
  if (link !== undefined && link !== null) {
    l = typeof link === 'string' ? link.trim() : null;
    if (l === null || l.length > 500 || (l && !/^https?:\/\/\S+$/i.test(l))) throw new Errore(400, 'Link non valido');
    l ||= null;
  }
  const r = await env.DB.prepare('INSERT INTO desideri (persona, testo, link) VALUES (?, ?, ?)').bind(io.id, t, l).run();
  return json({ id: r.meta.last_row_id }, 201);
}

export async function cancellaDesiderio(request, env, m) {
  const io = await richiediPersona(request, env);
  const r = await env.DB.prepare('DELETE FROM desideri WHERE id = ? AND persona = ?').bind(Number(m[1]), io.id).run();
  if (!r.meta.changes) throw new Errore(404, 'Non trovato');
  return new Response(null, { status: 204 });
}

export async function avvisoVisto(request, env) {
  const io = await richiediPersona(request, env);
  await env.DB.prepare('UPDATE persone SET avviso = NULL WHERE id = ?').bind(io.id).run();
  return new Response(null, { status: 204 });
}
