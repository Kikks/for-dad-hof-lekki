/**
 * The experience. Loaded at boot and mounted behind the gate while its letter is read;
 * entered by the gate tap.
 * Builds every available scene, wires scroll + chrome + director, then layers in the
 * optional modules (gold line, WebGL stage, audio engine) without ever blocking on them.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { bus, type Mode, type SceneId, type Tier } from './core/bus';
import { fx } from './core/fx';
import { initScroll, registerScene, jumpTo, refresh, hasScene, currentScene, sceneP, stopScroll, startScroll, holdScroll } from './core/scroll';
import { initLoops } from './core/assets';
import { mountChrome } from './core/chrome';
import { createDirector, type Director } from './core/director';
import { openArchive, closeArchive, archiveOpen } from './core/archive';
import { story } from './content/story';
import { SCENES } from './scenes';
import type { Ctx } from './scenes/kit';
import type { LineMode } from './core/contracts';
import type { GateChoice } from './main';

/* E2's tier-0 look (CSS grain, vignette, flame) ships with the app when present. */
import.meta.glob('./gl/fallback.css', { eager: true });

interface Prefs {
  reducedMotion: boolean;
  saveData: boolean;
  forceTier?: Tier;
}

let director: Director | null = null;
let mounted: Promise<void> | null = null;
let entered = false;
let settled: Promise<void> = Promise.resolve();
let initialHash = '' as SceneId;

/** A deep link (#film, …) to take once the gate is passed, or null for the opening. */
export const deepLink = () => (initialHash && initialHash !== 'thisway' && hasScene(initialHash) ? initialHash : null);

/** The plain view, opened before (or without) walking in; onClose runs when it is left. */
export function archiveOnly(onClose: () => void) {
  openArchive(story, onClose);
  const back = () => {
    if (location.hash === '#archive' || !archiveOpen()) return;
    removeEventListener('popstate', back);
    closeArchive(onClose);
  };
  addEventListener('popstate', back);
}

/** No gate (?enter=quiet): mount and walk straight in. */
export async function start(o: { choice: GateChoice; ctx: AudioContext | null; prefs: Prefs; primeAudio: () => AudioContext | null }) {
  await mount({ prefs: o.prefs, primeAudio: o.primeAudio, gated: false });
  await enter({ choice: o.choice, ctx: o.ctx });
}

/**
 * Build and mount the whole walk. Gated (the default): This Way is live and visible under the
 * gate, scroll is locked, and nothing makes a sound until enter() runs inside the tap.
 */
export function mount(o: { prefs: Prefs; primeAudio: () => AudioContext | null; gated: boolean }): Promise<void> {
  return (mounted ??= mountOnce(o));
}

