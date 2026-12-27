// Allenamento: sola logica, nessun accesso a rete o DOM.
//
// Il programma si ricava da quello che l'app sa già (peso obiettivo, tipo di
// percorso, età, altezza, livello di attività) e da tre scelte: livello, luogo
// e giorni. Principi, dalle raccomandazioni OMS per gli adulti:
//  - almeno due sedute di forza a settimana, qualunque sia l'obiettivo;
//  - 150-300 minuti a settimana di attività moderata, camminate comprese;
//  - dai 65 anni, anche esercizi di equilibrio.
// Le calorie bruciate sono già nel fabbisogno (TDEE): non si riguadagnano a tavola.
import { num, clamp, age, isoWeekday, fmt } from './utils.js';
import { weekDates } from './progress.js';

export const LEVELS = [
  { id: 1, label: 'Per iniziare' },
  { id: 2, label: 'Intermedio' },
  { id: 3, label: 'Avanzato' }
];
export const PLACES = [
  { id: 'casa', label: 'A casa' },
  { id: 'palestra', label: 'In palestra' }
];

const AIMS = {
  perdere: {
    label: 'Perdere peso',
    why: 'Forza per conservare i muscoli, resistenza per muoverti di più.',
    pattern: ['forzaA', 'cardio', 'forzaB', 'cardio', 'forzaA', 'leggero', 'leggero'],
    cardio: [25, 35, 45],
    steps: [6000, 8000, 10000]
  },
  mantenere: {
    label: 'Mantenerti in forma',
    why: 'Un equilibrio fra forza e resistenza, sostenibile tutto l’anno.',
    pattern: ['forzaA', 'cardio', 'forzaB', 'cardio', 'forzaA', 'leggero', 'leggero'],
    cardio: [20, 30, 40],
    steps: [6000, 7500, 9000]
  },
  aumentare: {
    label: 'Aumentare massa',
    why: 'La forza al centro, con poca resistenza per il cuore.',
    pattern: ['forzaA', 'forzaB', 'forzaA', 'cardio', 'forzaB', 'leggero', 'leggero'],
    cardio: [15, 20, 25],
    steps: [5000, 6500, 7500]
  }
};

const at = (list, level) => (Array.isArray(list) ? list[level - 1] : list);

function bmiOf(profile) {
  const h = num(profile.heightCm) / 100;
  return h > 0 ? num(profile.weightKg) / (h * h) : 0;
}

/** Quadro di partenza: verso dove si va e quanta prudenza serve. */
export function trainingContext({ profile, goals, weight }) {
  const p = { ...profile, weightKg: num(weight) || num(profile.weightKg) };
  const w = goals?.weight;
  const bmi = bmiOf(p);
  const years = age(p.birthDate);
  let aim = 'mantenere';
  if (w && Math.abs(num(w.target) - p.weightKg) >= 0.5) aim = w.target < p.weightKg ? 'perdere' : 'aumentare';
  else if (!w && String(p.goal).startsWith('cut')) aim = 'perdere';
  else if (!w && String(p.goal).startsWith('bulk')) aim = 'aumentare';
  const under = bmi > 0 && bmi < 18.5;
  if (under) aim = 'aumentare'; // da sottopeso non si propone di consumare di più
  return { aim, ...AIMS[aim], profile: p, bmi, years, under, senior: years >= 65, careful: years >= 65 || bmi >= 35 || under };
}

/** Scelte salvate, completate da valori di partenza prudenti. */
export function trainingSettings(saved, ctx) {
  const activity = num(ctx.profile.activity, 1.2);
  const level = ctx.careful || activity < 1.5 ? 1 : activity < 1.7 ? 2 : 3;
  const chosen = LEVELS.some((l) => l.id === saved?.level) ? saved.level : level;
  const days = Array.isArray(saved?.days)
    ? [...new Set(saved.days)].filter((d) => d >= 1 && d <= 7).sort()
    : { 1: [1, 3, 5], 2: [1, 2, 4, 6], 3: [1, 2, 4, 5, 6] }[chosen];
  return { level: chosen, place: saved?.place === 'palestra' ? 'palestra' : 'casa', days };
}

// ---------- Esercizi ----------

const REPS = ['8-10', '10-12', '12-15'];
const HEAVY = ['8-10', '8-10', '6-8']; // per aumentare massa, con i pesi
const HOLD = ['15 secondi', '25 secondi', '40 secondi'];

