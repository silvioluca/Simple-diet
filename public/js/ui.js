// Componenti riusabili: scala graduata, statistiche, avvisi, sheet modale.
import { esc, fmt, clamp, num } from './utils.js';
import { icon } from './icons.js';
import { TOLERANCE } from './progress.js';

const pct = (value, max) => `${round2(clamp((value / max) * 100, 0, 100))}%`;
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Scala graduata con intervallo di riferimento, come nei referti di laboratorio:
 * la fascia chiara è "dove stare" (±10%), non un tetto da non superare.
 *
 * `parts`: [{ label, value }] divide il riempimento (es. un tratto per pasto).
 * `ticks`: passo delle tacche; se manca, la scala è quella compatta dei macro.
 */
export function scaleHTML({ value, target, unit, tone = 'kcal', parts = null, ticks = 0, label }) {
  const t = Math.max(1, num(target));
  const v = Math.max(0, num(value));
  const max = Math.max(t * 1.25, v * 1.04);
  const lo = t * (1 - TOLERANCE);
  const hi = t * (1 + TOLERANCE);

  const fill = (parts || [{ value: v }])
    .filter((p) => p.value > 0)
    .map((p) => `<span style="flex-grow:${round2(p.value)}"></span>`)
    .join('');

  let marks = '';
  if (ticks) {
    // Un'etichetta ogni quattro tacche, o più rade se la scala è lunga.
    const major = ticks * (max > 3600 ? 4 : 2);
    for (let x = 0; x <= max; x += ticks) {
      const isMajor = x % major === 0;
      marks += `<span class="scale__tick${isMajor ? ' is-major' : ''}" style="left:${pct(x, max)}">${
        isMajor ? `<i>${fmt(x)}</i>` : ''
      }</span>`;
    }
  }

  return `
    <div class="scale scale--${tone}${ticks ? ' scale--big' : ''}" role="img"
         aria-label="${esc(label)}: ${fmt(v)} ${unit}, intervallo di riferimento da ${fmt(lo)} a ${fmt(hi)}">
      <div class="scale__track">
        <span class="scale__band" style="left:${pct(lo, max)};width:${pct(hi - lo, max)}"></span>
        <span class="scale__fill" style="width:${pct(v, max)}">${fill}</span>
      </div>
      ${ticks ? `<div class="scale__ticks" aria-hidden="true">${marks}</div>` : ''}
    </div>`;
}

const MACRO_META = [
  { key: 'protein', name: 'Proteine' },
  { key: 'carbs', name: 'Carboidrati' },
  { key: 'fat', name: 'Grassi' }
];

/** Tre scale compatte proteine/carboidrati/grassi con valore su obiettivo. */
export function macroBarsHTML(totals, targets) {
  return `<div class="macros">${MACRO_META.map(({ key, name }) => {
    const value = num(totals[key]);
    const target = num(targets[key]);
    return `
      <div>
        <div class="macro__top">
          <span class="macro__name">${name}</span>
          <span class="macro__val"><b>${fmt(value)}</b> / ${fmt(target)} g</span>
        </div>
        ${scaleHTML({ value, target, unit: 'grammi', tone: key, label: name })}
      </div>`;
  }).join('')}</div>`;
}

export function statHTML({ label, value, unit = '', hint = '', hintClass = '' }) {
  return `
    <div class="stat">
      <span class="stat__label">${esc(label)}</span>
      <span class="stat__value">${value}${unit ? `<span class="stat__unit">${esc(unit)}</span>` : ''}</span>
      ${hint ? `<span class="stat__hint ${hintClass}">${hint}</span>` : ''}
    </div>`;
}

const ALERT_ICON = { warn: 'info', ok: 'circle-check' };

export function alertHTML({ kind = 'warn', title, text }) {
  return `
    <div class="alert alert--${kind}">
      ${icon(ALERT_ICON[kind] || 'info')}
      <div><strong>${esc(title)}</strong><p>${esc(text)}</p></div>
    </div>`;
}

