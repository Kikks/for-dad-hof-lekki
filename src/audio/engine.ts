/**
 * Web Audio engine (E3). Spec: docs/eng-E3-audio-media.md §1–2.
 *
 * Graph: song (soundtrack) ─┐
 *        sfx ───────────────┼─ master ─ limiter ─ destination
 *        voice (films) ─────┘     └─ analyser (song + voice) → level()
 *
 * One song carries the whole walk. It starts at Walk In, loops to the end, and never restarts
 * between chapters. It pauses while a film plays and picks up from the same beat the moment the
 * film pauses or ends (syncSong is the only place that starts or stops it).
 */
import type { AudioEngine, CreateAudio, SfxName } from '../core/contracts';
import type { Bus, MediaKind, SceneId } from '../core/bus';
import { media, sfxSprite } from '../media/manifest.generated';
import { resolve } from '../media/final';
import { borrow } from '../media/pool';
import { setEngine } from '../media/registry';

const SOUNDTRACK = 'final.soundtrack';
const BUS_GAIN = { sfx: 0.4, voice: 1 } as const; // −8, 0 dB
const SONG_IN = 0.12; // ≈0.35 s to settle
const SONG_OUT = 0.06; // ≈0.2 s, then the element pauses

const canM4a = (() => {
  try {
    return !!document.createElement('audio').canPlayType('audio/mp4; codecs="mp4a.40.2"');
  } catch {
    return true;
  }
})();
const pick = (a?: { m4a: string; webm?: string }) => (a ? (canM4a || !a.webm ? a.m4a : a.webm) : undefined);

class Engine implements AudioEngine {
  private master: GainNode;
  private limiter: DynamicsCompressorNode;
  private analyser: AnalyserNode;
  private bus: Record<'song' | 'sfx' | 'voice', GainNode>;
  private song: HTMLAudioElement;
  private songTimer = 0;
  private enabled = false;
  private hidden = false;
  private jumping = false;

  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private active = new Map<string, MediaKind>();
  private suspendTimer = 0;
  private sprite: Promise<AudioBuffer | null> | null = null;
  private levelValue = 0;
  private levelT = 0;
  private timeBuf: Float32Array<ArrayBuffer>;
  private offs: (() => void)[] = [];

  constructor(events: Bus, private ctx: AudioContext) {
    const c = ctx;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -3;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.25;
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 1024;
    this.timeBuf = new Float32Array(this.analyser.fftSize);
    this.master.connect(this.limiter).connect(c.destination);
    // Older WebKit only runs an analyser that is pulled by the destination.
    const sink = c.createGain();
    sink.gain.value = 0;
    this.analyser.connect(sink).connect(c.destination);

    const g = (v: number) => {
      const n = c.createGain();
      n.gain.value = v;
      return n;
    };
    this.bus = { song: g(0), sfx: g(0), voice: g(BUS_GAIN.voice) };
    this.bus.song.connect(this.master);
    this.bus.sfx.connect(this.master);
    this.bus.voice.connect(this.master);
    this.bus.song.connect(this.analyser);
    this.bus.voice.connect(this.analyser);

    this.song = borrow('audio');
    this.song.preload = 'auto';
    this.song.loop = true;
    this.song.crossOrigin = null;
    c.createMediaElementSource(this.song).connect(this.bus.song);
    // Phones pause it on their own (a call, another app, a film's own session): bring it back.
    this.song.addEventListener('pause', () => window.setTimeout(() => this.syncSong(), 400));

    this.offs.push(
      events.on('media:play', ({ id, kind }) => this.setActive(id, kind)),
      events.on('media:pause', ({ id }) => this.clearActive(id)),
      events.on('media:end', ({ id }) => this.clearActive(id)),
      events.on('nav:jump', ({ phase }) => {
        this.jumping = phase === 'start';
        this.ramp(this.bus.sfx.gain, this.enabled && !this.jumping ? BUS_GAIN.sfx : 0, 0.05);
      }),
      events.on('sound', ({ on }) => this.setEnabled(on)),
    );
    const vis = () => this.onVisibility();
    document.addEventListener('visibilitychange', vis);
    this.offs.push(() => document.removeEventListener('visibilitychange', vis));
    const onState = () => {
      if (c.state === 'running') this.syncSong();
      else if ((c.state as string) === 'interrupted' || this.wantsRunning()) {
        const resume = () => {
          if (!this.wantsRunning()) return;
          c.resume().catch(() => {});
          this.syncSong();
        };
        window.addEventListener('pointerdown', resume, { once: true, capture: true });
      }
    };
    c.addEventListener('statechange', onState);
    this.offs.push(() => c.removeEventListener('statechange', onState));
    setEngine(this);
  }

