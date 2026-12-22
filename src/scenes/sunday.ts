/**
 * 06 — On Sunday, We Celebrated You. The title, two lines, then the photographs from DAD's
 * birthday backdrop: he swipes along them or taps one to see it whole. As he scrolls on they
 * gather into a mosaic that fills the screen, and the mosaic dissolves into chapter 07, whose
 * closed doors are already waiting underneath (the two sections overlap, see .s-turn).
 */
import { gsap } from 'gsap';
import { fx } from '../core/fx';
import { h, icon, clamp } from '../core/dom';
import { entry, picture } from '../core/assets';
import { ahead } from '../core/ahead';
import { startScroll, stopScroll } from '../core/scroll';
import { sundayPhotos } from '../media/photos.generated';
import { section, heading, onProgress, reduced, speak, MQ, type SceneModule } from './kit';

/** The carousel's photo. A phone asks for two pixels per point, not three: half the file, and it still looks sharp. */
const card = (i: number) => picture(PHOTOS[i], { alt: '', sizes: '(min-width: 1024px) 440px, (min-width: 768px) 82vw, 49vw', eager: true });
/** The file each card was given, once it is in: the full view shows it while the larger one loads. */
const inHand: string[] = [];

/** Scene progress: title, the two lines, the gallery, the mosaic, then it dissolves. */
const LINES = 0.12, GALLERY = 0.3, MOSAIC = 0.6, FADE = 0.88;

/** Neighbours in the camera roll are often the same people: step through it so they spread out. */
const PHOTOS = sundayPhotos.map((_, i) => sundayPhotos[(i * 21 + 7) % sundayPhotos.length]);
const alt = (i: number) => `Your children in Lekki at DAD’s birthday backdrop, photo ${i + 1} of ${PHOTOS.length}`;
const ratio = (slot: string) => {
  const im = entry(slot)?.image;
  return im ? im.w / im.h : 0.8;
};

/**
 * Move a sideways scroller so that item i sits in the middle. Tweened here because the browser drops
 * its own smooth scroll, and snaps back, when a photo finishes loading on the way.
 */
const centre = (track: HTMLElement, i: number, instant = reduced()) => {
  const to = clamp(i, 0, track.children.length - 1);
  const c = track.children[to] as HTMLElement;
  const scrollLeft = c.offsetLeft - (track.clientWidth - c.offsetWidth) / 2;
  halt(track);
  if (instant) {
    track.scrollLeft = scrollLeft;
    return;
  }
  track.style.scrollSnapType = 'none';
  track.dataset.to = String(to);
  gsap.to(track, { scrollLeft, duration: 0.6, ease: 'power3.out', onComplete: () => halt(track) });
};
/** A finger or the mouse takes over from a move in progress. */
const halt = (track: HTMLElement) => {
  gsap.killTweensOf(track, 'scrollLeft');
  track.style.scrollSnapType = '';
  delete track.dataset.to;
};
/** One photo along, counted from where the scroller is heading, so quick taps all count. */
const step = (track: HTMLElement, by: number) => centre(track, Number(track.dataset.to ?? middle(track)) + by);
/** The item nearest the middle of a sideways scroller. */
const middle = (track: HTMLElement) => {
  const x = track.scrollLeft + track.clientWidth / 2;
  let best = 0, dist = Infinity;
  Array.from(track.children).forEach((n, i) => {
    const c = n as HTMLElement;
    const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - x);
    if (d < dist) [best, dist] = [i, d];
  });
  return best;
};

/**
 * Only the photos around the middle of a scroller exist; the rest are empty frames of the right size.
 * All 55 at once, each on its own 3D layer, is more memory than a phone gives a page: Safari kills it.
 */
const keepAround = (items: HTMLElement[], make: (i: number) => HTMLElement) => {
  const live = new Map<number, HTMLElement>();
  /** Keep the photos up to `reach` either side of item `at`; no `at` drops them all. */
  return (at: number | null, reach = 0) => {
    for (const [i, pic] of live) {
      if (at !== null && Math.abs(i - at) <= reach) continue;
      pic.remove();
      items[i].classList.remove('is-live');
      live.delete(i);
    }
    if (at === null) return;
    for (let i = Math.max(0, at - reach); i <= Math.min(items.length - 1, at + reach); i++) {
      if (live.has(i)) continue;
      const pic = make(i);
      items[i].append(pic);
      items[i].classList.add('is-live');
      live.set(i, pic);
    }
  };
};

