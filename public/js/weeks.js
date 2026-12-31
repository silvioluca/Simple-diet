// "La mia dieta": una o più settimane che si alternano. Sola logica, senza DOM né rete.
//
// diet = { weeks: [ { "1".."7": [voci] }, … ], start }
// `start` è il lunedì in cui comincia la settimana 1; finite le settimane si ricomincia.
import { addDays, fromISODate, isoWeekday, toISODate } from './utils.js';

export const MAX_WEEKS = 12; // il documento dell'utente su Firestore ha un limite di 1 MB
const DAYS = ['1', '2', '3', '4', '5', '6', '7'];

export const mondayOf = (iso) => addDays(iso, 1 - isoWeekday(iso));

/** Tutti e sette i giorni, anche vuoti: le mappe si fondono al salvataggio e un giorno assente resterebbe quello di prima. */
export const fullWeek = (week = {}) => Object.fromEntries(DAYS.map((d) => [d, week?.[d] || []]));

export const weekCount = (week) => DAYS.reduce((a, d) => a + (week?.[d]?.length || 0), 0);
export const isEmptyDiet = (diet) => !diet.weeks.some(weekCount);

/** Dai dati salvati; prima delle settimane multiple c'era una sola mappa `plan`. */
export function readDiet(saved, today = toISODate()) {
  const weeks = saved?.diet?.weeks?.length ? saved.diet.weeks : [saved?.plan || {}];
  return { weeks: weeks.map(fullWeek), start: saved?.diet?.start || mondayOf(today) };
}

/** Indice della settimana in uso in una data. */
export function weekIndexAt(diet, iso = toISODate()) {
  const n = diet.weeks.length;
  // Il mezzogiorno evita che l'ora legale sposti il conto di un giorno.
  const noon = (d) => fromISODate(d).setHours(12);
  const passed = Math.round((noon(mondayOf(iso)) - noon(mondayOf(diet.start))) / 604800000);
  return ((passed % n) + n) % n;
}

export const weekAt = (diet, iso) => diet.weeks[weekIndexAt(diet, iso)];
export const itemsAt = (diet, iso) => weekAt(diet, iso)[String(isoWeekday(iso))] || [];

/** Stesse settimane, ma quella di `index` è in uso adesso. */
export const startingFrom = (weeks, index, today = toISODate()) => ({
  weeks,
  start: addDays(mondayOf(today), -7 * index)
});

/** Aggiunge in coda; la settimana in uso non cambia. */
export function appendWeeks(diet, weeks, today = toISODate()) {
  return startingFrom([...diet.weeks, ...weeks.map(fullWeek)], weekIndexAt(diet, today), today);
}

export const replaceWeek = (diet, index, week) => ({
  ...diet,
  weeks: diet.weeks.map((w, i) => (i === index ? fullWeek(week) : w))
});

/** Toglie una settimana; se era quella in uso tocca alla successiva. */
export function removeWeek(diet, index, today = toISODate()) {
  const now = weekIndexAt(diet, today);
  const weeks = diet.weeks.filter((_, i) => i !== index);
  return startingFrom(weeks, (now > index ? now - 1 : now) % weeks.length, today);
}
