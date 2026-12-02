import { json, Errore, leggiJson } from '../http.js';
import { nuovoToken, impronta, uguali } from '../token.js';
import { normalizzaNome } from '../nomi.js';

async function richiediGruppo(request, env) {
  if (!env.CODICE_GRUPPO || !(await uguali(request.headers.get('X-Gruppo') ?? '', env.CODICE_GRUPPO)))
    throw new Errore(403, 'Codice del gruppo non valido');
}

const impostazione = async (env, chiave) =>
  (await env.DB.prepare('SELECT valore FROM impostazioni WHERE chiave = ?').bind(chiave).first())?.valore;

export async function personaDaRichiesta(request, env) {
  const m = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '');
  if (!m) return null;
  return await env.DB.prepare('SELECT id, nome FROM persone WHERE token_hash = ?').bind(await impronta(m[1])).first();
}

export async function leggiGruppo(request, env) {
  await richiediGruppo(request, env);
  const [regole, aperte, fase] = await Promise.all(
    ['regole', 'iscrizioni_aperte', 'fase'].map((c) => impostazione(env, c)));
  return json({ regole: JSON.parse(regole), iscrizioniAperte: aperte === '1', fase });
}

export async function iscrivi(request, env) {
  await richiediGruppo(request, env);
  const { nome } = await leggiJson(request);
  if (typeof nome !== 'string') throw new Errore(400, 'Nome non valido');
  const pulito = nome.trim().replace(/\s+/g, ' ');
  if (!pulito || pulito.length > 60) throw new Errore(400, 'Nome non valido');
  // shortcut: ingresso tardivo (fase gioco) arriva col Task 7; per ora 403
  if ((await impostazione(env, 'iscrizioni_aperte')) !== '1' || (await impostazione(env, 'fase')) !== 'iscrizioni')
    throw new Errore(403, 'iscrizioni chiuse');
  const token = nuovoToken();
  try {
    await env.DB.prepare('INSERT INTO persone (nome, nome_norm, token_hash, creata) VALUES (?, ?, ?, ?)')
      .bind(pulito, normalizzaNome(pulito), await impronta(token), new Date().toISOString()).run();
  } catch (e) {
    if (/UNIQUE/.test(String(e.message) + String(e.cause?.message))) return json({ errore: 'doppione' }, 409);
    throw e;
  }
  return json({ token }, 201);
}
