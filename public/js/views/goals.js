import { state } from '../store.js';
import { icon } from '../icons.js';
import { trendChart } from '../charts.js';
import { syncMilestones, markSeen } from '../milestones.js';
import { weekProgress, weightPath } from '../progress.js';
import { pathPhrase } from '../encourage.js';
import { pathHTML, weekDotsHTML, openWeightGoal, setWeekly } from '../goalsui.js';
import { signed } from '../ui.js';
import { esc, fmt, fromISODate } from '../utils.js';

const dateLabel = (iso) =>
  fromISODate(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });

function weightHTML(path) {
  if (!path) {
    return `
      <section class="card starter">
        <div>
          <h2>Dove vuoi arrivare?</h2>
          <p>Scegli un peso obiettivo. L’app lo divide in tappe brevi e segna quelle che raggiungi,
             leggendo le pesate che inserisci in Misure.</p>
        </div>
        <button class="btn" type="button" data-weight>${icon('flag', 18)}Scegli il peso obiettivo</button>
      </section>`;
  }
  return `
    <section class="card">
      <div class="card__head">
        <div>
          <h2>Percorso del peso</h2>
          <p class="card__sub">${esc(pathPhrase(path))}</p>
        </div>
        <button class="btn btn--ghost btn--sm" type="button" data-weight>${icon('pencil', 18)}Modifica</button>
      </div>
      <dl class="facts">
        <div><dt>Dalla partenza</dt><dd>${signed(path.moved, 1)} <small>kg</small></dd></div>
        <div><dt>Strada fatta</dt><dd>${fmt(path.pct * 100)}<small>%</small></dd></div>
        <div><dt>Prossima tappa</dt><dd>${path.next ? `${fmt(path.next.value, 1)} <small>kg</small>` : 'Arrivo'}</dd></div>
      </dl>
      ${pathHTML(path)}
      ${
        path.points.length > 1
          ? `<div class="chartbox chartbox--lg"><canvas id="ch-path" role="img"
               aria-label="Curva del peso con le tappe del percorso. I valori sono nello Storico di Misure."></canvas></div>`
          : '<p class="empty">Alla seconda pesata qui comparirà la tua curva. Si inserisce da <a href="#/misure">Misure</a>.</p>'
      }
    </section>`;
}

function weekHTML(week) {
  return `
    <section class="card">
      <div class="card__head"><div>
        <h2>Questa settimana</h2>
        <p class="card__sub">Quanti giorni su sette vuoi riuscirci. Non serve che siano tutti.</p>
      </div></div>
      <ul class="habits">
        ${week
          .map(
            (g) => `
          <li class="habit${g.need ? '' : ' is-off'}">
            <div class="habit__txt"><b>${esc(g.label)}</b>${
              g.reached ? '<span class="habit__ok">Raggiunto</span>' : `<span>${esc(g.hint)}</span>`
            }</div>
            ${weekDotsHTML(g)}
            <div class="habit__set">
              <button class="stepbtn" type="button" data-goal="${g.id}" data-to="${g.need - 1}" ${g.need <= 0 ? 'disabled' : ''}
                      aria-label="${esc(g.label)}: un giorno in meno">${icon('minus', 18)}</button>
              <span class="habit__n">${g.need ? `<b>${g.need}</b> ${g.need === 1 ? 'giorno' : 'giorni'}` : 'In pausa'}</span>
              <button class="stepbtn" type="button" data-goal="${g.id}" data-to="${g.need + 1}" ${g.need >= 7 ? 'disabled' : ''}
                      aria-label="${esc(g.label)}: un giorno in più">${icon('plus', 18)}</button>
            </div>
          </li>`
          )
          .join('')}
      </ul>
    </section>`;
}

function milestoneHTML(m) {
  const share = m.need ? Math.min(1, m.have / m.need) : 0;
  return `
    <li class="mile${m.date ? ' is-done' : ''}">
      <span class="mile__mark">${icon(m.date ? 'check' : 'flag', 18)}</span>
      <div class="mile__txt">
        <b>${esc(m.title)}</b>
        ${m.date ? `<span>${esc(m.text)}</span>` : `<span class="mile__bar"><i style="width:${share * 100}%"></i></span>`}
      </div>
      <span class="mile__meta">${
        m.date ? esc(dateLabel(m.date)) : `${fmt(m.have, m.unit === 'kg' ? 1 : 0)} di ${fmt(m.need, m.unit === 'kg' ? 1 : 0)} ${esc(m.unit)}`
      }</span>
    </li>`;
}

export async function renderGoals(view, alive = () => true) {
  const { daily, measures, today, list } = await syncMilestones();
  if (!alive()) return;

  const path = weightPath(state.goals.weight, measures);
  const week = weekProgress({ daily, targets: state.targets, weekly: state.goals.weekly, iso: today, today });
  const done = list.filter((m) => m.date).sort((a, b) => (a.date < b.date ? 1 : -1));
  // Prima quello a cui manca meno; le tappe del peso oltre la prossima aspettano.
  const next = list
    .filter((m) => !m.date && !m.locked)
    .sort((a, b) => b.have / b.need - a.have / a.need);

  view.innerHTML = `<div id="goals-root" class="stack">
    ${weightHTML(path)}
    ${weekHTML(week)}
    <div class="grid2">
      <section class="card">
        <div class="card__head"><h2>Prossimi traguardi</h2></div>
        ${
          next.length
            ? `<ul class="miles">${next.slice(0, 6).map(milestoneHTML).join('')}</ul>`
            : '<p class="empty">Li hai raggiunti tutti. Un nuovo peso obiettivo aggiunge nuove tappe.</p>'
        }
      </section>
      <section class="card">
        <div class="card__head"><h2>Raggiunti</h2><span class="card__count">${done.length}</span></div>
        ${
          done.length
            ? `<ul class="miles">${done.slice(0, 5).map(milestoneHTML).join('')}</ul>${
                done.length > 5
                  ? `<details class="datatable"><summary>Mostra gli altri ${done.length - 5}</summary>
                       <ul class="miles">${done.slice(5).map(milestoneHTML).join('')}</ul></details>`
                  : ''
              }`
            : '<p class="empty">Il primo arriva registrando un pasto. Si comincia da lì.</p>'
        }
      </section>
    </div>
  </div>`;

  view.querySelector('#goals-root').addEventListener('click', (e) => {
    if (e.target.closest('[data-weight]')) return openWeightGoal();
    const b = e.target.closest('[data-goal]');
    if (b) setWeekly(b.dataset.goal, Number(b.dataset.to));
  });

  if (path?.points.length > 1) {
    trendChart('ch-path', path.points.map((p) => ({ x: p.date, y: p.weight })), {
      label: 'Peso', unit: 'kg', steps: path.steps
    });
  }

  // Chi è qui li sta vedendo: il riepilogo non deve annunciarli di nuovo.
  const unseen = done.filter((m) => !m.seen).map((m) => m.id);
  if (unseen.length) markSeen(unseen).catch(() => {});
}
