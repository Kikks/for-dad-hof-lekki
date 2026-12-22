/**
 * 09 — Happy Birthday, DAD. The flame opens into the logo's circle, rising as the sun; the gold line
 * rewrites "Heritage"; then the birthday message line by line, the sign-off, and a word to MUM.
 */
import { gsap } from 'gsap';
import { fx } from '../core/fx';
import { bus } from '../core/bus';
import { h } from '../core/dom';
import { picture, loop } from '../core/assets';
import { logoSVG } from '../content/logo';
import { reduced, section, flecks, onProgress, MQ, type SceneModule } from './kit';

export const heritage: SceneModule = {
  id: 'heritage',
  title: 'Happy Birthday, DAD',
  layout: 'sticky',
  available: () => true,

  build({ story }) {
    const s = story.heritage;
    const wrap = h('div', { class: 'heritage-wrap' });
    const el = section('heritage', s.title, 'sticky', [2.5, 2.5]);
    const logo = logoSVG({ label: 'Heritage of Faith, Lekki' });
    logo.classList.add('he-logo');
    logo.dataset.goldline = 'rewrite';
    el.append(
      h(
        'div',
        { class: 'stage' },
        h('div', { class: 'bg' }, loop(s.sunrise, 'heritage', 'loop he-sun'), h('div', { class: 'he-shade' })),
        flecks(),
        h('div', { class: 'he-logo-wrap', 'data-line': 'heritage:0' }, logo),
        h(
          'div',
          { class: 'he-copy' },
          h('h2', { id: 'heritage-h', class: 'he-line display-xl' }, s.line),
          h('div', { class: 'he-message' }, s.message.map((t, i, a) => h('p', { class: i === a.length - 1 ? 'he-love display-s' : 'body-l' }, t))),
          h('p', { class: 'he-sign' }, h('span', { class: 'body-l' }, s.signoff[0]), h('span', { class: 'display-s' }, s.signoff[1])),
        ),
      ),
    );
    const mum = h(
      'figure',
      { class: 'he-mum wrap' },
      h('div', { class: 'he-mum__pic' }, picture(s.mum.slot, { alt: s.mum.alt, sizes: '(min-width: 1024px) 30vw, 70vw' })),
      h('figcaption', null, h('p', { class: 'he-mum__lead display-m' }, s.mum.lead), s.mum.lines.map((t) => h('p', { class: 'body-l' }, t))),
    );
    const credits = h(
      'footer',
      { class: 'he-credits wrap', 'aria-labelledby': 'credits-h' },
      h('h2', { id: 'credits-h', class: 'eyebrow' }, s.creditsTitle),
      h('ul', { class: 'he-names', role: 'list' }, s.credits.map((n) => h('li', { class: 'display-s' }, n))),
      h(
        'div',
        { class: 'he-actions' },
        h('a', { class: 'btn btn--primary', href: '#archive', 'data-action': 'archive' }, 'Explore the Gift'),
        h('button', { type: 'button', class: 'btn btn--ghost', 'data-action': 'again' }, 'Take the Journey Again'),
      ),
      h('p', { class: 'caps-s he-fine' }, 'Heritage of Faith · Lekki'),
    );
    wrap.append(el, mum, credits);
    return wrap;
  },
  mount({ mm }, wrap) {
    const el = wrap.querySelector<HTMLElement>('#heritage')!;
    const q = gsap.utils.selector(el);
    // MUM's portrait and words rise into the light as they come into view.
    const mum = wrap.querySelector<HTMLElement>('.he-mum')!;
    gsap.from(mum.children, {
      autoAlpha: 0,
      y: 40,
      duration: 1.1,
      stagger: 0.2,
      ease: 'power2.out',
      scrollTrigger: { trigger: mum, start: 'top 72%', toggleActions: 'play none none reverse' },
    });

    bus.on('scene:enter', ({ id }) => {
      if (id !== 'heritage') return;
      // E2: the GL flame opens into a ring fitted to the whole logo <svg> and is gone 2.2s later;
      // our DOM ring fades in over 1.85-2.2s so the hand-off is seamless. Tier 0 keeps the scrub.
      const svg = el.querySelector<SVGSVGElement>('.he-logo');
      if (fx.stage && svg) {
        fx.stage.flame(1, { ring: svg.getBoundingClientRect() });
        const ringG = svg.querySelector('[data-part="ring"]');
        if (ringG && !reduced()) gsap.fromTo(ringG, { opacity: 0 }, { opacity: 1, duration: 0.35, delay: 1.85, overwrite: true });
      }
    });

    mm.add({ motion: MQ.motion, rm: MQ.rm }, (c) => {
      const { rm } = c.conditions as { rm: boolean };
      const tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
      const strokeIn = (sel: string, at: number, dur: number) =>
        tl
          .fromTo(q(`${sel} path`), { strokeDashoffset: 1, fillOpacity: 0 }, { strokeDashoffset: 0, duration: dur, stagger: dur / 12 }, at)
          .to(q(`${sel} path`), { fillOpacity: 1, duration: dur * 0.6 }, at + dur * 0.7);
      if (rm) {
        tl.from(q('.he-logo'), { autoAlpha: 0, duration: 0.2 }, 0).from(q('.he-line, .he-message > p, .he-sign'), { autoAlpha: 0, duration: 0.05, stagger: 0.05 }, 0.35);
      } else {
        tl.from(q('.he-logo-wrap'), { scale: 0.9, yPercent: 12, duration: 0.5 }, 0);
        strokeIn('[data-part="ring"]', 0, 0.16);
        strokeIn('[data-part="script"]', 0.06, 0.3);
        strokeIn('[data-part="offaith"]', 0.34, 0.1);
        strokeIn('[data-part="lekki"]', 0.42, 0.1);
        tl.from(q('.he-line'), { autoAlpha: 0, y: 30, duration: 0.08 }, 0.52)
          .from(q('.he-message > p'), { autoAlpha: 0, y: 18, duration: 0.05, stagger: 0.05 }, 0.6)
          .from(q('.he-sign'), { autoAlpha: 0, y: 14, duration: 0.06 }, 0.88)
          .to({}, { duration: 0.04 }, 0.96);
      }
      const off = onProgress('heritage', (p) => {
        tl.progress(p);
        fx.goldline?.rewrite(Math.min(1, p / 0.5));
        fx.scene('heritage', p);
      });
      return () => {
        off();
        tl.kill();
      };
    });
  },

  beats: () => [{ scroll: 0.5, dur: 7 }, { wait: 2 }, { scroll: 1, dur: 10 }, { wait: 4 }, { el: '.he-mum', dur: 4, at: 'center' }, { wait: 8 }, { el: '.he-credits', dur: 5 }, { wait: 6 }],
};
