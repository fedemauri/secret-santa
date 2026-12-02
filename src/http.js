export class Errore extends Error {
  constructor(stato, messaggio) { super(messaggio); this.stato = stato; }
}

export const json = (dati, stato = 200) =>
  new Response(JSON.stringify(dati), { status: stato, headers: { 'content-type': 'application/json; charset=utf-8' } });

export const errore = (stato, messaggio) => json({ errore: messaggio }, stato);

export async function leggiJson(request, array = false) {
  const testo = await request.text();
  if (new TextEncoder().encode(testo).length > 16384) throw new Errore(400, 'Richiesta troppo grande');
  try {
    const dati = JSON.parse(testo);
    if (dati === null || typeof dati !== 'object' || Array.isArray(dati) !== array) throw 0;
    return dati;
  } catch {
    throw new Errore(400, 'JSON non valido');
  }
}
