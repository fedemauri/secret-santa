import { impostazione, statoFinale, StatoCambiato } from '../db.js';
import { json, Errore, leggiJson } from '../http.js';
import { personaDaRichiesta } from './gruppo.js';
import { adesso, giorniIndizi, sbloccato } from '../tempo.js';

async function richiediPersona(request, env) {
  const p = await personaDaRichiesta(request, env);
  if (!p) throw new Errore(401, 'Non autorizzato');
  return p;
}

const FASI_GIOCO = ['gioco', 'ipotesi_chiuse', 'rivelazione', 'finito'];

// Coppia dell'utente in una fase di gioco: {dest, babbo, mioElfo, elfoBabbo}; altrimenti 409.
async function coppie(env, id, fase) {
  const [mia, sua] = await env.DB.batch([
    env.DB.prepare('SELECT destinatario, elfo FROM abbinamenti WHERE babbo = ?').bind(id),
    env.DB.prepare('SELECT babbo, elfo FROM abbinamenti WHERE destinatario = ?').bind(id),
  ]);
  const a = mia.results[0], b = sua.results[0];
  if (!FASI_GIOCO.includes(fase) || !a || !b) throw new Errore(409, 'Non ancora');
  return { dest: a.destinatario, babbo: b.babbo, mioElfo: a.elfo, elfoBabbo: b.elfo };
}

export async function leggiIo(request, env) {
  const io = await richiediPersona(request, env);
  const [fase, regole, desideri, p] = await Promise.all([
    impostazione(env, 'fase'),
    impostazione(env, 'regole'),
    env.DB.prepare('SELECT id, testo, link FROM desideri WHERE persona = ? ORDER BY id').bind(io.id).all(),
    env.DB.prepare('SELECT avviso, letto_da_babbo, letto_da_dest FROM persone WHERE id = ?').bind(io.id).first(),
  ]);
  const base = { io: { id: io.id, nome: io.nome }, fase, regole: JSON.parse(regole),
    desideri: desideri.results, avviso: p.avviso };
  if (!FASI_GIOCO.includes(fase)) return json(base);
  const c = await coppie(env, io.id, fase).catch((e) => { if (e instanceof Errore) return null; throw e; });
  if (!c) return json(base);
  const [dd, nomi, mCh, mBa, iscritti, iMiei, iBabbo, ipo] = await env.DB.batch([
    env.DB.prepare('SELECT id, testo, link, preso FROM desideri WHERE persona = ? ORDER BY id').bind(c.dest),
    env.DB.prepare('SELECT nome FROM persone WHERE id = ?').bind(c.dest),
    env.DB.prepare('SELECT id, da_babbo, testo, creato FROM messaggi WHERE babbo = ? AND destinatario = ? ORDER BY id').bind(io.id, c.dest),
    env.DB.prepare('SELECT id, da_babbo, testo, creato FROM messaggi WHERE babbo = ? AND destinatario = ? ORDER BY id').bind(c.babbo, io.id),
    env.DB.prepare('SELECT id, nome FROM persone WHERE id <> ? ORDER BY nome').bind(io.id),
    env.DB.prepare('SELECT giorno, testo FROM indizi WHERE babbo = ? AND destinatario = ?').bind(io.id, c.dest),
    env.DB.prepare('SELECT giorno, testo FROM indizi WHERE babbo = ? AND destinatario = ? ORDER BY giorno').bind(c.babbo, io.id),
    env.DB.prepare('SELECT sospetto FROM ipotesi WHERE persona = ?').bind(io.id),
  ]);
  // il nome del Babbo e la classifica solo dopo l'ultima persona della rivelazione
  const fine = fase === 'finito' ? await statoFinale(env) : null;
  const ora = adesso(request, env);
  const scritti = new Map(iMiei.results.map((r) => [r.giorno, r.testo]));
  const giorni = giorniIndizi(await impostazione(env, 'data_estrazione'), JSON.parse(regole).quando);
  const indiziMiei = giorni
    .map((giorno) => ({ giorno, testo: scritti.get(giorno) ?? null, sbloccato: sbloccato(giorno, ora) }));
  // mio: dal punto di vista di chi legge; nonLetti: dopo il puntatore e scritti dall'altro
  const chat = (righe, mioBabbo, letto) => {
    const l = righe.results.map((m) => ({ id: m.id, mio: (m.da_babbo === 1) === mioBabbo, testo: m.testo, creato: m.creato }));
    return { chat: l, nonLetti: l.filter((m) => !m.mio && m.id > letto).length };
  };
  return json({ ...base,
    destinatario: { nome: nomi.results[0]?.nome ?? (() => { throw new Errore(409, 'Non ancora'); })(),
      desideri: dd.results.map((d) => ({ ...d, preso: d.preso === 1 })), ...chat(mCh, true, p.letto_da_babbo) },
    babbo: { elfo: c.elfoBabbo, ...chat(mBa, false, p.letto_da_dest), indizi: iBabbo.results.filter((r) => giorni.includes(r.giorno) && sbloccato(r.giorno, ora)),
      ipotesi: ipo.results[0]?.sospetto ?? null, ...(fine && { nome: fine.nomi.get(c.babbo) }) },
    mioElfo: c.mioElfo, iscritti: iscritti.results, indiziMiei, ...(fine && { classifica: fine.classifica }) });
}

