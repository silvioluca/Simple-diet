import {
  state,
  listEntries,
  addEntry,
  updateEntry,
  deleteEntry,
  listMeasures
} from '../store.js';
import { loadLocalIndex, recentOf } from '../foodsearch.js';
import { openFoodPicker, entryData, plannedEntry, rememberUse } from '../foodpicker.js';
import { mountAmount } from '../amount.js';
import { quantityText } from '../portions.js';
import { MEAL_SLOTS, slotForNow } from '../config.js';
import { openSheet, confirmSheet, macroBarsHTML, scaleHTML } from '../ui.js';
import { icon } from '../icons.js';
import { celebrateNew } from '../milestones.js';
import { mealTips } from '../nutrition.js';
import { trainingContext, trainingSettings, sessionFor } from '../training.js';
import {
  esc,
  fmt,
  num,
  sumMacros,
  toast,
  isoWeekday,
  toISODate,
  formatDateLong
} from '../utils.js';
import { render } from '../router.js';
import { react } from '../reactions.js';

/** Modifica di una voce già nel diario: si riapre nella misura con cui è stata scritta. */
async function entrySheet(entry) {
  await loadLocalIndex().catch(() => null);
  const { k, g } = entry.measure || {};
  const recent = recentOf(entry);
  const food = {
    name: entry.name,
    brand: entry.brand,
    code: entry.code,
    image: entry.image,
    per100: entry.per100,
    servingG: k === 'portion' ? g : recent?.servingG || null,
    liquid: ['ml', 'glass', 'mug', 'cup', 'shot'].includes(k) || Boolean(recent?.liquid),
    source: recent?.source || (entry.code ? 'off' : 'manual')
  };
  const pasto = MEAL_SLOTS.find((s) => s.id === entry.slot);

  openSheet({
    size: 'md',
    html: `
      <header class="porzione__head">
        <h2>${esc(entry.name)}</h2>
        ${pasto ? `<p class="porzione__slot">${icon(pasto.icon, 16)}${esc(pasto.label)}</p>` : ''}
      </header>
      <div id="amount"></div>
      <button class="btn" id="p-save" type="button">Salva modifiche</button>
      <div class="btnrow">
        <button class="btn btn--ghost btn--dangertxt" id="p-del" type="button">${icon('trash-2', 18)}Elimina</button>
        <button class="btn btn--ghost" data-close type="button">Annulla</button>
      </div>`,

    onMount: (panel, close) => {
      const amount = mountAmount(panel.querySelector('#amount'), {
        food,
        slot: entry.slot,
        grams: entry.grams,
        measure: entry.measure
      });

      panel.querySelector('#p-save').addEventListener('click', async () => {
        const quantity = amount.get();
        if (quantity.grams <= 0) return toast('Inserisci una quantità maggiore di zero', 'error');
        try {
          await updateEntry(entry.id, entryData(food, quantity));
          await rememberUse(food, quantity, entry.slot);
          close();
          toast('Pasto aggiornato', 'ok');
          await render();
          celebrateNew();
        } catch (err) {
          toast(`Salvataggio fallito: ${err.message}`, 'error');
        }
      });

      panel.querySelector('#p-del').addEventListener('click', async () => {
        close();
        const ok = await confirmSheet({
          title: 'Eliminare questo alimento?',
          text: `"${entry.name}" verrà rimosso dal diario del giorno.`
        });
        if (!ok) return;
        await deleteEntry(entry.id);
        toast('Eliminato', 'ok');
        render();
      });
    }
  });
}


function entryHTML(entry) {
  const t = entry.totals || {};
  return `
    <li class="food">
      <button class="food__row" type="button" data-entry="${esc(entry.id)}">
        <span class="food__name">${esc(entry.name)}</span>
        <span class="food__qty">${esc(quantityText(entry.grams, entry.measure))}</span>
        <span class="food__kcal">${fmt(t.kcal)}<small> kcal</small></span>
      </button>
    </li>`;
}

/** Copia nel diario i pasti pianificati per il giorno della settimana scelto. */
async function importPlan(date) {
  const items = state.plan?.[String(isoWeekday(date))] || [];
  if (!items.length) {
    return toast('Nessun pasto pianificato per questo giorno. Impostalo in Dieta.', 'error');
  }
  const ok = await confirmSheet({
    title: 'Importare il piano del giorno?',
    text: `${items.length} alimenti verranno aggiunti al diario di ${formatDateLong(date).toLowerCase()}.`,
    confirmLabel: 'Importa',
    danger: false
  });
  if (!ok) return;

  await Promise.all(
    items.map((item) => addEntry(plannedEntry(item, date)))
  );
  toast(`${items.length} alimenti importati dal piano`, 'ok');
  react('pasto');
  await render();
  celebrateNew();
}

let moreOpen = false; // "Altri consigli" resta com'era fra un ridisegno e l'altro

