/** Persistent UI: Chapters, Explore the Gift, sound toggle, Skip to the Film, the director pill, a live region. */
import { bus, SCENE_ORDER, type SceneId } from './bus';
import { h, icon } from './dom';
import { fx } from './fx';
import { jumpTo, hasScene, scrollY_ } from './scroll';
import type { Director } from './director';
import type { SceneModule } from '../scenes/kit';

export interface ChromeOpts {
  scenes: SceneModule[];
  onSound: (on: boolean) => void;
  onArchive: () => void;
  director: () => Director | null;
}

export function mountChrome(o: ChromeOpts) {
  const root = document.getElementById('chrome')!;
  const live = h('p', { class: 'sr-only', 'aria-live': 'polite', id: 'live' });

  /* Chapters */
  const list = h(
    'ol',
    { class: 'ch-list', role: 'list' },
    o.scenes
      .filter((s) => hasScene(s.id))
      .map((s, i) =>
        h(
          'li',
          null,
          h(
            'button',
            { type: 'button', class: 'ch-item', 'data-id': s.id },
            h('span', { class: 'ch-num caps-s' }, String(i + 1).padStart(2, '0')),
            h('span', { class: 'ch-name' }, s.title),
          ),
        ),
      ),
  );
  const dlg = h(
    'dialog',
    { class: 'ch-dialog', 'aria-labelledby': 'ch-h', 'data-lenis-prevent': '' },
    h('div', { class: 'ch-head' }, h('h2', { id: 'ch-h', class: 'caps' }, 'Chapters'), h('button', { type: 'button', class: 'icon-btn ch-close', 'aria-label': 'Close chapters', html: icon.close })),
    list,
    h('a', { href: '#archive', class: 'btn btn--ghost ch-archive', 'data-action': 'archive' }, 'Explore the Gift'),
  ) as HTMLDialogElement;
  const chBtn = h('button', { type: 'button', class: 'chrome-btn chrome-chapters', 'aria-haspopup': 'dialog' }, 'Chapters');
  chBtn.addEventListener('click', () => {
    o.director()?.pause('user');
    dlg.showModal();
  });
  /* Close on the X, on a tap outside the panel (a click on ::backdrop targets the dialog
     itself, outside its box), and on Escape (native). Focus goes back to the Chapters button,
     unless a chapter was chosen, in which case the walk takes it from there. */
  let jumped = false;
  dlg.querySelector('.ch-close')!.addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) dlg.close();
  });
  dlg.addEventListener('close', () => {
    if (!jumped) chBtn.focus({ preventScroll: true });
    jumped = false;
  });
  list.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.ch-item');
    if (!b) return;
    jumped = true;
    dlg.close();
    jumpTo(b.dataset.id as SceneId);
  });

  /* Explore the Gift */
  const archive = h('a', { href: '#archive', class: 'chrome-btn chrome-archive', 'data-action': 'archive' }, 'Explore the Gift');

  /* Sound */
  const sound = h('button', { type: 'button', class: 'icon-btn chrome-sound', 'aria-pressed': 'false', 'aria-label': 'Sound' });
  const paintSound = (on: boolean) => {
    sound.innerHTML = on ? icon.soundOn : icon.soundOff;
    sound.setAttribute('aria-pressed', String(on));
    sound.setAttribute('aria-label', on ? 'Mute' : 'Turn the sound on');
  };
  paintSound(fx.mode.sound);
  sound.addEventListener('click', () => o.onSound(!fx.mode.sound));
  bus.on('mode', (m) => paintSound(m.sound));

  /* Skip to the Film */
  const skip = h('button', { type: 'button', class: 'chrome-btn chrome-skip' }, 'Skip to the Film');
  skip.addEventListener('click', () => {
    o.director()?.pause('user');
    jumpTo('film');
  });
  const doors = SCENE_ORDER.indexOf('film');

  /* Director pill */
  const pill = h('button', { type: 'button', class: 'dir-pill', hidden: true });
  const paintPill = () => {
    const d = o.director();
    const st = d?.state ?? 'idle';
    pill.hidden = st === 'idle' || st === 'done';
    if (st === 'walking') pill.innerHTML = `${icon.pause}<span>Pause</span>`;
    else if (st === 'paused') pill.innerHTML = `${icon.play}<span>${d?.blocked ? 'Tap to continue with sound' : 'Continue walking'}</span>`;
    pill.dataset.state = st;
  };
  pill.addEventListener('click', () => {
    const d = o.director();
    if (!d) return;
    if (d.state === 'walking') d.pause('user');
    else d.resume();
  });
  bus.on('director', paintPill);

  bus.on('scene:enter', ({ id }) => {
    const i = SCENE_ORDER.indexOf(id);
    skip.hidden = i >= doors;
    list.querySelectorAll('.ch-item').forEach((b) => b.toggleAttribute('aria-current', (b as HTMLElement).dataset.id === id));
    const title = o.scenes.find((s) => s.id === id)?.title ?? '';
    live.textContent = o.director()?.state === 'walking' ? `Walking: ${title}` : '';
    root.dataset.scene = id;
  });

  root.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('[data-action="archive"]');
    if (a) {
      e.preventDefault();
      dlg.open && dlg.close();
      o.director()?.pause('user');
      o.onArchive();
    }
  });

  root.append(
    h('div', { class: 'chrome-top' }, chBtn, h('div', { class: 'chrome-right' }, archive, sound)),
    h('div', { class: 'chrome-bottom' }, skip, pill),
    dlg,
    live,
  );
  tuckOnScroll(root, dlg);
}

