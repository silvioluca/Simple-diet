import {
  state,
  listEntries,
  listEntriesRange,
  groupByDay
} from '../store.js';
import { macroBarsHTML, statHTML, alertHTML, scaleHTML, signed, deltaClass } from '../ui.js';
import { icon } from '../icons.js';
import { openFoodPicker } from '../foodpicker.js';
import { MEAL_SLOTS, slotForNow } from '../config.js';
import { kcalHistoryChart, macroHistoryChart, trendChart } from '../charts.js';
import { syncMilestones, markSeen } from '../milestones.js';
import { weekProgress, weightPath, currentStreak } from '../progress.js';
import { encouragement, pathPhrase } from '../encourage.js';
import { pathHTML, weekDotsHTML, openWeightGoal } from '../goalsui.js';
import { trainingSummary } from './training.js';
import {
  esc,
  lastNDays,
  sumMacros,
  fmt,
  round,
  num,
  toISODate,
  formatDateShort,
  addDays
} from '../utils.js';
import { render } from '../router.js';

const WINDOW_DAYS = 14;

/** Solo ciò su cui si può agire. Le calorie del giorno le racconta l'apertura. */
function buildAlerts({ date, totals, targets, daily, measures }) {
  const alerts = [];
  const isToday = date === toISODate();
  const proteinTarget = num(targets.protein, 0);

  // Per oggi si aspetta la sera: a colazione le proteine sono basse per forza.
  const dayOver = !isToday || new Date().getHours() >= 18;
  if (dayOver && proteinTarget > 0 && totals.kcal > 0 && totals.protein < proteinTarget * 0.8) {
    alerts.push({
      title: `Proteine: mancano ${fmt(proteinTarget - totals.protein)} g`,
      text: 'Uno yogurt greco, un uovo o una porzione di legumi aiutano a proteggere la massa magra.'
    });
  }

  const missing = daily.filter((d) => d.count === 0 && d.date < toISODate()).length;
  // A chi comincia oggi i giorni vuoti alle spalle non si contano.
  if (missing >= 3 && daily.some((d) => d.count > 0 && d.date < toISODate())) {
    alerts.push({
      title: `${missing} giorni senza registrazioni su ${WINDOW_DAYS}`,
      text: 'Medie e grafici sono più affidabili con un diario continuo. Anche un solo pasto aiuta.'
    });
  }

  const last = measures[0];
  if (!last) {
    alerts.push({
      title: 'Nessuna misura registrata',
      text: 'Inserisci il peso in Misure: serve a calcolare il fabbisogno e a seguire i progressi.'
    });
  } else {
    const daysSince = Math.round((Date.parse(toISODate()) - Date.parse(last.date)) / 86400000);
    if (daysSince > 10) {
      alerts.push({
        title: `Ultima pesata ${daysSince} giorni fa`,
        text: 'Una volta a settimana, al mattino, basta per leggere la tendenza.'
      });
    }
  }
  return alerts;
}

/** Media sui soli giorni con almeno una registrazione. */
function avgLogged(daily, key) {
  const logged = daily.filter((d) => d.count > 0);
  if (!logged.length) return 0;
  return logged.reduce((a, d) => a + num(d[key]), 0) / logged.length;
}

function weightDelta(measures, days) {
  const withWeight = measures.filter((m) => num(m.weight) > 0);
  if (withWeight.length < 2) return null;
  const latest = withWeight[0];
  const limit = addDays(latest.date, -days);
  const past = withWeight.find((m) => m.date <= limit) || withWeight[withWeight.length - 1];
  if (past.date === latest.date) return null;
  return round(num(latest.weight) - num(past.weight), 1);
}

/** Ripartizione calorica del giorno: una barra sola, con i valori scritti. */
function splitHTML(t) {
  const parts = [
    ['protein', 'Proteine', num(t.protein) * 4],
    ['carbs', 'Carboidrati', num(t.carbs) * 4],
    ['fat', 'Grassi', num(t.fat) * 9]
  ];
  const total = parts.reduce((a, p) => a + p[2], 0) || 1;
  return `
    <div class="split" aria-hidden="true">${parts
      .map(([k, , v]) => `<span class="split__${k}" style="flex-grow:${round(v)}"></span>`)
      .join('')}</div>
    <ul class="legend legend--col">${parts
      .map(
        ([k, name, v]) => `<li><i class="dot dot--${k}"></i>${name}
          <span>${fmt(v)} kcal</span><b>${fmt((v / total) * 100)}%</b></li>`
      )
      .join('')}</ul>`;
}

