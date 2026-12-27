// Frasi di incoraggiamento. Nascono dai dati del giorno: niente citazioni a caso.
//
// Tono: si riconosce quello che è stato fatto, non si rimprovera quello che
// manca, e un giorno fuori intervallo non è mai trattato come una colpa.
import { num, fmt, fromISODate } from './utils.js';
import { TOLERANCE } from './progress.js';

/** Stessa data, stessa frase: non cambia a ogni ridisegno della pagina. */
function pick(list, iso) {
  const day = Math.floor(fromISODate(iso).getTime() / 86400000);
  return list[((day % list.length) + list.length) % list.length];
}

/** Ritorna { title, text } per l'apertura del riepilogo. */
export function encouragement({ iso, today, hour, totals, count, targets, streak, path, week = [] }) {
  const target = num(targets.kcal, 2000);
  const inRange = count > 0 && Math.abs(totals.kcal - target) <= target * TOLERANCE;
  const over = totals.kcal > target * (1 + TOLERANCE);
  const nextStep = path?.next ? Math.abs(path.current - path.next.value) : null;

  if (iso !== today) {
    if (!count) return { title: 'Giornata senza registrazioni', text: 'Se ricordi cosa hai mangiato puoi aggiungerlo anche adesso.' };
    if (inRange) return { title: 'Giornata in equilibrio', text: 'Calorie nell’intervallo: è un giorno da ripetere.' };
    if (over) return { title: 'Giornata più abbondante', text: 'Capita, e da sola non sposta il percorso. Conta la media della settimana.' };
    return { title: 'Giornata leggera', text: 'Sotto l’intervallo: forse manca qualche pasto, oppure serviva mangiare un po’ di più.' };
  }

  if (path?.done) {
    return { title: `Sei a ${fmt(path.current, 1)} kg: obiettivo raggiunto`, text: 'Hai fatto tutta la strada. Quando vuoi, scegli il prossimo obiettivo.' };
  }

  if (!count) {
    if (streak >= 3) {
      return { title: `${streak} giorni di fila nel diario`, text: 'Bel ritmo. Per continuare basta registrare il prossimo pasto.' };
    }
    return pick(
      hour < 11
        ? [
            { title: 'Si comincia dalla colazione', text: 'Un pasto alla volta: il resto della giornata viene da sé.' },
            { title: 'Una giornata nuova', text: 'Non serve che sia perfetta. Serve che cominci.' },
            { title: 'Parti con calma', text: 'Registrare la colazione richiede meno di un minuto.' }
          ]
        : [
            { title: 'C’è ancora tempo', text: 'Riparti dal prossimo pasto: ogni registrazione conta.' },
            { title: 'Si riprende da qui', text: 'Anche un solo pasto annotato rende la giornata più chiara.' }
          ],
      iso
    );
  }

  if (over) {
    return pick(
      [
        { title: 'Oggi un po’ più del previsto', text: 'Un giorno sopra non cancella i progressi. Conta la media della settimana.' },
        { title: 'Giornata abbondante, percorso intatto', text: 'Domani si riprende come sempre, senza saltare pasti per compensare.' }
      ],
      iso
    );
  }

  if (inRange) {
    return pick(
      [
        { title: 'Giornata in equilibrio', text: 'Sei nell’intervallo giusto. Continua con questo passo.' },
        { title: 'Oggi hai centrato l’obiettivo', text: 'Sono le giornate normali come questa a fare la differenza.' }
      ],
      iso
    );
  }

  if (nextStep != null && nextStep > 0 && nextStep <= 1) {
    return { title: `Ti mancano ${fmt(nextStep, 1)} kg alla prossima tappa`, text: 'Ci sei quasi. Continua così, senza fretta.' };
  }

  const near = week.find((g) => g.need > 0 && g.need - g.done === 1);
  if (near) {
    return { title: `Ancora un giorno per “${near.label.toLowerCase()}”`, text: `${near.done} ${near.done === 1 ? 'giorno' : 'giorni'} su ${near.need} questa settimana: sei a un passo.` };
  }

  if (streak >= 3) {
    return { title: `${streak} giorni di fila nel diario`, text: 'La costanza sta facendo il suo lavoro, un pasto dopo l’altro.' };
  }
  return pick(
    [
      { title: 'Stai andando bene', text: 'Hai già messo in chiaro una parte della giornata.' },
      { title: 'Un pasto alla volta', text: 'Piccole scelte ripetute valgono più di una giornata perfetta.' },
      { title: 'Buon ritmo', text: 'Continua ad annotare: più il diario è completo, più ti è utile.' }
    ],
    iso
  );
}

/** Frase breve per il percorso del peso. */
export function pathPhrase(path) {
  if (!path) return '';
  if (path.done) return 'Obiettivo raggiunto. Ora si tratta di restarci con calma.';
  const left = Math.abs(path.current - path.next.value);
  if (path.pct === 0) return `La prima tappa è a ${fmt(left, 1)} kg da qui. Un passo per volta.`;
  if (path.pct >= 0.5) return `Più di metà strada è alle spalle. Prossima tappa fra ${fmt(left, 1)} kg.`;
  return `Hai già percorso ${fmt(Math.abs(path.moved), 1)} kg. Prossima tappa fra ${fmt(left, 1)} kg.`;
}
