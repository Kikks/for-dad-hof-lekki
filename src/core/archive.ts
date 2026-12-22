/**
 * "Explore the Gift": the plain, accessible view of every chapter, in walking order.
 * Native media controls only. Works with no WebGL, no audio engine, no animation.
 */
import type { Story, FilmChapter } from '../content/types';
import type { MediaEntry } from './contracts';
import { h } from './dom';
import { entry, picture } from './assets';
import { getLenis } from './scroll';
import { setSource } from '../media/stream';
import { sundayPhotos } from '../media/photos.generated';

let root: HTMLElement | null = null;

function nativeMedia(e: MediaEntry | undefined, title: string): HTMLElement | null {
  if (!e) return null;
  if (e.kind === 'video' && e.video) {
    const v = h('video', { controls: true, preload: 'none', playsinline: true, poster: e.video.poster, class: 'ar-video' }) as HTMLVideoElement;
    setSource(v, e.video.hls ?? e.video.p720 ?? '');
    if (e.captions) v.append(h('track', { kind: 'captions', src: e.captions, srclang: 'en', label: 'English' }));
    return v;
  }
  if (e.kind === 'audio' && e.audio) {
    const a = h('audio', { controls: true, preload: 'none', class: 'ar-audio' });
    a.append(h('source', { src: e.audio.m4a, type: 'audio/mp4' }));
    if (e.audio.webm) a.append(h('source', { src: e.audio.webm, type: 'audio/webm' }));
    return a;
  }
  if (e.kind === 'youtube' && e.youtube) {
    const y = e.youtube;
    const box = h('div', { class: 'ar-yt' });
    const btn = h('button', { type: 'button', class: 'btn btn--ghost' }, `Load the video: ${title}`);
    btn.addEventListener('click', () => {
      const q = new URLSearchParams({ autoplay: '1', rel: '0', cc_load_policy: '1' });
      if (y.start) q.set('start', String(Math.floor(y.start)));
      if (y.end) q.set('end', String(Math.floor(y.end)));
      box.replaceChildren(
        h('iframe', { src: `https://www.youtube-nocookie.com/embed/${y.id}?${q}`, title, allow: 'autoplay; encrypted-media; fullscreen', allowfullscreen: true }),
      );
    });
    box.append(btn);
    return box;
  }
  if (e.kind === 'image') return null;
  return null;
}

/** `showTitle: false` when the group heading already names it (the films). */
function item(title: string, people: string | null, slot: string | undefined, extra?: HTMLElement | null, showTitle = true) {
  const e = entry(slot);
  return h(
    'li',
    { class: 'ar-item', 'data-status': e?.status ?? 'placeholder' },
    showTitle ? h('h3', { class: 'ar-title' }, title) : null,
    people ? h('p', { class: 'caps-s' }, people) : null,
    e?.kind === 'image' ? picture(slot, { alt: title, sizes: '(min-width: 800px) 40vw, 90vw' }) : nativeMedia(e, title),
    extra ?? null,
  );
}

function group(title: string, items: HTMLElement[], lead?: string) {
  return h('section', { class: 'ar-group' }, h('h2', { class: 'display-m' }, title), lead ? h('p', { class: 'body-l' }, lead) : null, h('ul', { class: 'ar-list', role: 'list' }, items));
}

const text = (lines: string[], cls = 'body-l') => h('div', { class: 'ar-text' }, lines.map((t) => h('p', { class: cls }, t)));

