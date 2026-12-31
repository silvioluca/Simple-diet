// Consigli alimentari della sezione Pasti: sola logica, nessun accesso a rete o DOM.
//
// Mettono a confronto tre cose: il diario del giorno, la settimana di dieta in uso e gli
// obiettivi. Le frequenze settimanali vengono dalle linee guida italiane per una
// sana alimentazione (pesce e legumi almeno due volte, carni rosse e salumi poco,
// verdura ogni giorno). Un piano vegetale non riceve consigli su carne e pesce.
//
// Tono: si propone il prossimo passo, non si rimprovera. Mai saltare un pasto.
import { MEAL_SLOTS, WEEKDAYS } from './config.js';
import { TOLERANCE } from './progress.js';
import { findBaseFood, normalize } from './data/foods-base.js';
import { num, fmt, isoWeekday, sumMacros, scaleMacros } from './utils.js';

// ---------- Che cosa c'è nel piatto ----------

const FISH = /merluzz|nasell|salmon|\btrot|tonno|sgombr|\borat[ae]\b|branzin|spigol|\balici|acciug|sardin|gamber|cozz|vongol|calamar|seppi|\bpolp[oi]\b|pesce|baccal|platess|sogliol|scoglio|frutti di mare/;
const LEGUMES = /lenticch|\bcec[ie]\b|fagiol(?!in)|pisell|\bfave\b|legum|edamame|tofu|tempeh|hummus|lupin|farinata|panell/;
const CURED = /prosciutt|salam[ei]|mortadell|pancett|speck|bresaol|salsicc|wurstel|guancial|cotechin|salum|carbonara|amatriciana/;
const RED = /manz|vitell|bovin|maial|suin|agnell|abbacch|cavall|bistecc|tagliata|hamburger|polpett|\bragu\b|spezzatin|costine|braciol|roast/;
const WHITE = /\bpollo|tacchin|conigli|faraon/;
const VEG = /zucchin|melanzan|peperon[ei]|carot|spinac|broccol|cavol|\bverz|finocch|insalat|rucol|lattug|pomodorin|verdur|asparag|fagiolin|carciof|bietol|cicori|\bzucca|fungh|radicchi|cetriol|minestron|caponat|ratatouille|friariell/;
const EGG_DAIRY = /\buov|album|frittat|omelette|formagg|yogurt|skyr|\blatte|mozzarell|ricott|parmig|grana|pecorin|gorgonzol|mascarpon|\bfeta\b|burro(?! di)|whey|\bpanna|cappuccin|pancake|cornett|crepes/;
const NOT_VEG = /finocchiona|semi di|^torta|^pesto/;
const PLANT_MILK = /soia|avena|mandorl|riso|cocco|vegetal/;

export function foodGroups(name) {
  const n = normalize(name);
  const category = findBaseFood(name)?.category;
  const g = new Set();
  if (category === 'Pesce' || FISH.test(n)) g.add('fish');
  if (LEGUMES.test(n)) g.add('legumes');
  if (WHITE.test(n)) g.add('white');
  if (CURED.test(n)) g.add('cured');
  if (RED.test(n) && !/polpett.* (zucchin|melanzan|verdur)/.test(n) && !g.has('white') && !g.has('fish') && !g.has('legumes')) g.add('red');
  if ((category === 'Verdura' && !/patat/.test(n)) || (VEG.test(n) && !NOT_VEG.test(n))) g.add('veg');
  if (category === 'Carne') g.add('meat');
  if (EGG_DAIRY.test(n) && !(/latte|yogurt|panna/.test(n) && PLANT_MILK.test(n))) g.add('eggdairy');
  return g;
}

const has = (items, ...groups) => items.some((i) => groups.some((g) => foodGroups(i.name).has(g)));
const planTotals = (items) => sumMacros(items, (i) => scaleMacros(i.per100, i.grams));

/** Com'è fatta la settimana tipo. Conta i giorni, non le porzioni. */
export function planProfile(plan) {
  const days = WEEKDAYS.map((d) => ({ ...d, items: (plan?.[String(d.id)] || []).filter((i) => i.per100) }));
  const full = days.filter((d) => d.items.length);
  const all = full.flatMap((d) => d.items);
  const count = (...groups) => full.filter((d) => has(d.items, ...groups)).length;
  const sum = planTotals(all);
  const avg = (k) => (full.length ? num(sum[k]) / full.length : 0);
  const animal = has(all, 'fish', 'white', 'red', 'cured', 'meat');
  return {
    days,
    planned: full.length,
    missing: days.filter((d) => !d.items.length),
    kcal: avg('kcal'),
    protein: avg('protein'),
    keto: full.length > 0 && avg('carbs') < 60,
    style: !full.length || animal ? 'onnivora' : has(all, 'eggdairy') ? 'vegetariana' : 'vegana',
    fish: count('fish'),
    legumes: count('legumes'),
    red: count('red'),
    cured: count('cured'),
    noVeg: full.filter((d) => !has(d.items, 'veg'))
  };
}

