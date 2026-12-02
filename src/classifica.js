// mappa: Babbo → destinatario; ipotesi: persona → sospetto; nomi: id → nome (tutti gli iscritti).
// 1 punto a chi indovina il suo Babbo, 1 a ogni Babbo che il suo destinatario non ha indovinato (l'unico che poteva).
export function classifica(mappa, ipotesi, nomi) {
  const babboDi = new Map([...mappa].map(([b, d]) => [d, b]));
  const indovina = (id) => babboDi.has(id) && ipotesi.get(id) === babboDi.get(id);
  return [...nomi].map(([id, nome]) => {
    const indovinato = indovina(id), babboPerfetto = mappa.has(id) && !indovina(mappa.get(id));
    return { id, nome, punti: indovinato + babboPerfetto, indovinato, babboPerfetto };
  }).sort((a, b) => b.punti - a.punti || a.nome.localeCompare(b.nome, 'it'));
}
