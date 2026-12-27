// Una faccina sale dal basso e sfuma quando si aggiunge o si completa qualcosa.
//
// Solo rinforzo positivo: chi elimina, annulla o corregge non la chiama.
// È decorativa: il messaggio di conferma resta il `toast`, letto anche dai lettori
// di schermo. Non riceve tocchi e non blocca nulla.
const FACES = {
  pasto: ['😋', '🥗', '👏', '💚', '🍎'],
  piano: ['🗓️', '👌', '✨'],
  ricetta: ['🍲', '😋', '✨'],
  misura: ['📏', '👍', '🙌'],
  obiettivo: ['🎯', '🚀', '🙌'],
  allenamento: ['💪', '🔥', '👏'],
  passi: ['👟', '🚶', '👏'],
  mobilita: ['🧘', '😌', '🌿'],
  giornata: ['🎉', '🤩', '🌟'],
  traguardo: ['🏆', '🥳', '🎉'],
  fatto: ['👍', '😊', '👌']
};

const last = {};

/** `kind` è una chiave di FACES; la stessa faccina non esce due volte di fila. */
export function react(kind) {
  const faces = FACES[kind] || FACES.fatto;
  const choices = faces.filter((f) => f !== last[kind]);
  const face = choices[Math.floor(Math.random() * choices.length)];
  last[kind] = face;

  const el = document.createElement('div');
  el.className = 'reaction';
  el.setAttribute('aria-hidden', 'true');
  el.textContent = face;
  document.body.append(el);
  if (!el.animate) return el.remove();

  // Con la tastiera aperta "il basso" è il suo bordo superiore.
  const vv = window.visualViewport;
  const height = vv?.height || window.innerHeight;
  el.style.top = `${(vv?.offsetTop || 0) + height}px`;
  // Se ne partono due insieme (pasto e traguardo) non si coprono.
  const side = document.querySelectorAll('.reaction').length > 1 ? 96 : 0;
  const at = (rise, scale, turn = 0) =>
    `translate(calc(-50% + ${side}px), ${-Math.round(rise * height)}px) scale(${scale}) rotate(${turn}deg)`;

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frames = calm
    ? [
        { opacity: 0, transform: at(0.4, 1) },
        { opacity: 1, transform: at(0.4, 1), offset: 0.2 },
        { opacity: 1, transform: at(0.4, 1), offset: 0.7 },
        { opacity: 0, transform: at(0.4, 1) }
      ]
    : [
        { opacity: 0, transform: at(0, 0.6, -8) },
        { opacity: 1, transform: at(0.2, 1, 6), offset: 0.25 },
        { opacity: 1, transform: at(0.38, 1.1, -4), offset: 0.6 },
        { opacity: 0, transform: at(0.55, 1.15, 0) }
      ];
  const run = el.animate(frames, { duration: calm ? 1400 : 1900, easing: 'ease-out', fill: 'both' });
  run.onfinish = run.oncancel = () => el.remove();
}
