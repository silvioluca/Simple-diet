// Service worker: l'app parte dalla copia sul dispositivo, senza aspettare la rete.
//
// Il rischio di servire dalla cache è mescolare un index.html nuovo con moduli
// vecchi. Per evitarlo i file si sostituiscono solo tutti insieme: dopo ogni
// avvio si riscarica l'intero elenco in sottofondo e, se non manca nulla, si
// scambia la copia. Una versione nuova si vede quindi dall'avvio successivo,
// anche se ci si dimentica di aumentare VERSION.
//
// I dati Firestore hanno già la loro persistenza offline nell'SDK. L'SDK stesso e
// la libreria dei grafici arrivano però da CDN: i loro indirizzi contengono la
// versione, quindi non cambiano mai e si possono tenere per sempre.
const VERSION = 'v23';
const SHELL = `simple-diet-shell-${VERSION}`;

// La cartella in cui vive il service worker: '/' su Firebase Hosting,
// '/nome-repo/' su GitHub Pages. Tutto il resto si calcola da qui.
const BASE = new URL('./', self.location).pathname;
const SHELL_INDEX = BASE + 'index.html';

// Relativi al service worker: valgono in radice e in sottocartella.
const SHELL_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/auth.js',
  './js/charts.js',
  './js/config.js',
  './js/firebase-init.js',
  './js/foodsearch.js',
  './js/foodpicker.js',
  './js/portions.js',
  './js/weeks.js',
  './js/amount.js',
  './js/ideas.js',
  './js/icons.js',
  './js/progress.js',
  './js/encourage.js',
  './js/milestones.js',
  './js/install.js',
  './js/keyboard.js',
  './js/goalsui.js',
  './js/diets.js',
  './js/planimport.js',
  './js/data/foods-base.js',
  './js/data/dishes.js',
  './js/data/combos.js',
  './js/data/cooked.js',
  './js/data/measures.js',
  './js/data/recipe-ideas.js',
  './js/data/monthly-diets.js',
  './js/off.js',
  './js/router.js',
  './js/store.js',
  './js/ui.js',
  './js/utils.js',
  './js/views/dashboard.js',
  './js/views/meals.js',
  './js/views/diet.js',
  './js/views/measures.js',
  './js/views/profile.js',
  './js/views/recipes.js',
  './js/views/goals.js',
  './js/views/training.js',
  './js/training.js',
  './js/splash.js',
  './js/reactions.js',
  './js/nutrition.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/apple-touch-icon.png'
];

const FIREBASE = 'https://www.gstatic.com/firebasejs/11.2.0/';
const CDN = 'simple-diet-cdn-1';
const CDN_FILES = [
  `${FIREBASE}firebase-app.js`,
  `${FIREBASE}firebase-auth.js`,
  `${FIREBASE}firebase-firestore.js`,
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES.map((f) => new Request(f, { cache: 'reload' })))),
      // Se una CDN non risponde l'app si installa lo stesso: ci si riprova
      // alla prima richiesta (vedi fetch).
      caches.open(CDN).then((cache) => Promise.allSettled(CDN_FILES.map((f) => cache.add(f))))
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== CDN).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function fromCdn(href) {
  const cache = await caches.open(CDN);
  const cached = await cache.match(href);
  if (cached) return cached;
  const res = await fetch(href, { mode: 'cors' });
  if (res.ok) await cache.put(href, res.clone());
  return res;
}

// In sviluppo si vuole sempre il file appena salvato.
const DEV = ['localhost', '127.0.0.1'].includes(self.location.hostname);

let refreshing = null;

/** Riscarica tutti i file e scambia la copia solo se sono arrivati tutti. */
function refreshShell() {
  refreshing ??= (async () => {
    await new Promise((resolve) => setTimeout(resolve, 4000)); // prima l'app, poi noi
    const files = await Promise.all(
      SHELL_FILES.map(async (f) => {
        const res = await fetch(f, { cache: 'no-cache' });
        if (!res.ok) throw new Error(f);
        return [f, res];
      })
    );
    const cache = await caches.open(SHELL);
    await Promise.all(files.map(([f, res]) => cache.put(f, res)));
  })()
    .catch(() => {}) // senza rete resta la copia che c'è
    .finally(() => (refreshing = null));
  return refreshing;
}

async function fromShell(request) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(request.mode === 'navigate' ? SHELL_INDEX : request, { ignoreSearch: true });
  if (cached && !DEV) return cached;
  try {
    return await fetch(request);
  } catch {
    return cached || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (CDN_FILES.includes(url.href)) {
    event.respondWith(fromCdn(url.href));
    return;
  }
  // Dati Firebase, Google e Open Food Facts devono sempre passare dalla rete,
  // e così le pagine di accesso che Firebase Hosting serve sotto /__/.
  if (url.origin !== self.location.origin || url.pathname.startsWith('/__/')) return;

  event.respondWith(fromShell(request));
  if (request.mode === 'navigate' && !DEV) event.waitUntil(refreshShell());
});
