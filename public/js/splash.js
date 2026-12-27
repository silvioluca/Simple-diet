// Frase d'apertura a tutto schermo, che si dissolve sull'app.
//
// È uno script semplice, non un modulo: deve comparire subito, mentre il resto
// si carica dietro. Non allunga l'attesa se non del tempo di leggere la frase, e
// un tocco la salta. app.js chiama sdSplash.ready() quando la pagina è pronta.
(() => {
  const PHRASES = [
    'Un pasto alla volta.',
    'Oggi basta un piccolo passo.',
    'La costanza vale più della perfezione.',
    'Ogni giorno è un buon giorno per ricominciare.',
    'Prenderti cura di te è tempo ben speso.',
    'Piccole scelte, ripetute, cambiano tutto.',
    'Non serve fare tutto. Serve fare qualcosa.',
    'Il tuo ritmo è quello giusto.',
    'Quello che fai oggi, domani sarà più facile.',
    'Mangiare bene è un gesto gentile verso di te.',
    'I progressi veri fanno poco rumore.',
    'Un giorno storto non cancella la strada fatta.',
    'Respira, bevi un bicchiere d’acqua, comincia.',
    'Muoversi un po’ è sempre meglio di niente.',
    'Le abitudini si costruiscono un giorno alla volta.',
    'Conta la direzione, non la velocità.',
    'Sei più avanti di quando hai iniziato.',
    'La forza cresce con la pazienza.',
    'Anche riposare fa parte del percorso.',
    'Scegli oggi qualcosa di cui domani dirai grazie.',
    'Il momento migliore per volerti bene è adesso.',
    'Una buona giornata comincia da una scelta semplice.',
    'Il corpo ricorda ogni gesto di cura.',
    'Fai spazio a ciò che ti fa stare bene.',
    'Non devi correre: devi solo continuare.',
    'Ogni passo conta, anche quello corto.',
    'La tavola è un posto dove volersi bene.',
    'Ascoltati: sai già da dove partire.',
    'Un po’ meglio di ieri è già tantissimo.',
    'Con calma si arriva lontano.'
  ];
  const READ_MS = 2200; // tempo per leggere, dissolvenza d'ingresso compresa
  const FADE_MS = 600;
  const AWAY_MS = 60 * 60 * 1000; // dopo un'ora in secondo piano è una nuova apertura

  const box = document.getElementById('boot');
  const text = box.querySelector('p');
  let ready = false;
  let skipped = false;
  let shownAt = 0;
  let timer = 0;
  let hiddenAt = 0;

  function pick() {
    let last = -1;
    try {
      last = Number(localStorage.getItem('sd:frase') ?? -1);
    } catch {
      // Senza memoria locale la frase può ripetersi: non è un problema.
    }
    let i = Math.floor(Math.random() * PHRASES.length);
    if (i === last) i = (i + 1) % PHRASES.length;
    try {
      localStorage.setItem('sd:frase', String(i));
    } catch {
      // vedi sopra
    }
    return PHRASES[i];
  }

  function show() {
    clearTimeout(timer);
    text.textContent = pick();
    skipped = false;
    shownAt = Date.now();
    box.classList.remove('is-out');
    box.hidden = false;
    settle();
  }

  function settle() {
    if (!ready || box.hidden) return;
    clearTimeout(timer);
    const wait = skipped ? 0 : Math.max(0, READ_MS - (Date.now() - shownAt));
    timer = setTimeout(() => {
      box.classList.add('is-out');
      timer = setTimeout(() => (box.hidden = true), FADE_MS);
    }, wait);
  }

  box.addEventListener('click', () => {
    if (box.classList.contains('is-out')) return;
    skipped = true;
    settle();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (ready && hiddenAt && Date.now() - hiddenAt > AWAY_MS) show();
  });

  window.sdSplash = {
    ready() {
      ready = true;
      settle();
    }
  };
  show();
})();
