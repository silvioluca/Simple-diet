import { watchAuth, login } from './auth.js';
import { state, setUser, refreshState, preloadRest, onDataChange } from './store.js';
import { registerRoute, startRouter, render, refreshFor } from './router.js';
import { renderDashboard } from './views/dashboard.js';
import { renderMeals } from './views/meals.js';
import { renderDiet } from './views/diet.js';
import { renderMeasures } from './views/measures.js';
import { renderProfile } from './views/profile.js';
import { renderRecipes } from './views/recipes.js';
import { renderGoals } from './views/goals.js';
import { renderTraining } from './views/training.js';
import { initInstall } from './install.js';
import { initKeyboard } from './keyboard.js';
import { icon } from './icons.js';
import { $, $$, toISODate, fromISODate, addDays, formatDateLong, toast } from './utils.js';

// ---------- Icone della struttura ----------

$$('[data-icon]').forEach((el) => {
  el.innerHTML = icon(el.dataset.icon, 22);
});

// ---------- Rotte ----------

registerRoute('dashboard', {
  live: ['user', 'entries', 'measures', 'workouts'],
  title: 'Riepilogo',
  usesDate: true,
  render: renderDashboard
});
registerRoute('pasti', {
  live: ['user', 'entries', 'measures'],
  title: 'Pasti',
  usesDate: true,
  render: renderMeals
});
registerRoute('ricette', {
  live: ['recipes'],
  title: 'Ricette',
  subtitle: 'Idee pronte e ricette tue',
  usesDate: false,
  render: renderRecipes
});
registerRoute('dieta', {
  live: ['user'],
  title: 'Dieta',
  subtitle: 'Diete mensili e piano settimanale',
  usesDate: false,
  render: renderDiet
});
registerRoute('allenamento', {
  live: ['user', 'workouts', 'entries', 'measures'],
  title: 'Allenamento',
  usesDate: true,
  render: renderTraining
});
registerRoute('misure', {
  live: ['user', 'measures'],
  title: 'Misure corporee',
  usesDate: true,
  render: renderMeasures
});
registerRoute('obiettivi', {
  live: ['user', 'entries', 'measures'],
  title: 'Obiettivi',
  subtitle: 'Il tuo percorso e i traguardi raggiunti',
  usesDate: false,
  render: renderGoals
});
registerRoute('profilo', {
  live: ['user'],
  title: 'Profilo',
  subtitle: 'Dati personali, fabbisogno e account',
  usesDate: false,
  render: renderProfile
});

// ---------- Selettore data ----------

const dateInput = $('#date-input');

function setDate(iso) {
  state.selectedDate = iso;
  dateInput.value = iso;
  localStorage.setItem('sd:date', iso);
  syncToday();
  render();
}

/** "Oggi" serve solo quando si sta guardando un altro giorno. */
function syncToday() {
  $('#today-btn').disabled = state.selectedDate === toISODate();
}

function initDateNav() {
  // La data non persiste tra i giorni: se l'ultima sessione era ieri, si riparte da oggi.
  const stored = localStorage.getItem('sd:date');
  state.selectedDate = stored && stored >= toISODate() ? stored : toISODate();
  dateInput.value = state.selectedDate;
  dateInput.max = addDays(toISODate(), 1);
  syncToday();

  dateInput.addEventListener('change', () => {
    if (dateInput.value) setDate(dateInput.value);
  });

  $('#datenav').addEventListener('click', (e) => {
    const step = e.target.closest('[data-date-step]');
    if (step) setDate(addDays(state.selectedDate, Number(step.dataset.dateStep)));
  });

  $('#today-btn').addEventListener('click', () => setDate(toISODate()));

  // Swipe orizzontale per cambiare giorno (comodo su iPad).
  let startX = 0;
  let startY = 0;
  let scorre = false; // il gesto è partito su qualcosa che scorre in orizzontale
  const main = $('#view');
  main.addEventListener(
    'touchstart',
    (e) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      const box = e.target.closest?.('.tablewrap, .chips--days');
      scorre = Boolean(box && box.scrollWidth > box.clientWidth);
    },
    { passive: true }
  );
  main.addEventListener(
    'touchend',
    (e) => {
      if (scorre) return;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 90 && Math.abs(dy) < 50 && !$('#datenav').hidden) {
        setDate(addDays(state.selectedDate, dx < 0 ? 1 : -1));
      }
    },
    { passive: true }
  );
}

// ---------- Ritorno in primo piano ----------

