/**
 * 07 — Look Behind You. Three screens on the closed doors ("DAD, before you go any further…" …
 * "Look behind you."), then the doors part and scrolling turns DAD round: a wall of photographs
 * of his children, floor to ceiling, sweeps past him until the whole congregation is in front of
 * him. "We're walking." Only then the scripture.
 *
 * The wall never stands still: it runs sideways by itself, in a loop, and scrolling hurries it on.
 * Everything is DOM, so it is the same walk on a phone, on a wide screen and with no WebGL.
 * Reduced motion: the leaves fade, and the wall moves only with the scroll.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { fx } from '../core/fx';
import { h, range } from '../core/dom';
import { picture, entry } from '../core/assets';
import { section, verse, onProgress, crossing, reduced, warmImages, type SceneModule } from './kit';
import '../gl/doors.css';

/** Scene progress: [in, out] of each screen before, the doors, the sideways pass, the lines after. */
const BEFORE: [number, number][] = [[0, 0.17], [0.18, 0.255], [0.265, 0.345]];
const DOOR_A = 0.34, DOOR_B = 0.42;
/** The turn: doors to wall, the wall fills the screen, wall to congregation. */
const PAN_A = 0.41, WALL_A = 0.5, WALL_B = 0.68, PAN_B = 0.77;
/** The wall's own pace, in rows of the wall per second. */
const DRIFT = 0.45;
const AFTER = [0.78, 0.83, 0.87];
const VERSE = 0.92;

const bestUrl = (slot: string): string | undefined => {
  const e = entry(slot);
  const list = e?.image?.jpg.length ? e.image.jpg : e?.image?.webp;
  return list?.[list.length - 1]?.url;
};

