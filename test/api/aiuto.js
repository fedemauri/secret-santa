export const BASE = process.env.BASE;
export const GRUPPO = { 'X-Gruppo': 'gruppo-prova' };

export async function iscrivi(nome) {
  const r = await fetch(BASE + '/api/iscrizione', {
    method: 'POST',
    headers: { ...GRUPPO, 'content-type': 'application/json' },
    body: JSON.stringify({ nome }),
  });
  if (r.status !== 201) throw new Error(`iscrizione fallita: ${r.status}`);
  const { token } = await r.json();
  const io = await (await fetch(BASE + '/api/io', { headers: { Authorization: 'Bearer ' + token } })).json();
  return { token, id: io.io.id };
}
