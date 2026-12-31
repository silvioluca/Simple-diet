import { state, saveTargets, saveDiet, refreshState } from '../store.js';
import { GOALS, MEAL_SLOTS, WEEKDAYS } from '../config.js';
import { statHTML, openSheet, confirmSheet, scaleHTML, signed } from '../ui.js';
import { icon } from '../icons.js';
import { openFoodPicker } from '../foodpicker.js';
import { plannedText } from '../portions.js';
import { parsePlan, planSummary, templateCSV } from '../planimport.js';
import { DIETS, findDiet, targetsFromDiet } from '../diets.js';
import {
  MAX_WEEKS,
  appendWeeks,
  fullWeek,
  isEmptyDiet,
  mondayOf,
  removeWeek,
  replaceWeek,
  startingFrom,
  weekCount,
  weekIndexAt
} from '../weeks.js';
import {
  addDays,
  esc,
  fmt,
  fromISODate,
  num,
  round,
  tdee,
  suggestTargets,
  scaleMacros,
  sumMacros,
  isoWeekday,
  toast,
  toISODate
} from '../utils.js';
import { render } from '../router.js';
import { react } from '../reactions.js';

let openDay = isoWeekday(toISODate());
let openWeek = null; // indice della settimana aperta; all'inizio quella in corso

