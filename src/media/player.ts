/**
 * Inline media player (E3). Spec: docs/eng-E3-audio-media.md §3.
 *
 * - Poster-first: nothing loads until play (or until the block nears the viewport → metadata).
 * - Pooled, gesture-blessed <video>/<audio> elements (src/media/pool.ts), routed through the
 *   audio engine when it exists (ducking), native otherwise.
 * - Captions: <track mode="hidden"> rendered into our own styled lower-third; WebVTT inline
 *   timestamps (<00:00:01.200>word) light word by word. iPhone native fullscreen shows the track.
 * - YouTube: a facade (our poster + title) → youtube-nocookie IFrame API on tap; state → bus.
 * - One active player at a time.
 */
import { setSource, type Source } from './stream';
import type { MediaEntry, MountPlayer, PlayerHandle, PlayerOptions } from '../core/contracts';
import { bus, type MediaKind } from '../core/bus';
import { borrow, release } from './pool';
import { getEngine } from './registry';
import { getContext } from '../audio/unlock';

/* ───────────── styles (scoped by class, injected once) ───────────── */

const CSS = `
.mp{position:relative;margin:0;color:var(--ivory,#f3ecdf);font-family:var(--f-label,system-ui,sans-serif)}
.mp__stage{position:relative;overflow:hidden;background:var(--ink-2,#0f1b2f);aspect-ratio:var(--mp-ar,16/9);border:1px solid color-mix(in srgb,var(--gold,#e6b56a) 35%,transparent)}
/* An inline frame never outgrows the viewport: portrait frames narrow (keeping their shape), others cap. */
.mp--inline .mp__stage{max-height:var(--mp-maxh,80svh)}
.mp--inline.mp--portrait{max-width:calc(var(--mp-maxh,72svh) * var(--mp-arn,1));margin-inline:auto}
.mp--bleed .mp__stage{border:0;aspect-ratio:auto;height:100%;min-height:60svh}
.mp--audio .mp__stage{display:none}
.mp__poster,.mp__media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border:0;display:block}
.mp__poster{transition:opacity .6s var(--ease-out,ease)}
.mp.is-started :is(.mp__poster,.mp__blur){opacity:0;pointer-events:none}
.mp__blur{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(18px) brightness(.6);transform:scale(1.15);display:none;transition:opacity .6s}
.mp__media{background:#000;object-fit:contain}
.mp--bleed .mp__media{object-fit:cover}
/* YouTube: the iframe IS the frame (YouTube letterboxes inside it), so its own controls are never cropped. */
.mp__yt{position:absolute;inset:0;z-index:1;background:#000;visibility:hidden}
.mp.is-started .mp__yt{visibility:visible}
.mp__yt iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block}
.mp--youtube .mp__stage{container-type:size}
/* The YouTube poster is a 2:3 crop; in a landscape frame show it whole over a blurred fill. */
@container (min-aspect-ratio: 1/1){.mp--youtube .mp__poster{object-fit:contain}.mp--youtube .mp__blur{display:block}}
.mp__bar{display:flex;align-items:center;gap:.75rem;padding:.6rem var(--mp-gutter,0) 0}
.mp--audio .mp__bar{padding:.4rem .9rem .4rem .4rem;border:1px solid color-mix(in srgb,var(--gold,#e6b56a) 45%,transparent);border-radius:999px;background:color-mix(in srgb,var(--ink,#0a1322) 70%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);width:max-content;max-width:100%}
.mp__btn{appearance:none;border:0;background:none;color:inherit;cursor:pointer;display:inline-grid;place-items:center;min-width:48px;min-height:48px;padding:0;border-radius:999px;font:inherit}
.mp__btn svg{width:22px;height:22px}
.mp__btn:focus-visible{outline:2px solid var(--gold,#e6b56a);outline-offset:3px}
.mp__play{background:var(--gold,#e6b56a);color:var(--ink,#0a1322)}
.mp__label{font-size:var(--step--1,.85rem);letter-spacing:.14em;text-transform:uppercase;font-weight:500;line-height:1.3}
.mp__label small{display:block;letter-spacing:.06em;text-transform:none;font-weight:400;opacity:.75;font-family:var(--f-body,Georgia,serif);font-size:.95em}
.mp__big{position:absolute;inset:auto auto 1rem 1rem;z-index:2}
.mp__progress{position:absolute;left:0;right:0;bottom:0;height:2px;background:color-mix(in srgb,var(--gold,#e6b56a) 20%,transparent);z-index:3}
.mp--youtube .mp__progress{display:none}
.mp--audio .mp__progress{position:relative;flex:1 1 4rem;min-width:3rem}
.mp__progress i{display:block;height:100%;width:100%;background:var(--gold,#e6b56a);transform-origin:0 50%;transform:scaleX(0)}
.mp__cc{position:absolute;left:5%;right:5%;bottom:8%;z-index:4;text-align:center;pointer-events:none;font-family:var(--f-body,Georgia,serif);font-size:clamp(1.0625rem,.95rem + .6vw,1.5rem);line-height:1.35;text-shadow:0 1px 2px rgba(0,0,0,.9),0 0 18px rgba(0,0,0,.6)}
.mp--audio .mp__cc{position:static;margin-top:.75rem;text-align:left;text-shadow:none;min-height:1.4em}
.mp__cc[hidden]{display:none}
.mp__cc .w{opacity:.35;transition:opacity .25s}
.mp__cc .w.on{opacity:1}
.mp__tools{display:flex;gap:.25rem;margin-left:auto}
.mp__tools .mp__btn{min-width:44px;font-size:.75rem;letter-spacing:.1em}
.mp__tools .mp__btn[aria-pressed="false"]{opacity:.55}
.mp__chip{position:absolute;top:1rem;right:1rem;z-index:5;background:var(--gold,#e6b56a);color:var(--ink,#0a1322);border-radius:999px;padding:.6rem 1rem;min-height:44px}
.mp__note{font-family:var(--f-body,Georgia,serif);font-size:var(--step--1,.85rem);opacity:.75;margin:.4rem 0 0}
/* Full screen shows the media only. The video/iframe itself is normally the fullscreen element; when
   the root has to be (YouTube before its iframe exists), our chrome is hidden. */
.mp__media:fullscreen{object-fit:contain;background:#000}
.mp:fullscreen{background:#000;display:block}
.mp:fullscreen .mp__stage{position:absolute;inset:0;width:100%;height:100%;max-height:none;aspect-ratio:auto;border:0}
.mp:fullscreen :is(.mp__bar,.mp__progress,.mp__chip){display:none}
@media (prefers-reduced-motion:reduce){.mp__poster,.mp__blur,.mp__cc .w{transition:none}}
`;
let styled = false;
function injectCss() {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.dataset.owner = 'e3-player';
  s.textContent = CSS;
  document.head.append(s);
}

