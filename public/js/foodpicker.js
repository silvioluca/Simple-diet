// Aggiunta di un alimento: ricerca, codice a barre, inserimento a mano, quantità.
//
// Dall'elenco si aggiunge in un tocco con "+", nella quantità di sempre; toccando il
// nome si sceglie prima quanto. La finestra resta aperta, così si registra un pasto
// intero, e il diario si ridisegna alla chiusura.
import { state, addEntry, deleteEntry, listEntries, rememberFood } from './store.js';
import { itemsAt } from './weeks.js';
import { getFoodByBarcode } from './off.js';
import { asEaten } from './data/foods-base.js';
import {
  loadLocalIndex,
  searchLocal,
  defaultSuggestions,
  searchPackaged,
  invalidateLocalIndex,
  recentOf
} from './foodsearch.js';
import { MEAL_SLOTS } from './config.js';
import { openSheet, isTouch } from './ui.js';
import { icon } from './icons.js';
import { mountAmount } from './amount.js';
import { defaultQuantity, habitKey, isDrink, measureFor, quantityText, servingOf } from './portions.js';
import { celebrateNew } from './milestones.js';
import { react } from './reactions.js';
import { render } from './router.js';
import {
  addDays,
  debounce,
  esc,
  fmt,
  formatDateLong,
  num,
  round,
  scaleMacros,
  sumMacros,
  toast,
  toISODate
} from './utils.js';

const slotLabel = (slot) => MEAL_SLOTS.find((s) => s.id === slot)?.label || '';

/** Voce di diario per un alimento e la sua quantità. */
export const entryData = (food, { grams, measure }) => ({
  name: food.name,
  brand: food.brand || '',
  code: food.code || '',
  image: food.image || '',
  grams: round(grams, 1),
  measure,
  per100: food.per100,
  totals: scaleMacros(food.per100, grams)
});

/** Ricorda l'alimento fra i recenti, con la quantità da riproporre la prossima volta. */
export async function rememberUse(food, { grams, measure }, slot) {
  await rememberFood({
    name: food.name,
    brand: food.brand || '',
    code: food.code || '',
    image: food.image || '',
    servingG: servingOf(food) || null,
    ...(isDrink(food) ? { liquid: true } : {}),
    per100: food.per100,
    source: food.source || 'manual',
    last: { [habitKey(food, slot)]: { g: round(grams, 1), k: measure.k, u: measure.g } }
  });
  invalidateLocalIndex(); // i recenti sono cambiati
}

/** Salva nel diario e fra i recenti. Ritorna l'id della voce. */
export async function logFood(food, quantity, slot, date = state.selectedDate) {
  const id = await addEntry({ date, slot, ...entryData(food, quantity) });
  await rememberUse(food, quantity, slot);
  return id;
}

/** Alimenti che la dieta prevede per questo pasto, con i loro grammi. */
function plannedFor(slot) {
  const items = itemsAt(state.diet, state.selectedDate);
  return items
    .filter((i) => i.slot === slot && i.per100 && num(i.grams) > 0)
    .map((i) => ({
      code: i.code || '',
      name: i.name,
      brand: i.brand || '',
      image: i.image || '',
      source: 'plan',
      grams: num(i.grams),
      measure: i.measure || null,
      per100: i.per100
    }));
}

const SOURCE_ICON = { base: 'leaf', recipe: 'book-open', manual: 'pencil', off: 'tag', plan: 'calendar-check' };

/** Riga dell'elenco: il nome apre la quantità, il "+" aggiunge quella proposta. */
function rowHTML(food, quantity, index, src) {
  const maker = food.source === 'off' || food.source === 'recipe' ? food.brand : '';
  const kcal = scaleMacros(food.per100, quantity.grams).kcal;
  return `
    <div class="sugg">
      <button class="sugg__open" type="button" data-open="${index}" data-src="${src}">
        ${
          food.image
            ? `<img class="sugg__img" src="${esc(food.image)}" alt="" loading="lazy" />`
            : `<span class="sugg__img sugg__img--none">${icon(SOURCE_ICON[food.source] || 'utensils', 18)}</span>`
        }
        <span class="sugg__name">${esc(food.name)}</span>
        <span class="sugg__meta"><b>${esc(quantityText(quantity.grams, quantity.measure))}${icon('chevron-right', 14)}</b>${
          maker ? ` ${esc(maker)}` : ''
        }</span>
        <span class="sugg__kcal">${fmt(kcal)}<small>kcal</small></span>
      </button>
      <button class="addbtn addbtn--sm" type="button" data-quick="${index}" data-src="${src}"
              aria-label="Aggiungi ${esc(food.name)}, ${esc(quantityText(quantity.grams, quantity.measure))}">${icon('plus')}</button>
    </div>`;
}