/** The full view: a dialog with its own sideways scroller, so a swipe moves between photos. */
function viewer(onClose: (i: number) => void) {
  const items = PHOTOS.map(() => h('figure', { class: 'sv-item' }));
  const keep = keepAround(items, (i) => picture(PHOTOS[i], { alt: alt(i), sizes: '100vw', eager: true, under: inHand[i] }));
  const track = h('div', { class: 'sv-track', tabindex: '0' }, items);
  const count = h('p', { class: 'sv-count caps-s', 'aria-live': 'polite' });
  const btn = (cls: string, label: string, html: string) => h('button', { type: 'button', class: `icon-btn ${cls}`, 'aria-label': label, html });
  const prev = btn('sv-prev', 'Previous photo', icon.prev), next = btn('sv-next', 'Next photo', icon.next), close = btn('sv-close', 'Close', icon.close);
  const dlg = h('dialog', { class: 'sv', 'aria-label': 'Photos from Sunday', 'data-lenis-prevent': '' }, track, count, prev, next, close) as HTMLDialogElement;
  let at = 0;
  const paint = () => {
    at = middle(track);
    keep(at, 1);
    count.textContent = `${at + 1} / ${PHOTOS.length}`;
  };
  track.addEventListener('scroll', () => dlg.open && paint(), { passive: true });
  track.addEventListener('pointerdown', () => halt(track));
  prev.addEventListener('click', () => step(track, -1));
  next.addEventListener('click', () => step(track, 1));
  close.addEventListener('click', () => dlg.close());
  dlg.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    step(track, e.key === 'ArrowRight' ? 1 : -1);
  });
  // A tap on the dark around the photo closes it too.
  track.addEventListener('click', (e) => (e.target as Element).tagName !== 'IMG' && dlg.close());
  dlg.addEventListener('close', () => {
    startScroll();
    keep(null);
    onClose(at);
  });
  document.body.append(dlg);
  return (i: number) => {
    stopScroll();
    dlg.showModal();
    centre(track, i, true);
    paint();
  };
}

