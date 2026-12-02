export const BASE = process.env.BASE;
export const GRUPPO = { 'X-Gruppo': 'gruppo-prova' };

// id: /api/io arriva col Task 3, per ora resta undefined
export async function iscrivi(nome) {
  const r = await fetch(BASE + '/api/iscrizione', {
    method: 'POST',
    headers: { ...GRUPPO, 'content-type': 'application/json' },
    body: JSON.stringify({ nome }),
  });
  if (r.status !== 201) throw new Error(`iscrizione fallita: ${r.status}`);
  const { token } = await r.json();
  return { token, id: undefined };
}
