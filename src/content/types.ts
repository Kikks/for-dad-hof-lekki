/**
 * The content model. Every piece of media is referenced by a slot key
 * (src/media/slots.ts, or src/media/final.ts for the committee's own films and song);
 * a slot that resolves to nothing makes its scene degrade gracefully.
 */
import type { SlotKey } from '../media/slots';

/**
 * A slot that the media pipeline may not have built yet, or one of the final media keys.
 * Resolves through entry() like any SlotKey; an unknown key simply resolves to nothing.
 */
export type MediaRef = SlotKey | (string & {});

/** Focal point of an image as fractions of its width and height, applied as object-position. */
export type Focal = [x: number, y: number];

export interface Station {
  slot: MediaRef;
  /** Short label for the photo (archive, accessibility). */
  label: string;
  alt: string;
  caption: string;
  /** Where DAD is in the frame, so portrait crops keep him centred. */
  focal?: Focal;
}

/** A KJV verse, always with its reference. */
export interface Verse {
  text: string;
  ref: string;
}

/** One of the three films: words before it, the film, words after. */
export interface FilmChapter {
  title: string;
  eyebrow?: string;
  /** Paragraphs before the film; `strong` lines are set apart. */
  intro: { text: string; strong?: boolean }[];
  video: MediaRef;
  /** Label of the play control. */
  play: string;
  after: string[];
}

export interface Story {
  thisway: {
    title: string;
    /** Revealed one at a time as DAD scrolls. */
    lines: string[];
    sky: SlotKey;
  };
  walkway: {
    title: string;
    intro: string[];
    stations: Station[];
    outro: string[];
    flowers: SlotKey[];
  };
  film: FilmChapter & { poster: SlotKey };
  amen: FilmChapter;
  kids: FilmChapter;
  sunday: {
    title: string;
    eyebrow: string;
    opening: string[];
  };
  turn: {
    title: string;
    /** The screens before the turn. */
    before: string[];
    /** The screens after it; the last one is when the scripture appears. */
    after: string[];
    verse: Verse;
    /** The closed doors. */
    front: SlotKey;
    /**
     * The masonry wall of his children that sweeps past as he turns; then the whole room.
     * The order matters: these 84 cells (big landscape 4, portrait 2, landscape 1) fill both 4 rows
     * and 6 rows with no holes. Swap a photo for one of the same shape, or re-check both layouts.
     */
    wall: { slot: MediaRef; alt: string; big?: boolean }[];
    back: { slot: MediaRef; alt: string; focal?: Focal };
  };
  prayer: {
    title: string;
    intro: string[];
    lines: string[];
    amen: string;
    still: MediaRef;
  };
  heritage: {
    title: string;
    line: string;
    message: string[];
    signoff: [string, string];
    mum: { lead: string; lines: string[]; slot: SlotKey; alt: string };
    sunrise: SlotKey;
    creditsTitle: string;
    credits: string[];
  };
  /** The soundtrack under the whole walk. */
  soundtrack: MediaRef;
}