export const sunday: SceneModule = {
  id: 'sunday',
  title: 'On Sunday, We Celebrated You',
  layout: 'sticky',
  // Chapter 07 lies under the last screen of this one: hand over as the mosaic dissolves.
  bounds: { leave: 'bottom 155%' },
  available: () => PHOTOS.length > 0,

  build({ story }) {
    const s = story.sunday;
    const el = section('sunday', s.title, 'sticky', [7, 7]);
    const cards = PHOTOS.map((slot, i) =>
      h('button', { type: 'button', class: 'sd-card', 'data-i': i, style: `--ar:${ratio(slot).toFixed(4)}`, 'aria-label': `${alt(i)}. Open it in full.` }),
    );
    const tiles = PHOTOS.map((slot) => h('div', { class: 'sd-tile' }, picture(slot, { alt: '', sizes: '(min-aspect-ratio: 1/1) 9vw, 20vw', cls: 'cover' })));
    el.append(
      h(
        'div',
        { class: 'stage' },
        h('div', { class: 'sd-room', 'aria-hidden': 'true' }),
        h('header', { class: 'sd-head' }, h('p', { class: 'eyebrow sd-eyebrow' }, s.eyebrow), heading('sunday', s.title, 'sd-h display-xl')),
        h('div', { class: 'sd-lines' }, s.opening.map((t) => h('p', { class: 'sd-line display-m' }, t))),
        h(
          'div',
          { class: 'sd-gallery', role: 'group', 'aria-label': 'Photos from Sunday' },
          h('div', { class: 'sd-track', 'data-lenis-prevent-horizontal': '' }, cards),
          h('button', { type: 'button', class: 'icon-btn sd-prev', 'aria-label': 'Previous photo', html: icon.prev }),
          h('button', { type: 'button', class: 'icon-btn sd-next', 'aria-label': 'Next photo', html: icon.next }),
        ),
        h('div', { class: 'sd-mosaic', 'aria-hidden': 'true' }, tiles),
      ),
    );
    return el;
  },

  mount({ mm }, el) {
    const q = gsap.utils.selector(el);
    const track = el.querySelector<HTMLElement>('.sd-track')!;
    const cards = q('.sd-card') as HTMLElement[];
    const open = viewer((i) => centre(track, i, true));

    const keep = keepAround(cards, card);
    // The first cards come with the chapter's other photos, the rest of the carousel after them.
    PHOTOS.forEach((_, i) =>
      ahead(
        'sunday',
        () => {
          const img = card(i).querySelector('img')!;
          img.addEventListener('load', () => (inHand[i] = img.currentSrc), { once: true });
          return img;
        },
        i >= 8,
      ),
    );

    track.addEventListener('click', (e) => {
      const card = (e.target as Element).closest<HTMLElement>('.sd-card');
      if (card && !dragged) open(Number(card.dataset.i));
    });
    el.querySelector('.sd-prev')!.addEventListener('click', () => step(track, -1));
    el.querySelector('.sd-next')!.addEventListener('click', () => step(track, 1));

    // A mouse has no swipe: let it drag. Touch keeps the browser's own scrolling and momentum.
    let dragged = false;
    track.addEventListener('dragstart', (e) => e.preventDefault());
    track.addEventListener('pointerdown', (e) => {
      halt(track);
      dragged = false;
      if (e.pointerType !== 'mouse' || e.button) return;
      const x0 = e.clientX, left = track.scrollLeft;
      const move = (m: PointerEvent) => {
        if (!dragged && Math.abs(m.clientX - x0) < 6) return;
        dragged = true;
        track.classList.add('is-dragging');
        track.scrollLeft = left - (m.clientX - x0);
      };
      const up = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        track.classList.remove('is-dragging');
        if (dragged) centre(track, middle(track));
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
    });

    mm.add({ motion: MQ.motion, rm: MQ.rm }, (c) => {
      const { rm } = c.conditions as { rm: boolean };
      const lines = q('.sd-line');
      const tiles = q('.sd-tile') as HTMLElement[];
      const slot = (GALLERY - LINES) / lines.length;

      // The cards stand on a curve: the one in the middle faces DAD, the others turn away.
      let shown = false;
      const curve = () => {
        const at = middle(track);
        // enough each side for the screen and a quick swipe
        keep(shown ? at : null, Math.ceil(track.clientWidth / cards[at].offsetWidth) + 1);
        const mid = track.scrollLeft + track.clientWidth / 2;
        const bend = innerWidth < 768 ? 0.5 : 1; // gentler on a phone, so the next photo still peeks in
        for (const card of cards) {
          if (!card.classList.contains('is-live')) {
            card.style.transform = card.style.opacity = '';
            continue;
          }
          const d = clamp((card.offsetLeft + card.offsetWidth / 2 - mid) / track.clientWidth, -1.2, 1.2);
          card.style.transform = rm ? '' : `perspective(1100px) translateZ(${(-Math.abs(d) * 170 * bend).toFixed(1)}px) rotateY(${(-d * 34 * bend).toFixed(2)}deg)`;
          card.style.opacity = String(1 - Math.min(0.55, Math.abs(d) * 0.7));
        }
      };
      let raf = 0;
      const onScroll = () => {
        raf ||= requestAnimationFrame(() => {
          raf = 0;
          curve();
        });
      };
      track.addEventListener('scroll', onScroll, { passive: true });
      const ro = new ResizeObserver(onScroll);
      ro.observe(track);

      gsap.set([...lines, ...q('.sd-gallery, .sd-mosaic')], { autoAlpha: 0 });
      const tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
      tl.to(q('.sd-head'), { autoAlpha: 0, y: rm ? 0 : -50, scale: rm ? 1 : 0.92, duration: 0.04, ease: 'power1.in' }, LINES - 0.04);
      lines.forEach((l, i) => {
        const at = LINES + i * slot;
        if (rm) tl.to(l, { autoAlpha: 1, duration: slot * 0.1 }, at);
        else speak(tl, l, at, slot * 0.42);
        tl.to(l, { autoAlpha: 0, y: rm ? 0 : -28, duration: slot * 0.2, ease: 'power1.in' }, at + slot * 0.8);
      });
      tl.fromTo(q('.sd-gallery'), { autoAlpha: 0, x: rm ? 0 : () => innerWidth * 0.7, scale: rm ? 1 : 0.9 }, { autoAlpha: 1, x: 0, scale: 1, duration: 0.09, ease: 'power3.out' }, GALLERY)
        .to(q('.sd-gallery'), { autoAlpha: 0, scale: rm ? 1 : 0.55, duration: 0.07, ease: 'power2.in' }, MOSAIC)
        .to(q('.sd-mosaic'), { autoAlpha: 1, duration: 0.02 }, MOSAIC + 0.02);
      if (rm) tl.from(tiles, { autoAlpha: 0, duration: 0.05 }, MOSAIC + 0.03);
      else
        // Every portrait flies in from its own side and lands in its place in the wall.
        tl.from(
          tiles,
          {
            autoAlpha: 0,
            scale: 0.2,
            x: (i: number) => Math.cos(i * 2.4) * innerWidth * 0.75,
            y: (i: number) => Math.sin(i * 2.4) * innerHeight * 0.6,
            rotation: (i: number) => ((i % 5) - 2) * 14,
            duration: 0.12,
            ease: 'power2.out',
            stagger: { amount: 0.08, from: 'center' },
          },
          MOSAIC + 0.03,
        ).fromTo(q('.sd-mosaic'), { scale: 1 }, { scale: 1.12, duration: 1 - FADE, ease: 'power1.in' }, FADE);
      tl.to(q('.stage'), { autoAlpha: 0, duration: 0.99 - FADE, ease: 'power1.inOut' }, FADE).to({}, { duration: 0.01 }, 0.99);

      const off = onProgress('sunday', (p) => {
        tl.progress(p);
        // the photos come while the lines are read, and go once the mosaic has taken over
        const show = p > LINES && p < MOSAIC + 0.08;
        if (show !== shown) {
          shown = show;
          curve();
        }
        fx.scene('sunday', p);
      });
      curve();
      return () => {
        off();
        keep(null);
        ro.disconnect();
        track.removeEventListener('scroll', onScroll);
        cancelAnimationFrame(raf);
        tl.kill();
      };
    });
  },

  beats: () => {
    const track = () => document.querySelector<HTMLElement>('.sd-track')!;
    return [
      { scroll: 0.08, dur: 2 },
      { scroll: 0.17, dur: 3 },
      { scroll: 0.26, dur: 3 },
      { scroll: 0.44, dur: 4 },
      ...Array.from({ length: 7 }, () => [{ wait: 1.8 }, { call: () => step(track(), 1) }]).flat(),
      { wait: 2 },
      { scroll: 0.84, dur: 6 },
      { wait: 1.5 },
      { scroll: 1, dur: 4 },
    ];
  },
};
