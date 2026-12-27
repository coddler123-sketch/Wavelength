// Replaces the browser's slow title tooltips: same source (the title attribute),
// but shown quickly, in the app's look and also on keyboard focus.
const SHOW_DELAY_MS = 350;
const GAP = 6;

const tip = document.createElement('div');
tip.className = 'tooltip';
tip.setAttribute('role', 'tooltip');
tip.popover = 'manual'; // top layer, so dialogs never cover it
document.body.appendChild(tip);

let target = null;
let text = '';
let timer = null;

function place() {
  const r = target.getBoundingClientRect();
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  const left = Math.max(GAP, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - GAP));
  let top = r.bottom + GAP;
  if (top + h > window.innerHeight - GAP) top = r.top - h - GAP;
  tip.style.left = `${left}px`;
  tip.style.top = `${Math.max(GAP, top)}px`;
}

function close() {
  clearTimeout(timer);
  if (tip.matches(':popover-open')) tip.hidePopover();
}

function release() {
  close();
  if (target && !target.title) target.title = text;
  target = null;
}

function open(el, delay) {
  if (el === target) return;
  release();
  if (!el?.title) return;
  target = el;
  text = el.title;
  el.removeAttribute('title'); // suppresses the native tooltip while ours is in charge
  timer = setTimeout(() => {
    if (!target?.isConnected) return;
    tip.textContent = text;
    tip.showPopover();
    place();
  }, delay);
}

document.addEventListener('pointerover', (e) => {
  if (target?.contains(e.target)) return;
  open(e.target.closest('[title]'), SHOW_DELAY_MS);
});
document.addEventListener('pointerleave', release);
document.addEventListener('focusin', (e) => {
  if (e.target.matches('button:focus-visible[title]')) open(e.target, 0);
});
document.addEventListener('focusout', release);
document.addEventListener('pointerdown', close, true);
document.addEventListener('wheel', close, { capture: true, passive: true });
document.addEventListener('keydown', close, true);
window.addEventListener('blur', release);
