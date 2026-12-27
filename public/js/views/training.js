import { state, listWorkouts, saveWorkout, saveTraining, listMeasures, listEntries } from '../store.js';
import {
  LEVELS, PLACES, MOBILITY, trainingContext, trainingSettings, sessionFor, stepsTarget,
  dailyGoals, trainingWeek, trainingTips, weeklyMinutes
} from '../training.js';
import { celebrateNew } from '../milestones.js';
import { WEEKDAYS } from '../config.js';
import { icon } from '../icons.js';
import { esc, fmt, num, clamp, round, sumMacros, toISODate, fromISODate, toast } from '../utils.js';
import { render } from '../router.js';
import { react } from '../reactions.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function itemHTML(item, done, disabled) {
  return `
    <li>
      <button class="exercise${done ? ' is-done' : ''}" type="button" data-tick="${item.id}" aria-pressed="${done}" ${disabled ? 'disabled' : ''}>
        <span class="tick">${icon('check', 18)}</span>
        <span class="exercise__txt"><b>${esc(item.name)}</b><span>${esc(item.how)}</span></span>
        <span class="exercise__dose">${esc(item.dose)}</span>
      </button>
    </li>`;
}

function sessionHTML(session, log, ctx, future) {
  const done = Boolean(log?.session);
  return `
    <section class="card">
      <div class="session__head">
        <span class="session__icon">${icon(session.icon, 26)}</span>
        <div>
          <h2>${esc(session.title)}</h2>
          <p class="card__sub">${
            session.rest
              ? esc(session.note)
              : `${session.minutes} minuti, circa ${fmt(session.kcal)} kcal. ${esc(ctx.why)}`
          }</p>
        </div>
      </div>
      ${
        session.rest
          ? ''
          : `<ul class="exercises">${session.items
              .map((i) => itemHTML(i, done || Boolean(log?.items?.[i.id]), future))
              .join('')}</ul>
             <p class="stat__hint formnote">${esc(session.note)}</p>
             <button class="btn${done ? ' btn--ghost' : ''}" type="button" id="session-btn" ${future ? 'disabled' : ''}>${
               done ? 'Fatto. Tocca per annullare' : 'Segna l’allenamento come fatto'
             }</button>`
      }
    </section>`;
}

function goalsHTML(goals, future) {
  const done = goals.filter((g) => g.done).length;
  const steps = goals.find((g) => g.id === 'steps');
  const mobility = goals.find((g) => g.id === 'mobility');
  const session = goals.find((g) => g.id === 'session');
  const mark = (g) => `<span class="tick${g.done ? ' is-done' : ''}">${icon('check', 18)}</span>`;
  return `
    <section class="card">
      <div class="card__head"><h2>Obiettivi del giorno</h2><span class="card__count">${done} di ${goals.length}</span></div>
      <ul class="daygoals">
        ${
          session
            ? `<li>${mark(session)}<div><b>Allenamento</b><span>${session.done ? 'Fatto' : esc(session.label)}</span></div></li>`
            : ''
        }
        <li>
          ${mark(steps)}
          <div>
            <b>Passi</b>
            <span>${steps.done ? 'Obiettivo raggiunto' : `Obiettivo ${fmt(steps.target)}`}</span>
            <span class="mile__bar"><i style="width:${clamp((steps.value / steps.target) * 100, 0, 100)}%"></i></span>
          </div>
          <label class="field field--steps"><span class="sr-only">Passi fatti</span>
            <input id="steps" type="number" inputmode="numeric" min="0" max="100000" step="100" placeholder="0" value="${steps.value || ''}" ${future ? 'disabled' : ''} /></label>
        </li>
        <li>
          <button class="daygoals__btn" type="button" id="mobility-btn" aria-pressed="${mobility.done}" ${future ? 'disabled' : ''}>
            ${mark(mobility)}
            <span><b>Mobilità, ${MOBILITY.minutes} minuti</b><span>${esc(MOBILITY.text)}</span></span>
          </button>
        </li>
      </ul>
      <p class="stat__hint">I passi li trovi sul telefono o sull’orologio: da un sito non si possono leggere.</p>
    </section>`;
}

