import { destroyAllCharts } from './charts.js';
import { closeSheet, isSheetOpen } from './ui.js';
import { $, $$, esc } from './utils.js';

const routes = new Map();
let current = null;
let running = 0;
let edited = false; // nella pagina c'è qualcosa di scritto e non salvato
let stale = 0; // timer di un aggiornamento rimandato

export function registerRoute(name, def) {
  routes.set(name, def);
}

export function currentRoute() {
  return current;
}

function routeFromHash() {
  const name = (location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard').toLowerCase();
  return routes.has(name) ? name : 'dashboard';
}

export function navigate(name) {
  if (location.hash === `#/${name}`) return render();
  location.hash = `#/${name}`;
}

export async function render() {
  const name = routeFromHash();
  const def = routes.get(name);
  if (!def) return;

  const token = ++running;
  edited = false;
  clearTimeout(stale);
  // Ridisegnando la stessa sezione (un pasto aggiunto, un altro giorno) il
  // contenuto resta visibile finché i dati nuovi non sono pronti, e la pagina
  // non torna in cima.
  const same = current === name;
  current = name;
  closeSheet();
  if (!same) destroyAllCharts();

  // Vale sia per la nav principale sia per il pulsante Profilo nella topbar.
  $$('[data-route]').forEach((a) =>
    a.setAttribute('aria-current', a.dataset.route === name ? 'page' : 'false')
  );
  $('#view-title').textContent = def.title;
  $('#view-sub').textContent = def.subtitle || '';
  $('#datenav').hidden = !def.usesDate;

  const view = $('#view');
  view.setAttribute('aria-busy', 'true');
  if (!same) {
    view.innerHTML = '<p class="loading">Caricamento…</p>';
    view.scrollTop = 0; // è <main> a scorrere, non la pagina
  }
  // Le view lo controllano dopo ogni attesa: se nel frattempo si è navigato
  // altrove, una risposta lenta non deve sovrascrivere la pagina nuova.
  const alive = () => token === running;

  try {
    await def.render(view, alive);
  } catch (err) {
    if (token !== running) return; // una navigazione più recente ha già preso il controllo
    console.error(err);
    view.innerHTML = `<div class="card"><h2>Non riesco a caricare questa pagina</h2>
      <p>${esc(err.message)}</p>
      <button class="btn btn--sm" type="button" data-retry>Riprova</button></div>`;
    view.querySelector('[data-retry]').addEventListener('click', render);
  } finally {
    if (alive()) view.removeAttribute('aria-busy');
  }
}

/**
 * Dati nuovi arrivati dal server: si ridisegna la sezione che li usa, ma mai
 * sotto le mani di chi sta scrivendo o ha una finestra aperta.
 */
export function refreshFor(source) {
  if (!routes.get(current)?.live?.includes(source)) return;
  clearTimeout(stale);
  const attempt = () => {
    if (edited) return; // i dati sono già in memoria: si vedranno al prossimo disegno
    if (isSheetOpen() || $('#view').contains(document.activeElement?.closest('input, select, textarea'))) {
      stale = setTimeout(attempt, 1500);
      return;
    }
    render();
  };
  stale = setTimeout(attempt, 60);
}

export function startRouter() {
  $('#view').addEventListener('input', () => (edited = true));
  window.addEventListener('hashchange', render);
  if (!location.hash) location.hash = '#/dashboard';
  return render();
}
