/**
 * Scroll architecture: Lenis (wheel smoothing only; touch stays native) driven by the
 * GSAP ticker, ScrollTrigger for every scene, CSS `position: sticky` instead of GSAP pins.
 * Scene heights use a stable --vh (updated only on width/orientation change) so the
 * iOS toolbar never reflows the story.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { bus, SCENE_ORDER, type SceneId } from './bus';
import { clamp, qs } from './dom';

gsap.registerPlugin(ScrollTrigger);

export type SceneLayout = 'sticky' | 'flow';

/** ScrollTrigger positions for the current-scene hand-over, and where a chapter jump lands. */
export interface SceneBounds {
  enter?: string;
  leave?: string;
  /** Scene progress a jump lands on (default 0). */
  land?: number;
}

interface Registered {
  id: SceneId;
  el: HTMLElement;
  layout: SceneLayout;
  progress: ScrollTrigger;
  toggle: ScrollTrigger;
  p: number;
  land: number;
}

let lenis: Lenis | null = null;
const scenes = new Map<SceneId, Registered>();
let current: SceneId | null = null;
let lastWidth = 0;
let lastOrientation = '';
let nearSent = new Set<SceneId>();

function setStableVh() {
  const vh = window.innerHeight * 0.01;
  document.documentElement.style.setProperty('--vh', `${vh}px`);
  lastWidth = window.innerWidth;
  lastOrientation = screen.orientation?.type ?? String(window.innerWidth > window.innerHeight);
}

