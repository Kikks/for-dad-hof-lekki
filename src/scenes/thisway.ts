/** 01 — This Way, DAD. The "Heritage" script lifts off into the gold floor line; "DAD," rises; then
 *  each opening line on its own, one per stretch of scroll; "This way, Sir." */
import { gsap } from 'gsap';
import { fx } from '../core/fx';
import { bus } from '../core/bus';
import { sceneP } from '../core/scroll';
import { h } from '../core/dom';
import { loop } from '../core/assets';
import { logoSVG } from '../content/logo';
import { section, heading, onProgress, crossing, MQ, type SceneModule } from './kit';

/** Scene progress over which the logo unspools into the gold line (the logo stays put). */
const UNSPOOL = 0.26;
/** Where each middle line holds the screen alone (in, hold, out), then "This way, Sir." */
const LINE_AT = [0.4, 0.54, 0.68];
const SIR_AT = 0.84;

export const thisway: SceneModule = {
  id: 'thisway',
  title: 'This Way, DAD',
  layout: 'sticky',
  available: () => true,

  build({ story }) {
    const s = story.thisway;
    const el = section('thisway', s.title, 'sticky', [3, 3]);
    const logo = logoSVG({ ids: true, preferReveal: true });
    logo.classList.add('tw-logo');
    const [first, ...rest] = s.lines;
    const sir = rest.pop() ?? '';
    el.append(
      h(
        'div',
        { class: 'stage' },
        h('div', { class: 'bg' }, loop(s.sky, 'thisway', 'loop tw-sky'), h('div', { class: 'tw-sky-shade' })),
        h('div', { class: 'tw-logo-wrap' }, logo),
        h('div', { class: 'tw-dad' }, heading('thisway', first, 'tw-dad__word display-xxl')),
        h('div', { class: 'tw-lines' }, rest.map((l) => h('p', { class: 'tw-line display-m' }, l))),
        h('p', { class: 'tw-thisway display-m', 'data-line': 'thisway:0' }, sir),
        h('div', { class: 'tw-floor', 'aria-hidden': 'true' }),
        h('p', { class: 'tw-cue caps-s', 'aria-hidden': 'true' }, 'Scroll to Continue'),
      ),
    );
    return el;
  },

  mount({ mm }, el) {
    const q = gsap.utils.selector(el);
    const logoParts = Array.from(el.querySelectorAll<SVGElement>('.tw-logo [data-part]'));
    const step = crossing(0.84, () => {
      fx.sfx('step');
      fx.motif('a');
    });

    mm.add({ motion: MQ.motion, rm: MQ.rm }, (c) => {
      const { rm } = c.conditions as { rm: boolean };
      const tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
      const lines = q('.tw-line');
      gsap.set(lines, { autoAlpha: 0 });
      if (rm) {
        tl.to(q('.tw-logo-wrap'), { autoAlpha: 0.25, duration: 0.3 }, 0.1).from(q('.tw-dad'), { autoAlpha: 0, duration: 0.1 }, UNSPOOL);
        lines.forEach((l, i) => tl.to(l, { autoAlpha: 1, duration: 0.03 }, LINE_AT[i]).to(l, { autoAlpha: 0, duration: 0.03 }, LINE_AT[i] + 0.11));
        tl.from(q('.tw-thisway'), { autoAlpha: 0, duration: 0.06 }, SIR_AT);
      } else {
        // 0–UNSPOOL: the logo stays pinned while E2's gold line unspools the script out of it
        // (driven from onProgress below). Then what is left of the logo dims away and "DAD," rises,
        // lifts to the top, and each line takes the middle of the screen on its own.
        tl.to(q('.tw-logo-wrap'), { autoAlpha: 0, duration: 0.06 }, UNSPOOL)
          .from(q('.tw-dad__word'), { yPercent: 40, autoAlpha: 0, scale: 0.92, duration: 0.1, ease: 'power2.out' }, UNSPOOL)
          .to(q('.tw-dad'), { yPercent: -28, scale: 0.62, autoAlpha: 0.55, duration: 0.06, ease: 'power2.inOut' }, LINE_AT[0] - 0.05);
        lines.forEach((l, i) =>
          tl
            .fromTo(l, { autoAlpha: 0, y: 34, filter: 'blur(6px)' }, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: 0.05, ease: 'power2.out' }, LINE_AT[i])
            .to(l, { autoAlpha: 0, y: -26, filter: 'blur(4px)', duration: 0.04, ease: 'power1.in' }, LINE_AT[i] + 0.1),
        );
        tl.to(q('.tw-dad'), { autoAlpha: 0.2, duration: 0.05 }, SIR_AT - 0.04)
          .from(q('.tw-thisway'), { autoAlpha: 0, y: 30, duration: 0.07, ease: 'power2.out' }, SIR_AT)
          .fromTo(q('.tw-floor'), { scaleY: 0 }, { scaleY: 1, duration: 0.08 }, SIR_AT + 0.04);
      }
      tl.to(q('.tw-cue'), { autoAlpha: 0, duration: 0.04 }, 0.01);
      tl.progress(0);
      // Returning to This Way: restore the logo/thread state for the current position.
      const unspool = (p: number) => {
        const u = Math.min(1, p / UNSPOOL);
        if (fx.goldline) fx.goldline.unspool(u);
        // No gold line (it failed to load): the logo simply feathers out in place.
        else logoParts.forEach((n) => (n.style.opacity = String(1 - u * 0.88)));
      };
      const offEnter = bus.on('scene:enter', ({ id }) => id === 'thisway' && unspool(sceneP('thisway')));
      const off = onProgress('thisway', (p) => {
        tl.progress(p);
        unspool(p);
        fx.scene('thisway', p);
        step(p);
      });
      return () => {
        off();
        offEnter();
        tl.kill();
      };
    });
  },

  beats: () => [{ wait: 1.2 }, { scroll: 0.36, dur: 5 }, { scroll: 0.5, dur: 3 }, { scroll: 0.64, dur: 3 }, { scroll: 0.78, dur: 3 }, { scroll: 0.92, dur: 3 }, { wait: 1.5 }, { scroll: 1, dur: 2 }],
};