/** Gli stessi numeri dei due grafici, leggibili uno per uno. */
function daysTableHTML(daily) {
  return `
    <details class="datatable">
      <summary>Vedi i numeri giorno per giorno</summary>
      <div class="tablewrap"><table>
        <thead><tr><th>Giorno</th><th>kcal</th><th>Proteine</th><th>Carboidrati</th><th>Grassi</th></tr></thead>
        <tbody>${[...daily]
          .reverse()
          .map((d) =>
            d.count
              ? `<tr><td>${formatDateShort(d.date)}</td><td>${fmt(d.kcal)}</td><td>${fmt(d.protein)} g</td><td>${fmt(d.carbs)} g</td><td>${fmt(d.fat)} g</td></tr>`
              : `<tr><td>${formatDateShort(d.date)}</td><td>–</td><td>–</td><td>–</td><td>–</td></tr>`
          )
          .join('')}</tbody>
      </table></div>
    </details>`;
}

function bannerHTML(unseen) {
  if (!unseen.length) return '';
  const [first] = unseen;
  const others = unseen.length - 1;
  return `
    <section class="banner">
      <span class="banner__mark">${icon('flag', 22)}</span>
      <div>
        <h2>Traguardo raggiunto: ${esc(first.title.charAt(0).toLowerCase() + first.title.slice(1))}</h2>
        <p>${esc(first.text)}${
          others ? ` E ce ${others === 1 ? 'n’è un altro' : `ne sono altri ${others}`} da vedere.` : ''
        }</p>
      </div>
      <div class="banner__acts">
        <a class="btn btn--sm" href="#/obiettivi">Vedi i traguardi</a>
        <button class="btn btn--ghost btn--sm" type="button" id="seen-btn">Chiudi</button>
      </div>
    </section>`;
}