/* ───────────── small DOM helpers ───────────── */

const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
  full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

function picture(e: MediaEntry, alt = ''): HTMLElement | null {
  const img = e.image;
  if (img) {
    const pic = el('picture');
    const set = (l: { w: number; url: string }[]) => l.map((s) => `${s.url} ${s.w}w`).join(', ');
    if (img.avif.length) pic.append(Object.assign(el('source'), { type: 'image/avif', srcset: set(img.avif), sizes: '(min-width: 900px) 50vw, 100vw' }));
    if (img.webp.length) pic.append(Object.assign(el('source'), { type: 'image/webp', srcset: set(img.webp), sizes: '(min-width: 900px) 50vw, 100vw' }));
    const i = Object.assign(el('img', 'mp__poster media-leaf'), { src: img.jpg.at(-1)?.url ?? '', srcset: set(img.jpg), alt, loading: 'lazy', decoding: 'async' });
    i.sizes = '(min-width: 900px) 50vw, 100vw';
    pic.append(i);
    pic.className = 'mp__poster-wrap';
    return pic;
  }
  const poster = e.video?.poster ?? e.youtube?.poster;
  if (poster) return Object.assign(el('img', 'mp__poster media-leaf'), { src: poster, alt, loading: 'lazy', decoding: 'async' });
  return null;
}