const EXERCISES = {
  casa: {
    forzaA: [
      ['gambe', ['Alzata dalla sedia', 'Squat a corpo libero', 'Squat con pausa in basso'], 'Peso sui talloni, schiena lunga. Scendi in due secondi e risali spingendo a terra.'],
      ['spinta', ['Piegamenti al muro', 'Piegamenti sul tavolo', 'Piegamenti a terra'], 'Corpo dritto dalla testa ai talloni, gomiti a mezza via fra busto e spalle.'],
      ['glutei', ['Ponte per i glutei', 'Ponte con pausa in alto', 'Ponte su una gamba'], 'Sdraiato sulla schiena, piedi vicini al bacino. Solleva i fianchi senza inarcare la schiena.'],
      ['spalle', 'Spinte sopra la testa con due bottiglie', 'In piedi o da seduto. Pancia attiva, braccia che salgono senza sollevare le spalle.'],
      ['centro', ['Plank sulle ginocchia', 'Plank sugli avambracci', 'Plank sugli avambracci'], 'Bacino in linea con le spalle. Respira: se la schiena si inarca, fermati prima.', HOLD]
    ],
    forzaB: [
      ['affondi', ['Affondi indietro con appoggio', 'Affondi indietro', 'Affondi camminati'], 'Passo ampio, busto dritto. Il ginocchio davanti resta sopra il piede. Dosi per gamba.'],
      ['schiena', ['Rematore con due bottiglie', 'Rematore con zaino', 'Rematore con zaino pesante'], 'Busto inclinato, schiena piatta. Porta i gomiti indietro e avvicina le scapole.'],
      ['femorali', ['Stacco con due bottiglie', 'Stacco con zaino', 'Stacco su una gamba'], 'Ginocchia appena piegate, spingi indietro il bacino finché senti tirare dietro le cosce.'],
      ['dorso', 'Nuotatore a terra', 'A pancia in giù, solleva di poco braccio e gamba opposti. Movimento lento, collo rilassato.'],
      ['addome', ['Dead bug, solo gambe', 'Dead bug', 'Plank laterale'], 'Zona lombare ferma. Muovi braccia e gambe senza perdere l’appoggio.', ['8 per lato', '10 per lato', '25 secondi per lato']]
    ]
  },
  palestra: {
    forzaA: [
      ['gambe', ['Leg press', 'Goblet squat', 'Squat con bilanciere'], 'Scendi finché la schiena resta ferma. Ginocchia in linea con le punte dei piedi.'],
      ['spinta', ['Chest press', 'Panca con manubri', 'Panca con bilanciere'], 'Scapole vicine e appoggiate. Scendi in due secondi, spingi senza bloccare i gomiti.'],
      ['femorali', 'Leg curl', 'Movimento completo e lento, senza staccare il bacino.'],
      ['spalle', ['Shoulder press', 'Spinte con manubri', 'Spinte con manubri in piedi'], 'Pancia attiva, niente slancio con la schiena.'],
      ['centro', ['Plank sulle ginocchia', 'Plank sugli avambracci', 'Plank sugli avambracci'], 'Bacino in linea con le spalle. Respira con regolarità.', HOLD]
    ],
    forzaB: [
      ['femorali', ['Stacco rumeno con manubri leggeri', 'Stacco rumeno con manubri', 'Stacco rumeno con bilanciere'], 'Bacino indietro, schiena piatta, pesi vicini alle gambe.'],
      ['dorsali', ['Lat machine', 'Lat machine', 'Trazioni assistite'], 'Porta i gomiti verso i fianchi, senza dondolare.'],
      ['affondi', ['Step up basso', 'Affondi con manubri', 'Affondi bulgari'], 'Spingi con il tallone davanti. Dosi per gamba.'],
      ['schiena', 'Pulley basso', 'Petto alto, tira con i gomiti e avvicina le scapole.'],
      ['addome', 'Pallof press', 'Resisti alla rotazione: il busto non si muove mentre stendi le braccia.', ['8 per lato', '10 per lato', '12 per lato']]
    ]
  }
};

const BALANCE = ['equilibrio', 'Equilibrio su una gamba', 'Vicino a un appoggio stabile. Guarda un punto fermo davanti a te.', ['15 secondi per lato', '20 secondi per lato', '30 secondi per lato']];

