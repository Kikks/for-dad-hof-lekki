# For DAD

A birthday gift to Rev. Peter Ayo Alabi (DAD) from his children at Heritage of Faith, Lekki.

The site is a single walk, in thirteen short scenes, through a doorway and down a walkway lined with his life. It goes through the things he always says, a week of lamps, the witnesses, the film, FATHER, the song and the table. At the Turn he looks behind him and finds his church walking after him. It ends with a prayer and a sunrise over the Heritage logo. It works on a phone or a laptop, with sound or in silence. "See everything" opens every item as a plain list.

## For the committee

**What is real and what is a stand-in.** DAD's photos and his YouTube teachings are real. Everything that has not been recorded yet uses tasteful stock footage or a still with an "Arrives soon" note. This includes the testimonies, the sayings, FATHER, the prayer and the letters. Each stand-in is listed below. Each one is replaced by dropping in the real file; no design work is needed.

**What we still need from you**

| Where it appears | Slot(s) | What to send |
|---|---|---|
| The things you always say | `sayings.1` … `sayings.6` | A 5–15 s voice note from each of the six stewards saying their phrase. Also send the exact words, which replace the stand-in phrase. |
| Seven lamps: lessons | `lamps.lesson-1` … `lamps.lesson-3` | The three "Lessons from our Father" videos (Faith Fashola with each guest). |
| Seven lamps: a smile | `lamps.smile-2` | A short, light clip of DAD laughing. |
| The witnesses | `witnesses.1` … `witnesses.12` | The twelve testimony videos, in the order listed in `story.ts`. Landscape or portrait, 30–90 s each. |
| Heritage Kids | `witnesses.kids` | The children's video. |
| Through the doors | `film.cut3`, `film.full` | A 60–90 s cut of the film, and the full film. |
| FATHER | `father.voice` | Mrs Olufunmi Michael's recording, plus the text with a start time for each line. Until then, three KJV verses about fathers stand in. |
| The song | `song.audio` | The Joyful Sounds recording, plus the lyrics with a start time per line. The current refrain is a stand-in. |
| The table | `table.*` | Photos of the real cake, the gifts and the letter basket, plus a scan of every letter with the writer's name. |
| The Turn | `turn.video` | A steady shot walking towards the camera: members filling an aisle or a road, ideally at sunrise, 15–30 s. |
| A Father's Prayer | `prayer.voice`, `prayer.closing` | The prayer recording, and optionally the line he closes with. |
| Credits | in `story.ts` | Final spelling of every name. |

**Rules the site keeps.** No age, no years, no founding dates, no former church names, nothing from before Heritage of Faith. No emoji, no stock face standing in for a named person. The prayer is his; the Amen is ours. `npm run check:content` enforces the first group of rules.

## For the developer

```bash
npm i
npm run dev            # http://localhost:5173
npm run build          # type-check and build to dist/
npm run preview        # serve dist/
npm run check:content  # copy guardrail (fails on years and denylisted terms) and placeholder count
```

Stack: Vite, TypeScript, GSAP and Lenis (scroll), three.js (light and grade, lazy-loaded). The site is static, with no backend.

### Swapping in real media

1. Put the file in `media-src/final/`.
2. In `scripts/media/sources.json`, find the slot. Set `"src": "local:media-src/final/<file>"` and `"status": "final"`. For a YouTube clip, set its `youtube` id instead.
3. Run `npm run media:fetch && npm run media:build`. This writes `public/media/**` and regenerates `src/media/manifest.generated.ts`.
4. If the slot came with words, edit them in `src/content/story.ts` and set that item's `status: 'final'`. The words are sayings phrases, FATHER lines, song lyrics, letters or names. Timed lines are `{ t: seconds, text }`.
5. Run `npm run check:content`. It lists what is still a placeholder: `--list` prints every slot.

Scenes read media only through slot keys. A slot that has no file yet falls back to a still or a quiet note, never an empty box.

### Editing words

All copy lives in `src/content/story.ts`, with types in `types.ts`. Write in the present tense, in the second person, and in warm Lagos English. The terms the guardrail refuses are in `src/content/denylist.ts`; the committee should add any former church names there.

### QA URL flags

| Flag | Effect |
|---|---|
| `?enter=quiet` | Skips the gate and walks in with the sound off (a QA shortcut; the gate itself has one way in). |
| `#<scene>` | Deep-links to a scene: `thisway walkway film witnesses kids sunday turn prayer heritage`. |
| `?tier=0..3` | Forces the graphics tier: 0 is CSS only, 3 is full WebGL. |
| `?still` | No CSS transitions and no veil, for screenshots. |
| `?proof` | Outlines layout boxes. |

The browser's reduced-motion setting switches the site to crossfades and static stations.

### The gate

The gate is a sealed envelope over the shore ("With love, from HOF Lekki"). Tapping the seal opens the letter, and **Walk In** on the letter is the one way into the walk (`index.html`, `src/gate.ts`, `src/styles/gate.css`; pictures from `scripts/media/intro.mjs`). The whole walk is mounted behind it while the letter is read (`mount` in `src/app.ts`), with scroll locked and nothing playing.

**Walk In** starts the walk with sound on: the audio is unlocked inside the tap, the letter clears to This Way, and the logo draws itself in place. With reduced motion, or a deep link (`#film`), the gate simply fades, and a deep link then jumps to its scene.

### Deploy (Vercel)

`vercel.json` already sets the build command (`npm run build`), the output directory (`dist`), clean URLs, the `/with-love` rewrite, the security headers and long-cache rules for `/assets`, `/fonts` and `/media`.

- **CLI:** run `npx vercel` once to link the project, then `npx vercel --prod`.
- **Git:** push to GitHub and use Import Project on Vercel. Keep the framework set to "Other"; the settings come from `vercel.json`.

**`public/media` must be committed.** It is about 100 MB of built media. `media-src/` is git-ignored, so the build never needs the originals. The site is marked `noindex`.
