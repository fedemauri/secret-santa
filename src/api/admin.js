import { json, Errore, leggiJson } from '../http.js';
import { nuovoToken, impronta, uguali } from '../token.js';
import { impostazione, statoAbbinamenti, applicaAbbinamenti, statoFinale, guardia, StatoCambiato } from '../db.js';
import { estrai, rimuovi, rndSicuro } from '../estrazione.js';
import { adesso, giornoRoma } from '../tempo.js';

async function richiediAdmin(request, env) {
  if (!env.ADMIN_TOKEN || !(await uguali(request.headers.get('X-Admin') ?? '', env.ADMIN_TOKEN)))
    throw new Errore(403, 'Non autorizzato');
}

export async function leggiAdmin(request, env) {
  await richiediAdmin(request, env);
  const [fase, aperte, regole, persone, esclusioni, contatori, riv] = await Promise.all([
    impostazione(env, 'fase'), impostazione(env, 'iscrizioni_aperte'), impostazione(env, 'regole'),
    env.DB.prepare('SELECT id, nome FROM persone ORDER BY id').all(),
    env.DB.prepare('SELECT a, b FROM esclusioni ORDER BY a, b').all(),
    // solo numeri: quante persone hanno scritto indizi, messaggi, ipotesi
    env.DB.prepare(`SELECT (SELECT COUNT(DISTINCT babbo) FROM indizi) AS conIndizi,
      (SELECT COUNT(DISTINCT CASE WHEN da_babbo THEN babbo ELSE destinatario END) FROM messaggi) AS conMessaggi,
      (SELECT COUNT(*) FROM ipotesi) AS conIpotesi`).first(),
    impostazione(env, 'rivelazione'),
  ]);
  // solo a che punto è la rivelazione, per ridisegnare la pagina dopo un ricaricamento
  const r = ['rivelazione', 'finito'].includes(fase) ? JSON.parse(riv) : null;
  return json({ fase, iscrizioniAperte: aperte === '1', codiceGruppo: env.CODICE_GRUPPO, regole: JSON.parse(regole),
    persone: persone.results, esclusioni: esclusioni.results.map((e) => [e.a, e.b]),
    contatori, rivelazione: r && { indice: r.indice, totale: r.ordine.length } });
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
  if ((await impostazione(env, 'fase')) !== 'iscrizioni') throw new Errore(409, 'Estrazione già fatta');
  await env.DB.prepare("UPDATE impostazioni SET valore = ? WHERE chiave = 'iscrizioni_aperte'").bind(aperte ? '1' : '0').run();
  return json({ ok: true });
}

export async function togliPersona(request, env, m) {
  await richiediAdmin(request, env);
  await ritira(env, Number(m[1]));
  return json({ ok: true });
}

// Prima dell'estrazione la mappa è vuota e resta vuota: serve a tutte le fasi fino alla rivelazione.
export async function ritira(env, id) {
  const stato = await statoAbbinamenti(env);
  if (!stato.persone.includes(id)) throw new Errore(404, 'Non trovato');
  if (['rivelazione', 'finito'].includes(stato.fase)) throw new Errore(409, 'Troppo tardi'); // l'ordine della rivelazione è già fatto
  const dopo = stato.mappa.has(id) ? rimuovi(stato.mappa, id, stato.esclusi) : stato.mappa; // senza abbinamento: prima dell'estrazione
  const q = (sql) => env.DB.prepare(sql).bind(id, id);
  await applicaAbbinamenti(env, stato, dopo, [
    env.DB.prepare('DELETE FROM persone WHERE id = ?').bind(id),
    env.DB.prepare('DELETE FROM desideri WHERE persona = ?').bind(id),
    q('DELETE FROM esclusioni WHERE a = ? OR b = ?'),
    q('DELETE FROM ipotesi WHERE persona = ? OR sospetto = ?'),
    q('DELETE FROM messaggi WHERE babbo = ? OR destinatario = ?'),
    q('DELETE FROM indizi WHERE babbo = ? OR destinatario = ?'),
  ]);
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
  const stato = await statoAbbinamenti(env);
  if (stato.fase !== 'iscrizioni' && !(stato.fase === 'gioco' && rifai === true)) throw new Errore(409, 'Estrazione già fatta');
  const dopo = estrai(stato.persone, stato.esclusi);
  const s = (sql) => env.DB.prepare(sql);
  const imposta = (k, v) => s('INSERT OR REPLACE INTO impostazioni (chiave, valore) VALUES (?, ?)').bind(k, v);
  // rifare: si cancella tutto e tutti hanno Babbo, destinatario ed elfo nuovi
  const daCapo = stato.fase === 'gioco' ? ['DELETE FROM messaggi', 'DELETE FROM indizi', 'DELETE FROM ipotesi',
    'UPDATE desideri SET preso = 0',
    "UPDATE persone SET letto_da_babbo = 0, letto_da_dest = 0, avviso = 'tutti_e_due'"].map(s) : [];
  await applicaAbbinamenti(env, stato, dopo, [...daCapo,
    imposta('fase', 'gioco'), imposta('iscrizioni_aperte', '0'), imposta('data_estrazione', giornoRoma(adesso(request, env)))],
  true); // estrazione e rifai: nessuno tiene l'elfo
  return json({ ok: true });
}

