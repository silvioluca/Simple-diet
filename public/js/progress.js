// Obiettivi e traguardi: sola logica, nessun accesso a rete o DOM.
//
// Principi:
//  - tutto si ricava dai dati già registrati, niente punti o livelli inventati;
//  - una tappa raggiunta resta raggiunta, anche se poi il peso oscilla;
//  - per le calorie conta stare DENTRO l'intervallo, mai "meno è meglio".
import { addDays, isoWeekday, num, round, clamp, fmt } from './utils.js';

/** Margine dell'intervallo di riferimento attorno a un obiettivo: ±10%. */
export const TOLERANCE = 0.1;
/** Sotto questo BMI l'app non accetta un peso obiettivo in discesa. */
export const MIN_BMI = 18.5;

export const WEEKLY_GOALS = [
  { id: 'diary', label: 'Diario compilato', hint: 'Almeno un alimento registrato' },
  { id: 'protein', label: 'Proteine a sufficienza', hint: 'Almeno il 90% del tuo obiettivo' },
  { id: 'kcal', label: 'Calorie nell’intervallo', hint: 'Entro il 10% dal tuo obiettivo' }
];

export const DEFAULT_GOALS = { weight: null, weekly: { diary: 5, protein: 4, kcal: 4 } };

// ---------- Giorni e settimana ----------

/** Quali obiettivi giornalieri sono soddisfatti. `day` ha kcal, protein, count. */
export function dayStatus(day, targets) {
  const logged = num(day?.count) > 0;
  const kcal = num(targets.kcal);
  const protein = num(targets.protein);
  return {
    diary: logged,
    protein: logged && protein > 0 && num(day.protein) >= protein * (1 - TOLERANCE),
    kcal: logged && kcal > 0 && Math.abs(num(day.kcal) - kcal) <= kcal * TOLERANCE
  };
}

