// Accesso Firestore. Struttura dati:
//   users/{uid}                        -> profile, targets, plan, goals, milestones
//   users/{uid}/entries/{id}           -> un alimento consumato in un giorno
//   users/{uid}/measures/{YYYY-MM-DD}  -> misure corporee del giorno
//   users/{uid}/foods/{id}             -> alimenti recenti/preferiti (cache locale utente)
import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.2.0/firebase-firestore.js';
import { db } from './firebase-init.js';
import { ACTIVITY_LEVELS, GOALS } from './config.js';
import { toISODate, addDays, lastNDays, sumMacros } from './utils.js';
import { DEFAULT_GOALS } from './progress.js';

let uid = null;
export function setUser(id) {
  uid = id;
}
function requireUid() {
  if (!uid) throw new Error('Nessun utente autenticato');
  return uid;
}

const userDoc = () => doc(db, 'users', requireUid());
const sub = (name) => collection(db, 'users', requireUid(), name);

/**
 * Attende una scrittura, ma non all'infinito. Firestore applica subito la
 * modifica in locale e risolve la promise solo quando il server conferma:
 * senza rete non succede mai e il pulsante "Salva" resterebbe appeso.
 * La sincronizzazione prosegue da sola al ritorno della connessione.
 */
function settle(write) {
  const wait = navigator.onLine === false ? 0 : 4000;
  return Promise.race([write, new Promise((resolve) => setTimeout(resolve, wait))]);
}

// Letture ripetute a ogni schermata (obiettivi, grafici): si tengono in memoria
// e si buttano quando una scrittura le rende vecchie.
let pastDaysCache = null; // { today, entries } — solo giorni passati
let measuresCache = null;

export function clearCaches() {
  pastDaysCache = null;
  measuresCache = null;
}

function touchDay(date) {
  if (!date || date < toISODate()) pastDaysCache = null;
}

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

export async function loadUserDoc() {
  const snap = await getDoc(userDoc());
  const data = snap.exists() ? snap.data() : {};
  return {
    profile: { ...DEFAULT_PROFILE, ...(data.profile || {}) },
    targets: { ...DEFAULT_TARGETS, ...(data.targets || {}) },
    plan: data.plan || {},
    goals: {
      weight: data.goals?.weight || null,
      weekly: { ...DEFAULT_GOALS.weekly, ...(data.goals?.weekly || {}) }
    },
    milestones: data.milestones || {}
  };
}

export function saveProfile(profile) {
  return settle(setDoc(userDoc(), { profile, updatedAt: serverTimestamp() }, { merge: true }));
}

export function saveTargets(targets) {
  return settle(setDoc(userDoc(), { targets, updatedAt: serverTimestamp() }, { merge: true }));
}

/** plan: { '1': [ { slot, name, grams, per100 } ], ... } con chiavi 1-7 (lun-dom). */
export function savePlan(plan) {
  return settle(setDoc(userDoc(), { plan, updatedAt: serverTimestamp() }, { merge: true }));
}

/** goals: { weight: { id, start, startDate, target } | null, weekly: { diary, protein, kcal } } */
export function saveGoals(goals) {
  return settle(setDoc(userDoc(), { goals, updatedAt: serverTimestamp() }, { merge: true }));
}

/** Aggiunge o aggiorna solo i traguardi passati: { id: { d, t, s } }. */
export function saveMilestones(milestones) {
  return settle(setDoc(userDoc(), { milestones, updatedAt: serverTimestamp() }, { merge: true }));
}

// ---------- Pasti ----------

export async function addEntry(entry) {
  const ref = doc(sub('entries'));
  touchDay(entry.date);
  await settle(setDoc(ref, { ...entry, createdAt: serverTimestamp() }));
  return ref.id;
}

export function updateEntry(id, patch) {
  touchDay(patch.date);
  return settle(setDoc(doc(sub('entries'), id), patch, { merge: true }));
}

export function deleteEntry(id, date) {
  touchDay(date);
  return settle(deleteDoc(doc(sub('entries'), id)));
}

