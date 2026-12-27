// Collega la logica dei traguardi ai dati salvati.
import { state, loadDaily, listMeasures, listWorkouts, saveMilestones, isSynced } from './store.js';
import { listMilestones } from './progress.js';
import { toISODate, toast } from './utils.js';
import { react } from './reactions.js';

/**
 * Ricalcola i traguardi e salva quelli nuovi. Ritorna anche i dati letti, così
 * chi disegna la pagina non li rilegge.
 */
export async function syncMilestones() {
  const [daily, measures, workouts] = await Promise.all([
    loadDaily(),
    listMeasures(400),
    listWorkouts().catch(() => []) // il riepilogo non dipende dall'allenamento
  ]);
  const today = toISODate();
  const list = listMilestones({
    daily,
    measures,
    workouts,
    targets: state.targets,
    goals: state.goals,
    saved: state.milestones,
    today
  });
  const fresh = list.filter((m) => m.date && !state.milestones[m.id]);
  // Con dati non ancora confermati dal server si mostra, ma non si scrive: un
  // traguardo già visto altrove tornerebbe nuovo, o con la data sbagliata.
  if (fresh.length && isSynced()) {
    const patch = Object.fromEntries(fresh.map((m) => [m.id, { d: m.date, t: m.title, s: false }]));
    state.milestones = { ...state.milestones, ...patch };
    saveMilestones(patch).catch(() => {}); // si ricalcola da solo alla prossima apertura
  }
  return { daily, measures, workouts, today, list, fresh };
}

/** Dopo un salvataggio: se si è raggiunto qualcosa, lo si dice subito. */
export async function celebrateNew() {
  try {
    const { fresh } = await syncMilestones();
    if (!isSynced()) return; // senza conferma si ripeterebbe a ogni salvataggio
    // Se ne arrivano più insieme si annuncia il più recente; a pari data, l'ultima tappa.
    const last = fresh.reduce((a, b) => (!a || b.date > a.date || (b.date === a.date && b.kind === 'peso') ? b : a), null);
    if (!last) return;
    toast(`Traguardo raggiunto: ${last.title.charAt(0).toLowerCase() + last.title.slice(1)}`, 'ok');
    react('traguardo');
  } catch {
    // Il pasto è salvato: un traguardo non calcolato non deve sembrare un errore.
  }
}

/** Segna come visti i traguardi già mostrati nel riepilogo. */
export async function markSeen(list) {
  const patch = Object.fromEntries(list.map((m) => [m.id, { d: m.date, t: m.title, s: true }]));
  state.milestones = { ...state.milestones, ...patch };
  await saveMilestones(patch);
}
