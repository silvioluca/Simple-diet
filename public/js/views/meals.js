import {
  state,
  listEntries,
  addEntry,
  updateEntry,
  deleteEntry,
  rememberFood,
  listMeasures
} from '../store.js';
import { getFoodByBarcode } from '../off.js';
import {
  loadLocalIndex,
  searchLocal,
  defaultSuggestions,
  searchPackaged,
  invalidateLocalIndex
} from '../foodsearch.js';
import { MEAL_SLOTS, slotForNow } from '../config.js';
import { openSheet, confirmSheet, macroBarsHTML, scaleHTML, stepperHTML } from '../ui.js';
import { icon } from '../icons.js';
import { celebrateNew } from '../milestones.js';
import { mealTips } from '../nutrition.js';
import { trainingContext, trainingSettings, sessionFor } from '../training.js';
import {
  esc,
  fmt,
  num,
  round,
  debounce,
  sumMacros,
  scaleMacros,
  toast,
  isoWeekday,
  toISODate,
  formatDateLong
} from '../utils.js';
import { render } from '../router.js';
import { react } from '../reactions.js';

// ---------------------------------------------------------------------------
// Scheda porzione: da un alimento (per 100 g) all'entry salvata
// ---------------------------------------------------------------------------

/** `onSaved` viene chiamato dopo il salvataggio: serve a tornare alla ricerca. */
function portionSheet({ food, slot, entryId = null, grams = null, onSaved = null }) {
  const start = num(grams, food.servingG || 100);
  const quick = [30, 50, 100, 150, 200, 250];
  if (food.servingG && !quick.includes(food.servingG)) quick.unshift(food.servingG);
  const pasto = MEAL_SLOTS.find((s) => s.id === slot);

  openSheet({
    size: 'md',
    html: `
      <header class="porzione__head">
        <div class="porzione__who">
          <h2>${esc(food.name)}</h2>
          <p>${esc([food.brand, food.quantity].filter(Boolean).join(' · ') || 'Valori per 100 g')}</p>
          ${pasto ? `<p class="porzione__slot">${icon(pasto.icon, 16)}${esc(pasto.label)}</p>` : ''}
        </div>
        <div class="porzione__valori" id="p-preview"></div>
      </header>

      ${stepperHTML({ id: 'p-grams', value: start, step: 10, min: 0, unit: 'g', label: 'Quantità in grammi' })}

      <div class="chips" id="p-quick">
        ${quick.map((g) => `<button class="chip" type="button" data-g="${g}">${g} g</button>`).join('')}
      </div>

      <button class="btn" id="p-save" type="button">${entryId ? 'Salva modifiche' : 'Aggiungi al diario'}</button>
      <div class="btnrow">
        ${entryId ? `<button class="btn btn--ghost btn--dangertxt" id="p-del" type="button">${icon('trash-2', 18)}Elimina</button>` : ''}
        <button class="btn btn--ghost" data-close type="button">Annulla</button>
      </div>`,

    onMount: (panel, close) => {
      const gramsInput = panel.querySelector('#p-grams');
      const preview = panel.querySelector('#p-preview');

      const paint = () => {
        const g = num(gramsInput.value);
        const m = scaleMacros(food.per100, g);
        // Due righe soltanto: calorie sopra, i tre macro tutti sulla seconda.
        preview.innerHTML = `
          <span class="porzione__kcal">${fmt(m.kcal)}<small>kcal</small></span>
          <span class="porzione__macro">
            <b>P</b> ${fmt(m.protein, 1)} · <b>C</b> ${fmt(m.carbs, 1)} · <b>G</b> ${fmt(m.fat, 1)}
          </span>`;
        panel
          .querySelectorAll('#p-quick .chip')
          .forEach((c) => c.setAttribute('aria-pressed', String(num(c.dataset.g) === g)));
      };
      paint();

      gramsInput.addEventListener('input', paint);
      panel.querySelector('#p-quick').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-g]');
        if (!btn) return;
        gramsInput.value = btn.dataset.g;
        paint();
      });

      panel.querySelector('#p-save').addEventListener('click', async () => {
        const g = num(gramsInput.value);
        if (g <= 0) return toast('Inserisci una quantità maggiore di zero', 'error');

        const payload = {
          date: state.selectedDate,
          slot, // arriva da dove hai premuto: niente selettore da compilare
          name: food.name,
          brand: food.brand || '',
          code: food.code || '',
          image: food.image || '',
          grams: round(g, 1),
          per100: food.per100,
          totals: scaleMacros(food.per100, g)
        };

        try {
          if (entryId) await updateEntry(entryId, payload);
          else await addEntry(payload);
          await rememberFood({
            name: food.name,
            brand: food.brand || '',
            code: food.code || '',
            image: food.image || '',
            servingG: food.servingG || null,
            per100: food.per100,
            source: food.source || 'manual'
          });
          invalidateLocalIndex(); // i recenti sono cambiati
          close();
          toast(entryId ? 'Pasto aggiornato' : 'Aggiunto al diario', 'ok');
          if (!entryId) react('pasto');
          // Prima si aggiorna il diario dietro, poi si torna alla ricerca:
          // `render()` chiude le modali aperte, quindi l'ordine conta.
          await render();
          onSaved?.();
          celebrateNew();
        } catch (err) {
          toast(`Salvataggio fallito: ${err.message}`, 'error');
        }
      });

      panel.querySelector('#p-del')?.addEventListener('click', async () => {
        close();
        const ok = await confirmSheet({
          title: 'Eliminare questo alimento?',
          text: `"${food.name}" verrà rimosso dal diario del giorno.`
        });
        if (!ok) return;
        await deleteEntry(entryId);
        toast('Eliminato', 'ok');
        render();
      });
    }
  });
}

