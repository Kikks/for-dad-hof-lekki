/**
 * Cross-module interfaces (agreed in docs/04-engineering-plan.md).
 * E1 codes scenes against these; E2 implements Stage/Goldline in src/gl/**;
 * E3 implements AudioEngine/Player/manifest in src/audio/** and src/media/**.
 */
import type { Bus, MediaKind, SceneId, Tier } from './bus';

/* ───────────── Media (E3 owns the generated manifest) ───────────── */

export type Status = 'placeholder' | 'final';

export interface ImageAsset {
  /** Responsive sources, ascending width. */
  avif: { w: number; url: string }[];
  webp: { w: number; url: string }[];
  jpg: { w: number; url: string }[];
  w: number;
  h: number;
  /** base64 ThumbHash for blur-up; optional. */
  thumbhash?: string;
}

export interface MediaEntry {
  slot: string;
  kind: 'image' | 'video' | 'audio' | 'youtube';
  status: Status;
  credit?: string;
  license?: string;
  image?: ImageAsset;
  /** A file (p720…) or an HLS playlist (hls) for the long films. */
  video?: { p720?: string; hls?: string; p1080?: string; portrait?: string; poster: string; duration: number; w: number; h: number };
  audio?: { m4a: string; webm?: string; duration: number; peaks?: number[] };
  youtube?: { id: string; start?: number; end?: number; poster?: string };
  captions?: string; // URL of a .vtt
}

/* ───────────── Player (E3) ───────────── */

export interface PlayerOptions {
  /** Stable id for bus events (e.g. "witness:adeniji"). */
  id: string;
  kind: MediaKind;
  /** Human label for the play control, e.g. "Hear Sis Toluwaleyi say it". */
  label: string;
  /** Force captions visible (quiet + walk modes). */
  captions?: boolean;
  /** Visual variant: inline card, full-bleed, audio-only pill. */
  variant?: 'inline' | 'bleed' | 'audio';
  onEnd?: () => void;
}

export interface PlayerHandle {
  readonly root: HTMLElement;
  /** Underlying element (null for YouTube). */
  readonly el: HTMLMediaElement | null;
  play(): Promise<void>;
  pause(): void;
  /** Full-screen playback (iOS webkitEnterFullscreen on video). */
  fullscreen(): void;
  /** Seconds; NaN until known. */
  readonly currentTime: number;
  readonly duration: number;
  destroy(): void;
}

/* ───────────── Audio (E3) ───────────── */

export type SfxName =
  | 'breath' | 'step' | 'shimmer' | 'wick' | 'door'
  | 'projector' | 'paper' | 'crowd' | 'amen';

export interface AudioEngine {
  setEnabled(on: boolean): void;
  /** Crossfade ambient bed / music for the scene; p for intra-scene variation. */
  scene(id: SceneId, p?: number): void;
  sfx(name: SfxName, opts?: { pan?: number; gain?: number }): void;
  /** Piano motif takes: 'a' (This Way), 'b' (the Turn), 'resolve' (final card). */
  motif(take: 'a' | 'b' | 'resolve'): void;
  /** Route an element through Web Audio with automatic ducking rules for its kind. */
  attach(el: HTMLMediaElement, id: string, kind: MediaKind): void;
  /** The Chorus of Sayings: staggered overlap then a hard cut; resolves at the cut. */
  chorus(els: HTMLMediaElement[]): Promise<void>;
  /** Current music RMS 0..1 (for GL). */
  level(): number;
  dispose(): void;
}

/* ───────────── WebGL stage + gold line (E2) ───────────── */

export type LineMode = 'hidden' | 'floor' | 'underline' | 'thread' | 'toward' | 'rewrite';

export interface Stage {
  readonly tier: Tier;
  /** A mote flies from (x,y) CSS px into the light pool. */
  gather(x: number, y: number): void;
  /** Prayer convergence 0..1; with ring, opens into the ring rect then hands off. */
  flame(p: number, opts?: { ring?: DOMRect }): void;
  /** Song-reactive dust (0..1). */
  setAudioLevel(v: number): void;
  /** Preload plates for the Turn (call on scene:near 'turn'). */
  turnPlates(plates: { front: string; walls?: string; back: string | HTMLVideoElement }): Promise<void>;
  /** Run/scrub the whip-pan; 0 = facing doors, 1 = turned. */
  turn(p: number): void;
  /** True while the stage is drawing an opaque frame (Turn) — DOM should stay put. */
  readonly opaque: boolean;
  dispose(): void;
}

export interface Goldline {
  /** Scene 1: the script unspools into the floor line (0..1). */
  unspool(p: number): void;
  /** Switch the floor-line behaviour; anchor = element whose rect the line targets. */
  setMode(mode: LineMode, anchor?: Element | null): void;
  /** Heritage: the line rewrites the script (0..1). */
  rewrite(p: number): void;
  /** Re-measure anchors after layout changes (ScrollTrigger refresh, fonts). */
  refresh(): void;
  dispose(): void;
}

/** Module signatures (dynamic-import targets). */
export type ProbeTier = (o: { saveData: boolean; reducedMotion: boolean; force?: Tier }) => Tier;
export type CreateStage = (canvas: HTMLCanvasElement, bus: Bus, tier: Tier) => Promise<Stage>;
export type CreateGoldline = (overlay: SVGSVGElement, logo: SVGSVGElement, bus: Bus) => Goldline;
export type CreateAudio = (bus: Bus, ctx: AudioContext) => AudioEngine;
export type MountPlayer = (host: HTMLElement, entry: MediaEntry, opts: PlayerOptions) => PlayerHandle;
