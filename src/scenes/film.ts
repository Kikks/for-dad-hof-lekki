/**
 * 03 — The Man We Call DAD. Closed doors carry the title; the introduction is spoken onto them a
 * line at a time; then the doors part on the documentary.
 */
import { fx } from '../core/fx';
import { h } from '../core/dom';
import type { PlayerHandle } from '../core/contracts';
import { section, crossing, onProgress, onMedia, type SceneModule } from './kit';
import { guidedFilm, mountGuided } from './guided';

let player: PlayerHandle | null = null;
const DOORS = 0.62; // the doors part here; the film is behind them

export const film: SceneModule = {
  id: 'film',
  title: 'The Man We Call DAD',
  layout: 'sticky',
  available: () => true,

  build({ story }) {
    const s = story.film;
    const el = section('film', s.title, 'sticky', [4, 4]);
    const g = guidedFilm('film', s, 'film:doc');
    player = g.player;
    if (player) onMedia('film:doc', { play: () => fx.sfx('projector') });
    g.root.append(
      h('div', { class: 'fl-door fl-door--l', 'aria-hidden': 'true' }),
      h('div', { class: 'fl-door fl-door--r', 'aria-hidden': 'true' }),
      h('div', { class: 'fl-crack', 'aria-hidden': 'true', 'data-line': 'film:0' }),
    );
    el.append(h('div', { class: 'stage' }, h('div', { class: 'fl-theatre' }, g.root)));
    return el;
  },

  mount(ctx, el) {
    const door = crossing(DOORS, () => fx.sfx('door'));
    onProgress('film', door);
    mountGuided(ctx, 'film', el, {
      lines: [0.12, 0.58],
      film: DOORS + 0.06,
      extra: (tl, rm) => {
        const q = (s: string) => el.querySelectorAll(s);
        if (rm) tl.to(q('.fl-door, .fl-crack'), { autoAlpha: 0, duration: 0.06 }, DOORS);
        else
          tl.fromTo(q('.fl-crack'), { scaleY: 0.4, autoAlpha: 0.5 }, { scaleY: 1, autoAlpha: 1, duration: DOORS - 0.1 }, 0.05)
            .to(q('.fl-crack'), { scaleX: 6, autoAlpha: 0, duration: 0.08 }, DOORS)
            .to(q('.fl-door--l'), { rotationY: -100, duration: 0.16, ease: 'power2.inOut' }, DOORS)
            .to(q('.fl-door--r'), { rotationY: 100, duration: 0.16, ease: 'power2.inOut' }, DOORS)
            .to(q('.fl-door'), { autoAlpha: 0, duration: 0.04 }, DOORS + 0.14);
      },
    });
  },

  beats: () => [{ scroll: 0.6, dur: 14 }, { scroll: 0.86, dur: 4 }, { wait: 1 }, { play: () => player, maxWait: 900 }, { scroll: 1, dur: 2 }],
};