function weekHTML(week, selected) {
  const minutes = weeklyMinutes(week);
  return `
    <section class="card">
      <div class="card__head"><div>
        <h2>Settimana</h2>
        <p class="card__sub">${week.done} di ${plural(week.need, 'allenamento', 'allenamenti')}, ${fmt(minutes)} minuti in programma</p>
      </div></div>
      <ol class="trainweek">
        ${week.days
          .map((d, i) => {
            return `<li class="trainday${d.done ? ' is-done' : ''}${d.session.rest ? ' is-rest' : ''}${d.date === selected ? ' is-now' : ''}">
              <span class="trainday__d">${WEEKDAYS[i].short}</span>
              <span class="trainday__i">${icon(d.done ? 'check' : d.session.icon, 20)}</span>
              <span class="trainday__n">${esc(d.session.short)}${d.done ? '<span class="sr-only">, fatto</span>' : ''}</span>
            </li>`;
          })
          .join('')}
      </ol>
    </section>`;
}

function tipsHTML(tips) {
  return `
    <section class="card">
      <div class="card__head"><h2>Consigli per te</h2></div>
      <ul class="tips">
        ${tips
          .map(
            (t) => `<li>${icon(t.icon, 22)}<div><b>${esc(t.title)}</b><p>${esc(t.text)}${
              t.link ? ` <a href="${t.link[0]}">${esc(t.link[1])}</a>` : ''
            }</p></div></li>`
          )
          .join('')}
      </ul>
    </section>`;
}

const segHTML = (name, label, options, value) => `
  <div class="setting"><span id="set-${name}">${label}</span>
    <div class="seg" role="group" aria-labelledby="set-${name}">${options
      .map((o) => `<button class="seg__btn" type="button" data-set="${name}" data-value="${o.id}" aria-pressed="${o.id === value}">${esc(o.label)}</button>`)
      .join('')}</div></div>`;

function settingsHTML(settings, ctx) {
  return `
    <section class="card">
      <div class="card__head"><div>
        <h2>Il tuo programma</h2>
        <p class="card__sub">Obiettivo: ${esc(ctx.label.toLowerCase())}. Si cambia da <a href="#/obiettivi">Obiettivi</a> o dal <a href="#/profilo">Profilo</a>.</p>
      </div></div>
      ${segHTML('level', 'Livello', LEVELS, settings.level)}
      ${segHTML('place', 'Dove', PLACES, settings.place)}
      <div class="setting"><span id="set-days">Giorni di allenamento</span>
        <div class="chips chips--week" role="group" aria-labelledby="set-days">${WEEKDAYS.map(
          (d) => `<button class="chip" type="button" data-day="${d.id}" aria-label="${d.label}" aria-pressed="${settings.days.includes(d.id)}">${d.short}</button>`
        ).join('')}</div></div>
      <p class="stat__hint">Sono indicazioni generali, non una prescrizione. Fermati se senti dolore, capogiri o fiato corto insolito, e in caso di patologie o gravidanza chiedi prima al medico.</p>
    </section>`;
}

