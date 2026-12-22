/**
 * Per-scene grade table (E2). Night → dawn.
 * The GL overlay composites as `out = dom·(1−A) + S`, so a grade here is:
 *   lift  (S, RGB added light), shade (A, scalar darkening), vignette,
 *   a visible light source (leak + optional god rays), an edge rim,
 *   dust colour/alpha, and CSS media filter values (--g-sat/--g-sepia/--g-bright).
 * Values are display-space 0..1. Tune here; see docs/eng-E2-webgl.md §3.
 */
import type { SceneId } from '../core/bus';

export type V3 = [number, number, number];

export interface Grade {
  lift: V3;
  shade: number;
  vig: number;
  sat: number;
  sepia: number;
  bri: number;
  /** Leak source in viewport uv (0..1, y down; may be off-screen). */
  lx: number;
  ly: number;
  /** Leak radius as a fraction of the longer viewport side. */
  lr: number;
  lcol: V3;
  la: number;
  rays: number;
  /** Warm edge glow ("dawn behind the viewer"). */
  rim: number;
  dcol: V3;
  da: number;
}

const hex = (h: string): V3 => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export const PALETTE = {
  ink: hex('#0A1322'),
  blue: hex('#1E4982'),
  gold: hex('#E6B56A'),
  ember: hex('#C46A35'),
  ivory: hex('#F3ECDF'),
  dawn: hex('#F7D9A8'),
  ash: hex('#8E97A6'),
};

const BASE: Grade = {
  lift: [0, 0, 0],
  shade: 0.25,
  vig: 0.55,
  sat: 1,
  sepia: 0,
  bri: 1,
  lx: 0.5,
  ly: 0.5,
  lr: 0.35,
  lcol: PALETTE.gold,
  la: 0,
  rays: 0,
  rim: 0,
  dcol: PALETTE.gold,
  da: 0.6,
};

interface Entry {
  from: Partial<Grade>;
  to?: Partial<Grade>;
  /** Sub-range of scene p over which from→to happens. */
  range?: [number, number];
}

const COOL_DUST: V3 = [0.78, 0.84, 0.96];