export function initScroll(opts: { reducedMotion: boolean }): void {
  setStableVh();
  ScrollTrigger.config({ ignoreMobileResize: true });
  if (!opts.reducedMotion) {
    lenis = new Lenis({ autoRaf: false, syncTouch: false, lerp: 0.1, smoothWheel: true });
    lenis.on('scroll', (e: Lenis) => {
      ScrollTrigger.update();
      bus.emit('scroll:velocity', { v: e.velocity });
    });
    gsap.ticker.add((t) => lenis?.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  } else {
    let lastY = scrollY;
    let lastT = performance.now();
    addEventListener(
      'scroll',
      () => {
        const t = performance.now();
        bus.emit('scroll:velocity', { v: ((scrollY - lastY) / Math.max(1, t - lastT)) * 16 });
        lastY = scrollY;
        lastT = t;
      },
      { passive: true },
    );
  }

  let t: number | undefined;
  addEventListener('resize', () => {
    clearTimeout(t);
    t = window.setTimeout(() => {
      const o = screen.orientation?.type ?? String(window.innerWidth > window.innerHeight);
      if (window.innerWidth === lastWidth && o === lastOrientation) return; // toolbar-only resize: ignore
      const keep = snapshot();
      setStableVh();
      ScrollTrigger.refresh();
      if (keep) restore(keep);
    }, 200);
  });
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

export function getLenis() {
  return lenis;
}

/** Register a scene section. Emits enter/leave/progress/near on the bus. */
export function registerScene(id: SceneId, el: HTMLElement, layout: SceneLayout, bounds: SceneBounds = {}): void {
  const r = { id, el, layout, p: 0, land: bounds.land ?? 0 } as Registered;
  r.progress = ScrollTrigger.create({
    trigger: el,
    start: layout === 'sticky' ? 'top top' : 'top bottom',
    end: layout === 'sticky' ? 'bottom bottom' : 'bottom top',
    onUpdate: (st) => {
      const p = Math.round(st.progress * 1000) / 1000;
      if (p === r.p) return;
      r.p = p;
      bus.emit('scene:progress', { id, p });
      if (p > 0.5) near(id);
    },
  });
  r.toggle = ScrollTrigger.create({
    trigger: el,
    start: bounds.enter ?? 'top 55%',
    end: bounds.leave ?? 'bottom 45%',
    onToggle: (st) => {
      const dir = (st.direction as 1 | -1) || 1;
      if (st.isActive) {
        if (current && current !== id) bus.emit('scene:leave', { id: current, dir });
        current = id;
        bus.emit('scene:enter', { id, dir });
        near(id, true);
        if (!location.hash.startsWith('#archive')) history.replaceState(null, '', `#${id}`);
      } else if (current === id) {
        bus.emit('scene:leave', { id, dir });
      }
    },
  });
  scenes.set(id, r);
}

function near(id: SceneId, self = false) {
  const i = SCENE_ORDER.indexOf(id);
  const next = self ? id : SCENE_ORDER[i + 1];
  if (!next || nearSent.has(next)) return;
  nearSent.add(next);
  bus.emit('scene:near', { id: next });
}

export const currentScene = () => current;
export const sceneP = (id: SceneId) => scenes.get(id)?.p ?? 0;
export const hasScene = (id: SceneId) => scenes.has(id);
export const sceneEl = (id: SceneId) => scenes.get(id)?.el ?? null;

/** Document Y for a scene-local progress value. */
export function yFor(id: SceneId, p = 0): number {
  const r = scenes.get(id);
  if (!r) return 0;
  const st = r.progress;
  return st.start + clamp(p) * (st.end - st.start);
}

/**
 * Where a jump to a scene lands. Sticky scenes: their progress range. Flow scenes: their
 * progress starts when the top enters at the bottom, so p=0 there would land on the previous
 * scene; land with the scene's top at the top of the viewport instead.
 */
function landY(id: SceneId, p: number): number {
  const r = scenes.get(id);
  if (!r) return 0;
  if (r.layout === 'sticky') return yFor(id, p);
  const top = r.progress.start + window.innerHeight;
  return top + clamp(p) * Math.max(0, r.progress.end - window.innerHeight - top);
}

export function scrollY_(): number {
  return lenis ? lenis.scroll : window.scrollY;
}

/** Smooth scroll that resolves when it arrives (or is interrupted). */
export function scrollToY(y: number, o: { duration?: number; immediate?: boolean; lock?: boolean } = {}): Promise<void> {
  return new Promise((resolve) => {
    if (lenis) {
      lenis.scrollTo(y, {
        duration: o.duration ?? 1.2,
        immediate: o.immediate,
        lock: o.lock,
        force: true,
        easing: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
        onComplete: () => resolve(),
      });
      if (o.immediate) resolve();
      return;
    }
    window.scrollTo({ top: y, behavior: o.immediate ? 'instant' : 'smooth' });
    if (o.immediate) return resolve();
    const done = () => {
      removeEventListener('scrollend', done);
      resolve();
    };
    addEventListener('scrollend', done, { once: true });
    setTimeout(done, (o.duration ?? 1.2) * 1000 + 400);
  });
}

/** Stop any scroll in flight (director pause). */
export function haltScroll() {
  if (lenis) lenis.scrollTo(lenis.scroll, { immediate: true, force: true });
}

export function stopScroll() {
  lenis?.stop();
  document.documentElement.classList.add('scroll-locked');
}
export function startScroll() {
  lenis?.start();
  document.documentElement.classList.remove('scroll-locked');
}

/**
 * Hold the walk where it is while a film plays, so a stray swipe can't cut it off. The page keeps
 * its position; `onTry` runs when DAD tries to scroll, to point him at the pause button.
 */
let holding: AbortController | null = null;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);
export function holdScroll(on: boolean, onTry?: () => void) {
  if (on === !!holding) return;
  if (!on) {
    holding?.abort();
    holding = null;
    startScroll();
    return;
  }
  holding = new AbortController();
  const { signal } = holding;
  stopScroll();
  // iOS can still pan a locked page: refuse the gesture itself. Dialogs and "Explore the Gift" keep theirs.
  const block = (e: Event) => {
    if ((e.target as Element | null)?.closest?.('dialog, #archive')) return;
    if (e.cancelable) e.preventDefault();
    onTry?.();
  };
  addEventListener('touchmove', block, { passive: false, signal });
  addEventListener('wheel', block, { passive: false, signal });
  addEventListener('keydown', (e) => SCROLL_KEYS.has(e.key) && block(e), { signal });
}

/** Chapter jump under a Night Ink veil; scenes mute SFX/auto-triggers in between. */
let fontsSettled = false;

export async function jumpTo(id: SceneId, p = scenes.get(id)?.land ?? 0): Promise<void> {
  if (!scenes.has(id)) return;
  const veil = document.documentElement.dataset.still ? null : qs('#veil');
  bus.emit('nav:jump', { to: id, phase: 'start' });
  veil?.classList.add('is-on');
  // Same beat with or without the veil (?still): jumping any sooner can land before the
  // first layout settles and be undone (QA deep links under ?still landed on This Way).
  await new Promise((r) => setTimeout(r, 320));
  // Land once, on settled layout: fonts and a fresh refresh first, then re-check and correct
  // under the veil if anything above the target moved while we were jumping.
  if (!fontsSettled) {
    await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 900))]);
    fontsSettled = true;
    ScrollTrigger.refresh();
  }
  await scrollToY(landY(id, p) + 2, { immediate: true });
  ScrollTrigger.update();
  await new Promise((r) => setTimeout(r, 60));
  const y = landY(id, p) + 2;
  if (Math.abs(scrollY_() - y) > 4) {
    await scrollToY(y, { immediate: true });
    ScrollTrigger.update();
  }
  bus.emit('nav:jump', { to: id, phase: 'end' });
  veil?.classList.remove('is-on');
}

function snapshot(): { id: SceneId; p: number } | null {
  if (!current) return null;
  const r = scenes.get(current)!;
  const st = r.progress;
  const y = scrollY_();
  return { id: current, p: clamp((y - st.start) / Math.max(1, st.end - st.start)) };
}
function restore(s: { id: SceneId; p: number }) {
  scrollToY(yFor(s.id, s.p), { immediate: true });
}

export function refresh() {
  ScrollTrigger.refresh();
}
