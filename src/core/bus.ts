/**
 * Shared typed event bus: the only coupling between the app shell (E1),
 * the WebGL stage (E2) and the audio/media layer (E3).
 * Agreed contract: docs/04-engineering-plan.md. Add events here, never ad hoc.
 */

/** 'witnesses' is After the Amen (the id keeps old #witnesses links working). */
export type SceneId =
  | 'gate' | 'thisway' | 'walkway' | 'film' | 'witnesses' | 'kids' | 'sunday' | 'turn' | 'prayer' | 'heritage';

export const SCENE_ORDER: readonly SceneId[] = [
  'gate', 'thisway', 'walkway', 'film', 'witnesses', 'kids', 'sunday', 'turn', 'prayer', 'heritage',
];

/** 0 = no WebGL (CSS fallback) … 3 = full effects. */
export type Tier = 0 | 1 | 2 | 3;

/** What a playing media element is, for ducking rules. */
export type MediaKind = 'voice' | 'video' | 'song' | 'prayer';

export interface Mode {
  sound: boolean;
  autoplay: boolean;
  reducedMotion: boolean;
  saveData: boolean;
  tier: Tier;
}

export interface Events {
  /** Mode chosen at the gate, or changed later (sound toggle, tier downgrade). */
  mode: Mode;
  /** Global sound toggle (persistent top-right control). */
  sound: { on: boolean };
  'gl:tier': { tier: Tier };

  'scene:near': { id: SceneId };
  'scene:enter': { id: SceneId; dir: 1 | -1 };
  'scene:leave': { id: SceneId; dir: 1 | -1 };
  'scene:progress': { id: SceneId; p: number };
  'scroll:velocity': { v: number };
  /** Chapter jumps: scenes must mute SFX and auto-triggers between start and end. */
  'nav:jump': { to: SceneId; phase: 'start' | 'end' };
  director: { state: 'idle' | 'walking' | 'paused' | 'done' };

  /** el is null for YouTube embeds (not routable through Web Audio). */
  /** Play was tapped; 'media:play' follows once it is moving. */
  'media:ask': { id: string };
  'media:play': { id: string; kind: MediaKind; el: HTMLMediaElement | null };
  'media:pause': { id: string };
  'media:end': { id: string };

  /** An item became lit at viewport coordinates (CSS px). */
  'light:gather': { x: number; y: number };
  /** Total number of motes currently pooled (E2 → anyone). */
  'light:pooled': { count: number };
}

type Handler<K extends keyof Events> = (payload: Events[K]) => void;

export class Bus {
  private handlers = new Map<keyof Events, Set<Handler<any>>>();
  private last = new Map<keyof Events, unknown>();

  on<K extends keyof Events>(evt: K, fn: Handler<K>): () => void {
    let set = this.handlers.get(evt);
    if (!set) this.handlers.set(evt, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  emit<K extends keyof Events>(evt: K, payload: Events[K]): void {
    this.last.set(evt, payload);
    this.handlers.get(evt)?.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[bus] ${String(evt)} handler failed`, err);
      }
    });
  }

  /** Last payload emitted for an event (e.g. current `mode`), for late subscribers. */
  peek<K extends keyof Events>(evt: K): Events[K] | undefined {
    return this.last.get(evt) as Events[K] | undefined;
  }
}

export const bus = new Bus();
