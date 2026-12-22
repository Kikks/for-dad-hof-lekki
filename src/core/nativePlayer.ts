/**
 * Minimal native-element player used only when E3's src/media/player.ts is absent.
 * Same PlayerHandle shape, poster-first, one active at a time, emits the bus media events.
 */
import { setSource } from '../media/stream';
import type { MediaEntry, PlayerHandle, PlayerOptions } from './contracts';
import { bus } from './bus';
import { h, icon } from './dom';

let active: PlayerHandle | null = null;

export function mountNativePlayer(host: HTMLElement, e: MediaEntry, o: PlayerOptions): PlayerHandle {
  const root = h('figure', { class: `nplayer nplayer--${o.variant ?? 'inline'}`, 'data-status': e.status });
  const poster = e.video?.poster ?? e.youtube?.poster;
  const stage = h('div', { class: 'nplayer__stage' });
  if (poster) stage.append(h('img', { class: 'nplayer__poster media-leaf', src: poster, alt: '', loading: 'lazy' }));
  const btn = h('button', { class: 'nplayer__play', type: 'button', 'aria-label': o.label, html: icon.play });
  const label = h('span', { class: 'nplayer__label' }, o.label);
  root.append(stage, h('div', { class: 'nplayer__bar' }, btn, label));
  host.append(root);

  let el: HTMLMediaElement | null = null;
  let iframe: HTMLIFrameElement | null = null;

  const ensure = () => {
    if (el || iframe) return;
    if (e.kind === 'youtube' && e.youtube) {
      const y = e.youtube;
      const q = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', cc_load_policy: '1', iv_load_policy: '3' });
      if (y.start) q.set('start', String(Math.floor(y.start)));
      if (y.end) q.set('end', String(Math.floor(y.end)));
      iframe = h('iframe', {
        class: 'nplayer__yt',
        src: `https://www.youtube-nocookie.com/embed/${y.id}?${q}`,
        title: o.label,
        allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture',
        allowfullscreen: true,
      }) as HTMLIFrameElement;
      stage.append(iframe);
      root.classList.add('is-playing');
      bus.emit('media:play', { id: o.id, kind: o.kind, el: null });
      return;
    }
    const isVideo = e.kind === 'video' && e.video;
    const m = (isVideo ? h('video', { playsinline: true, preload: 'metadata', poster: e.video!.poster }) : h('audio', { preload: 'metadata' })) as HTMLMediaElement;
    m.className = 'nplayer__media media-leaf';
    if (isVideo) setSource(m as HTMLVideoElement, e.video!.hls ?? e.video!.p720 ?? '');
    else m.src = e.audio!.m4a;
    m.controls = true;
    if (e.captions) {
      m.crossOrigin = 'anonymous';
      m.append(h('track', { kind: 'captions', src: e.captions, srclang: 'en', label: 'English', default: o.captions ? true : null }));
    }
    m.addEventListener('play', () => {
      if (active && active !== handle) active.pause();
      active = handle;
      root.classList.add('is-playing');
      bus.emit('media:play', { id: o.id, kind: o.kind, el: m });
    });
    m.addEventListener('pause', () => bus.emit('media:pause', { id: o.id }));
    m.addEventListener('ended', () => {
      root.classList.remove('is-playing');
      bus.emit('media:end', { id: o.id });
      o.onEnd?.();
    });
    stage.append(m);
    el = m;
  };

  const handle: PlayerHandle = {
    root,
    get el() {
      return el;
    },
    async play() {
      ensure();
      if (el) await el.play();
    },
    pause() {
      el?.pause();
      if (iframe) {
        iframe.remove();
        iframe = null;
        root.classList.remove('is-playing');
        bus.emit('media:end', { id: o.id });
      }
    },
    fullscreen() {
      ensure();
      const v = el as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
      if (v?.webkitEnterFullscreen && !document.fullscreenEnabled) v.webkitEnterFullscreen();
      else (v ?? root).requestFullscreen?.().catch(() => {});
    },
    get currentTime() {
      return el ? el.currentTime : NaN;
    },
    get duration() {
      return el ? el.duration : e.video?.duration ?? e.audio?.duration ?? NaN;
    },
    destroy() {
      el?.pause();
      root.remove();
    },
  };
  btn.addEventListener('click', () => {
    handle.play().catch(() => {});
  });
  return handle;
}
