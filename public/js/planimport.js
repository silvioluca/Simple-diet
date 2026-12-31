// Importazione della dieta, una o più settimane, da testo, CSV o JSON.
//
// Il browser non può scaricare una pagina di un sito qualsiasi: la Same-Origin
// Policy blocca le fetch cross-origin senza CORS, e nessun sito di diete lo
// abilita. Il percorso che funziona davvero è copiare il testo e incollarlo,
// oppure caricare un file. Il parser è volutamente tollerante.
import { MEAL_SLOTS, WEEKDAYS } from './config.js';
import { searchBaseFoods, findBaseFood, normalize, asEaten } from './data/foods-base.js';
import { num, round, scaleMacros } from './utils.js';

const DAY_ALIASES = {
  1: ['lunedi', 'lun', 'mon', 'monday', '1'],
  2: ['martedi', 'mar', 'tue', 'tuesday', '2'],
  3: ['mercoledi', 'mer', 'wed', 'wednesday', '3'],
  4: ['giovedi', 'gio', 'thu', 'thursday', '4'],
  5: ['venerdi', 'ven', 'fri', 'friday', '5'],
  6: ['sabato', 'sab', 'sat', 'saturday', '6'],
  7: ['domenica', 'dom', 'sun', 'sunday', '7']
};

const SLOT_ALIASES = {
  colazione: ['colazione', 'breakfast', 'mattina presto'],
  spuntino1: ['spuntino1', 'spuntino mattina', 'spuntino mattutino', 'merenda mattina', 'snack1'],
  pranzo: ['pranzo', 'lunch'],
  spuntino2: ['spuntino2', 'spuntino pomeriggio', 'merenda', 'merenda pomeriggio', 'snack2'],
  cena: ['cena', 'dinner'],
  spuntino3: ['spuntino3', 'dopo cena', 'spuntino sera', 'snack3']
};

function matchDay(raw) {
  const v = normalize(raw);
  if (!v) return null;
  for (const [id, names] of Object.entries(DAY_ALIASES)) {
    if (names.some((n) => v === n || v.startsWith(n))) return Number(id);
  }
  return null;
}

function matchSlot(raw) {
  const v = normalize(raw);
  if (!v) return null;
  for (const [id, names] of Object.entries(SLOT_ALIASES)) {
    if (names.some((n) => v === n || v.startsWith(n))) return id;
  }
  // "spuntino" generico finisce nello spuntino del pomeriggio
  if (v.includes('spuntino') || v.includes('merenda')) return 'spuntino2';
  return null;
}

/** "Settimana 2", "sett. 2", "S2", "week 2" → 2 */
function matchWeek(raw) {
  const m = /^(?:settimana|sett\.?|s|week)\s*(\d{1,2})\s*:?$/.exec(normalize(raw));
  return m ? Number(m[1]) : null;
}

/** Settimane numerate a piacere (anche 3 e 5) → elenco ordinato, senza quelle vuote. */
const listWeeks = (byNumber) =>
  [...byNumber]
    .sort(([a], [b]) => a - b)
    .map(([, week]) => week)
    .filter((week) => Object.keys(week).length);

