// Iscrive N partecipanti finti e stampa i loro link personali.
// Uso: node scripts/finti.mjs <BASE> <codice-gruppo> <N>
//   es. node scripts/finti.mjs http://127.0.0.1:8787 gruppo-prova 10
const [base, codice, n] = process.argv.slice(2);
const quanti = Number(n);
if (!base || !codice || !Number.isInteger(quanti) || quanti < 1) {
  console.error('Uso: node scripts/finti.mjs <BASE> <codice-gruppo> <N>');
  process.exit(2);
}

const NOMI = ['Chiara', 'Marco', 'Giulia', 'Luca', 'Sara', 'Davide', 'Francesca', 'Matteo', 'Elena', 'Andrea',
  'Martina', 'Alessandro', 'Valentina', 'Simone', 'Federica', 'Lorenzo', 'Silvia', 'Tommaso', 'Ilaria', 'Pietro'];
const COGNOMI = ['Esposito', 'Ferri', 'Bianchi', 'Romano', 'Colombo', 'Ricci', 'Marino', 'Greco', 'Bruno', 'Gallo',
  'Conti', 'De Luca', 'Mancini', 'Costa', 'Giordano', 'Rizzo', 'Lombardi', 'Moretti', 'Barbieri', 'Fontana'];
const pesca = (a) => a[Math.floor(Math.random() * a.length)];

const fatti = [];
const visti = new Set();
for (let tentativi = 0; fatti.length < quanti; tentativi++) {
  if (tentativi > quanti * 20) throw new Error('troppi doppioni: il gruppo ha già quasi tutti i nomi finti');
  const nome = `${pesca(NOMI)} ${pesca(COGNOMI)}`;
  if (visti.has(nome)) continue;
  visti.add(nome);
  const r = await fetch(new URL('/api/iscrizione', base), {
    method: 'POST',
    headers: { 'X-Gruppo': codice, 'content-type': 'application/json' },
    body: JSON.stringify({ nome }),
  });
  if (r.status === 409) continue; // già iscritto da un giro precedente: ne pesco un altro
  if (r.status !== 201) throw new Error(`iscrizione di ${nome}: HTTP ${r.status} ${await r.text()}`);
  const { token } = await r.json();
  fatti.push(nome);
  console.log(`${nome.padEnd(22)} ${new URL('/p/' + token, base)}`);
}