// ---------- Parole ----------

const plain = (name) =>
  name
    .replace(/ \((a secco|da cuocere)\)/, '')
    .replace(/^(?!prosciutto|panna|mela|pera|rapa)(.+) cott[oaie]$/i, '$1')
    .toLowerCase();
const join = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} e ${list.at(-1)}` : list[0] || '');
/** "Nella settimana compaiono 3 giorni", "Nella settimana non compare mai". */
const inPlan = (verb, n) => `Nella settimana ${n === 0 ? `non ${verb} mai` : `${verb} ${n === 1 ? 'un giorno solo' : `${n} giorni`}`}`;

const WHEN = {
  colazione: 'A colazione',
  spuntino1: 'A metà mattina',
  pranzo: 'A pranzo',
  spuntino2: 'Nel pomeriggio',
  cena: 'A cena',
  spuntino3: 'Dopo cena'
};

const PROTEIN_FOODS = {
  onnivora: { small: ['Yogurt greco 0%', 'Uovo intero'], big: ['Petto di pollo cotto', 'Merluzzo cotto'] },
  vegetariana: { small: ['Yogurt greco 0%', 'Uovo intero'], big: ['Fiocchi di latte', 'Tofu'] },
  vegana: { small: ['Edamame', 'Tofu'], big: ['Tempeh', 'Lenticchie cotte'] }
};
const KETO_FOODS = {
  onnivora: { small: ['Uovo intero', 'Parmigiano Reggiano'], big: ['Petto di pollo cotto', 'Salmone cotto'] },
  vegetariana: { small: ['Uovo intero', 'Parmigiano Reggiano'], big: ['Tofu', 'Tempeh'] },
  vegana: { small: ['Tofu', 'Edamame'], big: ['Tempeh', 'Tofu'] }
};
const AFTER_TRAINING = {
  onnivora: 'riso e pesce o pane e uova',
  vegetariana: 'pane e uova o riso e lenticchie',
  vegana: 'riso e lenticchie o farro e tofu'
};
const ENERGY_FOODS = ['Mandorle', 'Pane integrale'];
const KETO_ENERGY_FOODS = ['Mandorle', 'Avocado'];

/** "yogurt greco 0% (170 g, 17 g di proteine)", con i valori della tabella. */
function example(names, key, unit) {
  return names
    .map(findBaseFood)
    .filter(Boolean)
    .map((f) => {
      const g = f.servingG || 100;
      return `${f.name.toLowerCase().replace(' (a secco)', ' a secco')} (${g} g, ${fmt((f.per100[key] * g) / 100)} ${unit})`;
    })
    .join(' o ');
}

// ---------- Consigli ----------

/** Pasti previsti dalla dieta e ancora da fare, dall'ora corrente in poi. */
function pendingMeals(planned, entries, from) {
  return MEAL_SLOTS.map((slot, i) => ({ slot, i, items: planned.filter((p) => p.slot === slot.id) })).filter(
    (m) => m.i >= from && m.items.length && !entries.some((e) => e.slot === m.slot.id)
  );
}

/**
 * Consigli in ordine di utilità: prima la sicurezza, poi il pasto che viene, poi
 * la settimana. `ctx` è il quadro di trainingContext, `session` la seduta del giorno.
 */
export function mealTips({ date, today, nowSlot, entries, targets, plan, ctx, session }) {
  const tips = [];
  const add = (icon, title, text, link) => tips.push({ icon, title, text, link });
  const target = num(targets.kcal, 2000);
  const week = planProfile(plan);
  const { style, keto } = week;
  const planned = week.days[isoWeekday(date) - 1].items;
  const eaten = sumMacros(entries);
  const past = date < today;
  const slotIndex = MEAL_SLOTS.findIndex((s) => s.id === nowSlot);
  const from = date === today ? slotIndex : 0;
  const pending = past ? [] : pendingMeals(planned, entries, from);

  // Da sottopeso, o con un obiettivo già troppo basso, non si propone mai di ridurre.
  const neverLess = ctx.under || target < 1200;

  if (ctx.under) {
    add('info', 'Parlane con il medico', 'Il tuo peso è sotto l’intervallo di riferimento per l’altezza. Un piano alimentare in questo caso va costruito con chi ti segue.');
  } else if (target < 1200) {
    add('info', 'Obiettivo calorico molto basso', `Con ${fmt(target)} kcal al giorno è difficile coprire vitamine e minerali. Una dieta così va seguita da un medico o da un dietologo.`, ['#/profilo', 'Rivedi l’obiettivo']);
  }

  // Un conto su fine giornata ha senso solo se i pasti già passati sono nel diario.
  const tracked =
    !past &&
    MEAL_SLOTS.slice(0, from).every(
      (s) => !['colazione', 'pranzo', 'cena'].includes(s.id) || entries.some((e) => e.slot === s.id)
    );
  const rest = planTotals(pending.flatMap((m) => m.items));
  const end = { kcal: num(eaten.kcal) + num(rest.kcal), protein: num(eaten.protein) + num(rest.protein) };
  const low = target * (1 - TOLERANCE);
  const high = target * (1 + TOLERANCE);
  const next = pending[0];

  if (next) {
    const names = next.items.map((i) => plain(i.name)).filter((n) => !/^olio/.test(n));
    const shown = names.length > 4 ? [...names.slice(0, 3), 'altro'] : names;
    let text = '';
    if (!tracked) {
      text = 'Se manca qualche pasto precedente aggiungilo: così il conto della giornata torna.';
    } else if (end.kcal > high && neverLess) {
      text = 'Segui la dieta così com’è, senza ridurre le porzioni.';
    } else if (eaten.kcal > high) {
      text = `Hai già raggiunto le calorie di oggi. ${
        next.slot.id.startsWith('spuntino')
          ? 'Lo spuntino serve solo se hai fame.'
          : 'Fai comunque il pasto, più leggero: verdura e una fonte di proteine.'
      }`;
    } else if (end.kcal > high) {
      // Si alleggerisce la voce più calorica che resta, ma non la verdura né le proteine.
      const excess = end.kcal - high;
      const heavy = pending
        .flatMap((m) => m.items)
        .filter((i) => i.per100.kcal > num(i.per100.protein) * 13 && !foodGroups(i.name).has('veg'))
        .sort((a, b) => b.per100.kcal * b.grams - a.per100.kcal * a.grams)[0];
      const cut = heavy ? Math.ceil((excess / heavy.per100.kcal) * 10) * 10 : Infinity;
      text = `Seguendo la dieta chiudi a circa ${fmt(end.kcal)} kcal, ${excess < target * 0.1 ? 'poco ' : ''}sopra l’intervallo. ${
        heavy && cut <= heavy.grams * 0.5
          ? `Bastano ${fmt(cut)} g in meno di ${plain(heavy.name)}.`
          : 'Scegli porzioni più piccole, senza saltare il pasto.'
      }`;
    } else if (low - end.kcal > 400) {
      text = `Seguendo la dieta chiudi a circa ${fmt(end.kcal)} kcal, sotto l’intervallo. Meglio aumentare un po’ ogni porzione che aggiungere tutto alla fine.`;
    } else if (low - end.kcal > 50) {
      text = `Seguendo la dieta chiudi a circa ${fmt(end.kcal)} kcal: ne servono altre ${fmt(low - end.kcal)} per arrivare all’intervallo. Per esempio ${example(keto ? KETO_ENERGY_FOODS : ENERGY_FOODS, 'kcal', 'kcal')}.`;
    } else {
      text = `Seguendo la dieta chiudi a circa ${fmt(end.kcal)} kcal, in linea con il tuo obiettivo.`;
    }
    add(next.slot.icon, `${WHEN[next.slot.id]}: ${join(shown)}`, text);
  } else if (date === today && entries.length && eaten.kcal > high && !neverLess) {
    add('scale', 'Oggi va bene così', 'Un giorno più abbondante non sposta il percorso. Domani riparti dalla tua dieta, senza saltare pasti per compensare.');
  }

  const missing = num(targets.protein) * (1 - TOLERANCE) - end.protein;
  const canStillEat = from <= MEAL_SLOTS.findIndex((s) => s.id === 'cena');
  if (!past && tracked && entries.length && eaten.kcal <= high && missing > 5 && (pending.length || canStillEat)) {
    const foods = (keto ? KETO_FOODS : PROTEIN_FOODS)[style][missing > 18 ? 'big' : 'small'];
    const lots = missing > 50;
    add('beef', lots ? 'Oggi le proteine sono poche' : `Aggiungi circa ${fmt(missing)} g di proteine`, `${
      lots
        ? 'Non serve recuperarle tutte insieme: comincia dal prossimo pasto.'
        : pending.length ? 'Il resto della dieta di oggi non basta per arrivare al tuo obiettivo.' : 'Tengono lontana la fame più a lungo.'
    } Per esempio ${example(foods, 'protein', 'g di proteine')}.`);
  }

  const mains = entries.filter((e) => ['pranzo', 'cena'].includes(e.slot));
  if (!past && mains.length && !has([...entries, ...pending.flatMap((m) => m.items)], 'veg')) {
    add('salad', 'Oggi manca la verdura', 'Una porzione è di circa 200 g, o 80 g se è insalata. Va bene anche surgelata.');
  }

  // ---- settimana ----
  const toPlan = ['#/dieta', 'Apri la mia dieta'];
  if (!week.planned) {
    add('calendar', 'Imposta la tua dieta', 'Con una dieta scritta i consigli diventano precisi: sai cosa mangiare e quanto, giorno per giorno.', ['#/dieta', 'Vai a Dieta']);
  } else {
    if (week.missing.length) {
      const names = week.missing.map((d) => d.label.toLowerCase());
      add('calendar', 'Completa la tua dieta', `${names.length === 1 ? 'Manca' : 'Mancano'} ${join(names)}. I giorni vuoti sono quelli in cui è più facile improvvisare.`, toPlan);
    }
    const gap = week.kcal - target;
    if (Math.abs(gap) > target * TOLERANCE && !(neverLess && gap > 0)) {
      const pct = Math.round((target / week.kcal - 1) * 100);
      add('scale', gap < 0 ? 'La dieta è sotto il tuo obiettivo' : 'La dieta è sopra il tuo obiettivo',
        `In media prevede ${fmt(week.kcal)} kcal al giorno, il tuo obiettivo è ${fmt(target)}. ${
          Math.abs(pct) <= 40 ? `Porzioni ${pct > 0 ? 'più grandi' : 'più piccole'} di circa il ${Math.abs(pct)}% la riportano in linea.` : 'Conviene rivedere i pasti o scegliere un’altra dieta.'
        }`, toPlan);
    }
    if (week.planned >= 5) {
      if (style === 'vegana') {
        add('leaf', 'Vitamina B12', 'Una dieta senza alimenti animali non ne contiene abbastanza: serve un integratore. Chiedi al medico quale dose.');
      }
      if (keto) {
        add('info', 'Una dieta per periodi limitati', 'Con pochissimi carboidrati servono controlli: seguila con un medico, soprattutto se prendi farmaci.');
      } else if (week.legumes < 2) {
        add('bean', 'Più legumi nella settimana', `${inPlan('compaiono', week.legumes)}: prevedili almeno due volte. Saziano, costano poco e valgono un secondo.`, toPlan);
      }
      if (style === 'onnivora' && week.fish < 2) {
        add('fish', 'Pesce due volte a settimana', `${inPlan('compare', week.fish)}. Vanno bene anche surgelato o in scatola: alici, sgombro e salmone sono i più ricchi di omega 3.`, toPlan);
      }
      if (week.cured > 2) {
        add('sandwich', 'Salumi con misura', `${inPlan('compaiono', week.cured)}. Prova a sostituirne qualcuno con uova, legumi o pollo.`, toPlan);
      } else if (week.red > 2) {
        add('beef', 'Alterna la carne rossa', `${inPlan('compare', week.red)}. Una o due volte bastano: per il resto pollo, pesce, uova o legumi.`, toPlan);
      }
      if (week.noVeg.length) {
        add('salad', 'Verdura ogni giorno', `Nella settimana manca ${week.noVeg.length > 3 ? 'in diversi giorni' : `di ${join(week.noVeg.map((d) => d.label.toLowerCase()))}`}. Basta un contorno a pranzo o a cena.`, toPlan);
      }
    }
  }

  // ---- obiettivo ----
  if (!past && session?.type?.startsWith('forza')) {
    add('dumbbell', 'Dopo l’allenamento', keto ? 'Nel pasto che segue metti una buona fonte di proteine.' : `Nel pasto che segue unisci proteine e carboidrati, per esempio ${AFTER_TRAINING[style]}.`, ['#/allenamento', 'Vedi la seduta']);
  }
  if (ctx.aim === 'perdere') {
    add('salad', 'Comincia dalla verdura', 'Mangiata a inizio pasto riempie con poche calorie, e il resto della porzione basta.');
  } else if (ctx.aim === 'aumentare') {
    add('nut', 'Calorie in più, senza volume', 'Olio a crudo, frutta secca e semi aggiungono energia senza appesantire il piatto.');
  } else {
    add('calendar-check', 'Varia durante la settimana', 'Alterna cereali, colori della verdura e fonti di proteine: copri più nutrienti senza pensarci.');
  }
  return tips.slice(0, 6);
}