const weeksText = (n) => (n === 1 ? '1 settimana' : `${n} settimane`);
const dayMonth = (iso) => fromISODate(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Elenco di scelte a tutta larghezza. Si risolve con l'id scelto, o null se si annulla. */
function choiceSheet({ title, text, choices }) {
  return new Promise((resolve) => {
    let picked = null;
    openSheet({
      size: 'sm',
      html: `
        <h2>${esc(title)}</h2>
        <p>${esc(text)}</p>
        <div class="choices">
          ${choices
            .map(
              (c, i) =>
                `<button class="btn ${i ? 'btn--ghost' : ''}" type="button" data-choice="${c.id}">${esc(c.label)}</button>`
            )
            .join('')}
          <button class="btn btn--ghost" type="button" data-close>Annulla</button>
        </div>`,
      onMount: (panel, close) => {
        panel.querySelector('.choices').addEventListener('click', (e) => {
          const btn = e.target.closest('[data-choice]');
          if (!btn) return;
          picked = btn.dataset.choice;
          close();
        });
      },
      onClose: () => resolve(picked)
    });
  });
}

/**
 * Dove mettere le settimane in arrivo: in coda, al posto di quella aperta o di tutte.
 * Ritorna { diet, open }, null se si annulla. Con la dieta ancora vuota non chiede nulla.
 */
async function placeWeeks(incoming, { title, text }) {
  const { diet } = state;
  const n = diet.weeks.length;
  const all = { diet: startingFrom(incoming.map(fullWeek), 0), open: 0 };
  if (isEmptyDiet(diet)) return all;

  const choices = [];
  if (n + incoming.length <= MAX_WEEKS) {
    choices.push({
      id: 'add',
      label:
        incoming.length === 1
          ? `Aggiungi come settimana ${n + 1}`
          : `Aggiungi come settimane da ${n + 1} a ${n + incoming.length}`
    });
  }
  if (incoming.length === 1) choices.push({ id: 'one', label: `Sostituisci la settimana ${openWeek + 1}` });
  if (n > 1 || incoming.length > 1) choices.push({ id: 'all', label: 'Sostituisci tutta la mia dieta' });

  const choice = await choiceSheet({ title, text, choices });
  if (choice === 'add') return { diet: appendWeeks(diet, incoming), open: n };
  if (choice === 'one') return { diet: replaceWeek(diet, openWeek, incoming[0]), open: openWeek };
  return choice === 'all' ? all : null;
}

/** Anteprima: una riga per giorno, una colonna di calorie per settimana. */
function previewTableHTML(weeks) {
  const sums = weeks.map(planSummary);
  return `
    <div class="tablewrap">
      <table><thead><tr><th>Giorno</th>${weeks
        .map((_, i) => `<th>${weeks.length === 1 ? 'Calorie' : `Sett. ${i + 1}`}</th>`)
        .join('')}</tr></thead>
        <tbody>${WEEKDAYS.map(
          (d, i) =>
            `<tr><td>${esc(d.label)}</td>${sums
              .map((rows) => `<td>${rows[i].kcal ? `${fmt(rows[i].kcal)} kcal` : '—'}</td>`)
              .join('')}</tr>`
        ).join('')}</tbody></table>
    </div>`;
}

/**
 * Import da modello CSV, uno o più file, o testo incollato.
 * `apply(weeks, count)` riceve le settimane riconosciute e il numero di alimenti.
 */
function importSheet(apply) {
  let parsed = null;

  openSheet({
    size: 'lg',
    html: `<div class="picker">
      <header class="picker__head">
        <div><h2>Importa la mia dieta</h2>
          <p class="picker__sub">Una o più settimane, da file o incollando il testo</p></div>
        <button class="iconbtn" data-close type="button" aria-label="Chiudi">${icon('x')}</button>
      </header>

      <div data-mode="import">
        <div class="chips">
          <button class="chip" type="button" id="imp-template">${icon('download', 18)}Scarica modello CSV</button>
          <label class="chip" for="imp-file">${icon('folder-open', 18)}Carica file CSV o JSON</label>
          <input id="imp-file" type="file" multiple accept=".csv,.txt,.json,text/csv,application/json" hidden />
        </div>

        <label class="field">
          <span>Oppure incolla qui la dieta</span>
          <textarea id="imp-text" rows="9" placeholder="Settimana 1
lunedi,pranzo,Pasta di semola (a secco),90
lunedi,cena,Merluzzo cotto,160
Settimana 2
lunedi,pranzo,Farro perlato (a secco),80"></textarea>
        </label>

        <p class="stat__hint">
          Una riga per alimento: <code>giorno, pasto, alimento, grammi</code>. Per più settimane
          scrivi <code>Settimana 2</code> su una riga prima dei suoi pasti, oppure carica insieme
          un file per settimana. I valori nutrizionali sono facoltativi: se li ometti vengono
          cercati fra gli alimenti in archivio. Da un sito web: seleziona la tabella, copiala e
          incollala qui (il browser non può scaricare direttamente le pagine di altri siti).
        </p>

        <div id="imp-preview"></div>
      </div>

      <footer class="picker__foot">
        <button class="btn btn--ghost btn--sm" type="button" id="imp-check">Analizza</button>
        <button class="btn btn--sm" type="button" id="imp-apply" disabled>Carica</button>
      </footer>
    </div>`,

    onMount: (panel, close) => {
      const textarea = panel.querySelector('#imp-text');
      const preview = panel.querySelector('#imp-preview');
      const applyBtn = panel.querySelector('#imp-apply');

      panel.querySelector('#imp-template').addEventListener('click', () => {
        downloadBlob(new Blob([templateCSV()], { type: 'text/csv;charset=utf-8' }),
          'simple-diet-modello-dieta.csv');
        toast('Modello scaricato', 'ok');
      });

      const show = (result) => {
        const extra = result.weeks.length - MAX_WEEKS;
        parsed = { ...result, weeks: result.weeks.slice(0, MAX_WEEKS) };
        const { weeks } = parsed;
        const avvisi = [
          ...(extra > 0 ? [`Si possono caricare al massimo ${MAX_WEEKS} settimane: le altre ${extra} non sono incluse.`] : []),
          ...parsed.avvisi
        ];
        applyBtn.disabled = !weeks.length;
        applyBtn.textContent = weeks.length ? `Carica ${weeksText(weeks.length)}` : 'Carica';
        preview.innerHTML = `
          <p class="picker__label">Anteprima: ${weeksText(weeks.length)}, righe riconosciute ${fmt(parsed.aggiunti)} di ${fmt(parsed.righe)}</p>
          ${weeks.length ? previewTableHTML(weeks) : ''}
          ${
            avvisi.length
              ? `<p class="picker__label">Avvisi (${avvisi.length})</p>
                 <ul class="warnlist">${avvisi.slice(0, 12).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`
              : ''
          }`;
      };

      const analyse = () => {
        const raw = textarea.value.trim();
        if (raw) return show(parsePlan(raw));
        parsed = null;
        preview.innerHTML = '<p class="empty">Incolla la dieta o carica un file.</p>';
        applyBtn.disabled = true;
      };

      panel.querySelector('#imp-file').addEventListener('change', async (e) => {
        // "settimana-2" prima di "settimana-10", in qualunque ordine siano stati scelti.
        const files = [...(e.target.files || [])].sort((a, b) =>
          a.name.localeCompare(b.name, 'it', { numeric: true })
        );
        if (!files.length) return;
        const texts = await Promise.all(files.map((f) => f.text()));
        e.target.value = ''; // si può ricaricare lo stesso file dopo averlo corretto
        if (texts.length === 1) {
          textarea.value = texts[0];
          return analyse();
        }
        textarea.value = '';
        const results = texts.map(parsePlan);
        show({
          weeks: results.flatMap((r) => r.weeks),
          righe: results.reduce((a, r) => a + r.righe, 0),
          aggiunti: results.reduce((a, r) => a + r.aggiunti, 0),
          avvisi: results.flatMap((r, i) => r.avvisi.map((w) => `${files[i].name}: ${w}`))
        });
      });

      panel.querySelector('#imp-check').addEventListener('click', analyse);
      textarea.addEventListener('paste', () => setTimeout(analyse, 0));

      applyBtn.addEventListener('click', () => {
        if (!parsed?.weeks.length) return;
        close();
        apply(parsed.weeks, parsed.weeks.reduce((a, w) => a + weekCount(w), 0));
      });
    }
  });
}

function dietCardHTML(diet) {
  const foto = diet.photo?.url
    ? `<img class="cover__img" src="${esc(diet.photo.url)}" alt="" loading="lazy" decoding="async" />`
    : '';
  return `
    <button class="dietcard" type="button" data-diet="${esc(diet.id)}">
      <span class="cover cover--diet" aria-hidden="true">
        ${icon(diet.icon, 40)}${foto}
      </span>
      <span class="dietcard__body">
        <span class="dietcard__name">${esc(diet.name)}</span>
        <span class="dietcard__claim">${esc(diet.claim)}</span>
        <span class="dietcard__macro">
          <b>${fmt(diet.media.kcal)}</b> kcal al giorno<br />
          C ${diet.split.carbs}% · P ${diet.split.protein}% · G ${diet.split.fat}%
        </span>
      </span>
    </button>`;
}

/**
 * Un giorno della dieta con lo stesso aspetto di "La mia dieta":
 * un pannello per pasto con dentro i suoi alimenti. Sola lettura, quindi
 * senza i pulsanti di aggiunta e rimozione.
 */
function dietGiornoHTML(diet, dayId) {
  const g = diet.perGiorno.find((x) => x.day.id === dayId);
  if (!g || !g.items.length) return '<p class="empty">Nessun pasto previsto per questo giorno.</p>';

  const tot = sumMacros(g.items, (i) => scaleMacros(i.per100, i.grams));
  const slots = MEAL_SLOTS.map((slot) => {
    const own = g.items.filter((i) => i.slot === slot.id);
    // Un pasto che la dieta non prevede non compare affatto.
    if (!own.length) return '';
    const kcal = own.reduce((a, i) => a + scaleMacros(i.per100, i.grams).kcal, 0);
    return `
      <section class="slot">
        <div class="slot__head slot__head--statico">
          <span class="slot__icon">${icon(slot.icon, 22)}</span>
          <span class="slot__name">${esc(slot.label)}</span>
          <span class="slot__sum">${fmt(kcal)} kcal</span>
        </div>
        <ul class="slot__items">
          ${own
            .map((i) => {
              const m = scaleMacros(i.per100, i.grams);
              return `<li class="food"><div class="food__row food__row--static">
                <span class="food__name">${esc(i.name)}</span>
                <span class="food__qty">${esc(plannedText(i))}</span>
                <span class="food__kcal">${fmt(m.kcal)}<small> kcal</small></span>
              </div></li>`;
            })
            .join('')}
        </ul>
      </section>`;
  }).join('');

  return `
    <div class="planbar">
      <div>
        <span class="planbar__k">${fmt(tot.kcal)} kcal</span>
        <span class="planbar__d">${g.items.length} alimenti</span>
      </div>
      <span class="planbar__m">P ${fmt(tot.protein)} · C ${fmt(tot.carbs)} · G ${fmt(tot.fat)} g</span>
    </div>
    <div class="slots">${slots}</div>`;
}

/** Scheda dieta: descrizione, settimana giorno per giorno, applicazione. */
function dietSheet(diet, apply) {
  let giornoAperto = isoWeekday(toISODate());
  openSheet({
    size: 'lg',
    html: `<div class="picker">
      <header class="picker__head picker__head--cover">
        <span class="cover cover--sm" aria-hidden="true">
          ${icon(diet.icon, 24)}
          ${diet.photo?.url ? `<img class="cover__img" src="${esc(diet.photo.url)}" alt="" />` : ''}
        </span>
        <div><h2>Dieta ${esc(diet.name)}</h2>
          <p class="picker__sub">${fmt(diet.media.kcal)} kcal al giorno · ${diet.conteggio} alimenti</p></div>
        <button class="iconbtn" data-close type="button" aria-label="Chiudi">${icon('x')}</button>
      </header>

      <div data-mode="dieta">
        <p class="idea__steps">${esc(diet.description)}</p>

        <p class="dietnota">
          <b>Come si usa.</b> Applicandola, quando registri un pasto la finestra
          “Aggiungi alimento” mostrerà in cima <b>Cosa prevede la dieta</b>: gli
          alimenti previsti per quel pasto, con le grammature già pronte. Basta
          premerli, senza cercarli.
        </p>

        <div class="chips">
          ${diet.highlights.map((h) => `<span class="chip chip--static">${esc(h)}</span>`).join('')}
        </div>

        <p class="picker__label">Media giornaliera</p>
        <div class="preview">
          <span class="preview__k">${fmt(diet.media.kcal)}<small> kcal</small></span>
          <span class="preview__m">P ${fmt(diet.media.protein)} · C ${fmt(diet.media.carbs)} · G ${fmt(diet.media.fat)} g</span>
        </div>

        <p class="picker__label">La settimana</p>
        <div class="chips chips--days" id="dieta-giorni">
          ${WEEKDAYS.map(
            (d) =>
              `<button class="chip" type="button" data-giorno="${d.id}"
                       aria-pressed="${d.id === giornoAperto}">${d.short}</button>`
          ).join('')}
        </div>
        <div id="dieta-dettaglio">${dietGiornoHTML(diet, giornoAperto)}</div>

        ${diet.photo?.credit ? `<p class="idea__credit">Foto: ${esc(diet.photo.credit)}</p>` : ''}
      </div>

      <footer class="picker__foot">
        <label class="switch">
          <input type="checkbox" id="d-targets" checked />
          <span>Imposta anche gli obiettivi</span>
        </label>
        <button class="btn btn--sm" id="d-apply" type="button">Applica alla mia dieta</button>
      </footer>
    </div>`,

    onMount: (panel, close) => {
      const dettaglio = panel.querySelector('#dieta-dettaglio');
      panel.querySelector('#dieta-giorni').addEventListener('click', (e) => {
        const b = e.target.closest('[data-giorno]');
        if (!b) return;
        giornoAperto = Number(b.dataset.giorno);
        panel
          .querySelectorAll('[data-giorno]')
          .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        dettaglio.innerHTML = dietGiornoHTML(diet, giornoAperto);
      });

      panel.querySelector('#d-apply').addEventListener('click', async () => {
        const anche = panel.querySelector('#d-targets').checked;
        close();
        await apply(diet, anche);
      });
    }
  });
}

function planItemHTML(item, index) {
  const m = scaleMacros(item.per100, item.grams);
  return `
    <li class="food">
      <div class="food__row food__row--x">
        <span class="food__name">${esc(item.name)}</span>
        <span class="food__qty">${esc(plannedText(item))}</span>
        <span class="food__kcal">${fmt(m.kcal)}<small> kcal</small></span>
        <button class="food__x" type="button" data-remove="${index}" aria-label="Rimuovi ${esc(item.name)}">${icon('x', 18)}</button>
      </div>
    </li>`;
}

/** Schede delle settimane e, se sono più di una, quando tocca a quella aperta. */
function weeksHTML(diet) {
  const n = diet.weeks.length;
  const now = weekIndexAt(diet);
  const wait = (openWeek - now + n) % n;
  const monday = addDays(mondayOf(toISODate()), wait * 7);
  const next = n > 1 ? ((openWeek + 1) % n) + 1 : 0;
  return `
    <div class="chips weeks" role="group" aria-label="Settimane">
      ${diet.weeks
        .map(
          (_, i) =>
            `<button class="chip" type="button" data-week="${i}" aria-pressed="${i === openWeek}">Settimana ${i + 1}${
              n > 1 && i === now ? '<small>in corso</small>' : ''
            }</button>`
        )
        .join('')}
      ${n < MAX_WEEKS ? `<button class="chip chip--add" type="button" data-week-add>${icon('plus', 18)}Aggiungi settimana</button>` : ''}
    </div>
    ${
      n > 1
        ? `<div class="weeks__bar">
            <p>${
              wait
                ? `Comincia lunedì ${dayMonth(monday)}.`
                : `In corso fino a domenica ${dayMonth(addDays(monday, 6))}, poi tocca alla settimana ${next}.`
            }</p>
            <div>
              ${wait ? `<button class="btn btn--ghost btn--sm" type="button" data-week-now>Usala adesso</button>` : ''}
              <button class="btn btn--ghost btn--sm btn--dangertxt" type="button" data-week-drop>${icon('trash-2', 18)}Elimina</button>
            </div>
          </div>`
        : ''
    }`;
}

function planHTML(diet, targets) {
  const items = diet.weeks[openWeek][String(openDay)] || [];
  const totals = sumMacros(items, (i) => scaleMacros(i.per100, i.grams));
  const diff = round(totals.kcal - num(targets.kcal));

  const slots = MEAL_SLOTS.map((slot) => {
    const own = items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.slot === slot.id);
    const sum = sumMacros(own.map((o) => o.item), (i) => scaleMacros(i.per100, i.grams));
    return `
      <section class="slot">
        <div class="slot__head slot__head--piano">
          <span class="slot__icon">${icon(slot.icon, 22)}</span>
          <span class="slot__name">${slot.label}</span>
          <span class="slot__sum">${own.length ? `${fmt(sum.kcal)} kcal` : ''}</span>
          <button class="addbtn addbtn--sm" type="button" data-plan-add="${slot.id}"
                  aria-label="Aggiungi a ${esc(slot.label)}">${icon('plus')}</button>
        </div>
        ${own.length ? `<ul class="slot__items">${own.map(({ item, index }) => planItemHTML(item, index)).join('')}</ul>` : ''}
      </section>`;
  }).join('');

  return `
    ${weeksHTML(diet)}
    <div class="chips chips--days" id="day-tabs">
      ${WEEKDAYS.map(
        (d) =>
          `<button class="chip" type="button" data-day="${d.id}" aria-pressed="${d.id === openDay}">${d.short}</button>`
      ).join('')}
    </div>

    <div class="planbar">
      <div>
        <span class="planbar__k">${fmt(totals.kcal)} kcal</span>
        <span class="planbar__d">${
          diff === 0 ? 'come l’obiettivo' : `${signed(diff)} rispetto all’obiettivo`
        }</span>
      </div>
      <span class="planbar__m">P ${fmt(totals.protein)} · C ${fmt(totals.carbs)} · G ${fmt(totals.fat)} g</span>
      ${scaleHTML({ value: totals.kcal, target: targets.kcal, unit: 'chilocalorie', label: 'Calorie del giorno' })}
    </div>

    <div class="slots">${slots}</div>
    ${
      items.length
        ? `<button class="btn btn--ghost btn--sm" type="button" data-copy-day>${icon('copy', 18)}Copia questo giorno su altri</button>`
        : ''
    }`;
}

export async function renderDiet(view) {
  const { profile, targets } = state;
  if (openWeek === null || openWeek >= state.diet.weeks.length) openWeek = weekIndexAt(state.diet);
  const suggested = suggestTargets(profile);

  view.innerHTML = `
    <div class="stats">
      ${statHTML({ label: 'Fabbisogno (TDEE)', value: fmt(tdee(profile)), unit: 'kcal', hint: 'Dal profilo' })}
      ${statHTML({
        label: 'Consigliato',
        value: fmt(suggested.kcal),
        unit: 'kcal',
        hint: GOALS.find((g) => g.id === profile.goal)?.label || ''
      })}
      ${statHTML({ label: 'Obiettivo attivo', value: fmt(targets.kcal), unit: 'kcal', hint: targets.auto ? 'Automatico' : 'Manuale' })}
      ${statHTML({
        label: 'Macro al giorno',
        value: `<span class="stat__multi">${fmt(targets.protein)} · ${fmt(targets.carbs)} · ${fmt(targets.fat)}</span>`,
        unit: 'g',
        hint: 'Proteine, carboidrati, grassi'
      })}
    </div>

    <div class="sectionbar">
      <h2 class="sectiontitle">La mia dieta</h2>
      <div class="sectionbar__acts">
        <button class="btn btn--ghost btn--sm" type="button" id="plan-import">${icon('upload', 18)}Importa</button>
        <button class="btn btn--ghost btn--sm" type="button" id="plan-export">${icon('download', 18)}Esporta</button>
      </div>
    </div>
    <section class="card">
      <div id="plan">${planHTML(state.diet, targets)}</div>
    </section>

    <h2 class="sectiontitle">Diete mensili</h2>
    <p class="sectionlead">Settimane tipo già pronte. Applicandone una la aggiungi alla tua dieta
      o la metti al posto di una settimana.</p>
    <div class="dietgrid">${DIETS.map(dietCardHTML).join('')}</div>`;

  // ---- la mia dieta ----
  const planBox = view.querySelector('#plan');
  const repaintPlan = () => {
    planBox.innerHTML = planHTML(state.diet, state.targets);
  };

  const persist = async (diet, open = openWeek) => {
    openWeek = open;
    try {
      await saveDiet(diet);
    } catch (err) {
      toast(`Salvataggio della dieta fallito: ${err.message}`, 'error');
    }
    repaintPlan();
  };
  const week = () => state.diet.weeks[openWeek];
  const persistWeek = (next) => persist(replaceWeek(state.diet, openWeek, next));

  /** Settimana nuova: copia di quella aperta, vuota o da file. */
  const addWeek = async () => {
    const n = state.diet.weeks.length;
    const choice = await choiceSheet({
      title: `Aggiungi la settimana ${n + 1}`,
      text: 'Le settimane si alternano, poi si ricomincia dalla prima. Puoi anche aggiungere una dieta mensile, scegliendola più in basso.',
      choices: [
        ...(weekCount(week()) ? [{ id: 'copy', label: `Copia la settimana ${openWeek + 1}` }] : []),
        { id: 'empty', label: 'Parti da una settimana vuota' },
        { id: 'file', label: 'Carica da file o testo' }
      ]
    });
    if (!choice) return;
    if (choice === 'file') return importSheet(importWeeks);
    await persist(appendWeeks(state.diet, [choice === 'copy' ? structuredClone(week()) : {}]), n);
    toast(`Settimana ${n + 1} aggiunta`, 'ok');
    react('piano');
  };

  const dropWeek = async () => {
    const items = weekCount(week());
    const index = openWeek;
    const ok =
      !items ||
      (await confirmSheet({
        title: `Eliminare la settimana ${index + 1}?`,
        text: `Contiene ${items} alimenti. Le altre settimane e i pasti già nel diario restano.`
      }));
    if (!ok) return;
    const next = removeWeek(state.diet, index);
    await persist(next, Math.min(index, next.weeks.length - 1));
    toast('Settimana eliminata', 'ok');
  };

  async function importWeeks(weeks, count) {
    const placed = await placeWeeks(weeks, {
      title: `Dove metto ${weeks.length === 1 ? 'la settimana' : `le ${weeks.length} settimane`}?`,
      text: `${count} alimenti pronti. I pasti già nel diario non cambiano.`
    });
    if (!placed) return;
    await persist(placed.diet, placed.open);
    toast(`${weeks.length === 1 ? 'Settimana caricata' : `${weeks.length} settimane caricate`}: ${count} alimenti`, 'ok');
    react('piano');
  }

  planBox.addEventListener('click', (e) => {
    const dayBtn = e.target.closest('[data-day]');
    if (dayBtn) {
      openDay = Number(dayBtn.dataset.day);
      return repaintPlan();
    }

    const weekBtn = e.target.closest('[data-week]');
    if (weekBtn) {
      openWeek = Number(weekBtn.dataset.week);
      return repaintPlan();
    }
    if (e.target.closest('[data-week-add]')) return addWeek();
    if (e.target.closest('[data-week-drop]')) return dropWeek();
    if (e.target.closest('[data-week-now]')) {
      persist(startingFrom(state.diet.weeks, openWeek));
      return toast(`Ora è in corso la settimana ${openWeek + 1}`, 'ok');
    }

    const addBtn = e.target.closest('[data-plan-add]');
    if (addBtn) {
      const slot = addBtn.dataset.planAdd;
      const where = `${MEAL_SLOTS.find((s) => s.id === slot).label}, ${WEEKDAYS.find((d) => d.id === openDay).label.toLowerCase()}${
        state.diet.weeks.length > 1 ? `, settimana ${openWeek + 1}` : ''
      }`;
      return openFoodPicker(slot, {
        sub: where,
        action: 'Aggiungi alla dieta',
        onPick: (food, quantity) => addToPlan(food, quantity, slot)
      });
    }

    const removeBtn = e.target.closest('[data-remove]');
    if (removeBtn) {
      const index = Number(removeBtn.dataset.remove);
      const key = String(openDay);
      return persistWeek({ ...week(), [key]: week()[key].filter((_, i) => i !== index) });
    }

    if (e.target.closest('[data-copy-day]')) return copyDaySheet();
  });

  // ---- diete mensili ----
  view.querySelector('.dietgrid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-diet]');
    if (!card) return;
    const diet = findDiet(card.dataset.diet);
    if (!diet) return;

    dietSheet(diet, async (d, ancheTarget) => {
      const placed = await placeWeeks([d.plan], {
        title: `Applicare la dieta ${d.name}?`,
        text:
          `${d.conteggio} alimenti` +
          (ancheTarget ? ', e gli obiettivi giornalieri verranno ricalcolati' : '') +
          '. I pasti già registrati non vengono toccati.'
      });
      if (!placed) return;
      await persist(placed.diet, placed.open);
      if (ancheTarget) {
        // I target seguono la ripartizione della dieta, ma sulle calorie
        // dell'utente: il piano è un modello, il fabbisogno è personale.
        const kcal = num(state.targets.kcal) || d.media.kcal;
        await saveTargets(targetsFromDiet(d, kcal));
        await refreshState();
      }
      toast(`Dieta ${d.name} applicata`, 'ok');
      react('piano');
      render();
    });
  });

  view.querySelector('#plan-import').addEventListener('click', () => importSheet(importWeeks));
  view.querySelector('#plan-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ weeks: state.diet.weeks }, null, 2)], {
      type: 'application/json'
    });
    downloadBlob(blob, `simple-diet-dieta-${toISODate()}.json`);
    toast('Dieta esportata', 'ok');
  });

  function addToPlan(food, { grams, measure }, slot) {
    const key = String(openDay);
    const item = {
      slot,
      name: food.name,
      brand: food.brand || '',
      code: food.code || '',
      grams: round(grams, 1),
      measure,
      per100: food.per100
    };
    persistWeek({ ...week(), [key]: [...week()[key], item] });
    toast('Aggiunto alla dieta', 'ok');
    react('piano');
  }

  function copyDaySheet() {
    const source = WEEKDAYS.find((d) => d.id === openDay);
    openSheet({
      size: 'sm',
      html: `
        <h2>Copia ${esc(source.label)}</h2>
        <p>I giorni selezionati verranno sovrascritti.</p>
        <div class="chips" id="copy-targets">
          ${WEEKDAYS.filter((d) => d.id !== openDay)
            .map((d) => `<button class="chip" type="button" data-t="${d.id}" aria-pressed="false">${d.label}</button>`)
            .join('')}
        </div>
        <button class="btn" id="copy-go" type="button">Copia</button>
        <button class="btn btn--ghost" data-close type="button">Annulla</button>`,
      onMount: (panel, close) => {
        panel.querySelector('#copy-targets').addEventListener('click', (e) => {
          const b = e.target.closest('[data-t]');
          if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
        });
        panel.querySelector('#copy-go').addEventListener('click', async () => {
          const picked = Array.from(panel.querySelectorAll('[data-t][aria-pressed="true"]')).map(
            (b) => b.dataset.t
          );
          if (!picked.length) return toast('Seleziona almeno un giorno', 'error');
          const items = week()[String(openDay)];
          const next = { ...week() };
          picked.forEach((d) => {
            next[d] = items.map((i) => ({ ...i }));
          });
          close();
          await persistWeek(next);
          toast(`Copiato su ${picked.length} giorni`, 'ok');
          react('piano');
        });
      }
    });
  }
}
