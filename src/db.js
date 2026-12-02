import { scegliElfi, ErroreEstrazione } from './estrazione.js';
import { Errore } from './http.js';
import { classifica } from './classifica.js';

export const impostazione = async (env, chiave) =>
  (await env.DB.prepare('SELECT valore FROM impostazioni WHERE chiave = ?').bind(chiave).first())?.valore;

export class StatoCambiato extends Errore {
  constructor() { super(409, 'Riprova tra un attimo'); }
}

// Una lettura sola (il batch è una transazione): fase, iscritti, coppie, elfi ed esclusioni dello stesso istante.
export async function statoAbbinamenti(env) {
  const [abb, escl, pers, fase] = await env.DB.batch([
    env.DB.prepare('SELECT babbo, destinatario, elfo FROM abbinamenti'),
    env.DB.prepare('SELECT a, b FROM esclusioni'),
    env.DB.prepare('SELECT id FROM persone ORDER BY id'),
    env.DB.prepare("SELECT valore FROM impostazioni WHERE chiave = 'fase'"),
  ]);
  return {
    fase: fase.results[0]?.valore,
    persone: pers.results.map((r) => r.id),
    mappa: new Map(abb.results.map((r) => [r.babbo, r.destinatario])),
    esclusi: new Set(escl.results.map((e) => `${e.a}-${e.b}`)), // a < b per lo schema
    elfi: new Map(abb.results.map((r) => [r.babbo, r.elfo])),
  };
}

// [sql, valori] di un'istruzione che fa fallire tutto il batch (CHECK a < b di esclusioni)
// se fase, coppie o iscritti non sono più quelli di `stato`: niente scritture sopra un cambio arrivato nel frattempo.
export function guardia(stato) {
  return [`INSERT INTO esclusioni (a, b) SELECT 1, 0 WHERE
    (SELECT valore FROM impostazioni WHERE chiave = 'fase') IS NOT ?1
    OR (SELECT COALESCE(group_concat(c), '') FROM (SELECT babbo || '>' || destinatario AS c FROM abbinamenti ORDER BY babbo)) <> ?2
    OR (SELECT COALESCE(group_concat(id), '') FROM (SELECT id FROM persone ORDER BY id)) <> ?3`,
  [stato.fase, [...stato.mappa].sort((x, y) => x[0] - y[0]).map(([b, d]) => `${b}>${d}`).join(','), stato.persone.join(',')]];
}

// Il batch con la guardia in testa: un cambio arrivato dopo la lettura di `stato` dà StatoCambiato e non scrive niente.
export async function batchConGuardia(env, stato, istruzioni) {
  const [g, v] = guardia(stato);
  try {
    await env.DB.batch([env.DB.prepare(g).bind(...v), ...istruzioni]);
  } catch (e) {
    // solo la guardia: è l'unica scrittura su esclusioni di questi batch
    if (/CHECK constraint failed: a < b/.test(String(e.message) + String(e.cause?.message))) throw new StatoCambiato();
    throw e;
  }
}

// Elfi per chi non ne tiene uno: mai un nome in uso adesso; se non bastano, si riusano i vecchi
// (non quelli tenuti), ma mai il proprio, che legherebbe il vecchio destinatario al nuovo.
export function elfiPer(babbi, tenuti, elfi) {
  try {
    return scegliElfi(babbi, new Set(elfi.values()));
  } catch (e) {
    if (!(e instanceof ErroreEstrazione)) throw e;
  }
  for (let t = 0; t < 1000; t++) {
    const m = scegliElfi(babbi, new Set(tenuti.values()));
    if (babbi.every((b) => m.get(b) !== elfi.get(b))) return m;
  }
  throw new ErroreEstrazione('nomi da elfo esauriti');
}

