// Installazione dell'app sul dispositivo.
//
// Su iPad e iPhone nessun sito può avviare l'installazione da solo: Safari la
// permette solo dal menu Condividi. Qui la si spiega passo per passo. Dove il
// browser lo consente (Chrome, Edge, Android) il pulsante installa davvero.
import { openSheet } from './ui.js';
import { icon } from './icons.js';
import { toast } from './utils.js';

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  toast('App installata', 'ok');
  syncInstallButtons();
});

export function isInstalled() {
  return (
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
  );
}

/** iPadOS si presenta come un Mac: lo tradisce lo schermo touch. */
function device() {
  const ua = navigator.userAgent;
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  return 'altro';
}

/** I pulsanti di installazione spariscono quando l'app è già installata. */
export function syncInstallButtons() {
  document.querySelectorAll('[data-install]').forEach((b) => (b.hidden = isInstalled()));
}

function step(n, ico, html) {
  return `<li class="steps__item"><span class="steps__n">${n}</span><span class="steps__txt">${html}</span><span class="steps__ico">${icon(ico, 22)}</span></li>`;
}

export async function openInstall() {
  if (deferredPrompt) {
    const prompt = deferredPrompt;
    deferredPrompt = null; // si può usare una volta sola
    await prompt.prompt();
    return;
  }

  const where = device();
  const apple = where !== 'altro';
  const name = apple ? where : 'iPad';
  openSheet({
    size: 'md',
    label: `Installa su ${name}`,
    html: `
      <header class="picker__head">
        <div><h2>Installa su ${name}</h2>
          <p class="picker__sub">Icona nella schermata Home, schermo intero e avvio anche senza rete</p></div>
        <button class="iconbtn" data-close type="button" aria-label="Chiudi">${icon('x')}</button>
      </header>
      ${apple ? '' : `<p class="note">Apri questo indirizzo con Safari sull’iPad: <b>${location.host}</b></p>`}
      <ol class="steps">
        ${step(1, 'share', 'In Safari tocca <b>Condividi</b>. Se non lo vedi, è dentro il pulsante con i tre puntini.')}
        ${step(2, 'square-plus', 'Scorri l’elenco e scegli <b>Aggiungi alla schermata Home</b>.')}
        ${step(3, 'check', 'Lascia attivo <b>Apri come app web</b>, se compare, e tocca <b>Aggiungi</b>.')}
      </ol>
      <p class="stat__hint">Al primo avvio dall’icona ti verrà chiesto di nuovo l’accesso con Google. I dati sono gli stessi.</p>
      <button class="btn" data-close type="button">Ho capito</button>`
  });
}

export function initInstall() {
  syncInstallButtons();
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-install]')) openInstall();
  });
}