function strength(type, ctx, { level, place }) {
  const sets = level === 1 ? 2 : 3;
  const reps = ctx.aim === 'aumentare' && place === 'palestra' ? HEAVY : REPS;
  const list = [...EXERCISES[place][type], ...(ctx.senior ? [BALANCE] : [])];
  return {
    title: type === 'forzaA' ? 'Forza: gambe e spinta' : 'Forza: schiena e centro',
    short: 'Forza',
    icon: 'dumbbell',
    minutes: [20, 30, 40][level - 1],
    met: [3.5, 4, 5][level - 1],
    note: `Riposa ${ctx.aim === 'aumentare' ? '90' : '60'} secondi fra le serie. ${
      place === 'palestra' ? 'Scegli un carico' : 'Fermati'
    } ${place === 'palestra' ? 'che ti lasci' : 'quando te ne resterebbero'} ancora due o tre ripetizioni.`,
    items: [
      { id: 'caldo', name: 'Riscaldamento', dose: '5 min', how: 'Cammina sul posto, cerchi con le braccia, qualche piegamento lento sulle gambe.' },
      ...list.map(([id, name, how, dose]) => ({ id, name: at(name, level), dose: `${sets} × ${at(dose || reps, level)}`, how }))
    ]
  };
}

function cardio(ctx, { level }) {
  const minutes = ctx.cardio[level - 1];
  const core = minutes - 10;
  const run = level === 3 && !ctx.careful;
  return {
    title: 'Resistenza',
    short: 'Cardio',
    icon: 'heart-pulse',
    minutes,
    met: run ? 6.5 : [4, 4.5, 5][level - 1],
    note: 'Scegli ciò che ti piace di più: camminata, bici, nuoto o cyclette valgono allo stesso modo.',
    items: [
      { id: 'avvio', name: 'Avvio tranquillo', dose: '5 min', how: 'Ritmo comodo, per scaldare gambe e respiro.' },
      run
        ? { id: 'ritmo', name: 'Corsa lenta o salite, a tratti', dose: `${core} min`, how: 'Alterna 2 minuti sostenuti e 2 tranquilli. Nei tratti sostenuti parli solo a frasi brevi.' }
        : { id: 'ritmo', name: 'Passo veloce', dose: `${core} min`, how: 'Il ritmo giusto: riesci a parlare, ma non a cantare.' },
      { id: 'finale', name: 'Finale lento', dose: '5 min', how: 'Rallenta poco alla volta, poi allunga polpacci e cosce.' }
    ]
  };
}

const LIGHT = {
  title: 'Movimento leggero',
  short: 'Leggero',
  icon: 'footprints',
  minutes: 20,
  met: 3,
  note: 'Una giornata facile fra quelle impegnative: aiuta a recuperare.',
  items: [
    { id: 'passeggiata', name: 'Passeggiata', dose: '15 min', how: 'Passo comodo, meglio se all’aperto.' },
    { id: 'allungo', name: 'Allungamento', dose: '5 min', how: 'Polpacci, cosce, petto e schiena: 20 secondi ciascuno, senza dolore.' }
  ]
};

const REST = {
  title: 'Giorno di recupero',
  short: 'Riposo',
  icon: 'bed',
  minutes: 0,
  met: 0,
  rest: true,
  note: 'I muscoli si rinforzano a riposo. Bastano i passi e un po’ di mobilità.',
  items: []
};

/** La seduta prevista per una data. */
export function sessionFor(iso, ctx, settings) {
  const index = settings.days.indexOf(isoWeekday(iso));
  if (index < 0) return { type: 'riposo', ...REST };
  // Sempre almeno due sedute di forza appena i giorni lo permettono.
  const type = settings.days.length === 2 ? ['forzaA', 'forzaB'][index] : ctx.pattern[index];
  const session = type.startsWith('forza')
    ? strength(type, ctx, settings)
    : type === 'cardio'
      ? cardio(ctx, settings)
      : LIGHT;
  return { type, ...session, kcal: Math.round((session.met * num(ctx.profile.weightKg) * session.minutes) / 60 / 10) * 10 };
}

export function stepsTarget(ctx, { level }) {
  const steps = ctx.steps[level - 1];
  return ctx.careful ? Math.min(steps, 7000) - 1000 : steps;
}

export const MOBILITY = {
  minutes: 5,
  text: 'Collo, spalle, schiena e anche: movimenti ampi e lenti, senza forzare.'
};

