// Pezzi condivisi fra Riepilogo e Obiettivi: percorso del peso e settimana.
import { state, saveGoals, listMeasures } from './store.js';
import { openSheet, confirmSheet, isTouch } from './ui.js';
import { icon } from './icons.js';
import { weightSteps, weightGoalError } from './progress.js';
import { esc, fmt, num, round, fromISODate, toISODate, toast } from './utils.js';
import { render } from './router.js';
import { react } from './reactions.js';

const pos = (at) => `${Math.round(at * 1000) / 10}%`;

/** Il percorso come righello: partenza, tappe, arrivo e dove si è adesso. */
export function pathHTML(path) {
  const reached = path.steps.filter((s) => s.date).length;
  return `
    <div class="path" role="img" aria-label="Da ${fmt(path.start, 1)} a ${fmt(path.target, 1)} chili. Ora ${fmt(
      path.current, 1)}. Tappe raggiunte: ${reached} su ${path.steps.length}.">
      <div class="path__rail">
        <span class="path__fill" style="width:${pos(path.pct)}"></span>
        <span class="path__stop is-done" style="left:0"><i>${fmt(path.start, 1)}</i></span>
        ${path.steps
          .map(
            (s, i) => `<span class="path__stop${s.date ? ' is-done' : ''}${s === path.next ? ' is-next' : ''}${
              i === path.steps.length - 1 ? ' is-end' : ''
            }" style="left:${pos(s.at)}">${
              i === path.steps.length - 1 ? icon('flag', 14) : s.date ? icon('check', 12) : ''
            }<i>${fmt(s.value, 1)}</i></span>`
          )
          .join('')}
        <span class="path__now" style="left:${pos(path.pct)}"><b>${fmt(path.current, 1)}</b></span>
      </div>
    </div>`;
}

const INITIALS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

/** Sette giorni di un obiettivo settimanale. */
export function weekDotsHTML(goal) {
  const label = goal.days
    .filter((d) => d.met)
    .map((d) => fromISODate(d.date).toLocaleDateString('it-IT', { weekday: 'long' }))
    .join(', ');
  return `<span class="days" role="img" aria-label="${label ? `Riuscito: ${label}` : 'Ancora nessun giorno questa settimana'}">${goal.days
    .map(
      (d, i) =>
        `<span class="days__d${d.met ? ' is-met' : d.logged ? ' is-logged' : ''}${d.future ? ' is-future' : ''}">${
          d.met ? icon('check', 14) : INITIALS[i]
        }</span>`
    )
    .join('')}</span>`;
}

/** `cheer`: si è scelto un obiettivo, non lo si è tolto. */
async function persist(goals, message, cheer = true) {
  const before = state.goals;
  state.goals = goals;
  try {
    await saveGoals(goals);
    toast(message, 'ok');
    if (cheer) react('obiettivo');
  } catch (err) {
    state.goals = before;
    toast(`Salvataggio fallito: ${err.message}`, 'error');
  }
  render();
}

export function setWeekly(id, days) {
  return persist(
    { ...state.goals, weekly: { ...state.goals.weekly, [id]: days } },
    days ? `Obiettivo: ${days} ${days === 1 ? 'giorno' : 'giorni'} a settimana` : 'Obiettivo messo in pausa',
    days > 0
  );
}

/** Scelta del peso obiettivo, con le tappe calcolate mentre si scrive. */
export async function openWeightGoal() {
  const today = toISODate();
  const last = (await listMeasures(400)).find((m) => num(m.weight) > 0);
  const old = state.goals.weight;
  const start = old?.start ?? last?.weight ?? state.profile.weightKg;
  const startDate = old?.startDate ?? last?.date ?? today;

  openSheet({
    size: 'md',
    html: `
      <h2>${old ? 'Modifica il percorso' : 'Scegli il tuo peso obiettivo'}</h2>
      <p>La strada viene divisa in tappe brevi, così c’è sempre un traguardo vicino.</p>
      <div class="formgrid">
        <label class="field"><span>Peso di partenza (kg)</span>
          <input id="g-start" type="number" inputmode="decimal" step="0.1" min="30" max="300" value="${num(start)}" /></label>
        <label class="field"><span>Data di partenza</span>
          <input id="g-date" type="date" max="${today}" value="${esc(startDate)}" /></label>
      </div>
      <label class="field"><span>Peso obiettivo (kg)</span>
        <input id="g-target" type="number" inputmode="decimal" step="0.1" min="30" max="300" value="${old ? num(old.target) : ''}" /></label>
      <div class="note" id="g-preview" role="status"></div>
      <button class="btn" id="g-save" type="button">Salva obiettivo</button>
      <div class="btnrow">
        ${old ? '<button class="btn btn--ghost btn--dangertxt" id="g-del" type="button">Togli obiettivo</button>' : ''}
        <button class="btn btn--ghost" data-close type="button">Annulla</button>
      </div>
      <p class="stat__hint formnote">Le stime dell’app non sostituiscono il parere del medico o del nutrizionista.</p>`,
    onMount: (panel, close) => {
      const $ = (id) => panel.querySelector(id);
      const read = () => ({
        start: round(num($('#g-start').value), 1),
        target: round(num($('#g-target').value), 1),
        heightCm: state.profile.heightCm
      });
      const paint = () => {
        const v = read();
        const box = $('#g-preview');
        const empty = !$('#g-target').value;
        const err = empty ? null : weightGoalError(v);
        box.classList.toggle('note--warn', Boolean(err));
        if (empty) box.textContent = 'Scrivi il peso che vorresti raggiungere: qui compariranno le tappe.';
        else if (err) box.textContent = err;
        else {
          const steps = weightSteps(v.start, v.target);
          box.innerHTML = `<b>${steps.length === 1 ? 'Una tappa' : `${steps.length} tappe`}</b>: ${steps
            .map((s) => fmt(s, 1))
            .join(', ')} kg`;
        }
        $('#g-save').disabled = empty || Boolean(err);
      };
      paint();
      panel.addEventListener('input', paint);
      if (!old && !isTouch()) $('#g-target').focus({ preventScroll: true });

      $('#g-save').addEventListener('click', () => {
        const { start: s, target } = read();
        const date = $('#g-date').value || today;
        // Stessa partenza: è lo stesso percorso, le tappe già vinte restano sue.
        const same = old && old.start === s && old.startDate === date;
        close();
        persist(
          {
            ...state.goals,
            weight: { id: same ? old.id : Date.now().toString(36), start: s, startDate: date > today ? today : date, target }
          },
          'Obiettivo salvato. Si parte'
        );
      });

      $('#g-del')?.addEventListener('click', async () => {
        close();
        const ok = await confirmSheet({
          title: 'Togliere il peso obiettivo?',
          text: 'Le misure e i traguardi già raggiunti restano dove sono.',
          confirmLabel: 'Togli'
        });
        if (ok) persist({ ...state.goals, weight: null }, 'Obiettivo tolto', false);
      });
    }
  });
}