export const turn: SceneModule = {
  id: 'turn',
  title: 'Look Behind You',
  layout: 'sticky',
  // Its first screen lies under the end of chapter 06 (.s-turn margin): take over as that
  // dissolves, and land a chapter jump just after it has.
  bounds: { enter: 'top -45%', land: 0.115 },
  available: () => true,

  build({ story }) {
    const s = story.turn;
    const el = section('turn', s.title, 'sticky', [9, 9]);
    const frontUrl = bestUrl(s.front);
    const leaf = (side: 'l' | 'r') =>
      h('div', { class: `tn-leaf tn-leaf--${side}`, style: frontUrl ? `background-image:url("${frontUrl}")` : null });
    const doorway = h(
      'div',
      { class: 'tn-doorframe', 'aria-hidden': 'true' },
      h('div', { class: 'tn-doorway' }, h('div', { class: 'tn-opening' }), leaf('l'), leaf('r'), h('div', { class: 'tn-spill' })),
    );
    // Two copies end to end make the loop; the second is only for the eye. On a phone the sizes ask
    // for two pixels per point, not three: the wall is always moving, and 39 sharper photos cost it memory.
    const grid = (copy = false) =>
      h(
        'div',
        { class: 'tn-grid', 'aria-hidden': copy ? 'true' : null },
        s.wall.map((m) => {
          const im = entry(m.slot)?.image;
          const shape = m.big ? 'is-big' : im && im.w > im.h ? 'is-wide' : 'is-tall';
          return h('div', { class: `tn-tile ${shape}` }, picture(m.slot, { alt: copy ? '' : m.alt, sizes: m.big ? '(min-aspect-ratio: 1/1) 82svh, 35svh' : '(min-aspect-ratio: 1/1) 41svh, 18svh', cls: 'cover', plate: '' }));
        }),
      );
    el.append(
      h(
        'div',
        { class: 'stage' },
        h(
          'div',
          { class: 'tn-room' },
          h(
            'div',
            { class: 'tn-turn' },
            h('div', { class: 'tn-plate tn-front' }, picture(s.front, { alt: 'Ahead of you: the doors.', sizes: '100vw', cls: 'cover', plate: '' }), doorway),
            h('div', { class: 'tn-wall' }, h('div', { class: 'tn-tilt' }, h('div', { class: 'tn-run' }, grid(), grid(true)))),
            h('div', { class: 'tn-plate tn-back' }, picture(s.back.slot, { alt: s.back.alt, sizes: '100vw', cls: 'cover', plate: '', focal: s.back.focal })),
          ),
        ),
        h('div', { class: 'tn-dawn', 'aria-hidden': 'true' }),
        h('h2', { id: 'turn-h', class: 'sr-only' }, s.title),
        h('div', { class: 'tn-cue' }, s.before.map((t, i, a) => h('p', { class: `tn-cue__line display-l${i === a.length - 1 ? ' tn-cue__look' : ''}` }, t))),
        h(
          'div',
          { class: 'tn-after' },
          s.after.map((t, i, a) => h('p', { class: `tn-after__line ${i === a.length - 1 ? 'tn-walking display-l' : 'display-s'}` }, t)),
          verse(s.verse, 'tn-verse'),
        ),
        h('div', { class: 'tn-anchor', 'data-line': 'turn:0' }),
      ),
    );
    return el;
  },

  mount(_ctx, el) {
    const q = gsap.utils.selector(el);
    const strip = el.querySelector<HTMLElement>('.tn-turn')!;
    const run = el.querySelector<HTMLElement>('.tn-run')!;
    const tilt = el.querySelector<HTMLElement>('.tn-tilt')!;
    const rm = reduced();
    warmImages('turn', el);

    /* The words. The first screen is already up when the mosaic above dissolves. */
    const text = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
    q('.tn-cue__line').forEach((l, i) => {
      const [a, b] = BEFORE[i];
      if (i) text.fromTo(l, { autoAlpha: 0, y: rm ? 0 : 30, scale: rm ? 1 : 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.02, ease: 'power2.out' }, a);
      text.to(l, { autoAlpha: 0, y: rm ? 0 : -26, scale: rm ? 1 : 1.05, duration: 0.012, ease: 'power1.in' }, b - 0.012);
    });
    text.fromTo(q('.tn-after'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.02 }, AFTER[0] - 0.02);
    q('.tn-after__line').forEach((l, i) => text.fromTo(l, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.03, ease: 'power2.out' }, AFTER[i]));
    text.fromTo(q('.tn-verse'), { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.04 }, VERSE).to({}, { duration: 0.01 }, 0.99);

    /* The doors part, and the camera leans into the light. */
    const doors = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
    if (rm) doors.to(q('.tn-leaf'), { autoAlpha: 0, duration: 1 }, 0).to(q('.tn-spill'), { opacity: 1, duration: 1 }, 0);
    else
      doors
        .to(q('.tn-leaf--l'), { rotationY: -100, duration: 1, ease: 'power2.inOut' }, 0)
        .to(q('.tn-leaf--r'), { rotationY: 100, duration: 1, ease: 'power2.inOut' }, 0)
        .fromTo(q('.tn-leaf'), { filter: 'brightness(1)' }, { filter: 'brightness(0.45)', duration: 0.7, ease: 'power1.in' }, 0)
        .to(q('.tn-spill'), { opacity: 1, duration: 0.8, ease: 'power2.out' }, 0.15)
        .to(q('.tn-front .cover, .tn-doorway'), { scale: 1.12, duration: 1, ease: 'power1.inOut' }, 0);

    /* The turn: scroll slides the doors away, holds on the wall, then slides the congregation in.
       The wall swings a few degrees with it, as if DAD stood inside the curve of the room. */
    let travel = 0, loop = 1, row = 0;
    const measure = () => {
      travel = strip.scrollWidth - innerWidth;
      loop = run.scrollWidth / 2;
      row = run.clientHeight / getComputedStyle(run.firstElementChild!).gridTemplateRows.split(' ').length;
    };
    const ease = gsap.parseEase('sine.inOut');
    const pan = (p: number) => {
      const x = (ease(range(p, PAN_A, WALL_A)) + ease(range(p, WALL_B, PAN_B))) / 2;
      strip.style.transform = `translate3d(${(-x * travel).toFixed(1)}px,0,0)`;
      if (!rm) tilt.style.transform = `perspective(1400px) rotateY(${(-8 + 16 * range(p, PAN_A, PAN_B)).toFixed(2)}deg) scale(1.1)`;
    };
    /* The wall runs by itself for as long as any of it can be seen, and is not drawn at all otherwise:
       it is several screens wide, and a phone needs that memory for chapter 06 just above. */
    const wall = el.querySelector<HTMLElement>('.tn-wall')!;
    wall.style.visibility = 'hidden';
    let along = 0, lastY = scrollY, running = false;
    const move = (_t: number, dt: number) => {
      const dy = scrollY - lastY;
      lastY = scrollY;
      along = gsap.utils.wrap(0, loop, along + (rm ? 0 : (DRIFT * row * Math.min(dt, 100)) / 1000) + gsap.utils.clamp(-90, 90, dy * 0.6));
      run.style.transform = `translate3d(${(-along).toFixed(1)}px,0,0)`;
    };
    const setRunning = (on: boolean) => {
      if (on === running) return;
      running = on;
      lastY = scrollY;
      wall.style.visibility = on ? '' : 'hidden';
      if (on) gsap.ticker.add(move);
      else gsap.ticker.remove(move);
    };
    measure();
    let last = 0;
    ScrollTrigger.addEventListener('refresh', () => {
      measure();
      pan(last);
    });

    const creak = crossing(DOOR_A + 0.01, () => fx.sfx('door'));
    const crowd = crossing(PAN_A + 0.02, () => fx.sfx('crowd'));
    const render = (p: number) => {
      last = p;
      text.progress(p);
      doors.progress(range(p, DOOR_A, DOOR_B));
      pan(p);
      setRunning(p > PAN_A && p < PAN_B);
      gsap.set(q('.tn-dawn'), { autoAlpha: range(p, PAN_A, PAN_B) });
    };
    render(0);
    onProgress('turn', (p) => {
      render(p);
      creak(p);
      crowd(p);
      fx.scene('turn', p);
    });
  },

  beats: () => [
    { scroll: 0.13, dur: 3 },
    { wait: 1.5 },
    { scroll: 0.225, dur: 3 },
    { wait: 1.5 },
    { scroll: 0.31, dur: 3 },
    { wait: 1.5 },
    { scroll: WALL_A, dur: 6 },
    { scroll: WALL_B, dur: 14 },
    { scroll: PAN_B, dur: 5 },
    { scroll: 0.9, dur: 6 },
    { wait: 1.5 },
    { scroll: 0.97, dur: 3 },
    { wait: 3 },
    { scroll: 1, dur: 2 },
  ],
};
