/**
 * 07 — Our Prayer for You. The candle is already lit when DAD arrives. The introduction, then the
 * prayer a line at a time in the candle's light; the flame grows with every line; "In Jesus' name,
 * Amen." Holding the button still brightens the flame.
 */
import { gsap } from 'gsap';
import { fx } from '../core/fx';
import { sceneP } from '../core/scroll';
import { bus } from '../core/bus';
import { h } from '../core/dom';
import { picture, entry } from '../core/assets';
import { section, onProgress, crossing, MQ, type SceneModule } from './kit';

/** Lit on arrival: E2's GL flame ignites from ~.5, the CSS flame is visible from 0. */
const FLAME_MIN = 0.62;
/** Scene progress: lines run from A to B, one at a time; the Amen lands at AMEN. */
const A = 0.06, B = 0.8, AMEN = 0.84;

export const prayer: SceneModule = {
  id: 'prayer',
  title: 'Our Prayer for You',
  layout: 'sticky',
  available: () => true,

  build({ story }) {
    const s = story.prayer;
    const el = section('prayer', s.title, 'sticky', [5, 5]);
    const lines = [
      ...s.intro.map((t) => h('p', { class: 'pr-line pr-line--intro display-s' }, t)),
      ...s.lines.map((t) => h('p', { class: 'pr-line display-m' }, t)),
    ];
    el.append(
      h(
        'div',
        { class: 'stage' },
        // The congregation, hands raised, barely there; with no such still the room is simply dark.
        entry(s.still) ? h('div', { class: 'bg pr-faces', 'aria-hidden': 'true' }, picture(s.still, { alt: '', sizes: '100vw', cls: 'cover' })) : null,
        h('div', { class: 'pr-flame', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')),
        h('h2', { id: 'prayer-h', class: 'caps pr-title' }, s.title),
        h('div', { class: 'pr-lines' }, lines, h('p', { class: 'pr-amen display-l' }, s.amen)),
        h('button', { type: 'button', class: 'btn btn--ghost pr-hold', 'aria-pressed': 'false' }, 'Hold to brighten the flame'),
        h('div', { class: 'pr-anchor', 'data-line': 'prayer:0' }),
      ),
    );
    return el;
  },

  mount({ mm }, el) {
    const q = gsap.utils.selector(el);
    // The flame grows with the prayer: from lit to full by the Amen.
    const setFlame = (p: number) => {
      const v = FLAME_MIN + Math.min(1, p / AMEN) * (1 - FLAME_MIN);
      el.style.setProperty('--flame', v.toFixed(3));
      fx.stage?.flame(v);
    };
    el.style.setProperty('--flame', String(FLAME_MIN));
    bus.on('scene:enter', ({ id }) => id === 'prayer' && setFlame(sceneP('prayer')));
    const amen = crossing(AMEN, () => fx.sfx('amen'));

    mm.add({ motion: MQ.motion, rm: MQ.rm }, (c) => {
      const { rm } = c.conditions as { rm: boolean };
      const lines = q('.pr-line');
      const slot = (B - A) / lines.length;
      gsap.set([...lines, ...q('.pr-amen')], { autoAlpha: 0 });
      const tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
      tl.from(q('.pr-title'), { autoAlpha: 0, y: 12, duration: 0.03 }, 0.01);
      lines.forEach((l, i) => {
        const at = A + i * slot;
        if (rm) tl.to(l, { autoAlpha: 1, duration: 0.01 }, at).to(l, { autoAlpha: 0, duration: 0.01 }, at + slot * 0.85);
        else
          tl.fromTo(l, { autoAlpha: 0, y: 26, filter: 'blur(6px)' }, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: slot * 0.3, ease: 'power2.out' }, at)
            .to(l, { autoAlpha: 0, y: -22, filter: 'blur(5px)', duration: slot * 0.22, ease: 'power1.in' }, at + slot * 0.76);
      });
      tl.fromTo(q('.pr-amen'), { autoAlpha: 0, y: 20, scale: rm ? 1 : 0.96 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.06, ease: 'power2.out' }, AMEN)
        .to(q('.pr-hold'), { autoAlpha: 0, duration: 0.04 }, AMEN)
        .to({}, { duration: 0.01 }, 1);
      const off = onProgress('prayer', (p) => {
        tl.progress(p);
        setFlame(p);
        amen(p);
        fx.scene('prayer', p);
      });
      return () => {
        off();
        tl.kill();
      };
    });

    // An optional hold only brightens the flame.
    const hold = el.querySelector<HTMLButtonElement>('.pr-hold')!;
    const set = (on: boolean) => {
      hold.setAttribute('aria-pressed', String(on));
      el.classList.toggle('is-held', on);
      bus.emit('prayer:hold', { on });
    };
    hold.addEventListener('pointerdown', () => set(true));
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => hold.addEventListener(t, () => set(false)));
    hold.addEventListener('keydown', (e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), set(true)));
    hold.addEventListener('keyup', () => set(false));
    hold.addEventListener('contextmenu', (e) => e.preventDefault());
  },

  beats: ({ story }) => {
    const n = story.prayer.intro.length + story.prayer.lines.length;
    return [...Array.from({ length: n }, (_, i) => ({ scroll: A + (i + 0.55) * ((B - A) / n), dur: 4 })), { scroll: 0.9, dur: 3 }, { wait: 4 }, { scroll: 1, dur: 2 }];
  },
};
