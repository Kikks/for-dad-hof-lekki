/**
 * Video sources. A film is an HLS playlist (small segments, so a long film streams instead of
 * downloading whole); Safari and iOS play it natively, every other browser through hls.js,
 * which is only fetched the first time a film is near. Plain files go straight into src.
 */
import type Hls from 'hls.js';

let mod: Promise<typeof Hls> | null = null;
const loadHls = () => (mod ??= import('hls.js/light').then((m) => m.default));

export interface Source {
  /** False until the element has a source it can play (hls.js attaches asynchronously). */
  readonly ready: boolean;
  /** Resolves once ready (never rejects; a failure leaves the plain URL in src). */
  readonly whenReady: Promise<void>;
  detach(): void;
}

export function setSource(v: HTMLVideoElement, url: string): Source {
  if (!url.endsWith('.m3u8') || v.canPlayType('application/vnd.apple.mpegurl')) {
    v.src = url;
    return { ready: true, whenReady: Promise.resolve(), detach: () => {} };
  }
  let hls: Hls | null = null;
  let gone = false;
  let ready = false;
  const start = () => hls?.startLoad();
  const whenReady = loadHls()
    .then((H) => {
      if (gone) return;
      if (!H.isSupported()) {
        v.src = url;
        return;
      }
      // Segments load only once the film plays: being near it fetches the playlist alone.
      hls = new H({ autoStartLoad: false, capLevelToPlayerSize: true, maxBufferLength: 30 });
      hls.loadSource(url);
      hls.attachMedia(v);
      v.addEventListener('play', start);
    })
    .catch(() => {
      if (!gone) v.src = url;
    })
    .finally(() => (ready = true));
  return {
    get ready() {
      return ready;
    },
    whenReady,
    detach() {
      gone = true;
      v.removeEventListener('play', start);
      hls?.destroy();
      hls = null;
    },
  };
}
