// Quantità come si contano a tavola: pezzi, tazze, bicchieri, porzioni.
//
// Il diario salva sempre i grammi, su cui si calcolano calorie e macro. Accanto può
// salvare la misura scelta, `measure: { k, g }`, dove g sono i grammi di una unità:
// serve solo a riscrivere "2 pezzi (110 g)". Le voci senza misura restano in grammi.
import { findBaseFood, normalize } from './data/foods-base.js';
import { PIECES, ONE_EACH, DRINKS, SERVED_IN } from './data/measures.js';
import { fmt, num, round } from './utils.js';

const MUG = 250;
const GLASS = 200;

const NAMES = {
  piece: ['pezzo', 'pezzi'],
  portion: ['porzione', 'porzioni'],
  mug: ['tazza', 'tazze'],
  glass: ['bicchiere', 'bicchieri'],
  cup: ['tazzina', 'tazzine'],
  shot: ['bicchierino', 'bicchierini'],
  g: ['g', 'g'],
  ml: ['ml', 'ml']
};
const TITLES = {
  piece: 'Pezzi',
  portion: 'Porzioni',
  mug: 'Tazze',
  glass: 'Bicchieri',
  cup: 'Tazzine',
  shot: 'Bicchierini',
  g: 'Grammi',
  ml: 'Millilitri'
};

const byName = (names, value) => names.map((n) => [normalize(n), value]);
const PIECE_G = new Map(Object.entries(PIECES).map(([n, g]) => [normalize(n), g]));
const DRINK_IN = new Map([
  ...byName(DRINKS, 'any'),
  ...Object.entries(SERVED_IN).flatMap(([k, names]) => byName(names, k))
]);

const isRecipe = (food) => food.source === 'recipe' || /^(Ricetta|Idea ricetta)$/.test(food.brand || '');
/** Voce di tabella da cui prendere pesi e porzioni; prodotti e ricette hanno i propri. */
const baseOf = (food) => (food.code || isRecipe(food) ? null : findBaseFood(food.name));

/** Le bevande si leggono in millilitri: 1 ml vale 1 g, come i valori per 100. */
export const isDrink = (food) =>
  Boolean(food.liquid) || (Boolean(baseOf(food)) && DRINK_IN.has(normalize(food.name)));

export const servingOf = (food) => num(baseOf(food)?.servingG) || num(food.servingG);

const isPlain = (m) => m.k === 'g' || m.k === 'ml';
export const isCount = (m) => !isPlain(m);

/** Mezza pizza e mezza banana hanno senso, mezzo cracker no. */
const stepOf = ({ k, g }) => (k === 'piece' && g < 100 ? 1 : 0.5);

/** Latte e simili si bevono in tazza, acqua e succhi nel bicchiere. */
const IN_MUG = /^(latte\b|latticello|kefir)/;

/** Misure di un alimento, la più comoda per prima e l'unità di peso in fondo. */
export function measuresOf(food) {
  const base = baseOf(food);
  const serving = servingOf(food);
  const drink = isDrink(food);
  const out = [];

  if (drink) {
    const kind = base ? DRINK_IN.get(normalize(food.name)) : 'any';
    if (kind === 'any') {
      const pair = [{ k: 'glass', g: GLASS }, { k: 'mug', g: MUG }];
      out.push(...(IN_MUG.test(normalize(food.name)) ? pair.reverse() : pair));
    } else out.push({ k: kind, g: serving });
  } else {
    const piece = base ? PIECE_G.get(normalize(base.name)) || (ONE_EACH.test(base.name) && serving) : 0;
    if (serving && serving !== piece) out.push({ k: 'portion', g: serving });
    if (piece) {
      // Mele, olive e mandorle si contano. Prima la porzione solo se i pezzi non ci
      // stanno: una patata da 150 g contro una porzione da 200.
      const n = Math.max(1, Math.round(serving / piece));
      const handy = Math.abs((n * piece) / serving - 1) < 0.25;
      out.splice(handy ? 0 : 1, 0, { k: 'piece', g: piece });
    }
  }
  out.push({ k: drink ? 'ml' : 'g', g: 1 });
  return out;
}

/** Mandorle, olive, chicchi: nessuno ne conta mezzo, e il peso di uno è comunque una media. */
const isTiny = (m) => m.k === 'piece' && m.g < 3;

/** Quante unità mostrare per questi grammi. */
export const countOf = (grams, m) => (isTiny(m) ? Math.max(1, Math.round(grams / m.g)) : round(grams / m.g, 2));

