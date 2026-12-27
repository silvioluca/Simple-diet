// Service worker minimale: la cache serve SOLO da rete di scorta offline.
//
// Strategia: network-first su tutto ciò che è di origine locale.
// Cache-first sarebbe più veloce ma dopo un aggiornamento servirebbe un
// index.html nuovo insieme a moduli JS vecchi: la pagina si rompe perché
// il codice cerca elementi che non esistono più. Meglio qualche ms in più.
//
// I dati Firestore hanno già la loro persistenza offline nell'SDK. L'SDK stesso e
// la libreria dei grafici arrivano però da CDN: senza una copia locale l'app
// installata non si avvierebbe affatto senza rete. I loro indirizzi contengono
// la versione, quindi non cambiano mai e si possono servire dalla cache.
const VERSION = 'v17';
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
  './js/ideas.js',
  './js/icons.js',
  './js/progress.js',
  './js/encourage.js',
  './js/milestones.js',
  './js/install.js',
  './js/goalsui.js',
  './js/diets.js',
  './js/planimport.js',
  './js/data/foods-base.js',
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
      caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)),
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

  event.respondWith(
    fetch(request)
      .then((res) => {
        // Copia in cache solo le risposte valide, per l'uso offline.
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(request, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        // Offline su una navigazione: serve comunque la shell.
        if (request.mode === 'navigate') return caches.match(SHELL_INDEX);
        return Response.error();
      })
  );
});