export async function renderDashboard(view, alive = () => true) {
  const date = state.selectedDate;
  const days = lastNDays(WINDOW_DAYS, date);
  const { daily: history, measures, workouts, today, list } = await syncMilestones();
  // La finestra in memoria di solito copre già i 14 giorni da mostrare.
  const covered = days[0] >= history[0].date && date <= today;
  const [entries, rangeEntries] = await Promise.all([
    listEntries(date),
    covered ? null : listEntriesRange(days[0], date)
  ]);
  if (!alive()) return;

  const targets = state.targets;
  const target = num(targets.kcal, 2000);
  const totals = sumMacros(entries);
  const daily = covered
    ? history.filter((d) => d.date >= days[0] && d.date <= date)
    : groupByDay(rangeEntries, days);

  const path = weightPath(state.goals.weight, measures);
  const week = weekProgress({ daily: history, targets, weekly: state.goals.weekly, iso: today, today });
  const phrase = encouragement({
    iso: date,
    today,
    hour: new Date().getHours(),
    totals,
    count: entries.length,
    targets,
    streak: currentStreak(history, today),
    path,
    week
  });
  const alerts = buildAlerts({ date, totals, targets, daily, measures });
  const unseen = list.filter((m) => m.date && !m.seen).sort((a, b) => (a.date < b.date ? 1 : -1));

  const bySlot = MEAL_SLOTS.map((s) => ({
    label: s.label,
    value: sumMacros(entries.filter((e) => e.slot === s.id)).kcal
  })).filter((s) => s.value > 0);
  const left = Math.round(target - totals.kcal);

  const avg7 = avgLogged(daily.slice(-7), 'kcal');
  const lastWeight = measures.find((m) => num(m.weight) > 0);
  const d7 = weightDelta(measures, 7);
  const d30 = weightDelta(measures, 30);
  const weightPoints = measures
    .filter((m) => num(m.weight) > 0)
    .slice(0, 90)
    .reverse()
    .map((m) => ({ x: m.date, y: num(m.weight) }));

  view.innerHTML = `<div id="dash-root" class="stack">
    <header class="lead">
      <h2>${esc(phrase.title)}</h2>
      <p>${esc(phrase.text)}</p>
    </header>
    ${bannerHTML(unseen)}

    <section class="card today">
      <div class="today__kcal">
        <h2>Calorie</h2>
        <p class="bignum">${fmt(totals.kcal)}<span>di ${fmt(target)} kcal</span></p>
        ${scaleHTML({ value: totals.kcal, target, unit: 'chilocalorie', parts: bySlot, ticks: 250, label: 'Calorie' })}
        <p class="scale__key"><i></i>Intervallo di riferimento ${fmt(target * 0.9)}–${fmt(target * 1.1)}.
          ${left >= 0 ? `Restano ${fmt(left)} kcal.` : `${fmt(-left)} kcal oltre l’obiettivo.`}</p>
        ${
          bySlot.length
            ? `<ul class="meals">${bySlot
                .map((s) => `<li>${esc(s.label)}<b>${fmt(s.value)}</b></li>`)
                .join('')}</ul>`
            : ''
        }
      </div>
      <div class="today__macro">
        <h2>Macronutrienti</h2>
        ${macroBarsHTML(totals, targets)}
      </div>
    </section>

    ${trainingSummary({ date, logs: workouts, weight: lastWeight?.weight })}

    <div class="pair">
      <section class="card">
        <div class="card__head">
          <h2>Percorso del peso</h2>
          ${path ? '<a class="morelink" href="#/obiettivi">Dettagli</a>' : ''}
        </div>
        ${
          path
            ? `${pathHTML(path)}<p class="card__sub">${esc(pathPhrase(path))}</p>`
            : `<p class="card__sub">Scegli dove vuoi arrivare: la strada viene divisa in tappe brevi.</p>
               <button class="btn btn--sm" type="button" id="goal-btn">${icon('flag', 18)}Scegli il peso obiettivo</button>`
        }
      </section>
      <section class="card">
        <div class="card__head"><h2>Questa settimana</h2><a class="morelink" href="#/obiettivi">Regola</a></div>
        <ul class="habits habits--sm">${week
          .filter((g) => g.need > 0)
          .map(
            (g) => `<li class="habit"><div class="habit__txt"><b>${esc(g.label)}</b>${
              g.reached
                ? `<span class="habit__ok">Raggiunto</span>`
                : `<span>${g.done} di ${g.need} giorni</span>`
            }</div>${weekDotsHTML(g)}</li>`
          )
          .join('')}</ul>
      </section>
    </div>

    <div class="stats">
      ${statHTML({
        label: 'Media 7 giorni',
        value: fmt(avg7),
        unit: 'kcal',
        hint: avg7 ? `${signed(round(avg7 - target))} rispetto all’obiettivo` : 'Nessun dato'
      })}
      ${statHTML({
        label: 'Peso attuale',
        value: lastWeight ? fmt(lastWeight.weight, 1) : '–',
        unit: lastWeight ? 'kg' : '',
        hint: d7 != null ? `${signed(d7, 1)} kg in 7 giorni` : lastWeight ? 'Serve una seconda pesata' : 'Nessuna pesata',
        hintClass: deltaClass(d7, state)
      })}
      ${statHTML({
        label: 'Ultimi 30 giorni',
        value: d30 != null ? signed(d30, 1) : '–',
        unit: d30 != null ? 'kg' : '',
        hint: d30 != null ? 'variazione del peso' : 'Serve una seconda pesata',
        hintClass: deltaClass(d30, state)
      })}
      ${statHTML({ label: 'Alimenti registrati', value: fmt(entries.length), hint: date === today ? 'oggi' : 'in questo giorno' })}
    </div>

    ${alerts.length ? `<div class="alerts">${alerts.map(alertHTML).join('')}</div>` : ''}

    <section class="card">
      <div class="card__head"><div>
        <h2>Calorie negli ultimi ${WINDOW_DAYS} giorni</h2>
        <p class="card__sub">In verde pieno i giorni dentro l’intervallo di riferimento, la fascia chiara.</p>
      </div></div>
      <div class="chartbox chartbox--lg"><canvas id="ch-kcal" role="img" aria-label="Calorie per giorno. I valori sono nella tabella sotto."></canvas></div>
      ${daysTableHTML(daily)}
    </section>

    <div class="grid3">
      <section class="card">
        <div class="card__head"><h2>Macro per giorno</h2></div>
        <ul class="legend"><li><i class="dot dot--protein"></i>Proteine</li><li><i class="dot dot--carbs"></i>Carboidrati</li><li><i class="dot dot--fat"></i>Grassi</li></ul>
        <div class="chartbox"><canvas id="ch-macros" role="img" aria-label="Grammi di macronutrienti per giorno. I valori sono nella tabella sopra."></canvas></div>
      </section>
      <section class="card">
        <div class="card__head"><h2>Peso</h2></div>
        ${
          weightPoints.length > 1
            ? '<div class="chartbox"><canvas id="ch-weight" role="img" aria-label="Andamento del peso. I valori sono nello Storico di Misure."></canvas></div>'
            : '<p class="empty">Con due pesate qui compare la tua curva.</p>'
        }
      </section>
      <section class="card">
        <div class="card__head"><h2>Da dove vengono le calorie</h2></div>
        ${totals.kcal > 0 ? splitHTML(totals) : '<p class="empty">Si riempie con il primo pasto del giorno.</p>'}
      </section>
    </div>

    <button class="addbtn addbtn--fab" type="button" id="dash-add"
            aria-label="Aggiungi un pasto">${icon('plus', 28)}</button>
  </div>`;

  view.querySelector('#dash-add').addEventListener('click', () => openFoodPicker(slotForNow()));
  view.querySelector('#goal-btn')?.addEventListener('click', openWeightGoal);
  view.querySelector('#seen-btn')?.addEventListener('click', () => {
    markSeen(unseen).catch(() => {});
    render();
  });

  kcalHistoryChart('ch-kcal', days, daily.map((d) => round(d.kcal)), target);
  macroHistoryChart('ch-macros', days, {
    protein: daily.map((d) => round(d.protein)),
    carbs: daily.map((d) => round(d.carbs)),
    fat: daily.map((d) => round(d.fat))
  });
  if (weightPoints.length > 1) trendChart('ch-weight', weightPoints, { label: 'Peso', unit: 'kg' });
}
