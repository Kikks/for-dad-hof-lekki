/**
 * A small pool of media elements "blessed" inside the gate gesture.
 *
 * iOS Safari only lets script call play() later (beds, "Walk me through") on elements that were
 * played once inside a user gesture. prime() (src/audio/unlock.ts) calls bless() synchronously in
 * the gate click; players and the audio engine then borrow elements and swap their src.
 */
let silentUrl: string | null = null;

/** 0.1 s of 8 kHz mono silence as a WAV blob URL (no network, no asset). */
export function silentSrc(): string {
  if (silentUrl) return silentUrl;
  const n = 800;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silentUrl;
}

const free = { audio: [] as HTMLAudioElement[], video: [] as HTMLVideoElement[] };
const blessed = new WeakSet<HTMLMediaElement>();
let didBless = false;

function make<K extends 'audio' | 'video'>(tag: K): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.preload = 'none';
  el.setAttribute('playsinline', '');
  el.setAttribute('webkit-playsinline', '');
  (el as HTMLVideoElement).playsInline = true;
  el.crossOrigin = null;
  return el;
}

function blessOne(el: HTMLMediaElement) {
  try {
    el.src = silentSrc();
    const p = el.play();
    blessed.add(el);
    const done = () => {
      // Settles after the tap: by then the element may already carry the song or a film.
      if (el.src !== silentUrl) return;
      el.pause();
      el.removeAttribute('src');
      el.load();
    };
    if (p) p.then(done, done);
    else done();
  } catch {
    /* ignore */
  }
}

/** Must run synchronously inside a user gesture. Idempotent. */
export function bless(nAudio = 6, nVideo = 2): void {
  if (didBless) return;
  didBless = true;
  for (let i = 0; i < nAudio; i++) {
    const a = make('audio');
    blessOne(a);
    free.audio.push(a);
  }
  for (let i = 0; i < nVideo; i++) {
    const v = make('video');
    v.muted = false;
    blessOne(v);
    free.video.push(v);
  }
}

/** Borrow a (preferably blessed) element. Falls back to a fresh one if the pool is empty. */
export function borrow(kind: 'audio'): HTMLAudioElement;
export function borrow(kind: 'video'): HTMLVideoElement;
export function borrow(kind: 'audio' | 'video'): HTMLMediaElement {
  const el = (kind === 'audio' ? free.audio.pop() : free.video.pop()) ?? make(kind);
  el.removeAttribute('src');
  return el;
}

/** Return an element to the pool (detaches it from the DOM and clears its source). */
export function release(el: HTMLMediaElement): void {
  try {
    el.pause();
    el.removeAttribute('src');
    while (el.firstChild) el.firstChild.remove();
    el.load();
    el.remove();
    el.className = '';
    el.removeAttribute('style');
    el.removeAttribute('poster');
    el.controls = false;
    el.loop = false;
    el.muted = false;
  } catch {
    /* ignore */
  }
  if (el instanceof HTMLVideoElement) free.video.push(el);
  else free.audio.push(el as HTMLAudioElement);
}

export const isBlessed = (el: HTMLMediaElement) => blessed.has(el);
