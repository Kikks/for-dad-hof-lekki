/**
 * The WebGL stage (E2): one transparent canvas over the DOM.
 * - atmosphere: per-scene grade (lift/shade), grain, vignette, leak + god rays, rim, light pool
 * - dust of light (GPU), gather motes (CPU), prayer flame → ring → sun corona
 * - the Turn: cylindrical whip-pan between plates with velocity blur
 * - GPU watchdog: steps the tier down and emits 'gl:tier'
 * - writes --g-sat / --g-sepia / --g-bright on :root for DOM media filters
 * Spec: docs/eng-E2-webgl.md. Contract: src/core/contracts.ts (Stage, CreateStage).
 */
import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  Points,
  Scene,
  ShaderMaterial,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  Vector4,
  VideoTexture,
  WebGLRenderer,
} from 'three';
import { gsap } from 'gsap';
import type { SceneId, Tier } from '../core/bus';
import type { CreateStage, Stage } from '../core/contracts';
import { baseGrade, cloneGrade, gradeAt, mixGrade, PALETTE, type Grade } from './grades';
import {
  ATMOS_FRAG,
  DUST_FRAG,
  DUST_VERT,
  FLAME_FRAG,
  FULLSCREEN_VERT,
  MOTE_FRAG,
  MOTE_VERT,
  TURN_FRAG,
} from './shaders';

/* ───────────── tuning ───────────── */
const SHADE_SCALE = 0.6; // global multiplier on grade shade (A)
const LEAK_SCALE = 0.45; // global multiplier on leak intensity (S)
const LIFT_SCALE = 0.6; // global multiplier on lift (S)
const GRAIN = 0.045;
const DUST_COUNT: Record<Tier, number> = { 0: 0, 1: 250, 2: 700, 3: 1600 };
const DPR_CAP: Record<Tier, number> = { 0: 1, 1: 1, 2: 1.25, 3: 1.5 };
const MAX_FLY = 32;
const MAX_KEPT = 160;
const MIN_FLAME_MOTES = 48;
const RING_MORPH_MS = 2200; // flame → ring handoff duration after flame(…, {ring})
/** Logo geometry (brand/hof-lekki-logo*.svg viewBox units). */
const LOGO_VB = { x: 92.5, y: 91.8, w: 418.9, h: 358.7 };
const LOGO_RING = { cx: 314, cy: 240, r: 137, w: 6 };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const damp = (dt: number, rate: number) => 1 - Math.exp(-rate * dt);