// persone.letto_da_babbo: puntatore di chi legge la chat in cui è il Babbo (col suo destinatario);
// persone.letto_da_dest: puntatore della chat col proprio Babbo. Se sparisce b→d: b.letto_da_babbo e d.letto_da_dest a 0.
// stato: quello letto da statoAbbinamenti. daCapo: nessuno tiene l'elfo (rifai).
// Tiene l'elfo solo chi tiene il destinatario: un elfo che passa a un destinatario nuovo legherebbe il vecchio e il nuovo.
// altre: istruzioni da eseguire dopo la guardia, nello stesso batch (cancellazioni, impostazioni).
export async function applicaAbbinamenti(env, stato, dopo, altre = [], daCapo = false) {
  const { mappa: prima, elfi } = stato;
  const p = (sql, ...v) => env.DB.prepare(sql).bind(...v);
  const tenuti = new Map([...elfi].filter(([b]) => !daCapo && dopo.has(b) && dopo.get(b) === prima.get(b)));
  const nuovi = elfiPer([...dopo.keys()].filter((b) => !tenuti.has(b)), tenuti, elfi);
  const babbiPrima = new Map([...prima].map(([b, d]) => [d, b]));
  const avviso = (id, a) =>
    p("UPDATE persone SET avviso = CASE WHEN avviso IS NULL OR avviso IN ('estrazione_annullata', 'estrazione_rifatta') OR avviso = ?1 THEN ?1 ELSE 'tutti_e_due' END WHERE id = ?2", a, id);

  const st = [...altre, env.DB.prepare('DELETE FROM abbinamenti')];
  // chi non era in prima (estrazione, ingresso) non riceve avvisi; da capo (rifai) l'avviso lo mette chi chiama
  for (const [b, d] of dopo) {
    st.push(p('INSERT INTO abbinamenti (babbo, destinatario, elfo) VALUES (?, ?, ?)', b, d, tenuti.get(b) ?? nuovi.get(b)));
    if (daCapo) continue;
    if (prima.has(b) && prima.get(b) !== d) st.push(avviso(b, 'destinatario_cambiato'));
    if (prima.has(d) && babbiPrima.get(d) !== b) st.push(avviso(d, 'babbo_nuovo'));
    // l'ipotesi di d riguardava il Babbo di prima: in gioco ne darà un'altra
    if (babbiPrima.get(d) !== b) st.push(p('DELETE FROM ipotesi WHERE persona = ?', d));
  }
  for (const [b, d] of prima) if (dopo.get(b) !== d) st.push(
    p('DELETE FROM messaggi WHERE babbo = ? AND destinatario = ?', b, d),
    p('DELETE FROM indizi WHERE babbo = ? AND destinatario = ?', b, d),
    // la coppia non c'è più: "letto" e "preso" erano di quella chat e di quel Babbo
    p('UPDATE persone SET letto_da_babbo = 0 WHERE id = ?', b),
    p('UPDATE persone SET letto_da_dest = 0 WHERE id = ?', d),
    p('UPDATE desideri SET preso = 0 WHERE persona = ?', d));
  st.push(env.DB.prepare('DELETE FROM ipotesi WHERE sospetto NOT IN (SELECT id FROM persone)'));
  await batchConGuardia(env, stato, st);
}

// Coppie, ipotesi e nomi dello stesso istante, con la classifica: servono solo dalla rivelazione in poi.
export async function statoFinale(env) {
  const [abb, ipo, pers] = await env.DB.batch([
    env.DB.prepare('SELECT babbo, destinatario FROM abbinamenti'),
    env.DB.prepare('SELECT persona, sospetto FROM ipotesi'),
    env.DB.prepare('SELECT id, nome FROM persone'),
  ]);
  const mappa = new Map(abb.results.map((r) => [r.babbo, r.destinatario]));
  const ipotesi = new Map(ipo.results.map((r) => [r.persona, r.sospetto]));
  const nomi = new Map(pers.results.map((r) => [r.id, r.nome]));
  return { mappa, ipotesi, nomi, classifica: classifica(mappa, ipotesi, nomi) };
}