type Conn = { saveData?: boolean; effectiveType?: string };
function chooseVideoSrc(v: NonNullable<MediaEntry['video']>, variant: string): string {
  if (v.hls) return v.hls;
  const conn = (navigator as Navigator & { connection?: Conn }).connection;
  const fast = !conn || (!conn.saveData && (conn.effectiveType ?? '4g') === '4g');
  const portrait = matchMedia('(orientation: portrait) and (max-width: 820px)').matches;
  if (variant === 'bleed' && portrait && v.portrait) return v.portrait;
  if (v.p1080 && fast && innerWidth * Math.min(devicePixelRatio || 1, 2) >= 1600) return v.p1080;
  return v.p720 ?? '';
}
const canM4a = () => !!document.createElement('audio').canPlayType('audio/mp4; codecs="mp4a.40.2"');

/* ───────────── captions with optional word timing ───────────── */

const TS = /<((?:\d{2}:)?\d{2}:\d{2}\.\d{3})>/g;
const toSec = (s: string) => s.split(':').reduce((a, p) => a * 60 + parseFloat(p), 0);
function renderCue(text: string, box: HTMLElement) {
  box.textContent = '';
  const clean = text.replace(/<\/?(?:c|v|i|b|u)(?:[.\s][^>]*)?>/g, '');
  if (!TS.test(clean)) {
    box.textContent = clean;
    return;
  }
  TS.lastIndex = 0;
  let t = -1;
  for (const part of clean.split(TS)) {
    if (/^(?:\d{2}:)?\d{2}:\d{2}\.\d{3}$/.test(part)) {
      t = toSec(part);
      continue;
    }
    for (const w of part.split(/(\s+)/)) {
      if (!w) continue;
      if (/^\s+$/.test(w)) box.append(w);
      else {
        const s = el('span', 'w');
        s.textContent = w;
        s.dataset.t = String(t);
        box.append(s);
      }
    }
  }
}

/* ───────────── YouTube IFrame API ───────────── */

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  setVolume(v: number): void;
  getPlayerState(): number;
  getCurrentTime(): number;
  getDuration(): number;
  getIframe(): HTMLIFrameElement;
  destroy(): void;
}
type YTNs = { Player: new (el: HTMLElement, o: unknown) => YTPlayer; PlayerState: Record<string, number> };
let ytReady: Promise<YTNs> | null = null;
function loadYT(): Promise<YTNs> {
  const w = window as unknown as { YT?: YTNs; onYouTubeIframeAPIReady?: () => void };
  if (w.YT?.Player) return Promise.resolve(w.YT);
  return (ytReady ??= new Promise<YTNs>((resolve, reject) => {
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(w.YT!);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      ytReady = null;
      reject(new Error('YouTube API failed to load'));
    };
    document.head.append(s);
  }));
}

/* ───────────── the player ───────────── */

let active: Player | null = null;
const near = 'IntersectionObserver' in window
  ? new IntersectionObserver(
      (entries) => entries.forEach((en) => en.isIntersecting && (en.target as HTMLElement & { _mpWarm?: () => void })._mpWarm?.()),
      { rootMargin: '150% 0px' },
    )
  : null;

class Player implements PlayerHandle {
  readonly root: HTMLElement;
  el: HTMLMediaElement | null = null;
  private source: Source | null = null;
  private stage: HTMLElement;
  private bar: HTMLElement;
  private playBtn: HTMLButtonElement;
  private progress: HTMLElement;
  private cc: HTMLElement;
  private ccBtn: HTMLButtonElement | null = null;
  /** Set once YouTube's onReady fires (calls before that would be dropped). */
  private yt: YTPlayer | null = null;
  private ytBox: HTMLElement | null = null;
  private ytLoading: Promise<void> | null = null;
  /** The viewer asked for sound (a real gesture); re-assert it if YouTube starts muted. */
  private ytWantSound = false;
  private raf = 0;
  private playing = false;
  private ccOn: boolean;
  private kind: MediaKind;
  private variant: 'inline' | 'bleed' | 'audio';
  private offs: (() => void)[] = [];
  private destroyed = false;