export const GRADES: Record<SceneId, Entry> = {
  gate: {
    from: { lift: [0, 0.006, 0.02], shade: 0.3, vig: 0.6, sat: 0.5, bri: 0.85, la: 0, dcol: COOL_DUST, da: 0.35 },
  },
  thisway: {
    from: { lift: [0.004, 0.012, 0.034], shade: 0.25, sat: 0.55, bri: 0.9, lx: 0.5, ly: 1.05, lr: 0.55, lcol: PALETTE.blue, la: 0.1, dcol: COOL_DUST, da: 0.5 },
    to: { lift: [0.01, 0.012, 0.026], lcol: PALETTE.dawn, la: 0.2 },
  },
  walkway: {
    from: { lift: [0.01, 0.012, 0.026], shade: 0.22, vig: 0.5, sat: 0.6, sepia: 0, bri: 0.9, lx: 0.5, ly: 0.42, lr: 0.28, lcol: PALETTE.gold, la: 0.1, rays: 0.25, dcol: [0.9, 0.86, 0.78], da: 0.6 },
    to: { lift: [0.03, 0.02, 0.008], sat: 0.95, sepia: 0.15, bri: 1, la: 0.35, rays: 0.45, dcol: PALETTE.gold },
  },
  witnesses: {
    from: { lift: [0.02, 0.015, 0.01], shade: 0.22, vig: 0.55, sat: 0.9, sepia: 0.1, bri: 1, la: 0, rim: 0, dcol: PALETTE.gold, da: 0.5 },
    to: { lift: [0.032, 0.022, 0.012], rim: 0.25 },
  },
  kids: {
    from: { lift: [0.03, 0.02, 0.008], shade: 0.2, vig: 0.5, sat: 1, sepia: 0.05, bri: 1.02, la: 0.15, lcol: PALETTE.gold, dcol: PALETTE.gold, da: 0.55 },
  },
  film: {
    from: { lift: [0, 0, 0], shade: 0.45, vig: 0.8, sat: 1, sepia: 0, bri: 1, lx: 0.5, ly: 0.5, lr: 0.3, lcol: PALETTE.gold, la: 0.3, da: 0.25 },
    to: { la: 0 },
    range: [0, 0.3],
  },
  sunday: {
    from: { lift: [0.02, 0.014, 0.006], shade: 0.08, vig: 0.3, sat: 1.05, sepia: 0, bri: 1.02, lx: 0.5, ly: -0.1, lr: 0.6, lcol: PALETTE.dawn, la: 0.18, dcol: PALETTE.dawn, da: 0.7 },
  },
  turn: {
    from: { lift: [0.03, 0.012, 0], shade: 0.1, vig: 0.35, sat: 0.85, sepia: 0.3, bri: 0.95, lx: 0.5, ly: 0.62, lr: 0.5, lcol: PALETTE.dawn, la: 0, rays: 0, da: 0.45 },
    to: { lift: [0.014, 0.01, 0.005], shade: 0.05, vig: 0.3, sat: 1.05, sepia: 0.05, bri: 1.05, la: 0.25, rays: 0.4, dcol: PALETTE.dawn, da: 0.7 },
  },
  prayer: {
    from: { lift: [0.006, 0.006, 0.008], shade: 0.38, vig: 0.75, sat: 0.1, sepia: 0, bri: 0.8, lx: 0.5, ly: 0.42, lr: 0.6, lcol: PALETTE.gold, la: 0, rays: 0, dcol: [0.85, 0.85, 0.86], da: 0.3 },
    // The room warms as the flame grows.
    to: { lift: [0.05, 0.03, 0.01], shade: 0.08, vig: 0.35, sat: 0.95, bri: 1.1, la: 0.75, dcol: PALETTE.dawn, da: 0.8 },
  },
  heritage: {
    from: { lift: [0.045, 0.032, 0.014], shade: 0.1, vig: 0.35, sat: 1, sepia: 0.1, bri: 1.05, lx: 0.5, ly: 0.4, lr: 0.5, lcol: PALETTE.dawn, la: 0.08, rays: 0, dcol: PALETTE.dawn, da: 0.6 },
  },
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function cloneGrade(g: Grade): Grade {
  return { ...g, lift: [...g.lift] as V3, lcol: [...g.lcol] as V3, dcol: [...g.dcol] as V3 };
}

/** Grade for a scene at local progress p (0..1). */
export function gradeAt(id: SceneId, p: number, out: Grade = cloneGrade(BASE)): Grade {
  const e = GRADES[id];
  const a: Grade = { ...BASE, ...e.from } as Grade;
  let t = 0;
  if (e.to) {
    const [r0, r1] = e.range ?? [0, 1];
    t = Math.min(1, Math.max(0, (p - r0) / Math.max(1e-6, r1 - r0)));
    t = t * t * (3 - 2 * t);
  }
  const b: Grade = e.to ? ({ ...a, ...e.to } as Grade) : a;
  mixGrade(a, b, t, out);
  return out;
}

/** out = mix(a, b, t). Safe when out aliases a. */
export function mixGrade(a: Grade, b: Grade, t: number, out: Grade): Grade {
  out.lift = lerp3(a.lift, b.lift, t);
  out.lcol = lerp3(a.lcol, b.lcol, t);
  out.dcol = lerp3(a.dcol, b.dcol, t);
  out.shade = lerp(a.shade, b.shade, t);
  out.vig = lerp(a.vig, b.vig, t);
  out.sat = lerp(a.sat, b.sat, t);
  out.sepia = lerp(a.sepia, b.sepia, t);
  out.bri = lerp(a.bri, b.bri, t);
  out.lx = lerp(a.lx, b.lx, t);
  out.ly = lerp(a.ly, b.ly, t);
  out.lr = lerp(a.lr, b.lr, t);
  out.la = lerp(a.la, b.la, t);
  out.rays = lerp(a.rays, b.rays, t);
  out.rim = lerp(a.rim, b.rim, t);
  out.da = lerp(a.da, b.da, t);
  return out;
}

export const baseGrade = (): Grade => cloneGrade(BASE);
