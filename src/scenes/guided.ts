/**
 * The three film chapters (03 The Man We Call DAD, 04 After the Amen, 05 DAD, It's Our Turn!)
 * share one guided shape on a sticky stage: the title card, then each intro line on its own
 * in the middle of the screen, then the film rises into place with the words after it.
 * Scroll drives it; the film plays when DAD taps it.
 */
import { gsap } from 'gsap';
import { h } from '../core/dom';
import { fx } from '../core/fx';
import { playable } from '../core/assets';
import { sceneP, scrollToY, yFor } from '../core/scroll';
import type { PlayerHandle } from '../core/contracts';
import type { SceneId } from '../core/bus';
import type { FilmChapter } from '../content/types';
import { heading, onProgress, onMedia, speak, MQ, type Ctx } from './kit';

export interface Guided {
  /** Title, lines and the film, stacked in one grid cell (scenes add their own layers). */
  root: HTMLElement;
  player: PlayerHandle | null;
}

export function guidedFilm(id: SceneId, c: FilmChapter, playerId: string): Guided {
  const host = h('div', { class: 'gf-player' });
  const e = playable(c.video);
  const player = e ? fx.player(host, e, { id: playerId, kind: 'video', label: c.play, variant: 'inline' }) : null;
  const poster = e?.video?.poster;
  const root = h(
    'div',
    { class: 'gf' },
    // The film's own colours, blurred far back: the room takes the film's light.
    poster ? h('div', { class: 'gf-glow', 'aria-hidden': 'true' }, h('img', { src: poster, alt: '', decoding: 'async', loading: 'lazy' })) : null,
    h(
      'header',
      { class: 'gf-title' },
      c.eyebrow ? h('p', { class: 'eyebrow gf-eyebrow' }, c.eyebrow) : null,
      heading(id, c.title, 'gf-h display-xl', 'h2'),
    ),
    h('div', { class: 'gf-lines' }, c.intro.map((l) => h('p', { class: `gf-line ${l.strong ? 'gf-line--strong display-l' : 'display-m'}` }, l.text))),
    h(
      'figure',
      { class: 'gf-film' },
      h('p', { class: 'gf-film__label caps' }, c.title),
      host,
      h('figcaption', { class: 'gf-after' }, c.after.map((t) => h('p', { class: 'display-s' }, t))),
    ),
  );
  return { root, player };
}

export interface GuidedTimes {
  /** Scene progress where the lines start and end (each line gets an equal share). */
  lines: [number, number];
  /** Scene progress where the film rises. */
  film: number;
  /** Scene progress where the film's colours start to glow behind (default: just before it rises). */
  glow?: number;
  /** Extra steps (doors, light) added to the same timeline. */
  extra?: (tl: gsap.core.Timeline, rm: boolean) => void;
}

/** Scene progress by which the film is square on and its words are up. */
const settled = (t: GuidedTimes) => Math.min(1, t.film + 0.24);

/** Scroll-scrubbed: the title holds, steps aside, each line has the screen alone, the film rises. */
export function mountGuided({ mm }: Ctx, id: SceneId, el: HTMLElement, t: GuidedTimes) {
  // The page holds still while the film plays, so bring the film square on first.
  const mediaId = el.querySelector<HTMLElement>('[data-media-id]')?.dataset.mediaId;
  if (mediaId)
    onMedia(mediaId, {
      play: () => {
        if (sceneP(id) < settled(t)) void scrollToY(yFor(id, settled(t)), { duration: 0.7 });
      },
    });
  const q = gsap.utils.selector(el);
  mm.add({ motion: MQ.motion, rm: MQ.rm }, (cond) => {
    const { rm } = cond.conditions as { rm: boolean };
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
    const lines = q('.gf-line');
    const [a, b] = t.lines;
    const slot = (b - a) / Math.max(1, lines.length);
    gsap.set(lines, { autoAlpha: 0 });
    tl.to(q('.gf-title'), rm ? { autoAlpha: 0, duration: 0.03 } : { autoAlpha: 0, y: -40, scale: 0.94, duration: 0.05, ease: 'power1.in' }, a - 0.05);
    lines.forEach((l, i) => {
      const at = a + i * slot;
      if (rm) tl.to(l, { autoAlpha: 1, duration: 0.02 }, at).to(l, { autoAlpha: 0, duration: 0.02 }, at + slot * 0.8);
      else {
        speak(tl, l, at, slot * 0.42);
        tl.to(l, { autoAlpha: 0, y: -30, scale: 1.08, filter: 'blur(6px)', duration: slot * 0.22, ease: 'power1.in' }, at + slot * 0.76);
      }
    });
    if (rm) tl.from(q('.gf-film'), { autoAlpha: 0, duration: 0.05 }, t.film);
    else
      tl.from(q('.gf-film'), { autoAlpha: 0, y: () => innerHeight * 0.3, scale: 0.72, rotationX: 38, transformPerspective: 1000, duration: 0.13, ease: 'power2.out' }, t.film)
        .from(q('.gf-film__label'), { autoAlpha: 0, y: 12, duration: 0.05 }, t.film + 0.06);
    tl.from(q('.gf-after p'), { autoAlpha: 0, y: 16, duration: 0.05, stagger: 0.04 }, t.film + 0.12).to({}, { duration: 0.01 }, 1);
    if (q('.gf-glow').length) tl.from(q('.gf-glow'), { autoAlpha: 0, duration: 0.15 }, t.glow ?? t.film - 0.05);
    t.extra?.(tl, rm);
    const off = onProgress(id, (p) => {
      tl.progress(p);
      fx.scene(id, p);
    });
    return () => {
      off();
      tl.kill();
    };
  });
}