export async function renderTraining(view, alive = () => true) {
  const date = state.selectedDate;
  const today = toISODate();
  const [logs, measures, entries] = await Promise.all([listWorkouts(), listMeasures(30), listEntries(date)]);
  if (!alive()) return;

  const weight = measures.find((m) => num(m.weight) > 0)?.weight;
  const ctx = trainingContext({ profile: state.profile, goals: state.goals, weight });
  const settings = trainingSettings(state.training, ctx);
  const session = sessionFor(date, ctx, settings);
  const log = logs.find((l) => l.date === date) || null;
  const target = stepsTarget(ctx, settings);
  const goals = dailyGoals(session, log, target);
  const week = trainingWeek({ iso: date, today, ctx, settings, logs });
  const tips = trainingTips({
    ctx, settings, session, week, targets: state.targets, totals: sumMacros(entries), logged: entries.length > 0
  });
  const future = date > today;

  view.innerHTML = `<div id="train-root" class="training">
    <div class="stack">
      ${sessionHTML(session, log, ctx, future)}
      ${goalsHTML(goals, future)}
    </div>
    <div class="stack">
      ${weekHTML(week, date)}
      ${tipsHTML(tips)}
      ${settingsHTML(settings, ctx)}
    </div>
  </div>`;

  /** Salva, ridisegna e lascia il fuoco dov'era. */
  const update = async (patch, focus) => {
    const before = goals.every((g) => g.done);
    try {
      await saveWorkout(date, patch);
    } catch (err) {
      return toast(`Salvataggio fallito: ${err.message}`, 'error');
    }
    await render();
    if (focus) view.querySelector(focus)?.focus({ preventScroll: true });
    const now = dailyGoals(session, { ...log, ...patch }, target).every((g) => g.done);
    if (now && !before) toast('Obiettivi del giorno completati', 'ok');
    // Una faccina per ciò che si è appena fatto, non per le correzioni.
    if (now && !before) react('giornata');
    else if (patch.session && !log?.session) react('allenamento');
    else if (patch.mobility) react('mobilita');
    else if (patch.steps > num(log?.steps)) react('passi');
    if (patch.session) celebrateNew();
  };

  const all = (value) => Object.fromEntries(session.items.map((i) => [i.id, value]));
  const sessionPatch = (done) => ({ session: done, items: all(done), type: session.type, title: session.title, minutes: session.minutes });

  view.querySelector('#train-root').addEventListener('click', (e) => {
    const tick = e.target.closest('[data-tick]');
    if (tick) {
      const id = tick.dataset.tick;
      const items = { ...all(Boolean(log?.session)), ...log?.items, [id]: tick.getAttribute('aria-pressed') !== 'true' };
      const done = session.items.every((i) => items[i.id]);
      return update({ ...sessionPatch(done), items }, `[data-tick="${id}"]`);
    }
    if (e.target.closest('#session-btn')) return update(sessionPatch(!log?.session), '#session-btn');
    if (e.target.closest('#mobility-btn')) return update({ mobility: !log?.mobility }, '#mobility-btn');

    const set = e.target.closest('[data-set]');
    const day = e.target.closest('[data-day]');
    if (!set && !day) return;
    const next = { ...settings };
    let focus;
    if (set) {
      next[set.dataset.set] = set.dataset.set === 'level' ? Number(set.dataset.value) : set.dataset.value;
      focus = `[data-set="${set.dataset.set}"][data-value="${set.dataset.value}"]`;
    } else {
      const id = Number(day.dataset.day);
      next.days = settings.days.includes(id) ? settings.days.filter((d) => d !== id) : [...settings.days, id].sort();
      if (!next.days.length) return toast('Lascia almeno un giorno: anche uno solo conta');
      focus = `[data-day="${id}"]`;
    }
    saveTraining(next)
      .then(render)
      .then(() => view.querySelector(focus)?.focus({ preventScroll: true }));
  });

  view.querySelector('#steps').addEventListener('change', (e) => {
    update({ steps: clamp(round(num(e.target.value)), 0, 100000) });
  });
}

/** Riga del riepilogo: cosa prevede oggi il programma. */
export function trainingSummary({ date, logs, weight }) {
  const ctx = trainingContext({ profile: state.profile, goals: state.goals, weight });
  const settings = trainingSettings(state.training, ctx);
  const session = sessionFor(date, ctx, settings);
  const goals = dailyGoals(session, logs.find((l) => l.date === date), stepsTarget(ctx, settings));
  const done = goals.filter((g) => g.done).length;
  const when = date === toISODate() ? 'di oggi' : `di ${fromISODate(date).toLocaleDateString('it-IT', { weekday: 'long' })}`;
  return `
    <a class="card trainrow" href="#/allenamento">
      <span class="session__icon">${icon(session.icon, 24)}</span>
      <span class="trainrow__txt"><b>Allenamento ${when}</b>
        <span>${esc(session.title)}${session.minutes ? `, ${session.minutes} minuti` : ''}</span></span>
      <span class="trainrow__n">${done} di ${goals.length} obiettivi</span>
      ${icon('chevron-right', 20)}
    </a>`;
}
