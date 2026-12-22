/**
 * 02 — The Walkway. Phone: a depth stack (each photo grows toward you on a sticky
 * wrapper, lights at centre, exits to its side). Desktop: a CSS-3D one-point corridor
 * of real <img>s on alternating walls; scroll dollies the camera, the cursor turns the head.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { fx } from '../core/fx';
import { bus } from '../core/bus';
import { h, qsa, clamp } from '../core/dom';
import { picture, loop } from '../core/assets';
import { section, heading, light, onProgress, MQ, type SceneModule } from './kit';

const D = 720; // corridor spacing (px of depth between stations)

export const walkway: SceneModule = {
  id: 'walkway',
  title: 'The Walkway',
  layout: 'flow',
  available: (s) => s.walkway.stations.length > 0,

  build({ story }) {
    const w = story.walkway;
    const el = section('walkway', w.title, 'flow');
    const stations = w.stations.map((st, i) =>
      h(
        'div',
        { class: 'wk-station', 'data-i': i, 'data-side': i % 2 ? 'r' : 'l' },
        h(
          'figure',
          { class: 'wk-fig', tabindex: '0' },
          h('div', { class: 'wk-frame' }, picture(st.slot, { alt: st.alt, sizes: '(min-width: 1024px) 34vw, (min-width: 768px) 86vw, 62vw', plate: '', focal: st.focal })),
          h('figcaption', { class: 'wk-cap body-l' }, st.caption),
        ),
      ),
    );
    el.style.setProperty('--n', String(stations.length));
    el.append(
      h(
        'header',
        { class: 'wk-intro wrap' },
        heading('walkway', w.title),
        h('div', { class: 'wk-lead', 'data-line': 'walkway:0' }, w.intro.map((l, i) => h('p', { class: i ? 'body-l' : 'display-s' }, l))),
      ),
      h(
        'div',
        { class: 'wk-walk' },
        h(
          'div',
          { class: 'wk-stage' },
          h('div', { class: 'wk-bg', 'aria-hidden': 'true' }, loop(w.flowers[0], 'walkway', 'loop wk-flowers'), h('div', { class: 'wk-vanish', 'data-line': 'walkway:1' })),
          h('div', { class: 'wk-corridor' }, h('div', { class: 'wk-world' }, stations)),
          h('p', { class: 'wk-caption body-l', 'aria-hidden': 'true' }),
        ),
      ),
      h('div', { class: 'wk-outro wrap' }, w.outro.map((l, i) => h('p', { class: i ? 'display-m wk-outro__call' : 'display-s' }, l))),
    );
    return el;
  },

  mount({ mm }, el) {
    const stations = qsa<HTMLElement>('.wk-station', el);
    const figs = stations.map((s) => s.querySelector<HTMLElement>('.wk-fig')!);
    const capPanel = el.querySelector<HTMLElement>('.wk-caption')!;
    const walk = el.querySelector<HTMLElement>('.wk-walk')!;
    const world = el.querySelector<HTMLElement>('.wk-world')!;
    let litIdx = -1;

    const setLit = (i: number) => {
      if (i === litIdx) return;
      if (litIdx >= 0) figs[litIdx]?.removeAttribute('data-lit');
      litIdx = i;
      if (i < 0) return;
      light(figs[i]);
      const side = stations[i].dataset.side === 'r' ? 1 : -1;
      fx.sfx('shimmer', { pan: side * 0.6 });
      const cap = figs[i].querySelector('figcaption')?.textContent ?? '';
      capPanel.textContent = cap;
      capPanel.dataset.side = stations[i].dataset.side;
      gsap.fromTo(capPanel, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power2.out', overwrite: true });
    };

    figs.forEach((f, i) => {
      const act = () => {
        light(f);
        setLit(i);
      };
      f.addEventListener('click', act);
      f.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), act()));
    });

    const off = onProgress('walkway', (p) => fx.scene('walkway', p));
    // The way out: each line rises as it comes into view.
    qsa<HTMLElement>('.wk-outro > p, .wk-lead > p', el).forEach((l) =>
      gsap.from(l, { autoAlpha: 0, y: 28, duration: 1, ease: 'power2.out', scrollTrigger: { trigger: l, start: 'top 85%', toggleActions: 'play none none reverse' } }),
    );

    /* A CSS-3D corridor, pinned by sticky, on every screen. Wide screens hang the photos on
       both walls; a phone held upright walks straight down the middle, each photo coming to
       meet DAD nearly full-width before it passes by on its side. */
    mm.add({ any: "all", corridor: MQ.corridor, rm: MQ.rm, fine: MQ.fine }, (c) => {
      const { corridor, rm, fine } = c.conditions as { corridor: boolean; rm: boolean; fine: boolean };
      el.classList.add('is-corridor');
      el.classList.toggle('is-portrait', !corridor);
      const n = stations.length;
      const X = () => (corridor ? Math.min(window.innerWidth * 0.29, 520) : window.innerWidth * 0.15);
      const TURN = corridor ? 26 : 16;
      // Where a photo is lit and its words shown (relative depth to the camera).
      const LIT: [number, number] = corridor ? [-1000, 60] : [-700, -150];
      // Where a photo has passed DAD and fades away: [start depth, length].
      const PASS: [number, number] = corridor ? [120, 260] : [-150, 160];
      const place = () =>
        stations.forEach((st, i) => {
          const side = st.dataset.side === 'r' ? 1 : -1;
          gsap.set(st, { x: side * X(), z: -(i + 1) * D, rotationY: -side * TURN, xPercent: -50, yPercent: -50 });
        });
      place();
      let camZ = 0;
      const total = (n + 0.6) * D;
      const render = () => {
        gsap.set(world, { z: camZ });
        let best = -1;
        stations.forEach((st, i) => {
          const rel = -(i + 1) * D + camZ;
          const fadeIn = clamp((rel + 4600) / 1400);
          const fadeOut = 1 - clamp((rel - PASS[0]) / PASS[1]);
          const o = fadeIn * fadeOut;
          // On a phone there is no wall to pass along: the photo steps out to its own side instead.
          if (!corridor) {
            const out = clamp((rel + 330) / 300);
            gsap.set(st, { x: (st.dataset.side === 'r' ? 1 : -1) * (X() + out * out * window.innerWidth * 1.1) });
          }
          st.style.opacity = String(o);
          st.style.visibility = rel > 400 || o < 0.01 ? 'hidden' : 'visible';
          if (rel > LIT[0] && rel < LIT[1]) best = i;
        });
        setLit(best);
      };
      const st = ScrollTrigger.create({
        trigger: walk,
        start: 'top top',
        end: 'bottom bottom',
        onUpdate: (s) => {
          camZ = s.progress * total;
          if (rm) {
            // no dolly in reduced motion: step through stations with crossfades
            const i = Math.min(n - 1, Math.floor(s.progress * n));
            stations.forEach((x, k) => {
              x.style.opacity = k === i ? '1' : '0';
              x.style.visibility = k === i ? 'visible' : 'hidden';
            });
            gsap.set(stations[i], { x: 0, z: -600, rotationY: 0 });
            setLit(i);
            return;
          }
          render();
        },
        onRefresh: () => (rm ? null : (place(), render())),
      });
      render();

      // The cursor turns the head slightly. On a phone DAD's own pace does it: a slow sway that
      // leans with the swipe.
      let raf = 0;
      const head = { x: 0, y: 0 };
      const target = { x: 0, y: 0 };
      const corridorEl = el.querySelector<HTMLElement>('.wk-corridor')!;
      const onMove = (e: PointerEvent) => {
        target.x = (e.clientX / innerWidth - 0.5) * 2;
        target.y = (e.clientY / innerHeight - 0.5) * 2;
      };
      let lean = 0;
      const offLean = fine ? null : bus.on('scroll:velocity', ({ v }) => (lean = clamp(v / 45, -1, 1)));
      const tick = (t: number) => {
        if (!fine) {
          lean *= 0.94;
          target.x = Math.sin(t / 1900) * 0.7 + lean * 0.9;
          target.y = Math.cos(t / 2600) * 0.5 - Math.abs(lean);
        }
        head.x += (target.x - head.x) * 0.08;
        head.y += (target.y - head.y) * 0.08;
        corridorEl.style.perspectiveOrigin = `${50 + head.x * 6}% ${46 + head.y * 4}%`;
        world.style.rotate = `y ${-head.x * 3}deg`;
        raf = requestAnimationFrame(tick);
      };
      if (!rm) {
        if (fine) addEventListener('pointermove', onMove, { passive: true });
        raf = requestAnimationFrame(tick);
      }
      return () => {
        st.kill();
        cancelAnimationFrame(raf);
        offLean?.();
        removeEventListener('pointermove', onMove);
        el.classList.remove('is-corridor');
        gsap.set([...stations, world], { clearProps: 'all' });
        stations.forEach((s) => ((s.style.opacity = ''), (s.style.visibility = '')));
        setLit(-1);
      };
    });

    void off;
  },

  beats: ({ story }) => [{ scroll: 1, dur: Math.max(16, story.walkway.stations.length * 4.2) }],
};