// ---------------------------------------------------------------------------
// Scheda ricerca alimento
// ---------------------------------------------------------------------------

const SOURCE_ICON = { base: 'leaf', recipe: 'book-open', manual: 'pencil', off: 'tag', plan: 'calendar-check' };

function suggestionHTML(food, index, src) {
  const meta =
    [food.brand, food.quantity].filter(Boolean).join(' · ') ||
    (food.source === 'manual' ? 'Inserito a mano' : 'Open Food Facts');
  return `
    <button class="sugg" type="button" data-idx="${index}" data-src="${src}">
      ${
        food.image
          ? `<img class="sugg__img" src="${esc(food.image)}" alt="" loading="lazy" />`
          : `<span class="sugg__img sugg__img--none">${icon(SOURCE_ICON[food.source] || 'utensils', 18)}</span>`
      }
      <span class="sugg__name">${esc(food.name)}</span>
      <span class="sugg__meta">${esc(meta)}</span>
      <span class="sugg__kcal">${fmt(food.per100.kcal)}<small>kcal/100 g</small></span>
    </button>`;
}

/**
 * Scheda di ricerca alimento.
 * `onPick(food)` sostituisce il salvataggio nel diario (usato dal piano settimanale).
 */
/**
 * Alimenti che il piano settimanale prevede per questo pasto, con le
 * grammature già impostate. Vuoto se non è stata scelta nessuna dieta.
 */
function previstiDallaDieta(slot) {
  const items = state.plan?.[String(isoWeekday(state.selectedDate))] || [];
  return items
    .filter((i) => i.slot === slot && i.per100)
    .map((i) => ({
      code: i.code || '',
      name: i.name,
      brand: 'Previsto dalla dieta',
      quantity: `${fmt(num(i.grams))} g`,
      image: i.image || '',
      source: 'plan',
      servingG: num(i.grams) || 100,
      per100: i.per100
    }));
}

