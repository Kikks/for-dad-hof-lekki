/** 04 — After the Amen. Two lines, then the testimonies, one film of many voices. */
import { h } from '../core/dom';
import { loop } from '../core/assets';
import type { PlayerHandle } from '../core/contracts';
import { section, type SceneModule } from './kit';
import { guidedFilm, mountGuided } from './guided';
import { playable } from '../core/assets';

let player: PlayerHandle | null = null;

export const witnesses: SceneModule = {
  id: 'witnesses',
  title: 'After the Amen',
  layout: 'sticky',
  available: (s) => !!playable(s.amen.video),

  build({ story }) {
    const s = story.amen;
    const el = section('witnesses', s.title, 'sticky', [3, 3]);
    const g = guidedFilm('witnesses', s, 'amen:testimonies');
    player = g.player;
    el.append(
      h(
        'div',
        { class: 'stage' },
        h('div', { class: 'bg wt-bgwrap', 'aria-hidden': 'true' }, loop('witnesses.backplate', 'witnesses', 'loop wt-loop'), h('div', { class: 'wt-rim' })),
        g.root,
      ),
    );
    return el;
  },

  mount(ctx, el) {
    mountGuided(ctx, 'witnesses', el, { lines: [0.1, 0.46], film: 0.5 });
  },

  beats: () => [{ scroll: 0.5, dur: 9 }, { scroll: 0.7, dur: 3 }, { wait: 1 }, { play: () => player, maxWait: 420 }, { scroll: 1, dur: 3 }],
};
