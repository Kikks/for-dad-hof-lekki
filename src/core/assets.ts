/**
 * Slot → DOM. Resolves media slots through E3's generated manifest and renders
 * responsive <picture>s, muted atmosphere loops, or a graceful plate when a slot is empty.
 */
import type { MediaEntry, ImageAsset } from './contracts';
import { resolve } from '../media/final';
import { thumbs } from '../media/photos.generated';
import { photosIn } from './ahead';
import { bus, SCENE_ORDER, type SceneId } from './bus';
import { h } from './dom';

export function entry(slot: string | undefined): MediaEntry | undefined {
  if (!slot) return undefined;
  try {
    return resolve(slot);
  } catch {
    return undefined;
  }
}

/** True when a slot has something to show: an image, or a video/YouTube poster. */
export const hasImage = (slot: string | undefined): boolean => {
  const e = entry(slot);
  return !!(e?.image || e?.video?.poster || e?.youtube?.poster);
};

/** The first slot in the list that has something to show (new slots drop in ahead of fallbacks). */
export const firstImage = (...slots: (string | undefined)[]): string | undefined => slots.find(hasImage);

/** True when the slot resolves to playable media (video/audio/youtube). */
export function playable(slot: string | undefined): MediaEntry | undefined {
  const e = entry(slot);
  if (!e) return undefined;
  if (e.kind === 'video' && e.video) return e;
  if (e.kind === 'audio' && e.audio) return e;
  if (e.kind === 'youtube' && e.youtube) return e;
  return undefined;
}

const srcset = (list: { w: number; url: string }[]) => list.map((s) => `${s.url} ${s.w}w`).join(', ');

function pictureFromAsset(img: ImageAsset, alt: string, sizes: string, eager: boolean, cls: string) {
  const pic = h('picture', { class: cls });
  if (img.avif?.length) pic.append(h('source', { type: 'image/avif', srcset: srcset(img.avif), sizes }));
  if (img.webp?.length) pic.append(h('source', { type: 'image/webp', srcset: srcset(img.webp), sizes }));
  const jpg = img.jpg?.length ? img.jpg : img.webp;
  const fallback = jpg?.[Math.min(1, jpg.length - 1)]?.url ?? '';
  pic.append(
    h('img', {
      class: 'media-leaf',
      src: fallback,
      srcset: jpg?.length ? srcset(jpg) : null,
      sizes,
      alt,
      width: img.w,
      height: img.h,
      loading: eager ? 'eager' : 'lazy',
      decoding: 'async',
      draggable: 'false',
    }),
  );
  return pic;
}

export interface PictureOpts {
  alt?: string;
  sizes?: string;
  eager?: boolean;
  cls?: string;
  /** Text on the plate shown when the slot is empty. */
  plate?: string;
  /** Focal point [x, y] in 0..1, applied as object-position so crops keep the subject. */
  focal?: [number, number];
  /** A smaller file already at hand, shown until this one lands. */
  under?: string;
}

/** An image (or a video's poster) for a slot; a soft plate if nothing exists yet. */
export function picture(slot: string | undefined, o: PictureOpts = {}): HTMLElement {
  const e = entry(slot);
  const alt = o.alt ?? '';
  const sizes = o.sizes ?? '100vw';
  const cls = `pic ${o.cls ?? ''}`.trim();
  const focus = (pic: HTMLElement) => {
    if (o.focal) pic.style.setProperty('--focal', `${(o.focal[0] * 100).toFixed(1)}% ${(o.focal[1] * 100).toFixed(1)}%`);
    return pic;
  };
  if (e?.image) {
    const pic = pictureFromAsset(e.image, alt, sizes, !!o.eager, cls);
    pic.dataset.status = e.status;
    pic.style.setProperty('aspect-ratio', `${e.image.w} / ${e.image.h}`);
    // On the <img> itself, so the blur takes the same crop and the same light as the photo.
    const under = [o.under, thumbs[slot!]].filter(Boolean).map((u) => `url("${u}")`);
    if (under.length) pic.querySelector('img')!.style.backgroundImage = under.join(', ');
    return focus(pic);
  }
  const poster = e?.video?.poster ?? e?.youtube?.poster;
  if (poster) {
    const pic = h('picture', { class: cls, 'data-status': e!.status });
    pic.append(h('img', { class: 'media-leaf', src: poster, alt, loading: o.eager ? 'eager' : 'lazy', decoding: 'async' }));
    return focus(pic);
  }
  return plate(o.plate ?? '', cls, alt);
}

export function plate(label: string, cls = '', alt = ''): HTMLElement {
  return h(
    'div',
    { class: `plate ${cls}`.trim(), 'data-status': 'placeholder', role: alt ? 'img' : null, 'aria-label': alt || null },
    label ? h('span', { class: 'plate__label' }, label) : null,
  );
}

/* ───────────── Muted atmosphere loops, activated per scene ───────────── */

interface Loop {
  el: HTMLVideoElement;
  scene: SceneId;
  src: string;
  loaded: boolean;
}
const loops: Loop[] = [];
let saveData = false;

/** A muted, looping background video. Falls back to its poster (or a plate) when not possible. */
export function loop(slot: string, scene: SceneId, cls = 'loop'): HTMLElement {
  const e = entry(slot);
  if (!e?.video?.p720) return picture(slot, { cls, alt: '' });
  const portrait = matchMedia('(orientation: portrait) and (max-width: 767px)').matches;
  const src = (portrait && e.video.portrait) || e.video.p720;
  const el = h('video', {
    class: `${cls} media-leaf`,
    muted: true,
    loop: true,
    playsinline: true,
    preload: 'none',
    poster: e.video.poster,
    'aria-hidden': 'true',
    disablepictureinpicture: true,
    'data-status': e.status,
  }) as HTMLVideoElement;
  el.muted = true;
  el.defaultMuted = true;
  loops.push({ el, scene, src, loaded: false });
  return el;
}

const idx = (id: SceneId) => SCENE_ORDER.indexOf(id);

/** Photos first: until they are in, a video's poster stands for it. */
async function load(l: Loop) {
  if (l.loaded || saveData) return;
  l.loaded = true;
  await photosIn;
  if (!l.loaded || l.el.getAttribute('src')) return;
  l.el.src = l.src;
  l.el.preload = 'auto';
}
function unload(l: Loop) {
  if (!l.loaded) return;
  l.el.pause();
  l.el.removeAttribute('src');
  l.el.load();
  l.loaded = false;
}

export function initLoops(opts: { saveData: boolean }): void {
  saveData = opts.saveData;
  bus.on('scene:near', ({ id }) => loops.filter((l) => l.scene === id).forEach(load));
  let here: SceneId | null = null;
  bus.on('scene:enter', ({ id }) => {
    here = id;
    const i = idx(id);
    for (const l of loops) {
      const d = Math.abs(idx(l.scene) - i);
      if (l.scene === id) {
        void load(l).then(() => {
          if (here === id) l.el.play().catch(() => {});
        });
      } else if (d > 2) unload(l);
      else l.el.pause();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) loops.forEach((l) => l.el.pause());
  });
}