// Torna alle iscrizioni per far entrare qualcuno: si perde il gioco, restano iscritti, desideri ed esclusioni.
export async function annullaEstrazione(request, env) {
  await richiediAdmin(request, env);
  await leggiJson(request);
  const stato = await statoAbbinamenti(env);
  if (stato.fase !== 'gioco') throw new Errore(409, 'Non adesso');
  const s = (sql, ...v) => env.DB.prepare(sql).bind(...v);
  const [g, v] = guardia(stato);
  try {
    await env.DB.batch([s(g, ...v), s('DELETE FROM abbinamenti'), s('DELETE FROM messaggi'), s('DELETE FROM indizi'), s('DELETE FROM ipotesi'),
      s('UPDATE desideri SET preso = 0'),
      s("UPDATE persone SET letto_da_babbo = 0, letto_da_dest = 0, avviso = 'estrazione_annullata'"),
      s("DELETE FROM impostazioni WHERE chiave = 'data_estrazione'"),
      s("UPDATE impostazioni SET valore = 'iscrizioni' WHERE chiave = 'fase'"),
      s("UPDATE impostazioni SET valore = '1' WHERE chiave = 'iscrizioni_aperte'")]);
  } catch (e) {
    if (/CHECK constraint failed: a < b/.test(String(e.message) + String(e.cause?.message))) throw new StatoCambiato();
    throw e;
  }
  return json({ ok: true });
}

export async function nuovoLink(request, env, m) {
  await richiediAdmin(request, env);
  const token = nuovoToken();
  const r = await env.DB.prepare('UPDATE persone SET token_hash = ? WHERE id = ?').bind(await impronta(token), Number(m[1])).run();
  if (!r.meta.changes) throw new Errore(404, 'Non trovato');
  return json({ token });
}

const FASE = "(SELECT valore FROM impostazioni WHERE chiave = 'fase')";

export async function chiudiIpotesi(request, env) {
  await richiediAdmin(request, env);
  const r = await env.DB.prepare("UPDATE impostazioni SET valore = 'ipotesi_chiuse' WHERE chiave = 'fase' AND valore = 'gioco'").run();
  if (!r.meta.changes) throw new Errore(409, 'Non adesso');
  return json({ ok: true });
}

// L'ordine è di tutti gli iscritti di adesso: se intanto qualcuno si ritira, non si scrive niente.
export async function avviaRivelazione(request, env) {
  await richiediAdmin(request, env);
  const ids = (await env.DB.prepare('SELECT id FROM persone ORDER BY id').all()).results.map((r) => r.id);
  const ordine = [...ids];
  for (let i = ordine.length - 1; i > 0; i--) { const j = rndSicuro(i + 1); [ordine[i], ordine[j]] = [ordine[j], ordine[i]]; }
  const valore = JSON.stringify({ ordine, indice: -1 });
  const [, f] = await env.DB.batch([
    env.DB.prepare(`INSERT OR REPLACE INTO impostazioni (chiave, valore) SELECT 'rivelazione', ?1 WHERE ${FASE} = 'ipotesi_chiuse'
      AND (SELECT COALESCE(group_concat(id), '') FROM (SELECT id FROM persone ORDER BY id)) = ?2`).bind(valore, ids.join(',')),
    env.DB.prepare(`UPDATE impostazioni SET valore = 'rivelazione' WHERE chiave = 'fase' AND valore = 'ipotesi_chiuse'
      AND (SELECT valore FROM impostazioni WHERE chiave = 'rivelazione') = ?`).bind(valore),
  ]);
  if (!f.meta.changes) throw new Errore(409, 'Non adesso');
  return json({ ok: true });
}

// Avanza solo dall'indice che il client ha visto: un doppio tocco non salta nessuno.
// L'unica risposta che dice chi è il Babbo di qualcuno prima della fine: una persona alla volta, sul televisore.
export async function avantiRivelazione(request, env) {
  await richiediAdmin(request, env);
  const { indice } = await leggiJson(request);
  const [f, riv] = await Promise.all([impostazione(env, 'fase'), impostazione(env, 'rivelazione')]);
  const stato = f === 'rivelazione' ? JSON.parse(riv) : null;
  if (!stato || indice !== stato.indice) throw new Errore(409, 'Non adesso');
  const { ordine } = stato, prossimo = indice + 1;
  const p = (sql, ...v) => env.DB.prepare(sql).bind(...v);
  if (prossimo === ordine.length) {
    const r = await p(`UPDATE impostazioni SET valore = 'finito' WHERE chiave = 'fase' AND valore = 'rivelazione'
      AND (SELECT valore FROM impostazioni WHERE chiave = 'rivelazione') = ?`, riv).run();
    if (!r.meta.changes) throw new Errore(409, 'Non adesso');
    return json({ classifica: (await statoFinale(env)).classifica });
  }
  const r = await p(`UPDATE impostazioni SET valore = ? WHERE chiave = 'rivelazione' AND valore = ? AND ${FASE} = 'rivelazione'`,
    JSON.stringify({ ordine, indice: prossimo }), riv).run();
  if (!r.meta.changes) throw new Errore(409, 'Non adesso');
  return json({ passo: await passo(env, ordine[prossimo]) });
}

async function passo(env, id) {
  const { mappa, ipotesi, nomi } = await statoFinale(env);
  const babbo = [...mappa].find(([, d]) => d === id)?.[0];
  return { nome: nomi.get(id), ipotesi: nomi.get(ipotesi.get(id)) ?? null, babbo: nomi.get(babbo) ?? null,
    indovinato: babbo !== undefined && ipotesi.get(id) === babbo };
}

// Dopo un ricaricamento: di nuovo la persona attuale (mai una non ancora rivelata), oppure la classifica alla fine.
export async function leggiRivelazione(request, env) {
  await richiediAdmin(request, env);
  const [f, riv] = await Promise.all([impostazione(env, 'fase'), impostazione(env, 'rivelazione')]);
  if (f === 'finito') return json({ classifica: (await statoFinale(env)).classifica });
  const stato = f === 'rivelazione' ? JSON.parse(riv) : null;
  if (!stato || stato.indice < 0) throw new Errore(409, 'Non adesso');
  return json({ passo: await passo(env, stato.ordine[stato.indice]) });
}