/**
 * The buttons step aside while DAD scrolls down and come back on the way up, like a phone
 * browser's address bar (from CodeLikeAkin's rebuild round). Driven by the site's own scroll
 * signal, never its own listener; the motion is CSS (`#chrome[data-tucked]` in chrome.css).
 * Always shown: at the top, at the very end, after a stop near the end, while anything in the
 * chrome has focus, while Chapters is open, and after a chapter jump. The director pill never tucks.
 */
function tuckOnScroll(root: HTMLElement, dlg: HTMLDialogElement) {
  const TOP = 48; // px from the top that always shows the buttons
  const DOWN = 28; // px of steady downward scroll before they tuck
  const UP = 10; // px of upward scroll before they come back
  let lastY = scrollY_();
  let run = 0; // signed distance travelled in the current direction
  let tucked = false;
  let held = false; // focus inside, or Chapters open
  let jumping = false;
  let idle: number | undefined;

  const set = (t: boolean) => {
    if (held || jumping) t = false;
    if (t === tucked) return;
    tucked = t;
    root.toggleAttribute('data-tucked', t);
  };
  const maxY = () => Math.max(0, document.documentElement.scrollHeight - innerHeight);

  bus.on('scroll:velocity', () => {
    const y = scrollY_();
    const dy = y - lastY;
    lastY = y;
    // Lenis eases out over a long tail of sub-pixel steps; treat those as stopped.
    if (jumping || Math.abs(dy) < 1) return;
    const end = maxY();
    if (y <= TOP || y >= end - 2) return set(false);
    run = Math.sign(dy) === Math.sign(run) ? run + dy : dy;
    if (run > DOWN) set(true);
    else if (run < -UP) set(false);
    // A stop near the end brings them back (the last screen and a half: the credits).
    clearTimeout(idle);
    idle = window.setTimeout(() => {
      run = 0; // a pause starts a fresh gesture
      if (scrollY_() >= maxY() - innerHeight * 1.5) set(false);
    }, 220);
  });

  const hold = () => {
    held = root.contains(document.activeElement) || dlg.open;
    if (held) set(false);
  };
  root.addEventListener('focusin', hold);
  root.addEventListener('focusout', () => setTimeout(hold, 0));
  new MutationObserver(hold).observe(dlg, { attributes: true, attributeFilter: ['open'] });

  bus.on('nav:jump', ({ phase }) => {
    jumping = phase === 'start';
    if (jumping) return set(false);
    lastY = scrollY_();
    run = 0;
  });
}