/** Quante unità sono `grams`; null se non fanno un numero intero o e mezzo. */
function wholeCount(grams, m, max = 6) {
  const n = grams / m.g;
  if (isTiny(m)) return n >= 1 ? countOf(grams, m) : null;
  const steps = n / stepOf(m);
  return n > 0 && n <= max && Math.abs(steps - Math.round(steps)) < 0.001 ? n : null;
}

/** La misura che descrive bene questi grammi, altrimenti l'unità di peso. */
export function measureFor(food, grams) {
  const all = measuresOf(food);
  return all.find((m) => isCount(m) && wholeCount(num(grams), m)) || all[all.length - 1];
}

/** Quantità da proporre: l'ultima usata, quella prevista dalla dieta, una porzione. */
export function defaultQuantity(food, last = null) {
  const all = measuresOf(food);
  const plain = all[all.length - 1];
  if (num(last?.g) > 0) {
    const same = all.find((m) => m.k === last.k && m.g === last.u);
    return { grams: last.g, measure: same || plain };
  }
  if (num(food.grams) > 0) return { grams: food.grams, measure: measureFor(food, food.grams) };
  const [first] = all;
  if (first === plain) return { grams: 100, measure: plain };
  const n = first.k === 'piece' ? Math.max(1, Math.round(servingOf(food) / first.g)) : 1;
  return { grams: round(n * first.g, 1), measure: first };
}

/** Una bevanda ha due abitudini distinte: a colazione e nel resto della giornata. */
export const habitKey = (food, slot) => (isDrink(food) && slot === 'colazione' ? 'mattina' : 'giorno');

// ---------- Testi ----------

/** 1½, ½, 2, 1,3 */
export function countText(n) {
  const whole = Math.floor(n);
  if (n > 0 && Math.abs(n - whole - 0.5) < 0.001) return `${whole || ''}½`;
  return fmt(n, Number.isInteger(round(n, 2)) ? 0 : 1);
}
export const weightText = (grams, unit = 'g') => `${fmt(grams, Number.isInteger(round(grams, 1)) ? 0 : 1)} ${unit}`;
export const measureTitle = (m) => TITLES[m.k];
export const measureName = (m, n) => NAMES[m.k][n > 1 ? 1 : 0];
export const plainUnit = (food) => (isDrink(food) ? 'ml' : 'g');

const DRUNK = new Set(['mug', 'glass', 'cup', 'shot']);

/** "2 pezzi (110 g)", "1 tazza (250 ml)", oppure "80 g". */
export function quantityText(grams, measure) {
  if (!measure || !NAMES[measure.k] || isPlain(measure) || !(num(measure.g) > 0)) {
    return weightText(grams, measure?.k === 'ml' ? 'ml' : 'g');
  }
  const n = countOf(grams, measure);
  return `${countText(n)} ${measureName(measure, n)} (${weightText(grams, DRUNK.has(measure.k) ? 'ml' : 'g')})`;
}

/**
 * Quantità di una riga del piano. Se la misura non è stata scelta a mano si dicono
 * pezzi, tazze e bicchieri quando tornano; "1 porzione" non aggiungerebbe nulla.
 */
export function plannedText(item) {
  if (item.measure) return quantityText(item.grams, item.measure);
  const m = measureFor(item, item.grams);
  return quantityText(item.grams, m.k === 'portion' ? null : m);
}

// ---------- Scelta della quantità ----------

export const measureStep = (m) => (m.k === 'g' ? 10 : m.k === 'ml' ? 50 : stepOf(m));

/** Scorciatoie: numeri nella misura scelta. */
export function shortcuts(food, m) {
  if (m.k === 'ml') return [100, 200, 330, 500];
  if (m.k === 'g') {
    const serving = servingOf(food);
    const list = [30, 50, 100, 150, 200, 250];
    return serving && !list.includes(serving) ? [serving, ...list] : list;
  }
  if (m.k === 'piece' && m.g < 100) {
    const usual = Math.round(servingOf(food) / m.g);
    return usual > 6 ? [...new Set([5, 10, 20, usual])].sort((a, b) => a - b) : [1, 2, 3, 4];
  }
  return [0.5, 1, 2];
}

/**
 * Cambio di misura. Fra tazza e bicchiere resta il numero, altrimenti si cerca
 * la quantità più vicina ai grammi di prima.
 */
export function convert(grams, from, to) {
  if (isPlain(to)) return grams;
  if (DRUNK.has(from.k) && DRUNK.has(to.k)) return round((grams / from.g) * to.g, 1);
  const step = stepOf(to);
  return round(Math.max(step, Math.round(grams / to.g / step) * step) * to.g, 1);
}
