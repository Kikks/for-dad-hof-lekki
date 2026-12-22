/**
 * Photos fetched ahead, in walking order, while DAD reads: a few at a time, nearest chapter first.
 * Only the files are fetched. Nothing is decoded until it is on screen, so a phone's memory stays free.
 */
import { bus, SCENE_ORDER, type SceneId } from './bus';

interface Job {
  scene: SceneId;
  later: boolean;
  img: () => HTMLImageElement;
}

const AT_ONCE = 8;

const jobs: Job[] = [];
let here = 0;
let active = 0;
/** Photos still to land, not counting the `later` ones. */
let owed = 0;
let filming = false;
let started = false;
let saveData = false;
let openVideos!: () => void;
/** Resolves once every chapter's photos are in, so a background video never holds one up. */
export const photosIn = new Promise<void>((r) => (openVideos = r));

/** Queue a photo. `later` puts it after the rest of its chapter. */
export function ahead(scene: SceneId, img: () => HTMLImageElement, later = false): void {
  jobs.push({ scene, later, img });
  if (!later) owed++;
}

/** Chapters still to come, nearest first, then the ones already behind. */
const rank = (j: Job) => {
  const n = SCENE_ORDER.length;
  return ((SCENE_ORDER.indexOf(j.scene) - here + n) % n) + (j.later ? 0.5 : 0);
};

function next(): void {
  // A film gets the connection: beside it, one photo at a time, with a rest in between.
  while (started && jobs.length && active < (filming ? 1 : AT_ONCE)) {
    const best = jobs.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    if (saveData && rank(best) >= 2) return;
    jobs.splice(jobs.indexOf(best), 1);
    active++;
    void fetched(best.img()).then(() => {
      if (!best.later && --owed === 0) openVideos();
      setTimeout(
        () => {
          active--;
          next();
        },
        filming ? 1500 : 0,
      );
    });
  }
}

function fetched(img: HTMLImageElement): Promise<void> {
  img.loading = 'eager';
  if (img.naturalWidth) return Promise.resolve();
  return new Promise((done) => {
    setTimeout(done, 20000); // one stuck photo must not hold a place for ever
    img.addEventListener('load', () => done(), { once: true });
    img.addEventListener('error', () => done(), { once: true });
  });
}

/** Begin once the page itself (the envelope) has loaded. */
export function startAhead(o: { saveData: boolean }): void {
  saveData = o.saveData;
  bus.on('scene:enter', ({ id }) => {
    here = Math.max(0, SCENE_ORDER.indexOf(id));
    filming = false; // the page holds still while a film plays, so moving on means it is over
    next();
  });
  const film = (on: boolean) => () => {
    filming = on;
    next();
  };
  bus.on('media:ask', film(true));
  bus.on('media:pause', film(false));
  bus.on('media:end', film(false));
  const go = () => {
    started = true;
    next();
  };
  if (document.readyState === 'complete') go();
  else addEventListener('load', go, { once: true });
}
