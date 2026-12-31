// Scelta della quantità: misura, numero grande con − e +, scorciatoie e valori.
// La usano l'aggiunta di un alimento, la modifica di una voce e le idee ricette.
import { stepperHTML } from './ui.js';
import { fmt, num, round, scaleMacros } from './utils.js';
import {
  measuresOf,
  measureStep,
  measureTitle,
  measureName,
  shortcuts,
  convert,
  countText,
  countOf,
  isCount,
  weightText,
  plainUnit
} from './portions.js';

/**
 * Disegna il selettore in `host`. `measure` può venire da una voce salvata: se
 * il peso di un pezzo nel frattempo è cambiato, resta quello con cui è stata scritta.
 * Ritorna `get()` → { grams, measure }.
 */
export function mountAmount(host, { food, grams, measure = null }) {
  const unit = plainUnit(food);
  const measures = measuresOf(food).map((m) => (measure && m.k === measure.k ? { ...m, g: measure.g } : m));
  const plain = measures[measures.length - 1];
  let mode = measures.find((m) => m.k === measure?.k) || plain;
  let g = num(grams);

  host.innerHTML = `
    ${
      measures.length > 1
        ? `<div class="seg amount__modes" role="group" aria-label="Misura">${measures
            .map((m, i) => `<button class="seg__btn" type="button" data-measure="${i}">${measureTitle(m)}</button>`)
            .join('')}</div>`
        : ''
    }
    <div data-stepper-host></div>
    <p class="amount__eq" aria-live="polite"></p>
    <div class="chips amount__chips"></div>
    <dl class="amount__values">
      <div class="amount__kcal"><dt>Calorie</dt><dd data-v="kcal"></dd></div>
      <div><dt>Proteine</dt><dd data-v="protein"></dd></div>
      <div><dt>Carboidrati</dt><dd data-v="carbs"></dd></div>
      <div><dt>Grassi</dt><dd data-v="fat"></dd></div>
    </dl>`;

  const stepBox = host.querySelector('[data-stepper-host]');
  const chipBox = host.querySelector('.amount__chips');
  const count = () => countOf(g, mode);

  const paint = (typed = null) => {
    const n = typed ?? count();
    const values = scaleMacros(food.per100, g);
    host.querySelectorAll('[data-v]').forEach((dd) => {
      const kcal = dd.dataset.v === 'kcal';
      dd.textContent = kcal ? `${fmt(values.kcal)} kcal` : `${fmt(values[dd.dataset.v], 1)} g`;
    });
    stepBox.querySelector('.stepper__unit').textContent = measureName(mode, n);
    host.querySelector('.amount__eq').textContent = isCount(mode)
      ? n === 1
        ? `Circa ${weightText(g, unit)}`
        : `Circa ${weightText(g, unit)}, ${weightText(mode.g, unit)} a ${measureName(mode, 1)}`
      : `${fmt(food.per100.kcal)} kcal ogni 100 ${unit}`;
    chipBox.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(num(c.dataset.n) === n)));
  };

  const drawMode = () => {
    host
      .querySelectorAll('[data-measure]')
      .forEach((b, i) => b.setAttribute('aria-pressed', String(measures[i] === mode)));
    const step = measureStep(mode);
    stepBox.innerHTML = stepperHTML({
      id: 'amount-n',
      value: count(),
      step,
      min: isCount(mode) ? step : 0,
      unit: measureName(mode, count()),
      label: `Quantità in ${measureTitle(mode).toLowerCase()}`
    });
    chipBox.innerHTML = shortcuts(food, mode)
      .map(
        (n) =>
          `<button class="chip" type="button" data-n="${n}">${isCount(mode) ? countText(n) : fmt(n)} ${measureName(mode, n)}</button>`
      )
      .join('');
    paint();
  };

  stepBox.addEventListener('input', (e) => {
    const n = num(e.target.value);
    g = round(n * mode.g, 1);
    paint(n);
  });
  chipBox.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-n]');
    if (!chip) return;
    stepBox.querySelector('input').value = chip.dataset.n;
    g = round(num(chip.dataset.n) * mode.g, 1);
    paint();
  });
  host.querySelector('.amount__modes')?.addEventListener('click', (e) => {
    const next = measures[e.target.closest('[data-measure]')?.dataset.measure];
    if (!next || next === mode) return;
    g = convert(g, mode, next);
    mode = next;
    drawMode();
  });

  drawMode();
  return { get: () => ({ grams: g, measure: { k: mode.k, g: mode.g } }) };
}