/** Numero con segno, per le variazioni: il meno è quello tipografico. */
export function signed(value, decimals = 0) {
  const n = num(value);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n), decimals)}`;
}

/**
 * Una variazione di peso si colora solo quando va nella direzione scelta.
 * Mai in rosso: il peso oscilla e un rialzo non è un errore.
 */
export function deltaClass(delta, { goals, profile }) {
  if (!delta) return '';
  const w = goals?.weight;
  const wantsLess = w ? w.target < w.start : String(profile?.goal).startsWith('cut');
  const wantsMore = w ? w.target > w.start : String(profile?.goal).startsWith('bulk');
  return (delta < 0 && wantsLess) || (delta > 0 && wantsMore) ? 'stat__hint--good' : '';
}

// ---------- Sheet modale ----------

let activeSheet = null;

/**
 * Su iOS la comparsa della tastiera NON riduce l'altezza della finestra: una
 * modale centrata sullo schermo resterebbe per metà dietro la tastiera.
 * `visualViewport` dà l'area realmente visibile e la modale si adatta a quella,
 * sia in verticale sia in orizzontale.
 * Ritorna la funzione per smettere di ascoltare.
 */
function adattaAllaTastiera(wrap) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const applica = () => {
    wrap.style.setProperty('--vv-h', `${Math.round(vv.height)}px`);
    // Con la tastiera aperta iOS sposta anche l'origine del viewport visibile.
    wrap.style.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`);
  };
  applica();
  vv.addEventListener('resize', applica);
  vv.addEventListener('scroll', applica);
  return () => {
    vv.removeEventListener('resize', applica);
    vv.removeEventListener('scroll', applica);
  };
}

/**
 * Apre un pannello modale. `onMount(panel, close)` riceve il nodo per attaccare
 * gli handler. `size`: 'sm' | 'md' (default) | 'lg'. `label`: nome accessibile,
 * se manca si usa il primo titolo del pannello.
 * Ritorna la funzione di chiusura.
 */
export function openSheet({ html, onMount, onClose, size = 'md', label = '' }) {
  closeSheet();
  const root = document.getElementById('modal-root');
  const app = document.getElementById('app');
  const opener = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = `sheet sheet--${size}`;
  wrap.innerHTML = `<div class="sheet__panel sheet__panel--${size}" role="dialog" aria-modal="true"></div>`;
  const panel = wrap.firstElementChild;
  panel.innerHTML = html;
  panel.setAttribute('aria-label', label || panel.querySelector('h2')?.textContent || 'Finestra');
  root.appendChild(wrap);
  // Quello che sta sotto non è raggiungibile né da tastiera né da VoiceOver.
  if (app) app.inert = true;

  const smettiAdattare = adattaAllaTastiera(wrap);
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  wrap.cleanup = () => {
    smettiAdattare();
    document.removeEventListener('keydown', onKey);
    if (app) app.inert = false;
  };

  const close = () => {
    if (activeSheet !== wrap) return;
    wrap.cleanup();
    wrap.remove();
    activeSheet = null;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    onClose?.();
  };

  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) close();
  });
  document.addEventListener('keydown', onKey);
  activeSheet = wrap;

  onMount?.(panel, close);
  panel.querySelector('input, select, textarea, button')?.focus({ preventScroll: true });
  return close;
}

export function closeSheet() {
  // Anche la chiusura "dall'esterno" deve liberare listener e pagina sotto.
  activeSheet?.cleanup?.();
  activeSheet?.remove();
  activeSheet = null;
}

/** Conferma bloccante per le azioni distruttive. */
export function confirmSheet({ title, text, confirmLabel = 'Elimina', danger = true }) {
  return new Promise((resolve) => {
    let answered = false;
    openSheet({
      size: 'sm',
      html: `
        <h2>${esc(title)}</h2>
        <p>${esc(text)}</p>
        <div class="btnrow">
          <button class="btn btn--ghost" data-close type="button">Annulla</button>
          <button class="btn ${danger ? 'btn--danger' : ''}" data-yes type="button">${esc(confirmLabel)}</button>
        </div>`,
      onMount: (panel, close) => {
        panel.querySelector('[data-yes]').addEventListener('click', () => {
          answered = true;
          resolve(true);
          close();
        });
      },
      onClose: () => {
        if (!answered) resolve(false);
      }
    });
  });
}

// ---------- Quantità con − e + ----------

/** Campo numerico con pulsanti grandi: su iPad evita di aprire la tastiera. */
export function stepperHTML({ id, value, step = 10, min = 0, unit = '', label }) {
  return `
    <div class="stepper" data-stepper data-step="${step}" data-min="${min}">
      <button class="stepper__btn" type="button" data-dir="-1" aria-label="Diminuisci">${icon('minus', 22)}</button>
      <label class="stepper__field">
        <span class="sr-only">${esc(label)}</span>
        <input type="number" id="${id}" inputmode="decimal" min="${min}" step="any" value="${value}" />
        ${unit ? `<span aria-hidden="true">${esc(unit)}</span>` : ''}
      </label>
      <button class="stepper__btn" type="button" data-dir="1" aria-label="Aumenta">${icon('plus', 22)}</button>
    </div>`;
}

// Un solo ascoltatore per tutti gli stepper: avvisa con un normale evento input.
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('.stepper__btn');
  if (!btn) return;
  const box = btn.closest('[data-stepper]');
  const input = box.querySelector('input');
  const step = num(box.dataset.step, 1);
  const next = num(input.value) + Number(btn.dataset.dir) * step;
  input.value = Math.max(num(box.dataset.min), Math.round(next * 10) / 10);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