function render(s: Story) {
  const film = (c: FilmChapter) => group(c.title, [item(c.title, c.eyebrow ?? null, c.video, h('div', null, text(c.intro.map((l) => l.text)), text(c.after)), false)]);
  return h(
    'main',
    // Its own scroller (fixed, native overflow). data-lenis-prevent lets wheel and touch
    // through while Lenis is stopped, and the story keeps its scroll position underneath.
    { id: 'archive', class: 'archive', tabindex: '-1', 'aria-labelledby': 'archive-h', 'data-lenis-prevent': '' },
    h(
      'header',
      { class: 'ar-head' },
      h('p', { class: 'caps' }, 'For DAD, from Heritage of Faith, Lekki'),
      h('h1', { id: 'archive-h', class: 'display-l' }, 'Made Especially for You'),
      h('button', { type: 'button', class: 'btn btn--primary ar-back' }, 'Continue the Journey'),
    ),
    h('section', { class: 'ar-group' }, h('h2', { class: 'display-m' }, s.thisway.title), text(s.thisway.lines)),
    group(
      s.walkway.title,
      s.walkway.stations.map((st) => item(st.caption, null, st.slot, h('p', { class: 'sr-only' }, st.alt))),
      s.walkway.intro.join(' '),
    ),
    film(s.film),
    film(s.amen),
    film(s.kids),
    h(
      'section',
      { class: 'ar-group' },
      h('p', { class: 'caps-s' }, s.sunday.eyebrow),
      h('h2', { class: 'display-m' }, s.sunday.title),
      text(s.sunday.opening),
      h('ul', { class: 'ar-photos', role: 'list' }, sundayPhotos.map((slot, i) => h('li', null, picture(slot, { alt: `Sunday at DAD’s birthday backdrop, photo ${i + 1}`, sizes: '(min-width: 800px) 20vw, 45vw' })))),
    ),
    h('section', { class: 'ar-group' }, h('h2', { class: 'display-m' }, s.turn.title), text([...s.turn.before, ...s.turn.after]), h('blockquote', { class: 'body-l' }, h('p', null, `“${s.turn.verse.text}”`), h('cite', null, s.turn.verse.ref))),
    h('section', { class: 'ar-group' }, h('h2', { class: 'display-m' }, s.prayer.title), text(s.prayer.intro), text([...s.prayer.lines, s.prayer.amen])),
    h(
      'section',
      { class: 'ar-group' },
      h('h2', { class: 'display-m' }, s.heritage.title),
      text([s.heritage.line, ...s.heritage.message, ...s.heritage.signoff]),
      h('figure', { class: 'ar-mum' }, picture(s.heritage.mum.slot, { alt: s.heritage.mum.alt, sizes: '(min-width: 800px) 30vw, 70vw' }), h('figcaption', null, text([s.heritage.mum.lead, ...s.heritage.mum.lines]))),
    ),
    h('section', { class: 'ar-group' }, h('h2', { class: 'display-m' }, s.heritage.creditsTitle), text(s.heritage.credits)),
  );
}

let restore: (() => void) | null = null;

export function openArchive(s: Story, onClose?: () => void) {
  if (!root) {
    root = render(s);
    root.querySelector('.ar-back')!.addEventListener('click', () => closeArchive(onClose));
    document.body.append(root);
  }
  // Put things back as they were on close: behind the gate, scroll stays locked and the story inert.
  if (!document.documentElement.classList.contains('is-archive')) {
    const lenis = getLenis();
    const behind = Array.from(document.querySelectorAll<HTMLElement>('#story, #chrome, #gate'));
    const inert = behind.map((e) => e.inert);
    const stopped = !!lenis?.isStopped;
    restore = () => {
      behind.forEach((e, i) => (e.inert = inert[i]));
      if (!stopped) lenis?.start();
    };
    lenis?.stop();
    behind.forEach((e) => (e.inert = true));
  }
  document.documentElement.classList.add('is-archive');
  root.hidden = false;
  root.scrollTop = 0;
  if (location.hash !== '#archive') history.pushState(null, '', '#archive');
  root.focus();
}

export function closeArchive(onClose?: () => void) {
  if (!root) return;
  root.querySelectorAll('video, audio').forEach((m) => (m as HTMLMediaElement).pause());
  root.hidden = true;
  document.documentElement.classList.remove('is-archive');
  restore?.();
  restore = null;
  history.replaceState(null, '', location.pathname);
  onClose?.();
}

export const archiveOpen = () => !!root && !root.hidden;