/** Gli obiettivi del giorno, con quello che è già stato fatto. */
export function dailyGoals(session, log, target) {
  const steps = num(log?.steps);
  const list = [
    { id: 'steps', label: 'Passi', done: steps >= target, value: steps, target },
    { id: 'mobility', label: 'Mobilità', done: Boolean(log?.mobility) }
  ];
  if (!session.rest) list.unshift({ id: 'session', label: session.title, done: Boolean(log?.session) });
  return list;
}

/** Settimana di `iso`: seduta prevista e svolta per ogni giorno. */
export function trainingWeek({ iso, today, ctx, settings, logs }) {
  const byDate = new Map(logs.map((l) => [l.date, l]));
  const days = weekDates(iso).map((date) => {
    const session = sessionFor(date, ctx, settings);
    return { date, session, done: Boolean(byDate.get(date)?.session), future: date > today };
  });
  return { days, done: days.filter((d) => d.done).length, need: settings.days.length };
}

// ---------- Consigli ----------

/** Al massimo quattro consigli, i più legati ai dati del giorno per primi. */
export function trainingTips({ ctx, settings, session, week, targets, totals, logged }) {
  const tips = [];
  const add = (icon, title, text, link) => tips.push({ icon, title, text, link });
  const { profile } = ctx;

  if (ctx.under) {
    add('info', 'Prima il parere del medico', 'Il tuo peso è sotto l’intervallo di riferimento per l’altezza. Prima di allenarti con regolarità parlane con chi ti segue.');
  } else if (ctx.careful) {
    add('info', 'Parti con prudenza', `${ctx.senior ? 'Dai 65 anni in su' : 'Con questo peso'} conviene chiedere al medico quali esercizi evitare. Qui trovi solo proposte senza salti.`);
  }

  const missing = Math.round(num(targets.protein) - num(totals?.protein));
  if (logged && missing > 10) {
    add('beef', `Ancora ${fmt(missing)} g di proteine oggi`, 'Servono a riparare i muscoli. Distribuiscile nei pasti che restano.', ['#/pasti', 'Apri i pasti']);
  }

  if (settings.days.length >= 3 && num(profile.activity) < 1.3) {
    add('refresh-cw', 'Aggiorna il livello di attività', `Nel profilo risulti sedentario, ma hai in programma ${settings.days.length} allenamenti. Se li mantieni, il tuo fabbisogno è più alto.`, ['#/profilo', 'Apri il profilo']);
  } else {
    add('scale', 'Non serve mangiare di più per compensare', 'Le calorie dell’allenamento sono già comprese nel tuo fabbisogno giornaliero.');
  }

  if (settings.days.length < 2) {
    add('calendar', 'Aggiungi un secondo giorno', 'Due sedute di forza a settimana bastano per vedere un cambiamento.');
  }
  if (ctx.aim === 'perdere') {
    if (profile.goal === 'cut_fast') add('moon', 'Con poche calorie, meno intensità', 'Il tuo percorso prevede un taglio deciso: se ti senti senza energie, accorcia la seduta invece di saltarla.');
    add('dumbbell', 'Non saltare la forza', 'Mentre il peso scende, è la forza a dire al corpo di conservare i muscoli.');
  } else if (ctx.aim === 'aumentare') {
    add('dumbbell', 'Un piccolo passo a settimana', 'Quando completi tutte le serie, aggiungi una ripetizione o un po’ di peso. È questo che fa crescere.');
    add('utensils', 'Mangia abbastanza', 'Senza un po’ di calorie in più il muscolo non ha di che costruirsi: resta nell’intervallo dei tuoi pasti.');
  } else {
    add('calendar-check', 'Conta la regolarità', 'Tre sedute brevi ogni settimana valgono più di una lunga ogni tanto.');
  }

  if (session.rest) add('bed', 'Il riposo fa parte del programma', 'Dormi a sufficienza: è di notte che il corpo recupera.');
  else add('glass-water', 'Bevi prima, durante e dopo', 'Un bicchiere d’acqua prima di iniziare e piccoli sorsi durante.');
  if (week.need && week.done >= week.need) add('circle-check', 'Settimana completa', 'Hai fatto tutte le sedute previste. Il resto è recupero.');
  return tips.slice(0, 4);
}

/** Quanti minuti a settimana prevede il programma (OMS: 150-300). */
export function weeklyMinutes(week) {
  return clamp(week.days.reduce((sum, d) => sum + d.session.minutes, 0), 0, 2000);
}
