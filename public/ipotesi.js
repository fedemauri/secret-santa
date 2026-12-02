// Indovina chi è il tuo Babbo: la scelta fino alla chiusura, poi l'ipotesi bloccata, la serata e il finale con la classifica.
import { $, $$, el, api, NIENTE_RETE, RM, esplosione, slot, tabellaRecord } from '/comune.js';
import { H, stop, cambiato, chiediAggiornamento } from '/sessione.js';

let salvata = null, voluta = null, inVolo = false, nomi = new Map();

export function ipotesi({ io, fase, iscritti, babbo, classifica }) {
  nomi = new Map(iscritti.map((p) => [p.id, p.nome]));
  if (!inVolo) salvata = voluta = babbo.ipotesi; // un salvataggio in corso vince sul dato del giro di prima
  const inGioco = fase === 'gioco';
  $('#ipotesi-box').hidden = fase === 'finito';
  $('#ipotesi').hidden = $('#ip-aiuto').hidden = $('#ip-salvata').hidden = !inGioco;
  $('#ip-chiusa').hidden = inGioco;
  $('#serata').hidden = fase !== 'rivelazione';
  if (inGioco) scelte(iscritti);
  else chiusa();
  if (fase === 'finito') finale(io, babbo, classifica);
}

/* ----- In gioco: un nome tra gli iscritti, cambiabile ----- */
function scelte(iscritti) {
  if (cambiato('iscritti', iscritti)) {
    $('#scelte').replaceChildren(...iscritti.map((p) => {
      const l = el('label'), i = el('input'), s = el('span', 'px', p.nome);
      Object.assign(i, { type: 'radio', name: 'ipotesi', value: p.id });
      i.onchange = () => { voluta = p.id; salva(); };
      l.append(i, s);
      return l;
    }));
  }
  if (!inVolo) segna(salvata);
  scritta();
}
const segna = (id) => $$('#scelte input').forEach((i) => { i.checked = Number(i.value) === id; });
function scritta() {
  const t = salvata === null ? 'Non hai ancora scelto nessuno.' : `La tua ipotesi: ${nomi.get(salvata) ?? '…'}.`;
  if ($('#ip-salvata').textContent !== t) $('#ip-salvata').textContent = t;
}

// una richiesta alla volta: se intanto si è scelto un altro nome, si salva quello dopo
async function salva() {
  if (inVolo) return;
  inVolo = true;
  $('#ip-err').textContent = '';
  while (voluta !== salvata) {
    const v = voluta;
    const x = await api('/api/ipotesi', { metodo: 'PUT', corpo: { sospetto: v }, h: H });
    if (x.stato === 401) { inVolo = false; return stop(401); }
    if (x.stato !== 204) {
      $('#ip-err').textContent = x.stato === 409 ? 'Le ipotesi sono chiuse: resta quella di prima.'
        : x.stato === 400 ? 'Questa persona non è più nel gioco: scegline un\'altra.' : x.stato ? 'Ipotesi non salvata. Riprova.' : NIENTE_RETE;
      voluta = salvata;
      segna(salvata);
      if (x.stato === 409 || x.stato === 400) chiediAggiornamento();
      break;
    }
    salvata = v;
  }
  inVolo = false;
  segna(salvata); // le scelte possono essere state ridisegnate (un ritiro) mentre si salvava
  scritta();
}

/* ----- Dopo la chiusura: l'ipotesi resta com'è ----- */
function chiusa() {
  const p = $('#ip-chiusa');
  if (salvata === null) { p.textContent = 'Le ipotesi sono chiuse e tu non ne hai data nessuna.'; return; }
  p.replaceChildren('Le ipotesi sono chiuse. La tua: ', el('b', '', nomi.get(salvata) ?? '…'), '.');
}

/* ----- Finito: il nome del Babbo gira come allo slot e si ferma (la prima volta), poi la classifica ----- */
function finale(io, babbo, classifica) {
  if (!cambiato('finale', [babbo.nome, babbo.ipotesi, classifica])) return;
  const box = $('#finale'), nome = $('#fin-nome'), v = $('#fin-verdetto');
  const mio = classifica.find((p) => p.id === io.id);
  const giusto = !!mio?.indovinato;
  $('#fin-elfo').textContent = babbo.elfo;
  v.className = 'verdetto px ' + (giusto ? 'si' : 'no');
  v.textContent = giusto ? 'Indovinato! +1 per te'
    : babbo.ipotesi === null ? 'Non avevi dato un\'ipotesi: il punto va al tuo Babbo'
    : `Avevi detto ${nomi.get(babbo.ipotesi) ?? 'un altro'}: ti ha fregato!`;
  tabellaRecord($('#fin-tabella'), classifica, io.id);
  if (mio) {
    const pos = 1 + classifica.filter((q) => q.punti > mio.punti).length;
    $('#mio-posto').textContent = `Hai ${mio.punti} ${mio.punti === 1 ? 'punto' : 'punti'}: sei ${pos}° in classifica.`;
  }
  box.hidden = $('#fin-classifica').hidden = false;

  const chiave = 'ss-finale-' + io.id;
  let visto = null;
  try { visto = localStorage.getItem(chiave); } catch {}
  const fine = (festa) => {
    box.className = 'finale px vinto';
    v.hidden = false;
    $('#fin-annuncio').textContent = `Il tuo Babbo era ${babbo.nome}. ${v.textContent}`;
    if (festa) esplosione(nome, giusto ? 72 : 48);
  };
  if (visto === babbo.nome) { nome.textContent = babbo.nome; return fine(false); }
  try { localStorage.setItem(chiave, babbo.nome); } catch {}
  v.hidden = true;
  box.className = 'finale px gira';
  box.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'center' });
  slot(nome, [...nomi.values()], babbo.nome, () => fine(true));
}