export async function listEntries(date) {
  const q = query(sub('entries'), where('date', '==', date), orderBy('createdAt', 'asc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Range inclusivo: le date sono stringhe YYYY-MM-DD, ordinabili lessicograficamente. */
export async function listEntriesRange(fromDate, toDate) {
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

/** Finestra su cui si calcolano serie, settimane e traguardi. */
export const HISTORY_DAYS = 35;

/** Totali giornalieri degli ultimi HISTORY_DAYS giorni, oggi compreso. */
export async function loadDaily() {
  const today = toISODate();
  const days = lastNDays(HISTORY_DAYS, today);
  if (pastDaysCache?.today !== today) {
    pastDaysCache = { today, entries: listEntriesRange(days[0], addDays(today, -1)) };
  }
  const cache = pastDaysCache;
  try {
    const [past, now] = await Promise.all([cache.entries, listEntries(today)]);
    return groupByDay([...past, ...now], days);
  } catch (err) {
    if (pastDaysCache === cache) pastDaysCache = null; // un errore non resta in cache
    throw err;
  }
}

// ---------- Alimenti recenti ----------

/** Un doc per alimento: il barcode (o lo slug del nome) fa da id, così non duplica. */
export function rememberFood(food) {
  const id = food.code || food.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
  if (!id) return Promise.resolve();
  return settle(
    setDoc(doc(sub('foods'), id), { ...food, lastUsed: serverTimestamp() }, { merge: true })
  );
}

export async function listRecentFoods(max = 40) {
  const snap = await getDocs(query(sub('foods'), orderBy('lastUsed', 'desc'), limit(max)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export function forgetFood(id) {
  return settle(deleteDoc(doc(sub('foods'), id)));
}

// ---------- Ricette ----------

/**
 * Una ricetta è un elenco di ingredienti con i grammi.
 * `per100` e `totals` sono calcolati alla scrittura, così ovunque una ricetta
 * si comporta esattamente come un alimento.
 */
export async function saveRecipe(recipe, id = null) {
  const payload = { ...recipe, updatedAt: serverTimestamp() };
  if (id) {
    await settle(setDoc(doc(sub('recipes'), id), payload, { merge: true }));
    return id;
  }
  const ref = doc(sub('recipes'));
  await settle(setDoc(ref, { ...payload, createdAt: serverTimestamp() }));
  return ref.id;
}

export async function listRecipes(max = 100) {
  const snap = await getDocs(query(sub('recipes'), orderBy('name', 'asc'), limit(max)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getRecipe(id) {
  const snap = await getDoc(doc(sub('recipes'), id));
  return snap.exists() ? { id, ...snap.data() } : null;
}

export function deleteRecipe(id) {
  return settle(deleteDoc(doc(sub('recipes'), id)));
}

// ---------- Misure ----------

export function saveMeasure(date, values) {
  measuresCache = null;
  return settle(
    setDoc(doc(sub('measures'), date), { date, ...values, updatedAt: serverTimestamp() }, { merge: true })
  );
}

export function deleteMeasure(date) {
  measuresCache = null;
  return settle(deleteDoc(doc(sub('measures'), date)));
}

export async function getMeasure(date) {
  try {
    const snap = await getDoc(doc(sub('measures'), date));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    // Offline un documento mai visto non è un errore: quel giorno non c'è.
    if (err.code === 'unavailable') return null;
    throw err;
  }
}

/** Ritorna le misure dalla più recente alla più vecchia. */
export async function listMeasures(max = 180) {
  measuresCache ??= getDocs(query(sub('measures'), orderBy('date', 'desc'), limit(400))).then(
    (snap) => snap.docs.map((d) => d.data())
  );
  const cache = measuresCache;
  try {
    return (await cache).slice(0, max);
  } catch (err) {
    if (measuresCache === cache) measuresCache = null;
    throw err;
  }
}

export async function latestMeasure() {
  const snap = await getDocs(query(sub('measures'), orderBy('date', 'desc'), limit(1)));
  return snap.empty ? null : snap.docs[0].data();
}

// ---------- Stato condiviso tra le view ----------

export const state = {
  user: null,
  profile: { ...DEFAULT_PROFILE },
  targets: { ...DEFAULT_TARGETS },
  plan: {},
  goals: structuredClone(DEFAULT_GOALS),
  milestones: {},
  selectedDate: toISODate()
};

export async function refreshState() {
  clearCaches();
  const data = await loadUserDoc();
  Object.assign(state, data);
  return state;
}