  /* ───────────── state ───────────── */

  private wantsRunning() {
    return !this.hidden && (this.enabled || this.active.size > 0);
  }

  private ramp(p: AudioParam, v: number, tau: number) {
    const t = this.ctx.currentTime;
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value, t);
    p.setTargetAtTime(v, t, tau);
  }

  private wake() {
    clearTimeout(this.suspendTimer);
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  private sleepSoon() {
    clearTimeout(this.suspendTimer);
    this.suspendTimer = window.setTimeout(() => {
      if (!this.wantsRunning()) this.ctx.suspend().catch(() => {});
    }, 1200);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.ramp(this.bus.sfx.gain, on ? BUS_GAIN.sfx : 0, 0.05);
    if (on) {
      this.wake();
      this.ramp(this.master.gain, 0.9, 0.15);
      this.loadSprite();
    } else {
      // Quiet: song and SFX off; a film stays audible when the user taps play.
      window.setTimeout(() => {
        if (this.enabled) return;
        if (!this.active.size) this.master.gain.value = 0;
        this.sleepSoon();
      }, 800);
    }
    this.syncSong();
  }

  private onVisibility() {
    this.hidden = document.hidden;
    this.syncSong();
    if (this.hidden) {
      this.ramp(this.master.gain, 0, 0.1);
      window.setTimeout(() => {
        if (document.hidden) this.ctx.suspend().catch(() => {});
      }, 350);
    } else if (this.wantsRunning()) {
      this.wake();
      this.ramp(this.master.gain, 0.9, 0.2);
    }
  }

  /* ───────────── loading ───────────── */

  private buffer(url: string | undefined): Promise<AudioBuffer | null> {
    if (!url) return Promise.resolve(null);
    let p = this.buffers.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((ab) => this.ctx.decodeAudioData(ab))
        .catch((e) => {
          console.warn('[audio] decode failed', url, e);
          this.buffers.delete(url);
          return null;
        });
      this.buffers.set(url, p);
      if (this.buffers.size > 8) {
        // keep memory bounded: forget the oldest decoded buffer
        const first = this.buffers.keys().next().value;
        if (first) this.buffers.delete(first);
      }
    }
    return p;
  }

  private loadSprite() {
    this.sprite ??= this.buffer(pick(media('sfx')?.audio));
    return this.sprite;
  }

  /* ───────────── the song ───────────── */

  /** Playing whenever sound is on, the page is in front and no film is speaking. */
  private syncSong() {
    clearTimeout(this.songTimer);
    if (this.enabled && !this.hidden && !this.active.size) {
      if (!this.song.src) {
        const url = pick(resolve(SOUNDTRACK)?.audio);
        if (!url) return;
        this.song.src = url;
      }
      this.ramp(this.bus.song.gain, 1, SONG_IN);
      if (this.song.paused)
        this.song.play().catch((e) => {
          // Refused outside a tap: the next touch anywhere brings it in.
          if ((e as DOMException)?.name === 'NotAllowedError') window.addEventListener('pointerup', () => this.syncSong(), { once: true, capture: true });
        });
    } else if (!this.song.paused) {
      this.ramp(this.bus.song.gain, 0, SONG_OUT);
      this.songTimer = window.setTimeout(() => this.song.pause(), 250);
    }
  }

  /** The song belongs to no chapter, so chapters change nothing in it. */
  scene(_id: SceneId, _p?: number): void {}

  /* ───────────── one-shots ───────────── */

  sfx(name: SfxName, opts: { pan?: number; gain?: number } = {}): void {
    if (!this.enabled || this.jumping || this.hidden) return;
    const at = sfxSprite[name];
    if (!at) return;
    void this.loadSprite()?.then((buf) => {
      if (!buf) return;
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = buf;
      const g = c.createGain();
      g.gain.value = opts.gain ?? 1;
      const pan = c.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, opts.pan ?? 0));
      src.connect(g).connect(pan).connect(this.bus.sfx);
      src.start(0, at[0], at[1]);
    });
  }

  /** The birthday song is the music now: a piano phrase in another key would fight it. */
  motif(_take: 'a' | 'b' | 'resolve'): void {}

  /* ───────────── media routing ───────────── */

  /** Elements are pooled and reused: listeners are bound once and read the element's current id. */
  private owners = new WeakMap<HTMLMediaElement, { id: string; kind: MediaKind }>();

  attach(el: HTMLMediaElement, id: string, kind: MediaKind): void {
    const prev = this.owners.get(el);
    if (prev && prev.id !== id) this.clearActive(prev.id);
    this.owners.set(el, { id, kind });
    if (!this.sources.has(el)) {
      try {
        const src = this.ctx.createMediaElementSource(el);
        src.connect(this.bus.voice);
        this.sources.set(el, src);
      } catch (e) {
        console.warn('[audio] attach failed; element plays natively', e);
        return;
      }
      const play = () => {
        const o = this.owners.get(el);
        if (o) this.setActive(o.id, o.kind);
      };
      const stop = () => {
        const o = this.owners.get(el);
        if (o) this.clearActive(o.id);
      };
      el.addEventListener('playing', play);
      el.addEventListener('pause', stop);
      el.addEventListener('ended', stop);
      el.addEventListener('emptied', stop);
    }
    if (!el.paused) this.setActive(id, kind);
  }

  private setActive(id: string, kind: MediaKind) {
    this.active.set(id, kind);
    this.wake();
    if (!this.enabled) this.ramp(this.master.gain, 0.9, 0.05);
    this.syncSong();
  }

  private clearActive(id: string) {
    if (!this.active.delete(id)) return;
    this.syncSong();
    if (!this.enabled && !this.active.size) this.sleepSoon();
  }

  /**
   * The Chorus of Sayings: clips start 0.6 s apart and swell together, then a hard cut to silence.
   * Clips are decoded and played through Web Audio (precise timing, no iOS element restrictions).
   * Resolves at the cut.
   */
  async chorus(els: HTMLMediaElement[]): Promise<void> {
    const urls = els.map((e) => e.currentSrc || e.src).filter(Boolean);
    if (!urls.length) return;
    this.wake();
    if (!this.enabled) this.ramp(this.master.gain, 0.9, 0.05);
    const bufs = (await Promise.all(urls.map((u) => this.buffer(u)))).filter((b): b is AudioBuffer => !!b);
    if (!bufs.length) return;
    const c = this.ctx;
    const out = c.createGain();
    out.connect(this.bus.voice);
    const id = 'chorus';
    this.setActive(id, 'voice');
    const t0 = c.currentTime + 0.05;
    const STAGGER = 0.6;
    const solo = bufs.length === 1;
    // stand-in swell: play to its crest; recordings: overlap, then cut 2.4 s after the last entry
    const cutAt = solo ? Math.min(bufs[0].duration * 0.6, 4.5) : STAGGER * (bufs.length - 1) + 2.4;
    out.gain.setValueAtTime(solo ? 1 : 0.55, t0);
    if (!solo) out.gain.linearRampToValueAtTime(1, t0 + cutAt - 0.05);
    out.gain.setValueAtTime(out.gain.value, t0 + cutAt - 0.03);
    out.gain.linearRampToValueAtTime(0, t0 + cutAt);
    const srcs = bufs.map((b, i) => {
      const s = c.createBufferSource();
      s.buffer = b;
      const pan = c.createStereoPanner();
      pan.pan.value = solo ? 0 : ((i % 2 ? 1 : -1) * (0.2 + 0.1 * i)) % 1;
      s.connect(pan).connect(out);
      s.start(t0 + (solo ? 0 : i * STAGGER));
      s.stop(t0 + cutAt + 0.05);
      return s;
    });
    await new Promise<void>((r) => window.setTimeout(r, (cutAt + 0.05) * 1000));
    srcs.forEach((s) => s.disconnect());
    out.disconnect();
    this.clearActive(id);
  }

  /** Music + voice RMS, smoothed, 0..1. Cheap enough to call every frame. */
  level(): number {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.levelT) / 1000 || 0.016);
    this.levelT = now;
    if (this.ctx.state !== 'running') return (this.levelValue *= 0.9);
    this.analyser.getFloatTimeDomainData(this.timeBuf);
    let sum = 0;
    for (let i = 0; i < this.timeBuf.length; i++) sum += this.timeBuf[i] * this.timeBuf[i];
    const rms = Math.min(1, Math.sqrt(sum / this.timeBuf.length) * 3);
    const k = rms > this.levelValue ? 1 - Math.exp(-dt / 0.05) : 1 - Math.exp(-dt / 0.25);
    this.levelValue += (rms - this.levelValue) * k;
    return this.levelValue;
  }

  dispose(): void {
    this.offs.forEach((f) => f());
    this.enabled = false;
    this.song.pause();
    this.song.removeAttribute('src');
    setEngine(null);
    window.setTimeout(() => this.master.disconnect(), 400);
  }
}

export const createAudio: CreateAudio = (bus, ctx) => new Engine(bus, ctx);
export default createAudio;
