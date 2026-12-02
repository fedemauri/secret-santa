export const impostazione = async (env, chiave) =>
  (await env.DB.prepare('SELECT valore FROM impostazioni WHERE chiave = ?').bind(chiave).first())?.valore;