async function mountOnce(o: { prefs: Prefs; primeAudio: () => AudioContext | null; gated: boolean }) {
  const { prefs } = o;
  initialHash = location.hash.slice(1) as SceneId; // read before scenes rewrite the hash
  const mode: Mode = {
    sound: true, // the gate's one way in is with sound; enter() settles it
    autoplay: false,
    reducedMotion: prefs.reducedMotion,
    saveData: prefs.saveData,
    tier: 0,
  };
  fx.mode = mode;
  const html = document.documentElement;
  html.dataset.sound = '1';

  /* 1. scroll + scenes */
  initScroll({ reducedMotion: prefs.reducedMotion });
  if (o.gated) stopScroll();
  initLoops({ saveData: prefs.saveData });
  const mm = gsap.matchMedia();
  const ctx: Ctx = { story, mm };
  const host = document.getElementById('story')!;
  const built: { id: SceneId; el: HTMLElement }[] = [];
  for (const s of SCENES) {
    try {
      if (!s.available(story)) continue;
      const el = s.build(ctx);
      host.append(el);
      built.push({ id: s.id, el });
    } catch (e) {
      console.error(`[app] scene ${s.id} failed to build`, e);
    }
  }
  for (const { id, el } of built) {
    const section = el.tagName === 'SECTION' ? el : el.querySelector<HTMLElement>('section.scene')!;
    const s = SCENES.find((x) => x.id === id)!;
    registerScene(id, section, s.layout, s.bounds);
  }
  // Laid out before anything mounts: GSAP freezes percentages into pixels (and shuffles nodes about)
  // when it has to measure something inside a hidden parent.
  host.hidden = false;
  for (const { id, el } of built) {
    try {
      SCENES.find((s) => s.id === id)!.mount(ctx, el);
    } catch (e) {
      console.error(`[app] scene ${id} failed to mount`, e);
    }
  }
  refresh();

  /* 2. chrome + director */
  const setSound = (on: boolean) => {
    if (on) {
      const c = fx.ctx ?? o.primeAudio(); // inside the toggle's tap
      fx.loadAudio(c).then((a) => a?.setEnabled(true));
    } else fx.audio?.setEnabled(false);
    fx.mode = { ...fx.mode, sound: on };
    html.dataset.sound = on ? '1' : '0';
    bus.emit('sound', { on });
    bus.emit('mode', fx.mode);
  };
  const toArchive = () => {
    fx.pauseAll();
    openArchive(story);
  };
  mountChrome({ scenes: SCENES, onSound: setSound, onArchive: toArchive, director: () => director });
  director = createDirector(SCENES, ctx);
  html.classList.add('is-in');

  document.addEventListener('click', (e) => {
    const t = (e.target as Element).closest<HTMLElement>('[data-action]');
    if (!t || t.closest('#chrome')) return;
    if (t.dataset.action === 'archive') {
      e.preventDefault();
      director?.pause('user');
      toArchive();
    } else if (t.dataset.action === 'again') {
      jumpTo('thisway').then(() => fx.mode.autoplay && director?.start());
    }
  });
  addEventListener('popstate', () => {
    if (location.hash !== '#archive' && archiveOpen()) closeArchive();
    else if (location.hash === '#archive' && !archiveOpen()) toArchive();
  });

  /* grade hooks for E2 (fallback.css + stage): html[data-scene] and --scene-p */
  let cur: SceneId = 'gate';
  let pending = -1;
  const mirror = (id: SceneId) => {
    cur = id;
    html.dataset.scene = id;
  };
  bus.on('scene:enter', ({ id }) => mirror(id));
  // The first scene can enter while scenes are mounting, before this listener exists.
  const first = currentScene();
  if (first) {
    mirror(first);
    html.style.setProperty('--scene-p', sceneP(first).toFixed(3));
  }
  bus.on('scene:progress', ({ id, p }) => {
    if (id !== cur) return;
    if (pending < 0) requestAnimationFrame(() => {
      html.style.setProperty('--scene-p', pending.toFixed(3));
      pending = -1;
    });
    pending = p;
  });

  bus.emit('mode', mode);

  /* 3. settle at the top after load (the deep link, if any, is taken in enter()):
     ScrollTrigger's load-time refresh would undo an earlier jump. */
  history.scrollRestoration = 'manual';
  settled = new Promise<void>((r) => {
    const top = () => {
      window.scrollTo(0, 0);
      r();
    };
    if (document.readyState === 'complete') top();
    else addEventListener('load', top, { once: true });
  });

  /* 4. optional layers: never block the walk */
  // The gold line's route per scene: one table, applied on every enter and again once the
  // line has loaded (an enter that fired before it existed would otherwise be lost).
  const q1 = (sel: string) => document.querySelector(sel);
  const route: Record<SceneId, () => [LineMode, Element | null]> = {
    gate: () => ['hidden', null],
    thisway: () => ['floor', q1('.tw-thisway')],
    walkway: () => ['floor', q1('.wk-vanish')],
    film: () => ['hidden', null],
    witnesses: () => ['hidden', null],
    kids: () => ['hidden', null],
    sunday: () => ['hidden', null],
    turn: () => ['hidden', null],
    prayer: () => ['hidden', null],
    heritage: () => ['rewrite', q1('.he-logo')],
  };
  // The line rests while any film, clip or voice note is playing (it must never draw over
  // media) and takes its scene's route again when the last one pauses or ends.
  const playing = new Set<string>();
  const applyRoute = (id: SceneId) => {
    const g = fx.goldline;
    if (!g) return;
    const [m, a] = playing.size ? (['hidden', null] as [LineMode, null]) : route[id]();
    g.setMode(m, a);
    if (id === 'thisway') g.unspool(Math.min(1, sceneP('thisway') / 0.32));
    if (id === 'heritage') g.rewrite(Math.min(1, sceneP('heritage') / 0.5));
  };
  bus.on('scene:enter', ({ id }) => applyRoute(id));
  bus.on('media:play', ({ id, kind }) => {
    if (kind !== 'video') return; // voice notes, the song and the prayer have no frame to cross
    playing.add(id);
    fx.goldline?.setMode('hidden', null);
    holdScroll(true, nudge);
  });
  // Leaving the chapter by the menu ends its film first.
  bus.on('nav:jump', ({ phase }) => phase === 'start' && fx.pauseAll());
  // Trying to scroll while a film holds the page: its pause button pulses.
  let nudged = 0;
  const nudge = () => {
    const btn = document.querySelector<HTMLElement>('.mp.is-playing .mp__play');
    if (!btn || performance.now() - nudged < 900) return;
    nudged = performance.now();
    btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)', boxShadow: '0 0 0 14px rgb(230 181 106 / .25)' }, { transform: 'scale(1)' }], { duration: 700, easing: 'ease-out' });
  };
  const stopped = ({ id }: { id: string }) => {
    if (!playing.delete(id) || playing.size) return;
    holdScroll(false);
    applyRoute(currentScene() ?? 'thisway');
  };
  bus.on('media:pause', stopped);
  bus.on('media:end', stopped);
  const overlay = document.getElementById('goldline') as unknown as SVGSVGElement | null;
  const logo = document.querySelector<SVGSVGElement>('.tw-logo');
  if (overlay && logo)
    fx.loadGoldline(overlay, logo).then(() => {
      fx.goldline?.refresh();
      applyRoute(currentScene() ?? 'thisway');
    });
  ScrollTrigger.addEventListener('refresh', () => fx.goldline?.refresh());

  fx.probe({ saveData: prefs.saveData, reducedMotion: prefs.reducedMotion, force: prefs.forceTier }).then(async (tier) => {
    const canvas = document.getElementById('gl') as HTMLCanvasElement | null;
    let t: Tier = tier;
    if (tier > 0 && canvas) {
      const stage = await fx.loadStage(canvas, tier);
      t = stage ? stage.tier : 0;
    } else t = 0;
    html.dataset.tier = String(t);
    fx.mode = { ...fx.mode, tier: t };
    bus.emit('mode', fx.mode);
  });

}

/** Walk in: called inside the gate tap (audio already primed) or straight away for ?enter=quiet. */
export async function enter(o: { choice: GateChoice; ctx: AudioContext | null; cue?: boolean }) {
  if (entered) return;
  entered = true;
  await mounted;
  const html = document.documentElement;
  const mode: Mode = { ...fx.mode, sound: o.choice !== 'quiet', autoplay: o.choice === 'walk' };
  fx.mode = mode;
  html.dataset.mode = o.choice;
  html.dataset.sound = mode.sound ? '1' : '0';
  bus.emit('mode', mode);
  if (mode.sound)
    fx.loadAudio(o.ctx).then((a) => {
      a?.setEnabled(true);
      // the gate's cue: the motif's first phrase and a breath as the light comes back
      if (a && o.cue) {
        fx.motif('a');
        fx.sfx('breath');
      }
    });
  else if (o.ctx) fx.loadAudio(o.ctx).then((a) => a?.setEnabled(false));
  await settled;
  startScroll();

  const hash = deepLink();
  if (hash) await jumpTo(hash);

  /* lean back */
  if (mode.autoplay) setTimeout(() => director?.start(), 1200);
}