/**
 * Finestra di ricerca. Senza opzioni scrive nel diario. Con `onPick(food, quantity)`
 * restituisce la scelta e si chiude (La mia dieta, ricette): `sub` è il
 * sottotitolo, `action` il testo del pulsante, `onCancel` si chiama se si esce senza scegliere.
 */
export function openFoodPicker(slot, { onPick = null, onCancel = null, sub = '', action = '' } = {}) {
  const diary = !onPick;
  const date = state.selectedDate;
  const lists = { yesterday: [], plan: [], local: [], off: [] };
  const added = []; // [{ ids, kcal, count }] di questa apertura: "Annulla" toglie l'ultimo
  let controller = null;
  let chosen = null; // alimento di cui si sta scegliendo la quantità
  let picked = false;
  let changed = false; // il diario sotto va ridisegnato alla chiusura

  const actionLabel = action || `Aggiungi a ${slotLabel(slot).toLowerCase()}`;
  const subtitle = sub || [slotLabel(slot), formatDateLong(date)].filter(Boolean).join(', ');

  const proposed = (food) => {
    if (food.measure && food.grams) return { grams: food.grams, measure: food.measure };
    const last = diary && !food.grams ? recentOf(food)?.last?.[habitKey(food, slot)] : null;
    return defaultQuantity(food, last);
  };

  openSheet({
    size: 'lg',
    label: 'Aggiungi alimento',
    html: `
      <div class="picker" id="pick-search">
        <header class="picker__head">
          <div>
            <h2>Aggiungi alimento</h2>
            <p class="picker__sub">${esc(subtitle)}</p>
          </div>
          <button class="iconbtn" data-close type="button" aria-label="Chiudi">${icon('x')}</button>
        </header>

        <div data-mode="browse">
          <div class="search">
            ${icon('search')}
            <input id="q" type="search" placeholder="Cerca un alimento" aria-label="Cerca un alimento"
                   autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" />
            <span class="search__spin" id="spin" hidden></span>
          </div>
          <div class="sugglist" id="yesterday"></div>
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
            <label class="field"><span>Una porzione in grammi (facoltativa)</span><input id="m-serving" type="number" inputmode="decimal" min="0" step="1" /></label>
          </div>
          <button class="btn" id="m-next" type="button">Continua</button>
        </div>

        <div class="picker__added" id="added" hidden>
          <span id="added-sum" aria-live="polite"></span>
          <button class="iconbtn iconbtn--txt" id="undo" type="button">${icon('undo-2', 18)}Annulla l’ultimo</button>
        </div>
        <footer class="picker__foot">
          <div class="seg">
            <button class="seg__btn" type="button" data-mode-btn="browse" aria-pressed="true">${icon('search', 18)}Cerca</button>
            <button class="seg__btn" type="button" data-mode-btn="barcode" aria-pressed="false">${icon('barcode', 18)}Barcode</button>
            <button class="seg__btn" type="button" data-mode-btn="manual" aria-pressed="false">${icon('pencil', 18)}A mano</button>
          </div>
          <button class="btn btn--fine" type="button" data-close>${diary ? 'Fine' : 'Annulla'}</button>
        </footer>
      </div>

      <div class="picker" id="pick-amount" hidden>
        <header class="picker__head">
          <button class="iconbtn" id="back" type="button" aria-label="Torna alla ricerca">${icon('chevron-left')}</button>
          <div>
            <h2 id="amount-name" tabindex="-1"></h2>
            <p class="picker__sub" id="amount-sub"></p>
          </div>
        </header>
        <div class="picker__body">
          <div id="amount"></div>
          <button class="btn" id="amount-add" type="button">${esc(actionLabel)}</button>
        </div>
      </div>`,

    onClose: () => {
      controller?.abort();
      if (changed) render();
      if (!picked) onCancel?.();
    },

    onMount: (panel, close) => {
      const $ = (sel) => panel.querySelector(sel);
      const searchView = $('#pick-search');
      const amountView = $('#pick-amount');
      const queryInput = $('#q');
      const browse = $('[data-mode="browse"]');

      // ---------- Elenchi ----------

      const paintList = (box, key, foods) => {
        lists[key] = foods.map((food) => ({ food, quantity: proposed(food) }));
        box.innerHTML = lists[key].map(({ food, quantity }, i) => rowHTML(food, quantity, i, key)).join('');
      };

      const paintLocal = (foods, label, emptyText) => {
        $('#list-label').textContent = label;
        paintList($('#list'), 'local', foods);
        if (!foods.length) $('#list').innerHTML = `<p class="empty">${esc(emptyText)}</p>`;
      };

      const clearOff = () => {
        lists.off = [];
        $('#off-label').hidden = true;
        $('#off-list').innerHTML = '';
      };

      // La dieta scelta viene per prima: è quello che dovresti mangiare adesso.
      const paintPlan = (foods) => {
        paintList($('#plan-list'), 'plan', foods);
        $('#plan-label').hidden = !foods.length;
      };

      /** Se il pasto è ancora vuoto si può ripetere quello del giorno prima. */
      const paintYesterday = async () => {
        const [today, before] = await Promise.all([listEntries(date), listEntries(addDays(date, -1))]).catch(() => [[], []]);
        // Voci scritte quando la tabella aveva la carne cruda: si ripetono da cotte.
        const items = today.some((e) => e.slot === slot)
          ? []
          : before
              .filter((e) => e.slot === slot)
              .map(asEaten)
              .map((e) => ({ ...e, totals: scaleMacros(e.per100, e.grams) }));
        lists.yesterday = items;
        if (!panel.isConnected || (items.length && queryInput.value.trim().length >= 2)) return;
        $('#yesterday').innerHTML = items.length
          ? `<button class="sugg sugg--all" type="button" data-yesterday>
              <span class="sugg__open">
                <span class="sugg__img sugg__img--none">${icon('history', 18)}</span>
                <span class="sugg__name">${date === toISODate() ? 'Come ieri' : 'Come il giorno prima'}</span>
                <span class="sugg__meta">${esc(items.map((e) => e.name).join(', '))}</span>
                <span class="sugg__kcal">${fmt(sumMacros(items).kcal)}<small>kcal</small></span>
              </span>
              <span class="addbtn addbtn--sm">${icon('plus')}</span>
            </button>`
          : '';
      };

      const showDefaults = () => {
        clearOff();
        paintPlan(diary ? plannedFor(slot) : []);
        if (diary) paintYesterday();
        const items = defaultSuggestions();
        paintLocal(
          items,
          items.length ? 'Usati di recente' : 'Suggerimenti',
          'Cerca un alimento: frutta, verdura, carne e pesce sono già in archivio.'
        );
      };

      const reload = () =>
        loadLocalIndex()
          .then(() => panel.isConnected && showDefaults())
          .catch((err) => ($('#list').innerHTML = `<p class="empty">${esc(err.message)}</p>`));
      reload();
      if (!isTouch()) queryInput.focus();

      const runSearch = debounce(async (term) => {
        controller?.abort();
        controller = new AbortController();
        const { signal } = controller;
        if (term !== queryInput.value) return; // nel frattempo si è aggiunto un alimento

        if (term.trim().length < 2) {
          $('#spin').hidden = true;
          return showDefaults();
        }

        // Cercando si mostrano i risultati, non ciò che la dieta prevede.
        paintPlan([]);
        $('#yesterday').innerHTML = '';

        // Fase 1 — locale: ricette e alimenti base, subito e senza rete.
        await loadLocalIndex().catch(() => null); // dopo un "+" i recenti si rileggono
        if (signal.aborted || !panel.isConnected) return;
        paintLocal(
          searchLocal(term),
          'Alimenti e ricette',
          'Nessun alimento base con questo nome. Guarda fra i prodotti confezionati o usa “A mano”.'
        );

        // Fase 2 — Open Food Facts. Se fallisce, i risultati locali restano.
        clearOff();
        $('#spin').hidden = false;
        $('#off-label').hidden = false;
        try {
          const packaged = await searchPackaged(term, { signal });
          if (signal.aborted) return;
          paintList($('#off-list'), 'off', packaged);
          if (!packaged.length) {
            $('#off-list').innerHTML = '<p class="empty">Nessun prodotto confezionato con questo nome.</p>';
          }
        } catch (err) {
          if (err.name === 'AbortError' || signal.aborted) return;
          $('#off-list').innerHTML =
            '<p class="empty">Open Food Facts non risponde ora. Gli alimenti qui sopra funzionano lo stesso.</p>';
        } finally {
          if (!signal.aborted) $('#spin').hidden = true;
        }
      }, 500);
      queryInput.addEventListener('input', (e) => runSearch(e.target.value));

      // ---------- Aggiunta ----------

      const paintAdded = () => {
        const count = added.reduce((a, x) => a + x.count, 0);
        const kcal = added.reduce((a, x) => a + x.kcal, 0);
        $('#added').hidden = !count;
        $('#added-sum').textContent = count
          ? `${count} ${count === 1 ? 'aggiunto' : 'aggiunti'}, ${fmt(kcal)} kcal`
          : '';
      };

      const noteAdded = (ids, kcal) => {
        added.push({ ids, kcal, count: ids.length });
        changed = true;
        paintAdded();
        react('pasto');
        celebrateNew();
      };

      /** Aggiunge al diario o passa la scelta a chi ha aperto la finestra. */
      const commit = async (food, quantity) => {
        if (!diary) {
          picked = true;
          close();
          onPick(food, quantity);
          return true;
        }
        try {
          const id = await logFood(food, quantity, slot, date);
          noteAdded([id], scaleMacros(food.per100, quantity.grams).kcal);
          return true;
        } catch (err) {
          toast(`Salvataggio fallito: ${err.message}`, 'error');
          return false;
        }
      };

      /** Conferma sul pulsante; per un attimo un secondo tocco non raddoppia. */
      const confirmOn = (btn) => {
        btn.classList.add('is-done');
        btn.innerHTML = icon('check');
        setTimeout(() => {
          btn.classList.remove('is-done');
          btn.innerHTML = icon('plus');
        }, 1200);
      };

      browse.addEventListener('click', async (e) => {
        const all = e.target.closest('[data-yesterday]');
        if (all) {
          all.disabled = true;
          const items = lists.yesterday;
          try {
            const ids = await Promise.all(
              items.map(({ id, createdAt, ...entry }) => addEntry({ ...entry, date, slot }))
            );
            noteAdded(ids, sumMacros(items).kcal);
            $('#yesterday').innerHTML = '';
          } catch (err) {
            all.disabled = false;
            toast(`Salvataggio fallito: ${err.message}`, 'error');
          }
          return;
        }

        const btn = e.target.closest('[data-quick], [data-open]');
        if (!btn || btn.classList.contains('is-done')) return;
        const { food, quantity } = lists[btn.dataset.src][Number(btn.dataset.quick ?? btn.dataset.open)];
        if (btn.dataset.open) return openAmount(food, quantity);
        confirmOn(btn);
        commit(food, quantity);
      });

      $('#undo').addEventListener('click', async () => {
        const last = added.pop();
        if (!last) return;
        await Promise.all(last.ids.map(deleteEntry));
        paintAdded();
        if (queryInput.value.trim().length < 2) paintYesterday();
      });

      // ---------- Quantità ----------

      const showView = (amount) => {
        searchView.hidden = amount;
        amountView.hidden = !amount;
      };

      const openAmount = (food, quantity = proposed(food)) => {
        document.activeElement?.blur?.();
        $('#amount-name').textContent = food.name;
        $('#amount-sub').textContent = [food.source === 'off' || food.source === 'recipe' ? food.brand : '', subtitle]
          .filter(Boolean)
          .join(' · ');
        chosen = { food, amount: mountAmount($('#amount'), { food, ...quantity }) };
        showView(true);
        $('#amount-name').focus({ preventScroll: true }); // chi usa VoiceOver sente dove si trova
      };

      $('#back').addEventListener('click', () => showView(false));

      $('#amount-add').addEventListener('click', async (e) => {
        const quantity = chosen.amount.get();
        if (quantity.grams <= 0) return toast('Inserisci una quantità maggiore di zero', 'error');
        const btn = e.currentTarget;
        btn.disabled = true;
        const ok = await commit(chosen.food, quantity);
        btn.disabled = false;
        if (!ok || !diary) return;
        // Pronti per il prossimo alimento, senza riaprire la finestra.
        queryInput.value = '';
        setMode('browse');
        showView(false);
        controller?.abort();
        $('#spin').hidden = true;
        await reload();
        browse.scrollTop = 0;
      });

      // ---------- Modalità ----------

      const setMode = (mode) => {
        panel
          .querySelectorAll('[data-mode-btn]')
          .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modeBtn === mode)));
        panel.querySelectorAll('[data-mode]').forEach((p) => (p.hidden = p.dataset.mode !== mode));
      };
      $('.picker__foot').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-mode-btn]');
        if (!btn) return;
        setMode(btn.dataset.modeBtn);
        if (btn.dataset.modeBtn === 'browse') queryInput.focus();
      });

      const lookup = async () => {
        const code = $('#bc').value.trim();
        if (!code) return;
        try {
          const food = await getFoodByBarcode(code);
          if (!food) return toast('Prodotto non trovato su Open Food Facts', 'error');
          openAmount(food);
        } catch (err) {
          toast(err.message, 'error');
        }
      };
      $('#bc-go').addEventListener('click', lookup);
      $('#bc').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') lookup();
      });

      $('#m-next').addEventListener('click', () => {
        const name = $('#m-name').value.trim();
        if (!name) return toast('Serve un nome per l’alimento', 'error');
        openAmount({
          name,
          brand: '',
          code: '',
          image: '',
          servingG: num($('#m-serving').value) || null,
          source: 'manual',
          per100: {
            kcal: num($('#m-kcal').value),
            protein: num($('#m-protein').value),
            carbs: num($('#m-carbs').value),
            fat: num($('#m-fat').value)
          }
        });
      });
    }
  });
}

/** Voce del piano come voce di diario: pezzi, tazze e bicchieri se tornano. */
export const plannedEntry = (item, date) => ({
  date,
  slot: item.slot,
  ...entryData(item, {
    grams: num(item.grams),
    measure: item.measure || measureFor(item, item.grams)
  })
});