// Installata sull'iPad l'app resta aperta per giorni: i dati si riallineano da
// soli e, se è cambiata la data mentre si guardava "oggi", si passa al nuovo oggi.
let lastToday = toISODate();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !booted) return;
  const today = toISODate();
  if (today === lastToday) return;
  const wasToday = state.selectedDate === lastToday;
  lastToday = today;
  dateInput.max = addDays(today, 1);
  if (wasToday) setDate(today);
  else syncToday();
});

// ---------- Sottotitolo con la data corrente ----------

function syncSubtitle() {
  const sub = $('#view-sub');
  if ($('#datenav').hidden) return;
  const long = formatDateLong(state.selectedDate);
  const full = fromISODate(state.selectedDate).toLocaleDateString('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
  sub.textContent = long === full ? full : `${long}, ${full}`;
}
new MutationObserver(syncSubtitle).observe($('#view'), { childList: true });

// ---------- Avvio ----------

let booted = false;

/** Chiude la frase d'apertura (splash.js); se non è stata caricata, toglie lo schermo. */
function dissolveSplash() {
  if (window.sdSplash) window.sdSplash.ready();
  else $('#boot').hidden = true;
}

watchAuth(async (user, reason) => {
  const gate = $('#gate');
  const app = $('#app');
  const msg = $('#gate-msg');

  if (!user) {
    app.hidden = true;
    gate.hidden = false;
    dissolveSplash();
    msg.textContent =
      reason === 'not-allowed'
        ? 'Questo account Google non è autorizzato ad accedere all’app.'
        : '';
    return;
  }

  setUser(user.uid);
  state.user = user;
  gate.hidden = true;
  app.hidden = false;
  // Nel pulsante Profilo mostro solo il nome proprio: la topbar è stretta.
  $('#profile-name').textContent = (user.displayName || 'Profilo').split(' ')[0];
  // L'icona resta finché la foto non è caricata: senza rete non compare un'immagine rotta.
  const avatar = $('#avatar');
  avatar.innerHTML = icon('user', 18);
  if (user.photoURL) {
    const img = Object.assign(new Image(), { alt: '' });
    img.onload = () => avatar.replaceChildren(img);
    img.src = user.photoURL;
  }

  try {
    await refreshState();
  } catch (err) {
    toast(`Impossibile leggere i dati: ${err.message}`, 'error');
  }

  if (!booted) {
    booted = true;
    initDateNav();
    onDataChange(refreshFor);
    // La frase d'apertura si dissolve sulla pagina già pronta, ma non aspetta
    // all'infinito se la rete è lenta.
    setTimeout(dissolveSplash, 3000);
    await startRouter();
    dissolveSplash();
    setTimeout(preloadRest, 800);
  } else {
    await render();
  }
  syncSubtitle();
});

$('#login-btn').addEventListener('click', async () => {
  const msg = $('#gate-msg');
  msg.textContent = '';
  try {
    await login();
  } catch (err) {
    msg.textContent = `Accesso non riuscito: ${err.message}`;
  }
});

// ---------- Tastiera ----------

initKeyboard();

const CAMPI = 'input, textarea, select';

/**
 * Su iPad la tastiera resta aperta anche toccando fuori dal campo, perché il
 * fuoco non si sposta da solo. La si chiude togliendo il fuoco.
 *
 * Si agisce sul `click`, non sul `pointerdown`: alla chiusura della tastiera
 * il contenuto si ridispone, e togliendo il fuoco *prima* che il bersaglio sia
 * stato deciso il tocco finirebbe sull'elemento sbagliato.
 */
document.addEventListener(
  'click',
  (e) => {
    const attivo = document.activeElement;
    if (!attivo || !attivo.matches?.(CAMPI)) return;
    // Un `label` porta il fuoco al proprio campo: non è un tocco "fuori".
    if (e.target.closest(`${CAMPI}, label`)) return;
    attivo.blur();
  },
  true
);

// Anche scorrere un elenco chiude la tastiera: è il gesto con cui si cerca la
// voce giusta, e a schermo pieno la tastiera copre metà dei risultati.
document.addEventListener(
  'touchmove',
  () => {
    const attivo = document.activeElement;
    if (attivo?.matches?.(CAMPI)) attivo.blur();
  },
  { passive: true, capture: true }
);

// ---------- Immagini non raggiungibili ----------

// Una foto che non carica lascerebbe il glifo di immagine spezzata sopra la
// copertina generata. La si toglie e resta l'icona del piatto.
// L'evento `error` non fa bubbling: serve la fase di cattura.
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.classList.contains('cover__img')) img.remove();
  },
  true
);

// ---------- Installazione e service worker ----------

initInstall();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Relativo alla pagina: funziona anche servito da una sottocartella.
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {});
  });
}
