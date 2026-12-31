// Accesso Firestore. Struttura dati:
//   users/{uid}                        -> profile, targets, diet, goals, milestones, training
//   users/{uid}/entries/{id}           -> un alimento consumato in un giorno
//   users/{uid}/measures/{YYYY-MM-DD}  -> misure corporee del giorno
//   users/{uid}/workouts/{YYYY-MM-DD}  -> allenamento, passi e mobilità del giorno
//   users/{uid}/foods/{id}             -> alimenti recenti/preferiti (cache locale utente)
import {
  collection,
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.2.0/firebase-firestore.js';
import { db } from './firebase-init.js';
import { ACTIVITY_LEVELS, GOALS } from './config.js';
import { toISODate, addDays, lastNDays, sumMacros, toast } from './utils.js';
import { DEFAULT_GOALS } from './progress.js';
import { asEaten } from './data/foods-base.js';
import { readDiet } from './weeks.js';

let uid = null;
function requireUid() {
  if (!uid) throw new Error('Nessun utente autenticato');
  return uid;
}

const userDoc = () => doc(db, 'users', requireUid());
const sub = (name) => collection(db, 'users', requireUid(), name);

// ---------- Copie vive ----------
//
// Ogni raccolta ha una copia in memoria tenuta aggiornata da un ascoltatore di
// Firestore. L'ascoltatore risponde subito con ciò che è già sul dispositivo e
// poi con le novità del server: le sezioni si disegnano dalla memoria, senza
// aspettare la rete a ogni apertura.

const changeListeners = new Set();

/** `fn(nome)` viene chiamata quando i dati cambiano DOPO essere stati letti. */
export function onDataChange(fn) {
  changeListeners.add(fn);
}

const isMap = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

/** Come il `merge: true` di Firestore: le mappe si fondono, il resto si sostituisce. */
function mergeDeep(a, b) {
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = isMap(b[k]) && isMap(out[k]) ? mergeDeep(out[k], b[k]) : b[k];
  return out;
}

// Gli orari di scrittura li decide il server: non sono una modifica da mostrare.
const TIMES = new Set(['createdAt', 'updatedAt', 'lastUsed']);

/** Impronta del contenuto, indipendente dall'ordine delle chiavi. */
function fingerprint(docs) {
  const stable = (k, v) =>
    TIMES.has(k) ? undefined : isMap(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v;
  return JSON.stringify([...docs].sort(([a], [b]) => (a < b ? -1 : 1)), stable);
}

function liveSource(name, ref) {
  const self = { docs: new Map(), synced: false };
  let ready = null;
  let stop = null;
  let print = '';

  /** Avvia l'ascolto alla prima chiamata; si risolve con i primi dati disponibili. */
  self.load = () => {
    ready ??= new Promise((resolve, reject) => {
      let first = true;
      stop = onSnapshot(
        ref(),
        { includeMetadataChanges: true },
        (snap) => {
          const list = snap.docs || (snap.exists() ? [snap] : []);
          self.docs = new Map(list.map((d) => [d.id, d.data({ serverTimestamps: 'estimate' })]));
          self.synced = !snap.metadata.fromCache;
          const next = fingerprint(self.docs);
          const changed = next !== print;
          print = next;
          if (first) {
            first = false;
            resolve();
          } else if (changed) {
            changeListeners.forEach((fn) => fn(name));
          }
        },
        (err) => {
          // Dopo un errore l'ascoltatore è morto: la prossima lettura riparte.
          ready = null;
          self.synced = false;
          reject(err);
        }
      );
    });
    return ready;
  };

  self.reset = () => {
    stop?.();
    stop = ready = null;
    self.docs = new Map();
    self.synced = false;
    print = '';
  };

  // Le nostre scritture entrano subito in memoria: chi ridisegna dopo un
  // salvataggio le trova già, senza attendere il giro dal server.
  self.put = (id, data, { merge = true } = {}) => {
    if (!ready) return;
    self.docs.set(id, merge ? mergeDeep(self.docs.get(id) || {}, data) : data);
    print = fingerprint(self.docs);
  };
  self.remove = (id) => {
    self.docs.delete(id);
    print = fingerprint(self.docs);
  };
  self.list = () => [...self.docs].map(([id, d]) => ({ id, ...d }));
  return self;
}

/** Finestra su cui si calcolano serie, settimane e traguardi. */
export const HISTORY_DAYS = 35;
let windowStart = '';

const live = {
  user: liveSource('user', userDoc),
  entries: liveSource('entries', () => {
    windowStart = addDays(toISODate(), 1 - HISTORY_DAYS);
    return query(sub('entries'), where('date', '>=', windowStart), orderBy('date', 'asc'));
  }),
  measures: liveSource('measures', () => query(sub('measures'), orderBy('date', 'desc'), limit(400))),
  workouts: liveSource('workouts', () => query(sub('workouts'), orderBy('date', 'desc'), limit(400))),
  recipes: liveSource('recipes', () => query(sub('recipes'), orderBy('name', 'asc'), limit(100))),
  foods: liveSource('foods', () => query(sub('foods'), orderBy('lastUsed', 'desc'), limit(40)))
};

/** Cambia utente e comincia subito a leggere, in parallelo, ciò che serve al riepilogo. */
export function setUser(id) {
  if (uid !== id) Object.values(live).forEach((s) => s.reset());
  uid = id;
  [live.user, live.entries, live.measures, live.workouts].forEach((s) => s.load().catch(() => {}));
}

/** Ricette e alimenti recenti: si leggono con calma, prima che servano. */
export function preloadRest() {
  [live.recipes, live.foods].forEach((s) => s.load().catch(() => {}));
}

/** Vero quando diario, misure e profilo in memoria sono confermati dal server. */
export function isSynced() {
  return live.user.synced && live.entries.synced && live.measures.synced;
}

/**
 * Firestore applica la scrittura in locale e la sincronizza da solo, anche dopo
 * un periodo senza rete: non c'è nulla da attendere. Se il server la rifiuta
 * annulla la modifica, e qui lo si dice.
 */
function commit(write) {
  write.catch((err) => toast(`Salvataggio non riuscito: ${err.message}`, 'error'));
}

const millis = (t) => t?.toMillis?.() ?? (typeof t === 'number' ? t : Date.now());

export const DEFAULT_PROFILE = {
  displayName: '',
  sex: 'm',
  birthDate: '1990-01-01',
  heightCm: 175,
  weightKg: 75,
  activity: ACTIVITY_LEVELS[1].id,
  goal: GOALS[2].id,
  proteinPerKg: 2,
  fatPercent: 25
};

export const DEFAULT_TARGETS = { kcal: 2000, protein: 150, carbs: 200, fat: 60, auto: true };

// ---------- Profilo / target / piano ----------

function readUser() {
  const data = live.user.docs.get(uid) || {};
  const diet = readDiet(data);
  return {
    profile: { ...DEFAULT_PROFILE, ...(data.profile || {}) },
    targets: { ...DEFAULT_TARGETS, ...(data.targets || {}) },
    diet: {
      ...diet,
      weeks: diet.weeks.map((week) => Object.fromEntries(Object.entries(week).map(([day, items]) => [day, items.map(asEaten)])))
    },
    goals: {
      weight: data.goals?.weight || null,
      weekly: { ...DEFAULT_GOALS.weekly, ...(data.goals?.weekly || {}) }
    },
    milestones: data.milestones || {},
    training: data.training || null
  };
}

async function saveUser(patch) {
  commit(setDoc(userDoc(), { ...patch, updatedAt: serverTimestamp() }, { merge: true }));
  live.user.put(uid, patch);
}

export function saveProfile(profile) {
  return saveUser({ profile });
}

export function saveTargets(targets) {
  return saveUser({ targets });
}

/** "La mia dieta": { weeks: [ { '1': [ { slot, name, grams, per100 } ], … '7' } ], start }. */
export function saveDiet(diet) {
  state.diet = diet;
  return saveUser({ diet });
}

/** goals: { weight: { id, start, startDate, target } | null, weekly: { diary, protein, kcal } } */
export function saveGoals(goals) {
  return saveUser({ goals });
}

/** training: { level: 1-3, place: 'casa' | 'palestra', days: [1..7] } */
export function saveTraining(training) {
  state.training = training;
  return saveUser({ training });
}

/** Aggiunge o aggiorna solo i traguardi passati: { id: { d, t, s } }. */
export function saveMilestones(milestones) {
  return saveUser({ milestones });
}

// ---------- Pasti ----------

export async function addEntry(entry) {
  const ref = doc(sub('entries'));
  commit(setDoc(ref, { ...entry, createdAt: serverTimestamp() }));
  if (entry.date >= windowStart) live.entries.put(ref.id, { ...entry, createdAt: Date.now() });
  return ref.id;
}

export async function updateEntry(id, patch) {
  commit(setDoc(doc(sub('entries'), id), patch, { merge: true }));
  if (live.entries.docs.has(id)) live.entries.put(id, patch);
}

export async function deleteEntry(id) {
  commit(deleteDoc(doc(sub('entries'), id)));
  live.entries.remove(id);
}

const byCreation = (a, b) => millis(a.createdAt) - millis(b.createdAt);

export async function listEntries(date) {
  return (await listEntriesRange(date, date)).sort(byCreation);
}

/** Range inclusivo: le date sono stringhe YYYY-MM-DD, ordinabili lessicograficamente. */
export async function listEntriesRange(fromDate, toDate) {
  await live.entries.load();
  if (fromDate >= windowStart) {
    return live.entries.list().filter((e) => e.date >= fromDate && e.date <= toDate);
  }
  // Giorni più vecchi della finestra: si chiedono solo quando li si guarda.
  const q = query(
    sub('entries'),
    where('date', '>=', fromDate),
    where('date', '<=', toDate),
    orderBy('date', 'asc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Somma le macro per ogni giorno dell'elenco; i giorni senza dati hanno count 0. */
export function groupByDay(entries, days) {
  const byDay = new Map(days.map((d) => [d, []]));
  entries.forEach((e) => byDay.get(e.date)?.push(e));
  return days.map((d) => ({ date: d, ...sumMacros(byDay.get(d)), count: byDay.get(d).length }));
}

/** Totali giornalieri degli ultimi HISTORY_DAYS giorni, oggi compreso. */
export async function loadDaily() {
  const today = toISODate();
  const days = lastNDays(HISTORY_DAYS, today);
  return groupByDay(await listEntriesRange(days[0], today), days);
}

// ---------- Alimenti recenti ----------

/** Un doc per alimento: il barcode (o lo slug del nome) fa da id, così non duplica. */
export async function rememberFood(food) {
  const id = food.code || food.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
  if (!id) return;
  commit(setDoc(doc(sub('foods'), id), { ...food, lastUsed: serverTimestamp() }, { merge: true }));
  live.foods.put(id, { ...food, lastUsed: Date.now() });
}

export async function listRecentFoods(max = 40) {
  await live.foods.load();
  return live.foods.list().sort((a, b) => millis(b.lastUsed) - millis(a.lastUsed)).slice(0, max);
}

// ---------- Ricette ----------

/**
 * Una ricetta è un elenco di ingredienti con i grammi.
 * `per100` e `totals` sono calcolati alla scrittura, così ovunque una ricetta
 * si comporta esattamente come un alimento.
 */
export async function saveRecipe(recipe, id = null) {
  const ref = id ? doc(sub('recipes'), id) : doc(sub('recipes'));
  const payload = { ...recipe, updatedAt: serverTimestamp() };
  if (!id) payload.createdAt = serverTimestamp();
  commit(setDoc(ref, payload, { merge: true }));
  live.recipes.put(ref.id, recipe);
  return ref.id;
}

export async function listRecipes(max = 100) {
  await live.recipes.load();
  return live.recipes.list().sort((a, b) => a.name.localeCompare(b.name, 'it')).slice(0, max);
}

export async function deleteRecipe(id) {
  commit(deleteDoc(doc(sub('recipes'), id)));
  live.recipes.remove(id);
}

// ---------- Misure ----------

export async function saveMeasure(date, values) {
  commit(setDoc(doc(sub('measures'), date), { date, ...values, updatedAt: serverTimestamp() }, { merge: true }));
  live.measures.put(date, { date, ...values });
}

export async function deleteMeasure(date) {
  commit(deleteDoc(doc(sub('measures'), date)));
  live.measures.remove(date);
}

export async function getMeasure(date) {
  await live.measures.load();
  return live.measures.docs.get(date) || null;
}

/** Ritorna le misure dalla più recente alla più vecchia. */
export async function listMeasures(max = 180) {
  await live.measures.load();
  return [...live.measures.docs.values()].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, max);
}

export async function latestMeasure() {
  return (await listMeasures(1))[0] || null;
}

// ---------- Allenamento ----------

/** patch: { session, items, type, title, minutes, steps, mobility }, anche solo in parte. */
export async function saveWorkout(date, patch) {
  commit(setDoc(doc(sub('workouts'), date), { date, ...patch, updatedAt: serverTimestamp() }, { merge: true }));
  live.workouts.put(date, { date, ...patch });
}

/** Dal più recente al più vecchio. */
export async function listWorkouts() {
  await live.workouts.load();
  return [...live.workouts.docs.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
}

// ---------- Stato condiviso tra le view ----------

export const state = {
  user: null,
  profile: { ...DEFAULT_PROFILE },
  targets: { ...DEFAULT_TARGETS },
  diet: readDiet(null),
  goals: structuredClone(DEFAULT_GOALS),
  milestones: {},
  training: null,
  selectedDate: toISODate()
};

/** Riporta profilo, obiettivi e dieta dalla memoria allo stato condiviso. */
export async function refreshState() {
  await live.user.load();
  return Object.assign(state, readUser());
}
onDataChange((name) => name === 'user' && Object.assign(state, readUser()));

/** "Ricarica dati": butta la memoria e rilegge tutto. */
export async function reloadAll() {
  Object.values(live).forEach((s) => s.reset());
  setUser(uid);
  preloadRest();
  await Promise.all([refreshState(), live.entries.load(), live.measures.load()]);
}
