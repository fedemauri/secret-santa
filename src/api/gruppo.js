import { impostazione, StatoCambiato } from '../db.js';
import { json, Errore, leggiJson } from '../http.js';
import { nuovoToken, impronta, uguali } from '../token.js';
import { normalizzaNome } from '../nomi.js';
import { inserisciTardivo } from './admin.js';

async function richiediGruppo(request, env) {
  if (!env.CODICE_GRUPPO || !(await uguali(request.headers.get('X-Gruppo') ?? '', env.CODICE_GRUPPO)))
    throw new Errore(403, 'Codice del gruppo non valido');
}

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
  const fase = await impostazione(env, 'fase');
  if ((await impostazione(env, 'iscrizioni_aperte')) !== '1' || !['iscrizioni', 'gioco'].includes(fase))
    throw new Errore(403, 'iscrizioni chiuse');
  const token = nuovoToken();
  let r;
  try {
    r = await env.DB.prepare('INSERT INTO persone (nome, nome_norm, token_hash, creata) VALUES (?, ?, ?, ?)')
      .bind(pulito, normalizzaNome(pulito), await impronta(token), new Date().toISOString()).run();
  } catch (e) {
    if (/UNIQUE/.test(String(e.message) + String(e.cause?.message))) return json({ errore: 'doppione' }, 409);
    throw e;
  }
  // l'estrazione può essere arrivata tra il controllo e l'inserimento: si rilegge la fase
  if ((await impostazione(env, 'fase')) !== 'iscrizioni') {
    const id = r.meta.last_row_id;
    try {
      await inserisciTardivo(env, id);
    } catch (e) {
      // senza abbinamento non entra; se intanto un'estrazione l'ha messo nel giro, resta
      const tolto = await env.DB.prepare('DELETE FROM persone WHERE id = ?1 AND ?1 NOT IN (SELECT babbo FROM abbinamenti)')
        .bind(id).run();
      if (tolto.meta.changes)
        throw e instanceof StatoCambiato ? e : new Errore(422, 'Non è stato possibile inserirti adesso: scrivi a chi organizza');
    }
  }
  return json({ token }, 201);
}
