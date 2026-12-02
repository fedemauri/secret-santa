import { scegliElfi } from './estrazione.js';

export const impostazione = async (env, chiave) =>
  (await env.DB.prepare('SELECT valore FROM impostazioni WHERE chiave = ?').bind(chiave).first())?.valore;

export async function statoAbbinamenti(env) {
  const [abb, escl] = await env.DB.batch([
    env.DB.prepare('SELECT babbo, destinatario, elfo FROM abbinamenti'),
    env.DB.prepare('SELECT a, b FROM esclusioni'),
  ]);
  return {
    mappa: new Map(abb.results.map((r) => [r.babbo, r.destinatario])),
    esclusi: new Set(escl.results.map((e) => `${e.a}-${e.b}`)), // a < b per lo schema
    elfi: new Map(abb.results.map((r) => [r.babbo, r.elfo])),
  };
}

// elfi: quelli di adesso; i Babbi rimasti li tengono, chi non ne ha ne riceve uno libero.
// altre: istruzioni da eseguire in testa allo stesso batch (cancellazioni, impostazioni).
// shortcut: due cambi nello stesso istante leggono la stessa mappa e il secondo vince; se il gruppo cresce, un controllo di versione.
export async function applicaAbbinamenti(env, prima, dopo, elfi, altre = []) {
  const p = (sql, ...v) => env.DB.prepare(sql).bind(...v);
  const tenuti = new Map([...elfi].filter(([b]) => dopo.has(b)));
  const nuovi = scegliElfi([...dopo.keys()].filter((b) => !tenuti.has(b)), new Set(tenuti.values()));
  const babbiPrima = new Map([...prima].map(([b, d]) => [d, b]));
  const avviso = (id, a) =>
    p("UPDATE persone SET avviso = CASE WHEN avviso IS NULL OR avviso = ?1 THEN ?1 ELSE 'tutti_e_due' END WHERE id = ?2", a, id);

  const st = [...altre, env.DB.prepare('DELETE FROM abbinamenti')];
  // chi non era in prima (estrazione, ingresso) non riceve avvisi
  for (const [b, d] of dopo) {
    st.push(p('INSERT INTO abbinamenti (babbo, destinatario, elfo) VALUES (?, ?, ?)', b, d, tenuti.get(b) ?? nuovi.get(b)));
    if (prima.has(b) && prima.get(b) !== d) st.push(avviso(b, 'destinatario_cambiato'));
    if (prima.has(d) && babbiPrima.get(d) !== b) st.push(avviso(d, 'babbo_nuovo'));
  }
  for (const [b, d] of prima) if (dopo.get(b) !== d) st.push(
    p('DELETE FROM messaggi WHERE babbo = ? AND destinatario = ?', b, d),
    p('DELETE FROM indizi WHERE babbo = ? AND destinatario = ?', b, d),
    // la coppia non c'è più: "letto" e "preso" erano di quella chat e di quel Babbo
    p('UPDATE persone SET letto_da_dest = 0 WHERE id = ?', b),
    p('UPDATE persone SET letto_da_babbo = 0 WHERE id = ?', d),
    p('UPDATE desideri SET preso = 0 WHERE persona = ?', d));
  st.push(env.DB.prepare('DELETE FROM ipotesi WHERE sospetto NOT IN (SELECT id FROM persone)'));
  await env.DB.batch(st);
}
