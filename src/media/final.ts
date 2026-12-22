/**
 * The committee's own media: the three films and the birthday song, encoded by
 * scripts/media/stream.sh into public/media/stream/<name>.vN and public/media/audio.
 * Each film is a ladder (720p, 480p, 360p) in master.m3u8: the player follows the connection.
 * Bump vN when a file is re-encoded (the /media path is cached as immutable).
 * resolve() is the one lookup for every slot: these first, then the Lekki photographs, then the
 * generated manifest.
 */
import type { MediaEntry } from '../core/contracts';
import { media } from './manifest.generated';
import { photos } from './photos.generated';

const film = (name: string, duration: number): MediaEntry['video'] => ({
  hls: `/media/stream/${name}/master.m3u8`,
  poster: `/media/stream/${name}/poster.jpg`,
  duration,
  w: 1280,
  h: 720,
});

const FINAL: Record<string, MediaEntry> = {
  'final.film': { slot: 'final.film', kind: 'video', status: 'final', video: film('film.v1', 760.1) },
  'final.testimonials': { slot: 'final.testimonials', kind: 'video', status: 'final', video: film('testimonials.v1', 372.2) },
  'final.kids': { slot: 'final.kids', kind: 'video', status: 'final', video: film('kids.v1', 34.2) },
  'final.soundtrack': {
    slot: 'final.soundtrack',
    kind: 'audio',
    status: 'final',
    audio: { m4a: '/media/audio/soundtrack.v1.m4a', webm: '/media/audio/soundtrack.v1.webm', duration: 266.8 },
  },
};

export const resolve = (slot: string): MediaEntry | undefined => FINAL[slot] ?? photos[slot] ?? media(slot);
