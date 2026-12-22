/**
 * The gate: "With love, from HOF Lekki". A sealed envelope over the shore; tapping the seal opens it
 * and brings up the letter, and "Walk In" on the letter is the one way into the walk. The walk is
 * mounted underneath while the letter is read, so the letter clears straight to This Way, whose
 * logo draws itself as it comes into view. main.ts owns the "Walk In" tap, the audio and the app.
 */

const DRAW_MS = 5000; // the logo's draw-on (index-staggered stroke, then fill) is over by then
const LETTER_MS = 1820; // the envelope has opened and the letter is up (src/styles/gate.css)

export interface GateScene {
  /** Clear to This Way. `quick` (a deep link): just fade. `onLight` runs as the walk comes into view. */
  open(o: { quick: boolean; logo: SVGSVGElement | null; onLight?: () => void }): Promise<void>;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Draw This Way's own logo on, once: stroke first, then the fill comes up behind it. */
function draw(logo: SVGSVGElement) {
  const paths = Array.from(logo.querySelectorAll<SVGPathElement>('path')).filter((p) => !p.closest('defs,mask,clipPath'));
  paths.forEach((p, i) => {
    p.setAttribute('pathLength', '1');
    p.style.setProperty('--d', String(i));
  });
  logo.classList.add('is-drawing');
  setTimeout(() => {
    logo.classList.remove('is-drawing');
    paths.forEach((p) => {
      p.removeAttribute('pathLength');
      p.style.removeProperty('--d');
    });
  }, DRAW_MS);
}

export function initGate(gate: HTMLElement, o: { reducedMotion: boolean }): GateScene {
  const el = <T extends HTMLElement>(s: string) => gate.querySelector<T>(s)!;
  const welcome = el('.gate__welcome');
  const seal = el<HTMLButtonElement>('.gate__seal');
  const letter = el('.gate__letter');
  let timer = 0;

  const openLetter = () => {
    if (gate.classList.contains('is-open')) return;
    // the envelope leaves the flow as it opens: hold it where it is
    const y = welcome.getBoundingClientRect().top - welcome.parentElement!.getBoundingClientRect().top;
    welcome.style.setProperty('--initial-y', `${y}px`);
    seal.setAttribute('aria-expanded', 'true');
    welcome.inert = true;
    gate.classList.add('is-open');
    timer = window.setTimeout(
      () => {
        letter.classList.add('is-ready');
        letter.inert = false;
        el('.gate__dear').focus({ preventScroll: true });
        gate.scrollTo(0, 0);
      },
      o.reducedMotion ? 0 : LETTER_MS,
    );
  };
  const closeLetter = () => {
    if (gate.hasAttribute('aria-busy')) return; // already walking in
    clearTimeout(timer);
    letter.inert = true;
    welcome.inert = false;
    letter.classList.remove('is-ready');
    gate.classList.remove('is-open');
    seal.setAttribute('aria-expanded', 'false');
    seal.focus({ preventScroll: true });
    gate.scrollTo(0, 0);
  };
  seal.addEventListener('click', openLetter);
  el('.gate__close').addEventListener('click', closeLetter);
  gate.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && gate.classList.contains('is-open')) closeLetter();
  });

  return {
    async open({ quick, logo, onLight }) {
      if (quick || o.reducedMotion) {
        gate.classList.add('is-quick', 'is-dawn');
        onLight?.();
        await wait(o.reducedMotion ? 350 : 520);
        return;
      }
      gate.classList.add('is-dawn');
      await wait(500);
      gate.classList.add('is-day');
      if (logo) draw(logo);
      onLight?.();
      await wait(1800);
    },
  };
}
