/**
 * 08 — Our Prayer for You. The candle is already lit when DAD arrives. The introduction, then the
 * prayer a line at a time in the candle's light. Scrolling is what feeds the flame: it stands
 * taller and brighter with every line, and the room warms with it, to "In Jesus' name, Amen."
 */
import { gsap } from 'gsap';
import { fx } from '../core/fx';
import { sceneP } from '../core/scroll';
import { bus } from '../core/bus';
import { h } from '../core/dom';
import { picture, entry } from '../core/assets';
import { section, onProgress, speak, MQ, type SceneModule } from './kit';

/** The stage's flame is lit by .6 and grows from there to 1. */
const LIT = 0.6;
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
        entry(s.still) ? h('div', { class: 'bg pr-faces', 'aria-hidden': 'true' }, picture(s.still, { alt: '', sizes: '(min-width: 768px) 100vw, 66vw', cls: 'cover' })) : null,
        h('div', { class: 'pr-glow', 'aria-hidden': 'true' }),
        h('div', { class: 'pr-flame', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')),
        h('h2', { id: 'prayer-h', class: 'caps pr-title' }, s.title),
        h('div', { class: 'pr-lines' }, lines, h('p', { class: 'pr-amen display-l' }, s.amen)),
        h('div', { class: 'pr-anchor', 'data-line': 'prayer:0' }),
      ),
    );
    return el;
  },

  mount({ mm }, el) {
    const q = gsap.utils.selector(el);
    // From a small flame to a full one by the Amen. --flame (0..1) also lights the room.
    const setFlame = (p: number) => {
      const v = Math.min(1, p / AMEN);
      el.style.setProperty('--flame', v.toFixed(3));
      fx.stage?.flame(LIT + v * (1 - LIT));
    };
    bus.on('scene:enter', ({ id }) => id === 'prayer' && setFlame(sceneP('prayer')));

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
        else {
          speak(tl, l, at, slot * 0.4);
          tl.to(l, { autoAlpha: 0, y: -22, filter: 'blur(5px)', duration: slot * 0.2, ease: 'power1.in' }, at + slot * 0.78);
        }
      });
      tl.fromTo(q('.pr-amen'), { autoAlpha: 0, y: 20, scale: rm ? 1 : 0.96 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.06, ease: 'power2.out' }, AMEN)
        .to({}, { duration: 0.01 }, 1);
      const off = onProgress('prayer', (p) => {
        tl.progress(p);
        setFlame(p);
        fx.scene('prayer', p);
      });
      return () => {
        off();
        tl.kill();
      };
    });
  },

  beats: ({ story }) => {
    const n = story.prayer.intro.length + story.prayer.lines.length;
    return [...Array.from({ length: n }, (_, i) => ({ scroll: A + (i + 0.55) * ((B - A) / n), dur: 4 })), { scroll: 0.9, dur: 3 }, { wait: 4 }, { scroll: 1, dur: 2 }];
  },
};