  constructor(host: HTMLElement, private e: MediaEntry, private o: PlayerOptions) {
    injectCss();
    this.kind = o.kind;
    this.variant = o.variant ?? (e.kind === 'audio' ? 'audio' : 'inline');
    this.ccOn = o.captions ?? false;
    this.root = el('figure', `mp mp--${this.variant} mp--${e.kind}`, { 'data-status': e.status, 'data-media-id': o.id });
    // YouTube clips are 16:9 (the manifest's poster is only a 2:3 crop of a still), so the frame is
    // 16:9 and the iframe fills it: YouTube letterboxes inside and its controls stay in view.
    const dims = e.video ? [e.video.w, e.video.h] : e.kind === 'youtube' ? [16, 9] : e.image ? [e.image.w, e.image.h] : null;
    if (dims) {
      this.root.style.setProperty('--mp-ar', `${dims[0]} / ${dims[1]}`);
      this.root.style.setProperty('--mp-arn', (dims[0] / dims[1]).toFixed(4));
      if (dims[0] < dims[1]) this.root.classList.add('mp--portrait');
    }
    this.stage = el('div', 'mp__stage');
    const poster = picture(e, '');
    if (poster && e.kind === 'youtube') {
      const src = poster.querySelector('img')?.currentSrc || e.youtube?.poster || e.image?.jpg.at(-1)?.url;
      if (src) this.stage.append(Object.assign(el('img', 'mp__blur', { 'aria-hidden': 'true' }), { src, alt: '', loading: 'lazy', decoding: 'async' }));
    }
    if (poster) this.stage.append(poster);
    this.progress = el('div', 'mp__progress', { 'aria-hidden': 'true' });
    this.progress.append(el('i'));
    this.cc = el('div', 'mp__cc', { 'aria-live': 'off' });
    this.cc.hidden = true;

    this.playBtn = el('button', 'mp__btn mp__play', { type: 'button', 'aria-label': o.label });
    this.playBtn.innerHTML = ICON.play;
    const label = el('span', 'mp__label');
    label.textContent = o.label;
    if (e.status === 'placeholder' && e.kind === 'youtube') {
      const sm = el('small');
      sm.textContent = 'From his teaching on YouTube';
      label.append(sm);
    }
    this.bar = el('div', 'mp__bar');
    this.bar.append(this.playBtn, label);
    if (this.variant === 'audio') this.bar.append(this.progress);
    else this.stage.append(this.progress);
    const tools = el('div', 'mp__tools');
    if (e.captions) {
      this.ccBtn = el('button', 'mp__btn', { type: 'button', 'aria-pressed': String(this.ccOn), 'aria-label': 'Captions' });
      this.ccBtn.textContent = 'CC';
      this.ccBtn.addEventListener('click', () => this.setCaptions(!this.ccOn));
      tools.append(this.ccBtn);
    }
    const fsApi = !!(document.fullscreenEnabled || (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled);
    if (e.kind === 'video' || (e.kind === 'youtube' && fsApi)) {
      const fs = el('button', 'mp__btn', { type: 'button', 'aria-label': 'Full screen' });
      fs.innerHTML = ICON.full;
      fs.addEventListener('click', () => this.fullscreen());
      tools.append(fs);
    }
    if (tools.childElementCount) this.bar.append(tools);
    this.stage.append(this.cc);
    this.root.append(this.stage, this.bar);
    host.append(this.root);

    this.playBtn.addEventListener('click', () => (this.playing ? this.pause() : void this.play()));
    if (this.variant !== 'audio') this.stage.addEventListener('click', (ev) => {
      if ((ev.target as Element).closest('button, iframe')) return;
      if (!this.playing) void this.play();
    });
    (this.root as HTMLElement & { _mpWarm?: () => void })._mpWarm = () => this.warm();
    near?.observe(this.root);
  }

  get currentTime() {
    if (this.yt) return this.yt.getCurrentTime?.() ?? NaN;
    return this.el ? this.el.currentTime : NaN;
  }
  get duration() {
    if (this.yt) return this.yt.getDuration?.() || NaN;
    if (this.el && isFinite(this.el.duration)) return this.el.duration;
    return this.e.video?.duration ?? this.e.audio?.duration ?? NaN;
  }

  /** Near the viewport: fetch metadata only (one scene ahead). */
  private warm() {
    near?.unobserve(this.root);
    if (this.destroyed) return;
    const conn = (navigator as Navigator & { connection?: Conn }).connection;
    if (conn?.saveData) return;
    // YouTube: build the (hidden, paused) player ahead of time so the play tap can call
    // unMute()/playVideo() synchronously, inside the gesture — that is what makes it audible.
    if (this.e.kind === 'youtube') void this.ensureYT().catch(() => {});
    else this.ensureEl('metadata');
  }

  private ensureEl(preload: 'none' | 'metadata' | 'auto' = 'auto'): HTMLMediaElement | null {
    if (this.el) {
      if (preload === 'auto') this.el.preload = 'auto';
      return this.el;
    }
    const e = this.e;
    let m: HTMLMediaElement;
    if (e.kind === 'video' && e.video) {
      const v = borrow('video');
      v.poster = e.video.poster;
      this.source = setSource(v, chooseVideoSrc(e.video, this.variant));
      v.playsInline = true;
      m = v;
    } else if (e.audio) {
      m = borrow('audio');
      m.src = canM4a() || !e.audio.webm ? e.audio.m4a : e.audio.webm;
    } else return null;
    m.preload = preload;
    m.className = 'mp__media media-leaf';
    m.crossOrigin = null;
    if (e.captions) {
      const t = Object.assign(el('track'), { kind: 'captions', src: e.captions, srclang: 'en', label: 'English' });
      t.default = true;
      m.append(t);
      t.track.mode = 'hidden';
      const onCue = () => {
        const cue = t.track.activeCues?.[0] as VTTCue | undefined;
        if (cue) renderCue(cue.text, this.cc);
        else this.cc.textContent = '';
      };
      t.track.addEventListener('cuechange', onCue);
      this.offs.push(() => t.track.removeEventListener('cuechange', onCue));
      this.setCaptions(this.ccOn);
    }
    const on = <K extends keyof HTMLMediaElementEventMap>(k: K, fn: (ev: HTMLMediaElementEventMap[K]) => void) => {
      m.addEventListener(k, fn);
      this.offs.push(() => m.removeEventListener(k, fn));
    };
    on('play', () => this.onPlay());
    on('pause', () => this.onPause());
    on('ended', () => this.onEnded());
    on('error', () => this.onPause());
    on('timeupdate', () => this.drawProgress());
    // iPhone native fullscreen hides our overlay: show the native track meanwhile.
    on('webkitbeginfullscreen' as keyof HTMLMediaElementEventMap, () => {
      const tr = m.textTracks[0];
      if (tr && this.ccOn) tr.mode = 'showing';
    });
    on('webkitendfullscreen' as keyof HTMLMediaElementEventMap, () => {
      const tr = m.textTracks[0];
      if (tr) tr.mode = 'hidden';
    });
    this.stage.insertBefore(m, this.stage.firstChild);
    this.el = m;
    return m;
  }

  private setCaptions(on: boolean) {
    this.ccOn = on;
    this.cc.hidden = !on;
    this.ccBtn?.setAttribute('aria-pressed', String(on));
  }

  async play(): Promise<void> {
    bus.emit('media:ask', { id: this.o.id });
    if (this.destroyed) return;
    // Inside a tap: make sure Web Audio is awake for ducking/routing.
    const ctx = getContext();
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
    if (active && active !== this) active.pause();
    active = this;
    if (this.e.kind === 'youtube') return this.playYouTube();
    const m = this.ensureEl('auto');
    if (!m) return;
    // hls.js attaches a moment after the element exists (native HLS and files are ready at once,
    // so a tap on iOS still calls play() inside its gesture).
    if (this.source && !this.source.ready) await this.source.whenReady;
    if (this.destroyed) return;
    const engine = getEngine();
    if (engine) engine.attach(m, this.o.id, this.kind);
    m.muted = false;
    this.root.classList.add('is-started');
    try {
      await m.play();
    } catch (err) {
      this.root.classList.remove('is-started');
      throw err;
    }
  }

  pause(): void {
    if (this.yt) this.yt.pauseVideo();
    else this.el?.pause();
  }

  /**
   * Full screen shows the media only: the <video> (native controls while there) or YouTube's
   * iframe (its own controls) is the fullscreen element, never our root with its control bar.
   * iPhone: video.webkitEnterFullscreen(); YouTube there has its own full-screen button.
   */
  fullscreen(): void {
    if (this.destroyed) return;
    type FsEl = Element & { webkitRequestFullscreen?: () => void };
    const request = (t: FsEl): boolean => {
      if (t.requestFullscreen && document.fullscreenEnabled) {
        const lock = () => {
          if (this.landscape()) (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => {});
        };
        // Older Safari returns undefined rather than a promise.
        (t.requestFullscreen({ navigationUI: 'hide' }) as Promise<void> | undefined)?.then?.(lock, () => {});
        return true;
      }
      // Prefixed API only where WebKit says element full screen works (not iPhone: see below).
      if (t.webkitRequestFullscreen && (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled) {
        t.webkitRequestFullscreen();
        return true;
      }
      return false;
    };
    const startIfIdle = () => {
      if (!this.playing) void this.play().catch(() => {});
    };

    if (this.e.kind === 'youtube') {
      const frame = this.stage.querySelector<HTMLIFrameElement>('.mp__yt iframe');
      // No iframe yet: the root goes full screen with our chrome hidden (CSS); the iframe lands inside.
      request(frame ?? this.root);
      startIfIdle();
      return;
    }
    const v = this.ensureEl('auto') as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!v || !(v instanceof HTMLVideoElement)) return;
    startIfIdle();
    if (request(v)) {
      this.watchFullscreen(v);
      return;
    }
    if (v.webkitEnterFullscreen) {
      const go = () => {
        try {
          v.webkitEnterFullscreen!();
        } catch {
          /* not ready */
        }
      };
      if (v.readyState >= 1) go();
      else v.addEventListener('loadedmetadata', go, { once: true });
    }
  }

  private landscape() {
    const d = this.e.video;
    const v = this.el as HTMLVideoElement | null;
    if (v?.videoWidth) return v.videoWidth >= v.videoHeight;
    if (d?.portrait && v?.src.endsWith(d.portrait)) return false; // phone bleed rendition
    return d ? d.w >= d.h : this.e.kind === 'youtube';
  }

  /** While the bare <video> is full screen: native controls on, our caption track shown natively. */
  private watchFullscreen(v: HTMLVideoElement) {
    const tr = v.textTracks[0];
    let entered = false;
    const onChange = () => {
      const fsEl = document.fullscreenElement ?? (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement;
      if (fsEl === v) {
        entered = true;
        v.controls = true;
        if (tr && this.ccOn) tr.mode = 'showing';
        return;
      }
      if (!entered) return;
      v.controls = false;
      if (tr) tr.mode = 'hidden';
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
      (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    this.offs.push(() => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    });
  }

  private onPlay() {
    this.playing = true;
    this.root.classList.add('is-playing', 'is-started');
    this.playBtn.innerHTML = ICON.pause;
    this.playBtn.setAttribute('aria-label', `Pause: ${this.o.label}`);
    bus.emit('media:play', { id: this.o.id, kind: this.kind, el: this.el });
    const tick = () => {
      this.drawProgress();
      const t = this.currentTime;
      this.cc.querySelectorAll<HTMLElement>('.w').forEach((w) => w.classList.toggle('on', +(w.dataset.t ?? -1) <= t));
      this.raf = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(tick);
  }

  private onPause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.root.classList.remove('is-playing');
    this.playBtn.innerHTML = ICON.play;
    this.playBtn.setAttribute('aria-label', this.o.label);
    bus.emit('media:pause', { id: this.o.id });
  }

  private onEnded() {
    this.onPause();
    this.root.classList.remove('is-started');
    if (active === this) active = null;
    bus.emit('media:end', { id: this.o.id });
    this.o.onEnd?.();
  }

  private drawProgress() {
    const d = this.duration, t = this.currentTime;
    const bar = this.progress.firstElementChild as HTMLElement;
    if (bar && isFinite(d) && d > 0) bar.style.transform = `scaleX(${Math.min(1, Math.max(0, t / d))})`;
  }

  /**
   * Build the YouTube player once (hidden behind our poster until play). Resolves at onReady.
   * youtube-nocookie host; autoplay off — play() starts it.
   */
  private ensureYT(): Promise<void> {
    if (this.ytLoading) return this.ytLoading;
    const y = this.e.youtube!;
    this.ytLoading = loadYT().then(
      (YT) =>
        new Promise<void>((resolve) => {
          if (this.destroyed) return resolve();
          this.ytBox = el('div', 'mp__yt');
          const slot = el('div');
          this.ytBox.append(slot);
          this.stage.insertBefore(this.ytBox, this.cc);
          const timer = window.setTimeout(resolve, 10000);
          const player: YTPlayer = new YT.Player(slot, {
            host: 'https://www.youtube-nocookie.com',
            videoId: y.id,
            width: '100%',
            height: '100%',
            playerVars: {
              start: y.start ? Math.floor(y.start) : undefined,
              end: y.end ? Math.ceil(y.end) : undefined,
              playsinline: 1,
              rel: 0,
              autoplay: 0,
              controls: 1,
              fs: 1,
              cc_load_policy: this.ccOn ? 1 : 0,
              iv_load_policy: 3,
              modestbranding: 1,
              origin: location.origin,
            },
            events: {
              onReady: () => {
                clearTimeout(timer);
                this.yt = player;
                const f = player.getIframe?.();
                if (f) {
                  f.title = this.o.label;
                  f.setAttribute('allow', `${f.getAttribute('allow') ?? ''}; autoplay; fullscreen`.replace(/^; /, ''));
                  f.setAttribute('allowfullscreen', '');
                }
                resolve();
              },
              onStateChange: (ev: { data: number }) => {
                const S = YT.PlayerState;
                if (ev.data === S.PLAYING) {
                  // Chrome/Safari may still start it muted: keep the promise of sound.
                  if (this.ytWantSound && player.isMuted?.()) {
                    player.unMute();
                    window.setTimeout(() => this.yt?.isMuted?.() && this.offerSound(), 400);
                  }
                  this.onPlay();
                } else if (ev.data === S.PAUSED) this.onPause();
                else if (ev.data === S.ENDED) {
                  this.onEnded();
                  this.root.classList.add('is-started');
                }
              },
              onError: () => {
                clearTimeout(timer);
                resolve();
              },
            },
          });
        }),
    );
    this.ytLoading.catch(() => (this.ytLoading = null));
    return this.ytLoading;
  }

  private async playYouTube(): Promise<void> {
    // A real tap (or click) → sound. The walk-through calls play() with no gesture: start muted and
    // offer one tap for sound (browsers refuse unmuted autoplay there).
    const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    const autoplayMode = !!bus.peek('mode')?.autoplay;
    const gesture = ua ? ua.isActive : !autoplayMode;
    this.root.classList.add('is-started');
    const go = (p: YTPlayer) => {
      this.ytWantSound = gesture;
      if (gesture) {
        p.unMute();
        p.setVolume(100);
      } else {
        p.mute();
        this.offerSound();
      }
      p.playVideo();
    };
    // Ready already (warmed near the viewport): every call lands inside this gesture.
    if (this.yt) return go(this.yt);
    await this.ensureYT();
    if (this.destroyed || !this.yt) return;
    go(this.yt);
  }

  /** YouTube is playing without sound (walk-through, or the browser muted it): one tap brings it in. */
  private offerSound() {
    if (this.stage.querySelector('.mp__chip')) return;
    const chip = el('button', 'mp__btn mp__chip', { type: 'button' });
    chip.textContent = 'Tap for sound';
    chip.addEventListener('click', () => {
      this.ytWantSound = true;
      this.yt?.unMute();
      this.yt?.setVolume(100);
      this.yt?.playVideo();
      chip.remove();
    });
    this.stage.append(chip);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    near?.unobserve(this.root);
    cancelAnimationFrame(this.raf);
    if (this.playing) bus.emit('media:pause', { id: this.o.id });
    this.offs.forEach((f) => f());
    if (this.yt) {
      try {
        this.yt.destroy();
      } catch {
        /* ignore */
      }
    }
    this.source?.detach();
    this.source = null;
    if (this.el) release(this.el);
    this.el = null;
    if (active === this) active = null;
    this.root.remove();
  }
}

export const mountPlayer: MountPlayer = (host, entry, opts) => new Player(host, entry, opts);
export default mountPlayer;
