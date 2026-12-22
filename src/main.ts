/**
 * Boot. The gate overlay is plain HTML/CSS (index.html, src/gate.ts). This file reads
 * preferences, loads the app and mounts the walk behind the gate at once (so it is ready by the
 * time the letter has been read), then turns the "Walk In" tap into the walk. Audio is unlocked synchronously inside
 * the tap (iOS loses the gesture across an await).
 */
import './styles/index.css';
import type { Tier } from './core/bus';
import { initGate } from './gate';

type Prime = () => unknown;
const unlockMods = import.meta.glob<{ prime?: Prime; unlock?: Prime; unlockAudio?: Prime; default?: Prime }>('./audio/unlock.ts', { eager: true });
const unlock = Object.values(unlockMods)[0];

export type GateChoice = 'walk' | 'sound' | 'quiet';

const html = document.documentElement;
const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
const saveData = !!conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? '');
const params = new URLSearchParams(location.search);
const forceTier = params.has('tier') ? (Number(params.get('tier')) as Tier) : undefined;
html.dataset.rm = rm ? '1' : '0';
html.dataset.save = saveData ? '1' : '0';
html.dataset.tier = '0';
if (params.has('proof')) html.dataset.proof = '1';
if (params.has('still')) html.dataset.still = '1'; // QA screenshots: no CSS transitions
html.classList.add('js');

/** Unlock Web Audio + bless the media pool. Must run synchronously inside a user gesture. */
export function primeAudio(): AudioContext | null {
  try {
    const fn = unlock?.prime ?? unlock?.unlockAudio ?? unlock?.unlock ?? unlock?.default;
    if (fn) {
      const r = fn() as AudioContext | { ctx?: AudioContext; context?: AudioContext } | undefined;
      if (r instanceof AudioContext) return r;
      if (r && typeof r === 'object') return r.ctx ?? r.context ?? null;
      return null;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx({ latencyHint: 'playback' });
    ctx.resume().catch(() => {});
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
    return ctx;
  } catch (e) {
    console.warn('[boot] audio unlock failed', e);
    return null;
  }
}

const appChunk = () => import('./app');
let appP: ReturnType<typeof appChunk> | null = null;
const loadApp = () => (appP ??= appChunk());

const gate = document.getElementById('gate')!;
const prefs = { reducedMotion: rm, saveData, forceTier };
const scene = initGate(gate, { reducedMotion: rm });
const story = document.getElementById('story')!;

/** The walk, mounted behind the gate: scroll locked, silent. A failed load is tried again at the tap. */
let mountP: ReturnType<typeof loadApp> | null = null;
let mounted = false;
function mountBehind() {
  return (mountP ??= loadApp()
    .then(async (app) => {
      await app.mount({ prefs, primeAudio, gated: true });
      mounted = true;
      return app;
    })
    .catch((e) => {
      mountP = appP = null;
      throw e;
    }));
}
function gated() {
  html.classList.add('is-gated');
  story.inert = true;
  mountBehind().catch((e) => console.error('[boot] failed to mount', e));
}

/**
 * One way in, with sound: audio is primed synchronously inside the tap (iOS loses the gesture
 * across an await), then the letter clears to This Way and the walk is open.
 */
async function walkIn() {
  const ctx = primeAudio();
  sessionStorage.setItem('hof-mode', 'sound');
  gate.setAttribute('aria-busy', 'true');
  const app = await mountBehind();
  const entering = app.enter({ choice: 'sound', ctx, cue: true });
  await scene.open({
    quick: !!app.deepLink(),
    logo: document.querySelector<SVGSVGElement>('.tw-logo'),
    onLight: () => {
      html.classList.remove('is-gated');
      story.inert = false;
    },
  });
  gate.hidden = true;
  await entering;
}

gate.querySelector<HTMLButtonElement>('.gate__walk')!.addEventListener('click', () => {
  if (gate.hasAttribute('aria-busy')) return;
  walkIn().catch((e) => {
    console.error('[boot] failed to start', e);
    gate.classList.remove('is-dawn', 'is-day', 'is-quick');
    gate.hidden = false;
    gate.removeAttribute('aria-busy');
  });
});

/* "See everything" (the skip link) works before, and without, walking in. Once the walk is
   mounted, app.ts owns every [data-action="archive"] click. */
async function archiveFromGate() {
  const app = await loadApp();
  // Leaving the plain view lands on the gate, with the walk mounted behind it.
  app.archiveOnly(() => {
    if (!gate.hidden) gated();
  });
}
document.querySelector('.skip-link[data-action="archive"]')?.addEventListener('click', (e) => {
  if (mounted || gate.hidden) return;
  e.preventDefault();
  archiveFromGate();
});

if (location.hash === '#archive' || location.pathname.replace(/\/$/, '') === '/archive') archiveFromGate();
/* QA / sharing shortcut: ?enter=quiet skips the gate (sound needs a tap, so only 'quiet' is honoured). */
else if (params.get('enter') === 'quiet') {
  gate.hidden = true;
  loadApp()
    .then((app) => app.start({ choice: 'quiet', ctx: null, prefs, primeAudio }))
    .catch((e) => console.error('[boot] failed to start', e));
} else gated();
