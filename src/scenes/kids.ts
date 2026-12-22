/** 05 — DAD, It's Our Turn! Heritage Kids take the floor: three lines, then their film. */
import { h } from '../core/dom';
import { playable } from '../core/assets';
import type { PlayerHandle } from '../core/contracts';
import { section, type SceneModule } from './kit';
import { guidedFilm, mountGuided } from './guided';

let player: PlayerHandle | null = null;

export const kids: SceneModule = {
  id: 'kids',
  title: 'DAD, It’s Our Turn!',
  layout: 'sticky',
  available: (s) => !!playable(s.kids.video),

  build({ story }) {
    const s = story.kids;
    const el = section('kids', s.title, 'sticky', [3, 3]);
    const g = guidedFilm('kids', s, 'kids:film');
    player = g.player;
    // Confetti of light: small gold and dawn flecks drifting up behind the words.
    const flecks = h('div', { class: 'kd-flecks', 'aria-hidden': 'true' }, Array.from({ length: 28 }, (_, i) => h('i', { style: `--i:${i}` })));
    el.append(h('div', { class: 'stage' }, flecks, g.root));
    return el;
  },

  mount(ctx, el) {
    mountGuided(ctx, 'kids', el, { lines: [0.1, 0.52], film: 0.56, glow: 0 });
  },

  beats: () => [{ scroll: 0.56, dur: 9 }, { scroll: 0.72, dur: 3 }, { wait: 1 }, { play: () => player, maxWait: 60 }, { scroll: 1, dur: 3 }],
};