function blendMat(params: ConstructorParameters<typeof ShaderMaterial>[0]): ShaderMaterial {
  const m = new ShaderMaterial({
    ...params,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  m.blending = CustomBlending;
  m.blendSrc = OneFactor;
  m.blendDst = OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = OneFactor;
  m.blendDstAlpha = OneMinusSrcAlphaFactor;
  return m;
}

function fullscreenGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
}

function coverScale(plateAspect: number, screenAspect: number): Vector2 {
  return plateAspect > screenAspect ? new Vector2(screenAspect / plateAspect, 1) : new Vector2(1, plateAspect / screenAspect);
}

interface Fly {
  on: boolean;
  t0: number;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
}

export const createStage: CreateStage = async (canvas, bus, initialTier) => {
  let tier: Tier = initialTier;
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const isReduced = () => reducedQuery.matches || !!bus.peek('mode')?.reducedMotion;
  const coarse = matchMedia('(pointer: coarse)').matches;

  if (tier === 0) return inertStage(0);

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: tier >= 3 ? 'high-performance' : 'default',
    });
  } catch (err) {
    console.warn('[gl] WebGL unavailable, falling back', err);
    bus.emit('gl:tier', { tier: 0 });
    return inertStage(0);
  }
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = true;

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tri = fullscreenGeometry();

  let W = Math.max(1, canvas.clientWidth || innerWidth);
  let H = Math.max(1, canvas.clientHeight || innerHeight);
  let dpr = Math.min(devicePixelRatio || 1, DPR_CAP[tier]);
  const res = new Vector2(W, H);

  /* ───── atmosphere ───── */
  const kiss = [new Vector4(), new Vector4(), new Vector4(), new Vector4()];
  const kissT0 = [0, 0, 0, 0];
  const atmosU = {
    uRes: { value: res },
    uTime: { value: 0 },
    uGrainSeed: { value: 0 },
    uGrain: { value: GRAIN },
    uLift: { value: new Vector3() },
    uShade: { value: 0 },
    uVig: { value: 0 },
    uLeakPos: { value: new Vector2(0.5, 0.5) },
    uLeakCol: { value: new Vector3(...PALETTE.gold) },
    uLeakA: { value: 0 },
    uLeakR: { value: 0.3 },
    uRays: { value: 0 },
    uRim: { value: 0 },
    uRimCol: { value: new Vector3(...PALETTE.dawn) },
    uPool: { value: new Vector3() },
    uKiss: { value: kiss },
  };
  const atmosMat = blendMat({
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: ATMOS_FRAG,
    uniforms: atmosU,
    defines: tier >= 2 ? { RAYS: 1 } : {},
  });
  const atmos = new Mesh(tri, atmosMat);
  atmos.frustumCulled = false;
  atmos.renderOrder = 1;
  scene.add(atmos);

  /* ───── dust ───── */
  const DUST_MAX = DUST_COUNT[3];
  const dustGeo = new BufferGeometry();
  {
    const seeds = new Float32Array(DUST_MAX * 4);
    for (let i = 0; i < DUST_MAX * 4; i++) seeds[i] = Math.random();
    dustGeo.setAttribute('aSeed', new BufferAttribute(seeds, 4));
    dustGeo.setAttribute('position', new BufferAttribute(new Float32Array(DUST_MAX * 3), 3));
  }
  const dustU = {
    uRes: { value: res },
    uTime: { value: 0 },
    uScroll: { value: 0 },
    uDpr: { value: dpr },
    uLevel: { value: 0 },
    uStretch: { value: 0 },
    uZ: { value: 0 },
    uBokehMax: { value: coarse ? 12 : 18 },
    uCol: { value: new Vector3(...PALETTE.gold) },
    uAlpha: { value: 0.6 },
  };
  const dustMat = blendMat({ vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, uniforms: dustU });
  const dust = new Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  dust.renderOrder = 2;
  scene.add(dust);
  const setDustCount = () => dustGeo.setDrawRange(0, isReduced() ? Math.min(40, DUST_COUNT[tier]) : DUST_COUNT[tier]);
  setDustCount();

  /* ───── motes (flying + kept + flame) ───── */
  const MOTES = MAX_FLY + MAX_KEPT;
  const motePos = new Float32Array(MOTES * 3);
  const moteSize = new Float32Array(MOTES);
  const moteAlpha = new Float32Array(MOTES);
  const moteGeo = new BufferGeometry();
  const motePosAttr = new BufferAttribute(motePos, 3);
  const moteSizeAttr = new BufferAttribute(moteSize, 1);
  const moteAlphaAttr = new BufferAttribute(moteAlpha, 1);
  moteGeo.setAttribute('position', motePosAttr);
  moteGeo.setAttribute('aSize', moteSizeAttr);
  moteGeo.setAttribute('aAlpha', moteAlphaAttr);
  const moteU = { uRes: { value: res }, uDpr: { value: dpr } };
  const moteMat = blendMat({ vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, uniforms: moteU });
  const motes = new Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  motes.renderOrder = 3;
  scene.add(motes);
  const flies: Fly[] = Array.from({ length: MAX_FLY }, () => ({ on: false, t0: 0, sx: 0, sy: 0, cx: 0, cy: 0 }));
  const keptSeed = Array.from({ length: MAX_KEPT }, () => [Math.random(), Math.random(), Math.random()]);
  let pooled = 0;
  let poolPulse = 0;

  /* ───── flame / ring / sun ───── */
  const flameU = {
    uRes: { value: res },
    uTime: { value: 0 },
    uFlamePos: { value: new Vector2() },
    uFlameSize: { value: 100 },
    uFlameA: { value: 0 },
    uBoost: { value: 0 },
    uRingPos: { value: new Vector2() },
    uRingR: { value: 100 },
    uRingW: { value: 3 },
    uRingA: { value: 0 },
    uSunPos: { value: new Vector2() },
    uSunR: { value: 100 },
    uSunA: { value: 0 },
  };
  const flameMat = blendMat({ vertexShader: FULLSCREEN_VERT, fragmentShader: FLAME_FRAG, uniforms: flameU });
  const flameMesh = new Mesh(tri, flameMat);
  flameMesh.frustumCulled = false;
  flameMesh.renderOrder = 4;
  flameMesh.visible = false;
  scene.add(flameMesh);
  let flameP = 0;
  let boost = 0;
  let boostTarget = 0;
  let ringRect: { cx: number; cy: number; r: number; w: number } | null = null;
  let morphStart = 0;

  /* ───── the Turn ───── */
  const blank = new Texture();
  const turnU = {
    uRes: { value: res },
    uFront: { value: blank as Texture },
    uBack: { value: blank as Texture },
    uWalls: { value: blank as Texture },
    uFrontS: { value: new Vector2(1, 1) },
    uBackS: { value: new Vector2(1, 1) },
    uHasWalls: { value: 0 },
    uTheta: { value: 0 },
    uFov: { value: Math.PI / 2.2 },
    uBlur: { value: 0 },
    uRoll: { value: 0 },
    uZoom: { value: 1 },
    uKiss: { value: 0 },
    uAlpha: { value: 0 },
  };
  const turnMat = blendMat({ vertexShader: FULLSCREEN_VERT, fragmentShader: TURN_FRAG, uniforms: turnU });
  const turnMesh = new Mesh(tri, turnMat);
  turnMesh.frustumCulled = false;
  turnMesh.renderOrder = 0;
  turnMesh.visible = false;
  scene.add(turnMesh);
  const plateAspect = { front: 16 / 9, back: 16 / 9 };
  let platesReady = false;
  let turnTextures: Texture[] = [];
  let turnP = 0;
  let turnPrev = 0;
  let turnVel = 0;
  let turnAlpha = 0;
  let turnDoneAt = 0;

  /* ───── state ───── */
  // The stage loads lazily, often after the first scene:enter (deep links, slow devices):
  // start from the scene the shell has already published on <html>.
  let sceneId: SceneId = (document.documentElement.dataset.scene as SceneId | undefined) ?? 'gate';
  let sceneP = parseFloat(document.documentElement.style.getPropertyValue('--scene-p')) || 0;
  const progress: Partial<Record<SceneId, number>> = { [sceneId]: sceneP };
  const cur: Grade = baseGrade();
  const target: Grade = baseGrade();
  let level = 0;
  let levelTarget = 0;
  let velocity = 0;
  let clean = 0;
  const playing = new Set<string>();
  let srcOverride: { x: number; y: number } | null = null;
  let lastActivity = performance.now();
  let lastScroll = scrollY;
  let dirty = true;
  let running = true;
  let disposed = false;
  let frame = 0;
  let t = 0;

  /* ───── CSS variables for DOM media ───── */
  const root = document.documentElement;
  let cssAt = 0;
  const cssLast = { sat: -1, sepia: -1, bri: -1, sun: -1 };
  let sunCss = 0;
  const writeCss = (now: number, force = false) => {
    if (!force && now - cssAt < 100) return;
    cssAt = now;
    const sat = cur.sat, sepia = cur.sepia, bri = cur.bri;
    if (force || Math.abs(sat - cssLast.sat) > 0.01) root.style.setProperty('--g-sat', sat.toFixed(3));
    if (force || Math.abs(sepia - cssLast.sepia) > 0.01) root.style.setProperty('--g-sepia', sepia.toFixed(3));
    if (force || Math.abs(bri - cssLast.bri) > 0.01) root.style.setProperty('--g-bright', bri.toFixed(3));
    if (force || Math.abs(sunCss - cssLast.sun) > 0.01) {
      if (sunCss > 0.001 || cssLast.sun > 0) root.style.setProperty('--g-sun', sunCss.toFixed(3));
      cssLast.sun = sunCss;
    }
    cssLast.sat = sat;
    cssLast.sepia = sepia;
    cssLast.bri = bri;
  };
  const clearCss = () => {
    root.style.removeProperty('--g-sat');
    root.style.removeProperty('--g-sepia');
    root.style.removeProperty('--g-bright');
    root.style.removeProperty('--g-sun');
  };

  /* ───── sizing ───── */
  const resize = () => {
    W = Math.max(1, canvas.clientWidth || innerWidth);
    H = Math.max(1, canvas.clientHeight || innerHeight);
    dpr = Math.min(devicePixelRatio || 1, DPR_CAP[tier]);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    res.set(W, H);
    dustU.uDpr.value = dpr;
    moteU.uDpr.value = dpr;
    turnU.uFov.value = W >= H ? Math.PI / 2.2 : Math.PI / 3.4;
    updateCover();
    dirty = true;
  };
  const updateCover = () => {
    const sa = W / H;
    turnU.uFrontS.value.copy(coverScale(plateAspect.front, sa));
    turnU.uBackS.value.copy(coverScale(plateAspect.back, sa));
  };
  let resizeTimer = 0;
  const ro = new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 150);
  });
  ro.observe(canvas);
  resize();

  /* ───── bus ───── */
  const offs: (() => void)[] = [];
  const graceUntil = { t: 0 };
  offs.push(
    bus.on('scene:progress', ({ id, p }) => {
      progress[id] = p;
      if (id === sceneId) sceneP = p;
      dirty = true;
    }),
    bus.on('scene:enter', ({ id }) => {
      sceneId = id;
      sceneP = progress[id] ?? 0;
      srcOverride = null;
      graceUntil.t = performance.now() + 1500;
      dirty = true;
    }),
    bus.on('scroll:velocity', ({ v }) => {
      velocity = v;
      lastActivity = performance.now();
    }),
    bus.on('light:gather', ({ x, y }) => {
      gather(x, y);
    }),
    bus.on('prayer:hold', ({ on }) => {
      boostTarget = on ? 1 : 0;
      dirty = true;
    }),
    bus.on('media:play', ({ id, kind }) => {
      if (kind === 'voice' || kind === 'video') playing.add(id);
      graceUntil.t = performance.now() + 1500;
    }),
    bus.on('media:pause', ({ id }) => void playing.delete(id)),
    bus.on('media:end', ({ id }) => void playing.delete(id)),
    bus.on('mode', () => {
      setDustCount();
      dirty = true;
    }),
  );

  const onVisibility = () => {
    running = !document.hidden;
    if (running) {
      lastActivity = performance.now();
      dirty = true;
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  const onFullscreen = () => {
    canvas.style.visibility = document.fullscreenElement ? 'hidden' : '';
  };
  document.addEventListener('fullscreenchange', onFullscreen);
  const onLost = (e: Event) => {
    e.preventDefault();
    console.warn('[gl] context lost → tier 0');
    setTier(0);
  };
  canvas.addEventListener('webglcontextlost', onLost);

  /* ───── gather ───── */
  const poolXY = () => [W * 0.5, H - 22] as const;
  function gather(x: number, y: number) {
    const now = performance.now();
    lastActivity = now;
    dirty = true;
    // kiss
    let ki = 0;
    for (let i = 1; i < 4; i++) if (kissT0[i] < kissT0[ki]) ki = i;
    kissT0[ki] = now;
    kiss[ki].set(x, y, 0, 0.12);
    if (isReduced()) {
      arrive();
      return;
    }
    const f = flies.find((m) => !m.on);
    if (!f) {
      arrive();
      return;
    }
    const [px, py] = poolXY();
    f.on = true;
    f.t0 = now;
    f.sx = x;
    f.sy = y;
    f.cx = (x + px) / 2 + (Math.random() - 0.5) * W * 0.15;
    f.cy = Math.min(y, py) - H * 0.25;
  }
  function arrive() {
    pooled++;
    poolPulse = 1;
    bus.emit('light:pooled', { count: pooled });
  }

  /* ───── watchdog ───── */
  const dts: number[] = [];
  let badSince = 0;
  let goodSince = 0;
  let upgradedOnce = false;
  // DEV only: ?nowatch pins the tier (headless QA on software GL would otherwise step down).
  const noWatch = import.meta.env.DEV && new URLSearchParams(location.search).has('nowatch');
  function watchdog(dtMs: number, now: number) {
    if (noWatch || dtMs > 100 || now < graceUntil.t) return;
    dts.push(dtMs);
    if (dts.length > 120) dts.shift();
    if (frame % 30 !== 0 || dts.length < 60) return;
    const sorted = [...dts].sort((a, b) => a - b);
    const p75 = sorted[Math.floor(sorted.length * 0.75)];
    const p90 = sorted[Math.floor(sorted.length * 0.9)];
    const mean = dts.reduce((a, b) => a + b, 0) / dts.length;
    const sd = Math.sqrt(dts.reduce((a, b) => a + (b - mean) * (b - mean), 0) / dts.length);
    const lowPower = Math.abs(mean - 33.3) < 2.5 && sd < 1.5; // iOS Low Power Mode / 30 Hz cap
    // Phones run at 30-50 fps more often than not; the light is what makes the walk feel alive
    // there, so a phone keeps tier 1 (one pass, no rays) unless it is truly struggling.
    const slow = coarse ? (tier > 1 ? 26 : 40) : 20;
    if (p75 > slow) {
      badSince ||= now;
      if (now - badSince > 2000) {
        badSince = 0;
        dts.length = 0;
        const floor: Tier = lowPower || (coarse && p75 < 40) ? 1 : 0;
        if (tier > floor) setTier((tier - 1) as Tier);
      }
    } else badSince = 0;
    if (!upgradedOnce && tier === 2 && !coarse && p90 < 10) {
      goodSince ||= now;
      if (now - goodSince > 5000) {
        upgradedOnce = true;
        setTier(3);
      }
    } else goodSince = 0;
  }

  function setTier(next: Tier) {
    if (next === tier || disposed) return;
    tier = next;
    if (tier === 0) {
      gsap.ticker.remove(tick);
      canvas.style.transition = 'opacity .6s';
      canvas.style.opacity = '0';
      clearCss();
      setTimeout(() => (canvas.style.visibility = 'hidden'), 650);
    } else {
      atmosMat.defines = tier >= 2 ? { RAYS: 1 } : {};
      atmosMat.needsUpdate = true;
      setDustCount();
      resize();
    }
    console.info(`[gl] tier → ${tier}`);
    bus.emit('gl:tier', { tier });
  }

  /* ───── turn plates ───── */
  const loader = new TextureLoader();
  const loadTex = (url: string) =>
    new Promise<Texture>((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });
  const prepTex = (tx: Texture) => {
    tx.generateMipmaps = false;
    tx.minFilter = LinearFilter;
    tx.magFilter = LinearFilter;
    tx.needsUpdate = true;
    return tx;
  };
  const aspectOf = (tx: Texture) => {
    const img = tx.image as { width?: number; height?: number; videoWidth?: number; videoHeight?: number } | undefined;
    const w = img?.videoWidth || img?.width || 16;
    const h = img?.videoHeight || img?.height || 9;
    return w / h;
  };

  async function turnPlates(plates: { front: string; walls?: string; back: string | HTMLVideoElement }) {
    if (disposed || tier === 0) return;
    try {
      const front = prepTex(await loadTex(plates.front));
      let back: Texture;
      if (typeof plates.back === 'string') back = prepTex(await loadTex(plates.back));
      else {
        const v = plates.back;
        back = prepTex(new VideoTexture(v));
        if (v.readyState < 1)
          await new Promise<void>((r) => v.addEventListener('loadedmetadata', () => r(), { once: true }));
      }
      const walls = plates.walls ? prepTex(await loadTex(plates.walls)) : null;
      turnTextures.forEach((tx) => tx.dispose());
      turnTextures = [front, back, ...(walls ? [walls] : [])];
      turnU.uFront.value = front;
      turnU.uBack.value = back;
      turnU.uWalls.value = walls ?? front;
      turnU.uHasWalls.value = walls ? 1 : 0;
      plateAspect.front = aspectOf(front);
      plateAspect.back = aspectOf(back);
      updateCover();
      platesReady = true;
      dirty = true;
    } catch (err) {
      console.warn('[gl] turn plates failed; DOM crossfade will carry the Turn', err);
      platesReady = false;
    }
  }

  /* ───── per-frame updates ───── */
  function updateGrade(dt: number, now: number) {
    const p = sceneId === 'turn' ? Math.max(sceneP, turnP) : sceneP;
    gradeAt(sceneId, p, target);
    if (srcOverride) {
      target.lx = srcOverride.x;
      target.ly = srcOverride.y;
    }
    if (sceneId === 'heritage' && ringRect) {
      target.lx = ringRect.cx / W;
      target.ly = ringRect.cy / H;
    }
    const k = isReduced() ? 1 : damp(dt, 4);
    mixGrade(cur, target, k, cur);

    const c = clean;
    atmosU.uLift.value.set(cur.lift[0] * LIFT_SCALE, cur.lift[1] * LIFT_SCALE, cur.lift[2] * LIFT_SCALE);
    atmosU.uShade.value = cur.shade * SHADE_SCALE * (1 - 0.6 * c);
    atmosU.uVig.value = cur.vig * (1 - c) + 0.15 * c;
    atmosU.uLeakPos.value.set(cur.lx, cur.ly);
    atmosU.uLeakCol.value.set(...cur.lcol);
    atmosU.uLeakA.value = cur.la * LEAK_SCALE * (1 - c);
    atmosU.uLeakR.value = cur.lr;
    atmosU.uRays.value = tier >= 2 ? cur.rays : 0;
    atmosU.uRim.value = cur.rim * (1 - c);
    atmosU.uGrain.value = GRAIN * (1 - 0.55 * c);
    dustU.uCol.value.set(...cur.dcol);
    writeCss(now);
  }

  function updateMotes(now: number) {
    const [px, py] = poolXY();
    let n = 0;
    // flying
    for (let i = 0; i < MAX_FLY; i++) {
      const f = flies[i];
      let a = 0, x = 0, y = 0;
      if (f.on) {
        const u = clamp01((now - f.t0) / 1100);
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const ie = 1 - e;
        x = ie * ie * f.sx + 2 * ie * e * f.cx + e * e * px;
        y = ie * ie * f.sy + 2 * ie * e * f.cy + e * e * py;
        a = 0.9 * Math.sin(Math.min(1, u * 1.2) * Math.PI * 0.5 + 0.0001);
        if (u >= 1) {
          f.on = false;
          a = 0;
          arrive();
        }
      }
      motePos[n * 3] = x;
      motePos[n * 3 + 1] = y;
      moteSize[n] = 9;
      moteAlpha[n] = a;
      n++;
    }
    // kept (orbiting the pool) / converging into the flame
    const conv = smooth(0, 0.55, flameP);
    const flameOn = flameP > 0;
    const nKept = Math.min(MAX_KEPT, flameOn ? Math.max(pooled, MIN_FLAME_MOTES) : pooled);
    const fx = W * 0.5, fy = H * 0.4;
    let fed = 0;
    for (let i = 0; i < MAX_KEPT; i++) {
      let a = 0, x = 0, y = 0;
      if (i < nKept) {
        const [s0, s1, s2] = keptSeed[i];
        const ang = s0 * Math.PI * 2 + t * (0.15 + s1 * 0.25) * (s2 > 0.5 ? 1 : -1);
        const rx = 24 + s1 * Math.min(W * 0.18, 140);
        const ry = 5 + s2 * 14;
        const ox = px + Math.cos(ang) * rx;
        const oy = py - 6 + Math.sin(ang) * ry;
        if (flameOn) {
          const delay = (i / Math.max(1, nKept)) * 0.5;
          const l = clamp01((conv - delay) / 0.5);
          const e = l * l * (3 - 2 * l);
          const wob = Math.sin(e * Math.PI) * Math.min(W, H) * 0.08;
          x = ox + (fx - ox) * e + Math.sin(oy * 0.013 + t * 0.9 + s0 * 6) * wob;
          y = oy + (fy - oy) * e + Math.cos(ox * 0.011 + t * 1.1 + s1 * 6) * wob;
          a = (0.35 + 0.4 * s2) * (1 - smooth(0.85, 1, e));
          if (e >= 1) fed++;
        } else {
          x = ox;
          y = oy;
          a = (0.25 + 0.35 * s2) * (0.7 + 0.3 * Math.sin(t * 2 + s0 * 9));
        }
      }
      motePos[n * 3] = x;
      motePos[n * 3 + 1] = y;
      moteSize[n] = 4 + s(i) * 3;
      moteAlpha[n] = a;
      n++;
    }
    motePosAttr.needsUpdate = true;
    moteSizeAttr.needsUpdate = true;
    moteAlphaAttr.needsUpdate = true;
    return nKept > 0 ? fed / nKept : 0;
  }
  const s = (i: number) => keptSeed[i % MAX_KEPT][2];

  function updateFlame(now: number, fedFrac: number, dt: number) {
    boost += (boostTarget - boost) * damp(dt, 3);
    const flameOn = smooth(0.45, 0.6, flameP) * (0.55 + 0.45 * Math.max(fedFrac, smooth(0.55, 0.7, flameP)));
    let m = 0;
    if (morphStart) m = clamp01((now - morphStart) / RING_MORPH_MS);
    const flameSize = Math.min(W, H) * 0.28;
    flameU.uFlamePos.value.set(W * 0.5, H * 0.4 + flameSize * 0.25);
    flameU.uFlameSize.value = flameSize;
    flameU.uBoost.value = boost;
    // flame fades as the ring opens
    const flameA = (morphStart ? Math.max(flameOn, 0.8) : flameOn) * (1 - smooth(0.1, 0.6, m));
    flameU.uFlameA.value = flameA;
    if (ringRect) {
      const e = smooth(0, 0.75, m);
      const r0 = flameSize * 0.18;
      flameU.uRingPos.value.set(W * 0.5 + (ringRect.cx - W * 0.5) * e, H * 0.4 + (ringRect.cy - H * 0.4) * e);
      flameU.uRingR.value = r0 + (ringRect.r - r0) * e;
      flameU.uRingW.value = Math.max(1, ringRect.w * (0.6 + 0.4 * e));
      flameU.uRingA.value = smooth(0.15, 0.5, m) * (1 - smooth(0.85, 1, m));
    } else flameU.uRingA.value = 0;
    // sun corona in Heritage
    const hp = progress.heritage ?? 0;
    const sunA = sceneId === 'heritage' ? Math.max(smooth(0, 0.4, hp), morphStart ? smooth(0.6, 1, m) : 0) : 0;
    // Track the live logo so the GL bloom sits exactly on the DOM .gl-sun, even if flame({ring})
    // was called before the stage loaded or the layout moved since.
    const sunSvg = sunA > 0 ? document.querySelector('svg[data-goldline="rewrite"]')?.getBoundingClientRect() : undefined;
    const rc = (sunSvg && sunSvg.width > 0 ? ringFromRect(sunSvg) : ringRect) ?? { cx: W * 0.5, cy: H * 0.4, r: Math.min(W, H) * 0.25, w: 3 };
    // Same rise as the DOM .gl-sun: translateY((1 - --g-sun) * 35%) of a 4.6R-wide element.
    flameU.uSunPos.value.set(rc.cx, rc.cy + (1 - sunA) * 1.6 * rc.r);
    flameU.uSunR.value = rc.r;
    flameU.uSunA.value = sunA * (1 - clean);
    sunCss = sunA;
    flameMesh.visible = flameU.uFlameA.value > 0.001 || flameU.uRingA.value > 0.001 || flameU.uSunA.value > 0.001;
  }

  function updateTurn(dt: number, now: number) {
    if (!platesReady) {
      turnMesh.visible = false;
      turnAlpha = 0;
      return;
    }
    const dp = turnP - turnPrev;
    turnPrev = turnP;
    const angVel = Math.abs(dp * Math.PI) / Math.max(dt, 1 / 120);
    turnVel += (angVel - turnVel) * damp(dt, 18);
    const theta = turnP * Math.PI; // caller supplies the eased p
    if (turnP > 0 && turnP < 1) {
      turnAlpha = 1;
      turnDoneAt = 0;
    } else if (turnP >= 1) {
      turnDoneAt ||= now;
      turnAlpha = 1 - clamp01((now - turnDoneAt) / 500);
    } else turnAlpha = 0;
    const bell = Math.sin(Math.PI * clamp01(turnP));
    turnU.uTheta.value = theta;
    turnU.uBlur.value = isReduced() ? 0 : Math.min(turnVel * 0.03, 0.35);
    turnU.uRoll.value = isReduced() ? 0 : bell * (1.5 * Math.PI) / 180;
    turnU.uZoom.value = 1 + 0.04 * bell;
    const x = clamp01(turnP);
    turnU.uKiss.value = smooth(0.7, 0.9, x) * (1 - 0.33 * smooth(0.9, 1, x)) * 0.9;
    turnU.uAlpha.value = turnAlpha;
    turnMesh.visible = turnAlpha > 0.001;
  }

  /* ───── loop ───── */
  function tick(_time: number, deltaMs: number) {
    if (!running || disposed || tier === 0) return;
    const now = performance.now();
    const dt = Math.min(deltaMs, 50) / 1000;
    frame++;
    watchdog(deltaMs, now);

    const sy = scrollY;
    if (Math.abs(sy - lastScroll) > 0.5) {
      lastActivity = now;
      lastScroll = sy;
    }
    levelTarget = Math.max(0, Math.min(1, levelTarget));
    const lk = levelTarget > level ? damp(dt, 12) : damp(dt, 2.5);
    level += (levelTarget - level) * lk;
    if (Math.abs(levelTarget - level) > 0.02) lastActivity = now;
    clean += ((playing.size ? 1 : 0) - clean) * damp(dt, 5);

    const reduced = isReduced();
    const active =
      turnAlpha > 0 || flameMesh.visible || flies.some((f) => f.on) || now - lastActivity < 3000 || dirty;
    if (reduced) {
      if (!dirty && !gradeMoving()) return;
    } else if (!active && frame % 2 === 1) return; // idle: 30 fps

    if (!reduced) t += dt;
    const flameActive = sceneId === 'prayer' || sceneId === 'heritage';
    atmosU.uTime.value = t;
    atmosU.uGrainSeed.value = reduced ? 1 : Math.floor(t * 24) % 997;
    dustU.uTime.value = t;
    flameU.uTime.value = t;
    dustU.uScroll.value = sy / H;
    dustU.uLevel.value = level;
    dustU.uStretch.value = reduced ? 0 : Math.min(2, Math.abs(velocity) / 30);
    velocity *= 1 - damp(dt, 6);
    dustU.uZ.value = sceneId === 'walkway' && !reduced ? sceneP : 0;
    const prayerDim = flameActive ? 1 - 0.9 * smooth(0, 0.3, flameP) : 1;
    dustU.uAlpha.value = cur.da * (1 - 0.8 * clean) * prayerDim;

    updateGrade(dt, now);
    const fed = updateMotes(now);
    updateFlame(now, fed, dt);
    updateTurn(dt, now);

    poolPulse *= 1 - damp(dt, 2.2);
    const [px, py] = poolXY();
    const poolI = pooled > 0 ? (0.12 + 0.35 * Math.min(1, pooled / 30) + 0.5 * poolPulse) * (1 - clean) * (1 - smooth(0, 0.5, flameP)) : 0;
    atmosU.uPool.value.set(px, py, poolI);
    for (let i = 0; i < 4; i++) {
      const ph = (now - kissT0[i]) / 500;
      if (ph >= 1) kiss[i].w = 0;
      else kiss[i].z = ph;
    }

    renderer.render(scene, camera);
    dirty = false;
  }
  const gradeMoving = () =>
    Math.abs(cur.shade - target.shade) > 0.002 || Math.abs(cur.la - target.la) > 0.002 || Math.abs(cur.lift[0] - target.lift[0]) > 0.001;

  // Precompile, then start.
  try {
    renderer.compile(scene, camera);
  } catch {
    /* compile is best-effort */
  }
  gsap.ticker.add(tick);
  writeCss(performance.now(), true);
  if (import.meta.env.DEV) (window as unknown as { __glu?: unknown }).__glu = { atmosU, flameU, turnU, dustU, info: () => ({ frame, t, running, tier, sceneId, pooled, dirty }) };

  /* ───── public API ───── */
  const stage: Stage & { setSource(x: number, y: number): void; readonly pooled: number } = {
    get tier() {
      return tier;
    },
    get opaque() {
      return tier > 0 && platesReady && turnP > 0 && turnAlpha > 0.99;
    },
    get pooled() {
      return pooled;
    },
    gather,
    flame(p, opts) {
      flameP = clamp01(p);
      if (opts?.ring) {
        ringRect = ringFromRect(opts.ring);
        if (!morphStart) morphStart = performance.now();
      } else if (p <= 0) {
        morphStart = 0;
        ringRect = null;
      }
      lastActivity = performance.now();
      dirty = true;
    },
    setAudioLevel(v) {
      levelTarget = Number.isFinite(v) ? v : 0;
    },
    turnPlates,
    turn(p) {
      turnP = clamp01(p);
      lastActivity = performance.now();
      dirty = true;
    },
    /** Extra (not in contract): move the scene's light source, CSS px. */
    setSource(x, y) {
      srcOverride = { x: x / W, y: y / H };
      dirty = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      gsap.ticker.remove(tick);
      offs.forEach((f) => f());
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreen);
      canvas.removeEventListener('webglcontextlost', onLost);
      turnTextures.forEach((tx) => tx.dispose());
      [atmosMat, dustMat, moteMat, flameMat, turnMat].forEach((m) => m.dispose());
      [tri, dustGeo, moteGeo].forEach((g) => g.dispose());
      renderer.dispose();
      clearCss();
    },
  };
  return stage;

  /**
   * Accept the whole logo <svg> rect (preferred; preserveAspectRatio "meet" assumed),
   * or a tight bbox of the ring itself (any element whose aspect is far from the logo's).
   */
  function ringFromRect(r: DOMRect) {
    const aspect = r.width / Math.max(1, r.height);
    if (aspect > 0.6 && aspect < 2) {
      const s = Math.min(r.width / LOGO_VB.w, r.height / LOGO_VB.h);
      const x0 = r.left + (r.width - LOGO_VB.w * s) / 2;
      const y0 = r.top + (r.height - LOGO_VB.h * s) / 2;
      return {
        cx: x0 + (LOGO_RING.cx - LOGO_VB.x) * s,
        cy: y0 + (LOGO_RING.cy - LOGO_VB.y) * s,
        r: LOGO_RING.r * s,
        w: LOGO_RING.w * s * 0.5,
      };
    }
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: Math.max(r.width, r.height) / 2, w: 2 };
  }
};

/** A no-op stage for tier 0: the CSS fallback (fallback.css) carries the look. */
function inertStage(tier: Tier): Stage {
  return {
    tier,
    opaque: false,
    gather() {},
    flame() {},
    setAudioLevel() {},
    async turnPlates() {},
    turn() {},
    dispose() {},
  };
}

export default createStage;
// keep cloneGrade reachable for tuning tools
export { cloneGrade };