export async function segnaPreso(request, env, m) {
  const io = await richiediPersona(request, env);
  const { preso } = await leggiJson(request);
  if (typeof preso !== 'boolean') throw new Errore(400, 'Valore non valido');
  const { dest } = await coppie(env, io.id, await impostazione(env, 'fase'));
  const r = await env.DB.prepare('UPDATE desideri SET preso = ? WHERE id = ? AND persona = ?')
    .bind(preso ? 1 : 0, Number(m[1]), dest).run();
  if (!r.meta.changes) throw new Errore(404, 'Non trovato');
  return new Response(null, { status: 204 });
}

const verso = (v) => {
  if (v !== 'destinatario' && v !== 'babbo') throw new Errore(400, 'Verso non valido');
  return v === 'destinatario';
};

export async function scriviMessaggio(request, env) {
  const io = await richiediPersona(request, env);
  const { verso: v, testo } = await leggiJson(request);
  const aBabbo = verso(v);
  const t = typeof testo === 'string' ? testo.trim() : '';
  if (!t || t.length > 500) throw new Errore(400, 'Messaggio non valido');
  const c = await coppie(env, io.id, await impostazione(env, 'fase'));
  const r = await env.DB.prepare('INSERT INTO messaggi (babbo, destinatario, da_babbo, testo, creato) VALUES (?, ?, ?, ?, ?)')
    .bind(aBabbo ? io.id : c.babbo, aBabbo ? c.dest : io.id, aBabbo ? 1 : 0, t, new Date().toISOString()).run();
  return json({ id: r.meta.last_row_id }, 201);
}

export async function segnaLetto(request, env) {
  const io = await richiediPersona(request, env);
  const { verso: v, id } = await leggiJson(request);
  const aBabbo = verso(v);
  if (!Number.isInteger(id)) throw new Errore(400, 'Id non valido');
  const c = await coppie(env, io.id, await impostazione(env, 'fase'));
  const [b, d] = aBabbo ? [io.id, c.dest] : [c.babbo, io.id];
  const col = aBabbo ? 'letto_da_babbo' : 'letto_da_dest';
  const ok = await env.DB.prepare('SELECT 1 FROM messaggi WHERE id = ? AND babbo = ? AND destinatario = ?').bind(id, b, d).first();
  if (!ok) throw new Errore(400, 'Id non valido');
  await env.DB.prepare(`UPDATE persone SET ${col} = ? WHERE id = ? AND ${col} < ?`).bind(id, io.id, id).run();
  return new Response(null, { status: 204 });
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

export async function scriviIndizio(request, env, m) {
  const io = await richiediPersona(request, env);
  const giorno = m[1];
  const { testo } = await leggiJson(request);
  const t = typeof testo === 'string' ? testo.trim() : null;
  const data = new Date(giorno + 'T00:00:00Z');
  if (t === null || t.length > 280 || !/^\d{4}-\d\d-\d\d$/.test(giorno) || isNaN(data) || data.toISOString().slice(0, 10) !== giorno) {
    throw new Errore(400, 'Indizio non valido');
  }
  const fase = await impostazione(env, 'fase');
  const c = await coppie(env, io.id, fase);
  const regole = JSON.parse(await impostazione(env, 'regole'));
  if (!giorniIndizi(await impostazione(env, 'data_estrazione'), regole.quando).includes(giorno) || sbloccato(giorno, adesso(request, env))) {
    throw new Errore(409, 'Giorno non modificabile');
  }
  await (t
    ? env.DB.prepare('INSERT INTO indizi (babbo, destinatario, giorno, testo) VALUES (?, ?, ?, ?) ON CONFLICT (babbo, giorno) DO UPDATE SET destinatario = excluded.destinatario, testo = excluded.testo')
        .bind(io.id, c.dest, giorno, t)
    : env.DB.prepare('DELETE FROM indizi WHERE babbo = ? AND giorno = ?').bind(io.id, giorno)).run();
  return new Response(null, { status: 204 });
}

export async function salvaIpotesi(request, env) {
  const io = await richiediPersona(request, env);
  const { sospetto } = await leggiJson(request);
  if (!Number.isInteger(sospetto) || sospetto === io.id) throw new Errore(400, 'Ipotesi non valida');
  if ((await impostazione(env, 'fase')) !== 'gioco') throw new Errore(409, 'Ipotesi chiuse');
  if (!(await env.DB.prepare('SELECT 1 FROM persone WHERE id = ?').bind(sospetto).first())) throw new Errore(400, 'Ipotesi non valida');
  // fase e sospetto si ricontrollano nella scrittura: una chiusura o un ritiro arrivati nel frattempo vincono
  const r = await env.DB.prepare(`INSERT INTO ipotesi (persona, sospetto) SELECT ?1, ?2
    WHERE (SELECT valore FROM impostazioni WHERE chiave = 'fase') = 'gioco' AND ?2 IN (SELECT id FROM persone)
    ON CONFLICT (persona) DO UPDATE SET sospetto = excluded.sospetto`).bind(io.id, sospetto).run();
  if (!r.meta.changes) throw new StatoCambiato();
  return new Response(null, { status: 204 });
}