const tipHTML = (t) => `<li>${icon(t.icon, 22)}<div><b>${esc(t.title)}</b><p>${esc(t.text)}${
  t.link ? ` <a href="${t.link[0]}">${esc(t.link[1])}</a>` : ''
}</p></div></li>`;

/** I due consigli più utili in vista, gli altri a richiesta: il diario resta vicino. */
function tipsHTML(tips) {
  const more = tips.slice(2);
  return `
    <section class="card advice">
      <h2>Consigli del dietologo</h2>
      <ul class="tips">${tips.slice(0, 2).map(tipHTML).join('')}</ul>
      <details id="more-tips"${moreOpen ? ' open' : ''}>
        <summary>${icon('chevron-right', 18)}${more.length ? `${more.length === 1 ? 'Un altro consiglio' : `Altri ${more.length} consigli`}` : 'Come nascono'}</summary>
        ${more.length ? `<ul class="tips">${more.map(tipHTML).join('')}</ul>` : ''}
        <p class="stat__hint">L’app li ricava da diario, piano settimanale e obiettivi. Non sostituiscono la visita di un dietologo, soprattutto con patologie, allergie o in gravidanza.</p>
      </details>
    </section>`;
}

/** Consigli per il giorno scelto. */
function adviceFor(date, entries, measures) {
  const weight = measures.find((m) => num(m.weight) > 0)?.weight;
  const ctx = trainingContext({ profile: state.profile, goals: state.goals, weight });
  return mealTips({
    date,
    today: toISODate(),
    nowSlot: slotForNow(),
    entries,
    targets: state.targets,
    plan: state.plan,
    ctx,
    session: sessionFor(date, ctx, trainingSettings(state.training, ctx))
  });
}

export async function renderMeals(view, alive = () => true) {
  const date = state.selectedDate;
  const [entries, measures] = await Promise.all([
    listEntries(date),
    listMeasures(30).catch(() => []) // serve solo ai consigli: il diario non ne dipende
  ]);
  if (!alive()) return;
  const totals = sumMacros(entries);
  const target = num(state.targets.kcal, 2000);

  const slotsHTML = MEAL_SLOTS.map((slot) => {
    const items = entries.filter((e) => e.slot === slot.id);
    const sum = sumMacros(items);
    // Un pannello per pasto, con dentro i suoi alimenti: così si vede subito
    // dove finisce un pasto e comincia il successivo.
    // Tutta l'intestazione è il pulsante di aggiunta, non solo il "+".
    return `
      <section class="slot">
        <button class="slot__head" type="button" data-add="${slot.id}">
          <span class="slot__icon">${icon(slot.icon, 22)}</span>
          <span class="slot__name">${slot.label}</span>
          <span class="slot__sum">${items.length ? `${fmt(sum.kcal)} kcal` : 'Aggiungi'}</span>
          <span class="addbtn addbtn--sm">${icon('plus')}</span>
        </button>
        ${
          items.length
            ? `<ul class="slot__items">${items.map(entryHTML).join('')}</ul>`
            : ''
        }
      </section>`;
  }).join('');

  // Tutto dentro un contenitore ricreato a ogni render: il listener delegato
  // vive sul contenitore, non su #view (che invece sopravvive ai cambi di view).
  const left = Math.round(target - totals.kcal);
  view.innerHTML = `<div id="meals-root" class="diary">
    <aside class="diary__side">
      <section class="card">
        <h2>Totale del giorno</h2>
        <p class="bignum">${fmt(totals.kcal)}<span>di ${fmt(target)} kcal</span></p>
        ${scaleHTML({ value: totals.kcal, target, unit: 'chilocalorie', label: 'Calorie' })}
        <p class="stat__hint">${
          left >= 0 ? `Restano ${fmt(left)} kcal` : `${fmt(-left)} kcal oltre l’obiettivo`
        }</p>
        ${macroBarsHTML(totals, state.targets)}
        <button class="btn btn--ghost" type="button" data-import>
          ${icon('calendar-check', 18)}Importa il piano
        </button>
      </section>
    </aside>

    <div class="stack">
      ${tipsHTML(adviceFor(date, entries, measures))}
      <div class="slots">${slotsHTML}</div>
    </div>

    <button class="addbtn addbtn--fab" type="button" data-fab aria-label="Aggiungi alimento">${icon('plus', 28)}</button>
  </div>`;

  view.querySelector('#more-tips').addEventListener('toggle', (e) => (moreOpen = e.target.open));

  view.querySelector('#meals-root').addEventListener('click', (e) => {
    if (e.target.closest('[data-fab]')) return openFoodPicker(slotForNow());

    const addBtn = e.target.closest('[data-add]');
    if (addBtn) return openFoodPicker(addBtn.dataset.add);

    if (e.target.closest('[data-import]')) return importPlan(date);

    const row = e.target.closest('[data-entry]');
    if (row) {
      const entry = entries.find((x) => x.id === row.dataset.entry);
      if (entry) entrySheet(entry);
    }
  });
}