export function openFoodPicker(slot, { onPick } = {}) {
  let controller = null;
  let planShown = [];    // alimenti previsti dalla dieta per questo pasto
  let localShown = [];   // ricette + alimenti base + recenti
  let offShown = [];     // prodotti confezionati da Open Food Facts
  let mode = 'browse';   // browse | barcode | manual

  openSheet({
    size: 'lg',
    html: `
      <div class="picker">
        <header class="picker__head">
          <div>
            <h2>Aggiungi alimento</h2>
            <p class="picker__sub">${esc(
              [MEAL_SLOTS.find((s) => s.id === slot)?.label, formatDateLong(state.selectedDate)]
                .filter(Boolean)
                .join(', ')
            )}</p>
          </div>
          <button class="iconbtn" data-close type="button" aria-label="Chiudi">${icon('x')}</button>
        </header>

        <div data-mode="browse">
          <div class="search">
            ${icon('search')}
            <input id="q" type="search" placeholder="Cerca un alimento" aria-label="Cerca un alimento"
                   autocomplete="off" enterkeyhint="search" />
            <span class="search__spin" id="spin" hidden></span>
          </div>
          <p class="picker__label picker__label--dieta" id="plan-label" hidden>Cosa prevede la dieta</p>
          <div class="sugglist" id="plan-list"></div>
          <p class="picker__label" id="list-label">Recenti</p>
          <div class="sugglist" id="list"><p class="empty">Caricamento…</p></div>
          <p class="picker__label" id="off-label" hidden>Prodotti confezionati</p>
          <div class="sugglist" id="off-list"></div>
        </div>

        <div data-mode="barcode" hidden>
          <label class="field"><span>Codice a barre EAN</span>
            <input id="bc" type="text" inputmode="numeric" placeholder="8001234567890" enterkeyhint="go" /></label>
          <button class="btn" id="bc-go" type="button">Cerca prodotto</button>
          <p class="stat__hint formnote">Digita il codice sotto le barre: Safari su iPad non espone la scansione dalla fotocamera.</p>
        </div>

        <div data-mode="manual" hidden>
          <div class="formgrid">
            <label class="field"><span>Nome alimento</span><input id="m-name" type="text" placeholder="Es. Pasta al pomodoro" /></label>
            <label class="field"><span>Calorie / 100 g</span><input id="m-kcal" type="number" inputmode="decimal" min="0" step="1" /></label>
            <label class="field"><span>Proteine / 100 g</span><input id="m-protein" type="number" inputmode="decimal" min="0" step="0.1" /></label>
            <label class="field"><span>Carboidrati / 100 g</span><input id="m-carbs" type="number" inputmode="decimal" min="0" step="0.1" /></label>
            <label class="field"><span>Grassi / 100 g</span><input id="m-fat" type="number" inputmode="decimal" min="0" step="0.1" /></label>
          </div>
          <button class="btn" id="m-next" type="button">Continua</button>
        </div>

        <footer class="picker__foot">
          <div class="seg">
            <button class="seg__btn" type="button" data-mode-btn="browse" aria-pressed="true">${icon('search', 18)}Cerca</button>
            <button class="seg__btn" type="button" data-mode-btn="barcode" aria-pressed="false">${icon('barcode', 18)}Barcode</button>
            <button class="seg__btn" type="button" data-mode-btn="manual" aria-pressed="false">${icon('pencil', 18)}A mano</button>
          </div>
          <button class="btn btn--fine" type="button" data-close>Fine</button>
        </footer>
      </div>`,

    onMount: (panel, close) => {
      const listBox = panel.querySelector('#list');
      const listLabel = panel.querySelector('#list-label');
      const spin = panel.querySelector('#spin');
      const queryInput = panel.querySelector('#q');

      // Il pasto arriva da dove hai premuto (o dall'ora, col pulsante +):
      // niente selettore qui, si corregge semmai nella scheda della porzione.
      //
      // Dopo aver aggiunto si torna qui, con il campo svuotato e pronto per
      // il prossimo alimento: si registra un pasto intero senza riaprire la
      // modale ogni volta. Si esce con "Fine".
      const pick = (food) => {
        if (!food) return;
        close();
        if (onPick) onPick(food);
        else portionSheet({ food, slot, onSaved: () => openFoodPicker(slot) });
      };

      const offLabel = panel.querySelector('#off-label');
      const offBox = panel.querySelector('#off-list');

      const paintLocal = (items, label, emptyText) => {
        localShown = items;
        listLabel.textContent = label;
        listBox.innerHTML = items.length
          ? items.map((f, i) => suggestionHTML(f, i, 'local')).join('')
          : `<p class="empty">${esc(emptyText)}</p>`;
      };

      const clearOff = () => {
        offShown = [];
        offLabel.hidden = true;
        offBox.innerHTML = '';
      };

      const planLabel = panel.querySelector('#plan-label');
      const planBox = panel.querySelector('#plan-list');

      // La dieta scelta viene per prima: è quello che dovresti mangiare adesso.
      const paintPlan = () => {
        planShown = previstiDallaDieta(slot);
        planLabel.hidden = planShown.length === 0;
        planBox.innerHTML = planShown.map((f, i) => suggestionHTML(f, i, 'plan')).join('');
      };

      const clearPlan = () => {
        planShown = [];
        planLabel.hidden = true;
        planBox.innerHTML = '';
      };

      const showDefaults = () => {
        clearOff();
        paintPlan();
        const items = defaultSuggestions();
        paintLocal(
          items,
          items.length ? 'Usati di recente' : 'Suggerimenti',
          'Cerca un alimento: frutta, verdura, carne e pesce sono già in archivio.'
        );
      };

      // Ricette e alimenti recenti dell'utente, poi i suggerimenti iniziali.
      (async () => {
        try {
          await loadLocalIndex();
          showDefaults();
        } catch (err) {
          listBox.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
        }
      })();

      const runSearch = debounce(async (term) => {
        controller?.abort();
        controller = new AbortController();
        const signal = controller.signal;

        if (term.trim().length < 2) {
          spin.hidden = true;
          return showDefaults();
        }

        // Cercando si mostrano i risultati, non ciò che la dieta prevede.
        clearPlan();

        // Fase 1 — locale: ricette e alimenti base, subito e senza rete.
        paintLocal(
          searchLocal(term),
          'Alimenti e ricette',
          'Nessun alimento base con questo nome. Guarda fra i prodotti confezionati o usa “A mano”.'
        );

        // Fase 2 — Open Food Facts. Se fallisce, i risultati locali restano.
        clearOff();
        spin.hidden = false;
        offLabel.hidden = false;
        try {
          const packaged = await searchPackaged(term, { signal });
          if (signal.aborted) return;
          offShown = packaged;
          offBox.innerHTML = packaged.length
            ? packaged.map((f, i) => suggestionHTML(f, i, 'off')).join('')
            : '<p class="empty">Nessun prodotto confezionato con questo nome.</p>';
        } catch (err) {
          if (err.name === 'AbortError') return;
          offBox.innerHTML =
            '<p class="empty">Open Food Facts non risponde ora. Gli alimenti qui sopra funzionano lo stesso.</p>';
        } finally {
          if (!signal.aborted) spin.hidden = true;
        }
      }, 500);

      queryInput.addEventListener('input', (e) => runSearch(e.target.value));

      const onListClick = (e) => {
        const btn = e.target.closest('[data-idx]');
        if (!btn) return;
        const fonte =
          btn.dataset.src === 'off' ? offShown : btn.dataset.src === 'plan' ? planShown : localShown;
        pick(fonte[Number(btn.dataset.idx)]);
      };
      planBox.addEventListener('click', onListClick);
      listBox.addEventListener('click', onListClick);
      offBox.addEventListener('click', onListClick);

      // --- cambio modalità ---
      panel.querySelector('.picker__foot').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-mode-btn]');
        if (!btn) return;
        mode = btn.dataset.modeBtn;
        panel
          .querySelectorAll('[data-mode-btn]')
          .forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        panel.querySelectorAll('[data-mode]').forEach((p) => (p.hidden = p.dataset.mode !== mode));
        if (mode === 'browse') queryInput.focus();
      });

      // --- barcode ---
      const lookup = async () => {
        const code = panel.querySelector('#bc').value.trim();
        if (!code) return;
        try {
          const food = await getFoodByBarcode(code);
          if (!food) return toast('Prodotto non trovato su Open Food Facts', 'error');
          pick(food);
        } catch (err) {
          toast(err.message, 'error');
        }
      };
      panel.querySelector('#bc-go').addEventListener('click', lookup);
      panel.querySelector('#bc').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') lookup();
      });

      // --- manuale ---
      panel.querySelector('#m-next').addEventListener('click', () => {
        const name = panel.querySelector('#m-name').value.trim();
        if (!name) return toast('Serve un nome per l’alimento', 'error');
        pick({
          name,
          brand: '',
          code: '',
          image: '',
          servingG: null,
          source: 'manual',
          per100: {
            kcal: num(panel.querySelector('#m-kcal').value),
            protein: num(panel.querySelector('#m-protein').value),
            carbs: num(panel.querySelector('#m-carbs').value),
            fat: num(panel.querySelector('#m-fat').value)
          }
        });
      });
    }
  });
}

// ---------------------------------------------------------------------------
// View Pasti
// ---------------------------------------------------------------------------

function entryHTML(entry) {
  const t = entry.totals || {};
  return `
    <li class="food">
      <button class="food__row" type="button" data-entry="${esc(entry.id)}">
        <span class="food__name">${esc(entry.name)}</span>
        <span class="food__qty">${fmt(entry.grams)} g</span>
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
    items.map((item) =>
      addEntry({
        date,
        slot: item.slot,
        name: item.name,
        brand: item.brand || '',
        code: item.code || '',
        image: item.image || '',
        grams: num(item.grams),
        per100: item.per100,
        totals: scaleMacros(item.per100, item.grams)
      })
    )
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
      if (!entry) return;
      portionSheet({
        food: {
          name: entry.name,
          brand: entry.brand,
          code: entry.code,
          image: entry.image,
          per100: entry.per100,
          servingG: null,
          source: entry.code ? 'off' : 'manual'
        },
        slot: entry.slot,
        entryId: entry.id,
        grams: entry.grams
      });
    }
  });
}