/** Divide una riga su virgola, punto e virgola, tab o barra verticale. */
function splitCells(line) {
  const sep = [';', '\t', '|', ','].find((s) => line.includes(s)) || ',';
  return line.split(sep).map((c) => c.trim().replace(/^["']|["']$/g, ''));
}

/** Cerca i valori nutrizionali nella tabella base quando mancano nel file. */
function lookupPer100(name) {
  const food = findBaseFood(name) || searchBaseFoods(name, 1)[0];
  return food ? food.per100 : null;
}

/**
 * Converte righe testuali in settimane di dieta.
 * Formato atteso per riga:
 *   [settimana,] giorno, pasto, alimento, grammi [, kcal100, proteine100, carboidrati100, grassi100]
 * La settimana si può anche scrivere una volta sola, su una riga a sé: "Settimana 2".
 * Le colonne nutrizionali sono opzionali: se mancano si cerca in archivio.
 *
 * Ritorna { weeks, righe, aggiunti, avvisi }.
 */
export function parsePlanText(text) {
  const byNumber = new Map();
  const avvisi = [];
  let aggiunti = 0;
  let titoli = 0;
  let current = 1;

  const lines = String(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  lines.forEach((line, i) => {
    let cells = splitCells(line);
    const numero = i + 1;

    // Salta l'intestazione del modello.
    if (i === 0 && (/^giorno/.test(normalize(cells[0])) || /^giorno/.test(normalize(cells[1] || '')))) {
      titoli++;
      return;
    }

    // "Settimana 2" da sola vale per le righe che seguono, in prima colonna per la sua.
    let week = matchWeek(cells[0]);
    if (week && !cells.slice(1).some(Boolean)) {
      current = week;
      titoli++;
      return;
    }
    if (!week && /^\d{1,2}$/.test(cells[0]) && matchDay(cells[1] || '') && matchSlot(cells[2] || '')) {
      week = Number(cells[0]);
    }
    if (week) cells = cells.slice(1);
    week ||= current;
    if (cells.length < 4) {
      avvisi.push(`Riga ${numero}: servono almeno giorno, pasto, alimento e grammi.`);
      return;
    }

    const day = matchDay(cells[0]);
    if (!day) {
      avvisi.push(`Riga ${numero}: giorno "${cells[0]}" non riconosciuto.`);
      return;
    }
    const slot = matchSlot(cells[1]);
    if (!slot) {
      avvisi.push(`Riga ${numero}: pasto "${cells[1]}" non riconosciuto.`);
      return;
    }
    const name = cells[2];
    const grams = num(cells[3]);
    if (!name || grams <= 0) {
      avvisi.push(`Riga ${numero}: alimento o grammi mancanti.`);
      return;
    }

    let per100;
    if (cells.length >= 8 && cells.slice(4, 8).some((c) => c !== '')) {
      per100 = {
        kcal: num(cells[4]),
        protein: num(cells[5]),
        carbs: num(cells[6]),
        fat: num(cells[7])
      };
    } else {
      per100 = lookupPer100(name);
      if (!per100) {
        avvisi.push(
          `Riga ${numero}: "${name}" non è in archivio e la riga non ha i valori nutrizionali. Saltata.`
        );
        return;
      }
    }

    if (!byNumber.has(week)) byNumber.set(week, {});
    (byNumber.get(week)[String(day)] ||= []).push(
      asEaten({ slot, name, brand: '', code: '', grams: round(grams, 1), per100 })
    );
    aggiunti++;
  });

  return { weeks: listWeeks(byNumber), righe: lines.length - titoli, aggiunti, avvisi };
}

/** Il JSON esportato dall'app: { weeks: [...] }, oppure { plan } delle versioni precedenti. */
export function parsePlanJSON(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data.weeks || [data.plan || data];
  const all = list.map(readWeek);
  const aggiunti = all.reduce((a, r) => a + r.aggiunti, 0);
  return {
    weeks: all.map((r) => r.plan).filter((week) => Object.keys(week).length),
    righe: aggiunti,
    aggiunti,
    avvisi: all.flatMap((r) => r.avvisi)
  };
}

function readWeek(source) {
  const plan = {};
  const avvisi = [];
  let aggiunti = 0;

  for (const [key, items] of Object.entries(source || {})) {
    const day = matchDay(key) || (Number(key) >= 1 && Number(key) <= 7 ? Number(key) : null);
    if (!day || !Array.isArray(items)) {
      avvisi.push(`Chiave "${key}" ignorata.`);
      continue;
    }
    items.forEach((it) => {
      const slot = matchSlot(it.slot || '') || 'pranzo';
      const per100 = it.per100 || lookupPer100(it.name || '');
      const grams = num(it.grams);
      if (!it.name || !per100 || grams <= 0) {
        avvisi.push(`"${it.name || '?'}" saltato: dati incompleti.`);
        return;
      }
      (plan[String(day)] ||= []).push(
        asEaten({
          slot,
          name: it.name,
          brand: it.brand || '',
          code: it.code || '',
          grams: round(grams, 1),
          ...(it.measure?.k && num(it.measure.g) > 0 ? { measure: { k: it.measure.k, g: num(it.measure.g) } } : {}),
          per100
        })
      );
      aggiunti++;
    });
  }
  return { plan, aggiunti, avvisi };
}

/** Sceglie il parser in base al contenuto. */
export function parsePlan(text) {
  const trimmed = String(text).trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return parsePlanJSON(trimmed);
    } catch (err) {
      return { weeks: [], righe: 0, aggiunti: 0, avvisi: [`JSON non valido: ${err.message}`] };
    }
  }
  return parsePlanText(trimmed);
}

/** Riepilogo kcal per giorno, per mostrare l'anteprima prima di confermare. */
export function planSummary(plan) {
  return WEEKDAYS.map((d) => {
    const items = plan[String(d.id)] || [];
    const kcal = items.reduce((a, i) => a + scaleMacros(i.per100, i.grams).kcal, 0);
    return { day: d, count: items.length, kcal: round(kcal) };
  });
}

/** Modello CSV precompilato con una giornata d'esempio. */
export function templateCSV() {
  const header =
    'settimana,giorno,pasto,alimento,grammi,kcal_100g,proteine_100g,carboidrati_100g,grassi_100g';
  const note = [
    '# Simple Diet - modello della dieta',
    '# Una riga per alimento. Le 4 colonne nutrizionali sono FACOLTATIVE:',
    '# se le lasci vuote, i valori vengono cercati in archivio dal nome.',
    '# Settimana: 1, 2, 3... Le settimane si alternano; con una sola lascia 1.',
    `# Giorni ammessi: ${WEEKDAYS.map((d) => d.label.toLowerCase()).join(', ')}`,
    `# Pasti ammessi: ${MEAL_SLOTS.map((s) => s.id).join(', ')}`
  ];
  const rows = [
    'lunedi,colazione,Yogurt greco 0%,170,,,,',
    'lunedi,colazione,Fiocchi d’avena,60,,,,',
    'lunedi,pranzo,Pasta di semola (a secco),90,,,,',
    'lunedi,pranzo,Petto di pollo cotto,150,,,,',
    'lunedi,pranzo,Olio extravergine d’oliva,10,,,,',
    'lunedi,cena,Merluzzo cotto,160,,,,',
    'lunedi,cena,Zucchine,200,,,,',
    'martedi,colazione,Pane integrale,80,,,,',
    'martedi,pranzo,Riso bianco (a secco),90,,,,',
    'martedi,cena,Uovo intero,110,,,,',
    'mercoledi,pranzo,Frullato proteico,300,55,8,3,1'
  ];
  const second = ['lunedi,pranzo,Farro perlato (a secco),80,,,,', 'lunedi,cena,Uovo intero,110,,,,'];
  return [...note, header, ...rows.map((r) => `1,${r}`), ...second.map((r) => `2,${r}`)].join('\n');
}