/** Le sette date (lun-dom) della settimana che contiene `iso`. */
export function weekDates(iso) {
  const monday = addDays(iso, 1 - isoWeekday(iso));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Avanzamento di ogni obiettivo settimanale nella settimana di `iso`. */
export function weekProgress({ daily, targets, weekly, iso, today }) {
  const byDate = new Map(daily.map((d) => [d.date, d]));
  const dates = weekDates(iso);
  return WEEKLY_GOALS.map((goal) => {
    const need = clamp(Math.round(num(weekly?.[goal.id])), 0, 7);
    const days = dates.map((date) => {
      const day = byDate.get(date);
      return {
        date,
        met: dayStatus(day, targets)[goal.id],
        logged: num(day?.count) > 0,
        future: date > today
      };
    });
    const done = days.filter((d) => d.met).length;
    return { ...goal, need, days, done, reached: need > 0 && done >= need };
  });
}

/** Giorni di fila con diario, fino a oggi. Oggi ancora vuoto non spezza la serie. */
export function currentStreak(daily, today) {
  const logged = new Set(daily.filter((d) => d.count > 0).map((d) => d.date));
  let cursor = logged.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (logged.has(cursor)) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

/** Data in cui, per la prima volta nella finestra, la serie è arrivata a `n`. */
function streakReachedOn(daily, n) {
  let run = 0;
  for (const d of daily) {
    run = d.count > 0 ? run + 1 : 0;
    if (run === n) return d.date;
  }
  return null;
}

// ---------- Percorso del peso ----------

const STEP_SIZES = [0.5, 1, 2, 2.5, 5, 10, 20];

/** Tappe intermedie più l'arrivo: al massimo sei, a distanza regolare. */
export function weightSteps(start, target) {
  const total = Math.abs(target - start);
  if (total <= 0) return [];
  const dir = target < start ? -1 : 1;
  const step = STEP_SIZES.find((s) => total / s <= 6) || STEP_SIZES.at(-1);
  const values = [];
  // L'ultima tappa intermedia sparisce se è quasi attaccata all'arrivo.
  for (let i = 1; total - i * step > step * 0.6; i++) values.push(round(start + dir * step * i, 1));
  values.push(round(target, 1));
  return values;
}

/** Motivo per cui un peso obiettivo non va bene, oppure null. */
export function weightGoalError({ start, target, heightCm }) {
  if (!(start >= 30 && start <= 300)) return 'Controlla il peso di partenza: deve stare fra 30 e 300 kg.';
  if (!(target >= 30 && target <= 300)) return 'Controlla il peso obiettivo: deve stare fra 30 e 300 kg.';
  if (Math.abs(target - start) < 0.5) return 'Partenza e obiettivo coincidono: serve almeno mezzo chilo di distanza.';
  const h = num(heightCm) / 100;
  if (target < start && h > 0 && target / (h * h) < MIN_BMI) {
    const min = Math.ceil(MIN_BMI * h * h * 10) / 10;
    return `Per la tua altezza un peso sotto ${fmt(min, 1)} kg esce dall’intervallo di normopeso. Parlane prima con il medico.`;
  }
  return null;
}

/** Stato del percorso. `measures` in qualunque ordine. Null senza obiettivo. */
export function weightPath(goal, measures) {
  if (!goal || !(num(goal.start) > 0) || !(num(goal.target) > 0)) return null;
  const start = num(goal.start);
  const target = num(goal.target);
  const losing = target < start;
  const points = measures
    .filter((m) => num(m.weight) > 0 && m.date >= goal.startDate)
    .map((m) => ({ date: m.date, weight: num(m.weight) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const current = points.at(-1)?.weight ?? start;
  const steps = weightSteps(start, target).map((value) => ({
    value,
    at: Math.abs(value - start) / Math.abs(target - start),
    date: points.find((p) => (losing ? p.weight <= value : p.weight >= value))?.date || null
  }));
  return {
    start,
    target,
    losing,
    current,
    points,
    steps,
    moved: round(current - start, 1),
    pct: clamp((current - start) / (target - start), 0, 1),
    next: steps.find((s) => !s.date) || null,
    done: steps.every((s) => s.date)
  };
}

// ---------- Traguardi ----------

/** "dei 76,4 kg", ma "degli 80,4 kg". */
function deiKg(value) {
  return `${Math.floor(value / 10) === 8 ? 'degli' : 'dei'} ${fmt(value, 1)} kg`;
}

const STREAKS = [
  [3, 'Tre giorni di fila', 'Il diario sta diventando un gesto naturale.'],
  [7, 'Una settimana di fila', 'Sette giorni completi: ora le medie dicono qualcosa di vero.'],
  [14, 'Due settimane di fila', 'Due settimane piene. È così che si costruisce un’abitudine.'],
  [30, 'Un mese di fila', 'Trenta giorni di costanza. Il merito è tutto tuo.']
];

const WEIGHINS = [
  [1, 'Prima pesata', 'Il punto di partenza c’è: da qui si misura la strada.'],
  [4, 'Quattro pesate', 'Con quattro punti si comincia a leggere una linea.'],
  [12, 'Dodici pesate', 'Hai abbastanza dati per distinguere la tendenza dalle oscillazioni.']
];

const WORKOUTS = [
  [1, 'Primo allenamento', 'Il più difficile è cominciare, e l’hai fatto.'],
  [10, 'Dieci allenamenti', 'Dieci sedute: ormai è un’abitudine.'],
  [30, 'Trenta allenamenti', 'Trenta sedute di impegno. Il corpo se ne è accorto.']
];

/** Prima settimana, fra quelle nella finestra, con tutti gli obiettivi attivi raggiunti. */
function fullWeekReachedOn(daily, targets, weekly, today) {
  const mondays = [...new Set(daily.map((d) => weekDates(d.date)[0]))].sort();
  for (const iso of mondays) {
    const active = weekProgress({ daily, targets, weekly, iso, today }).filter((g) => g.need > 0);
    if (active.length && active.every((g) => g.reached)) {
      // Il giorno in cui si è chiuso l'ultimo degli obiettivi.
      return active.map((g) => g.days.filter((d) => d.met)[g.need - 1].date).sort().at(-1);
    }
  }
  return null;
}

/**
 * Tutti i traguardi con il loro stato.
 * `saved` è la mappa { id: { d: data, t: titolo, s: visto } } già su Firestore:
 * un traguardo salvato resta raggiunto anche quando i dati escono dalla finestra.
 */
export function listMilestones({ daily, measures, workouts = [], targets, goals, saved = {}, today }) {
  const out = [];
  const add = (m) => {
    const old = saved[m.id];
    out.push({ ...m, date: old?.d || m.date || null, seen: old ? Boolean(old.s) : false });
  };

  const path = weightPath(goals.weight, measures);
  path?.steps.forEach((s, i) => {
    const last = i === path.steps.length - 1;
    const from = i ? path.steps[i - 1].value : path.start;
    add({
      id: `peso-${goals.weight.id}-${s.value}`,
      kind: 'peso',
      title: last ? `Peso obiettivo di ${fmt(s.value, 1)} kg` : `Tappa ${deiKg(s.value)}`,
      text: last
        ? 'Hai raggiunto il peso che volevi. Ora il lavoro è mantenerlo con calma.'
        : 'Una tappa in meno verso il tuo peso obiettivo.',
      have: round(clamp((path.current - from) / (s.value - from), 0, 1) * Math.abs(s.value - from), 1),
      need: round(Math.abs(s.value - from), 1),
      unit: 'kg',
      // Le tappe si percorrono in ordine: le successive non sono "vicine".
      locked: Boolean(path.next && path.next !== s && !s.date),
      date: s.date
    });
  });

  const logged = daily.filter((d) => d.count > 0);
  add({
    id: 'diario-1',
    kind: 'diario',
    title: 'Primo giorno nel diario',
    text: 'Il primo passo è fatto: da oggi sai cosa c’è nel piatto.',
    have: Math.min(1, logged.length),
    need: 1,
    unit: 'giorni',
    date: logged[0]?.date
  });

  const streak = currentStreak(daily, today);
  STREAKS.forEach(([n, title, text]) =>
    add({
      id: `serie-${n}`, kind: 'diario', title, text,
      have: Math.min(streak, n), need: n, unit: 'giorni',
      date: streakReachedOn(daily, n)
    })
  );

  const okDays = (key) => daily.filter((d) => dayStatus(d, targets)[key]);
  [
    ['protein', 'proteine-7', 'Sette giorni di proteine', 'Il fabbisogno di proteine è coperto con regolarità.'],
    ['kcal', 'equilibrio-7', 'Sette giorni in equilibrio', 'Sette giornate nell’intervallo giusto, né troppo né troppo poco.']
  ].forEach(([key, id, title, text]) => {
    const days = okDays(key);
    add({
      id, kind: 'equilibrio', title, text,
      have: Math.min(days.length, 7), need: 7, unit: 'giorni',
      date: days[6]?.date
    });
  });

  const week = weekProgress({ daily, targets, weekly: goals.weekly, iso: today, today }).filter((g) => g.need > 0);
  if (week.length) {
    add({
      id: 'settimana-piena',
      kind: 'equilibrio',
      title: 'Settimana completa',
      text: 'Tutti gli obiettivi settimanali centrati nella stessa settimana.',
      have: week.filter((g) => g.reached).length,
      need: week.length,
      unit: 'obiettivi',
      date: fullWeekReachedOn(daily, targets, goals.weekly, today)
    });
  }

  const weighins = measures.filter((m) => num(m.weight) > 0).map((m) => m.date).sort();
  WEIGHINS.forEach(([n, title, text]) =>
    add({
      id: `pesate-${n}`, kind: 'misure', title, text,
      have: Math.min(weighins.length, n), need: n, unit: 'pesate',
      date: weighins[n - 1]
    })
  );

  const trained = workouts.filter((w) => w.session).map((w) => w.date).sort();
  WORKOUTS.forEach(([n, title, text]) =>
    add({
      id: `allenamenti-${n}`, kind: 'allenamento', title, text,
      have: Math.min(trained.length, n), need: n, unit: n === 1 ? 'allenamento' : 'allenamenti',
      date: trained[n - 1]
    })
  );

  // Tappe di percorsi precedenti: restano nello storico col titolo salvato.
  const known = new Set(out.map((m) => m.id));
  Object.entries(saved).forEach(([id, m]) => {
    if (known.has(id) || !m?.d) return;
    out.push({ id, kind: 'peso', title: m.t || 'Traguardo', text: 'Da un percorso precedente.', have: 1, need: 1, unit: '', date: m.d, seen: Boolean(m.s) });
  });
  return out;
}
