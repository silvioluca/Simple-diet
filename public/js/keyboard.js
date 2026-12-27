// Tastiera a schermo di iPad e iPhone.
//
// Su iOS la tastiera NON riduce la pagina: le passa sopra. `visualViewport` dà
// l'area rimasta visibile; qui la si passa al foglio di stile (--vv-h, --vv-top),
// così app e finestre si accorciano, e si riporta in vista il campo in uso.
// In orizzontale restano circa 300 px: con la classe `kb-low` si nasconde ciò
// che mentre si scrive non serve.
const FIELD = 'input, textarea, select';
const LOW = 520;
const GAP = 12;

const isField = (el) => Boolean(el?.matches?.(FIELD)) && !['checkbox', 'radio'].includes(el.type);

function scrollParent(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** Porta il campo, con la sua etichetta, dentro la parte visibile. */
function reveal(el) {
  // Un campo può stare in un riquadro che scorre dentro un altro che scorre.
  for (let box = scrollParent(el); box; box = scrollParent(box)) {
    const target = (el.closest('.field, .search, .stepper') || el).getBoundingClientRect();
    const area = box.getBoundingClientRect();
    if (target.top < area.top + GAP) box.scrollTop -= area.top + GAP - target.top;
    else if (target.bottom > area.bottom - GAP) box.scrollTop += target.bottom - area.bottom + GAP;
  }
}

export function initKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;

  const apply = () => {
    const el = document.activeElement;
    // Con lo zoom a due dita l'area visibile è piccola per scelta, non per la tastiera.
    const open = isField(el) && vv.scale < 1.05 && root.clientHeight - vv.height > 40;
    root.classList.toggle('kb', open);
    root.classList.toggle('kb-low', open && vv.height < LOW);
    if (!open) {
      root.style.removeProperty('--vv-h');
      root.style.removeProperty('--vv-top');
      return;
    }
    root.style.setProperty('--vv-h', `${Math.round(vv.height)}px`);
    root.style.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`);
    reveal(el);
  };

  vv.addEventListener('resize', apply);
  vv.addEventListener('scroll', apply);
  document.addEventListener('focusin', () => requestAnimationFrame(apply));
  document.addEventListener('focusout', () => requestAnimationFrame(apply));
}
