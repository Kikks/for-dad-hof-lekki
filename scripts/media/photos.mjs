#!/usr/bin/env node
/**
 * The Lekki photographs: imported_assets/** → public/media/photos/** + src/media/photos.generated.ts
 *
 *   node scripts/media/photos.mjs
 *
 * Every original carries a printed banner along its foot (service title and date); `foot` is where
 * it starts, as a fraction of the height, and everything below it is cropped away. File names carry
 * a content hash, because /media is cached as immutable.
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SERVICE = path.join(ROOT, 'imported_assets/drive-download-20261222T053046Z-1-001');
const SUNDAY = path.join(ROOT, 'imported_assets/drive-download-20261222T053134Z-1-001');
const LBY = path.join(ROOT, 'imported_assets/LBY');
const OUT = path.join(ROOT, 'public/media/photos');

const service = (file, o = {}) => ({ src: path.join(SERVICE, `${file}.jpeg`), foot: 0.855, widths: [480, 900], ...o });
const sunday = (n, o = {}) => ({ src: path.join(SUNDAY, `DSC0${n}.jpeg`), widths: [360, 640, 960], ...o });

/** People posing at DAD's birthday backdrop, 20 December: chapter 06, in the order they were taken. */
const GALLERY = [
  4758, 4759, 4762, 4874, 4877, 4879, 4883, 4885, 4888, 4890, 4892, 4894, 4895, 4897, 4898, 4900, 4903, 4904, 4906, 4911,
  4913, 4924, 4926, 4928, 4934, 4935, 4936, 4937, 4940, 4942, 4944, 4946, 4948, 4950, 4952, 4957, 4958, 4961, 4963, 4964,
  4966, 4968, 4973, 4974, 4976, 4981, 4982, 4983, 4986, 5000, 5004, 5010, 5014, 5017, 5018,
];

/**
 * The masonry wall of chapter 07, in the order story.turn.wall lays it out. Portraits stand 0.82 wide,
 * landscapes are cut to 1.64:1, both above the banner and the gold lettering that rises out of it.
 */
const WALL = [
  ['595A8800', 'wide', [0.08, 0, 0.793, 0.86]],
  ['595A8750', 'tall'],
  ['595A8859', 'tall'],
  ['595A8779', 'big', [0.1, 0, 0.793, 0.86]],
  ['595A8885', 'tall'],
  ['IMG_3133', 'tall'],
  ['595A8795', 'tall'],
  ['595A8819', 'tall'],
  ['595A8889', 'tall'],
  ['IMG_3126', 'tall'],
  ['595A8793', 'big', [0.15, 0, 0.793, 0.86]],
  ['595A8816', 'tall'],
  ['595A8920', 'tall'],
  ['IMG_3136', 'tall'],
  ['595A8845', 'tall'],
  ['595A8771', 'big', [0.11, 0, 0.793, 0.86]],
  ['595A8924', 'tall'],
  ['595A8850', 'wide', [0.14, 0, 0.793, 0.86]],
  ['595A8803', 'tall'],
  ['WhatsApp Image 2026-12-22 at 7.50.43\u202fAM (1)', 'tall', [0.06, 0.2, 0.9, 0.8]],
  ['595A8857', 'tall'],
  ['IMG_3101', 'tall'],
  ['595A8755', 'tall'],
  ['595A8848', 'big', [0.03, 0, 0.793, 0.86]],
  ['595A8768', 'tall'],
  ['595A8869', 'tall'],
  ['595A8781', 'tall'],
  ['595A8813', 'wide', [0, 0.25, 1, 0.488]],
  ['595A8760', 'tall'],
  ['595A8894', 'tall'],
  ['595A8854', 'tall'],
  ['595A8923', 'tall'],
  ['595A8802', 'big', [0.02, 0, 0.967, 0.885]],
  ['WhatsApp Image 2026-12-22 at 7.50.43\u202fAM (2)', 'wide', [0, 0.35, 1, 0.457]],
  ['595A8744', 'tall'],
  ['595A8866', 'tall'],
  ['595A8820', 'tall'],
  ['595A8914-2', 'tall'],
  ['595A8790', 'tall'],
];
const wall = (file, shape, crop = [0, 0, 1, 0.933]) => ({
  src: path.join(LBY, `${file}.${file.startsWith('WhatsApp') ? 'jpeg' : 'jpg'}`),
  crop,
  widths: shape === 'big' ? [480, 900, 1480] : [480, 900],
});

/** crop = [x, y, w, h] as fractions of the original. */
const JOBS = {
  // 02 The Walkway: DAD in Lekki, cut to the frames' 4:5.
  'lekki.ministering': service('6J4A0784', { crop: [0.17, 0, 0.456, 0.855], widths: [480, 828, 1280] }),
  'lekki.congregation': service('6J4A0754', { crop: [0.12, 0, 0.456, 0.855], widths: [480, 828, 1280] }),
  'lekki.preaching': service('000A5212', { crop: [0.544, 0, 0.456, 0.855], widths: [480, 828, 1280] }),
  'lekki.teaching': service('IMG_8400', { crop: [0.45, 0, 0.49, 0.865], widths: [480, 828, 1280] }),
  'lekki.close': service('6J4A0784', { crop: [0.305, 0.235, 0.22, 0.4125], widths: [480, 828, 1280] }),
  // 07 Look Behind You: the wall of his children (WALL), then the whole room.
  ...Object.fromEntries(WALL.map((w, i) => [`members.${i + 1}`, wall(...w)])),
  'members.congregation': service('6J4A0554', { widths: [828, 1280, 1920] }),
  // 08 Our Prayer for You: hands raised, behind the flame.
  'lekki.worship': service('000A4888', { widths: [828, 1600] }),
  ...Object.fromEntries(GALLERY.map((n, i) => [`sunday.${i + 1}`, sunday(n)])),
};

/** A 20px blur of a photo, small enough to ship inside the page: the frame shows it until the photo lands. */
const thumb = async (input) =>
  `data:image/webp;base64,${(await sharp(input).resize({ width: 20 }).blur(1).webp({ quality: 40, effort: 6 }).toBuffer()).toString('base64')}`;

/** Photos from the older pipeline (build.mjs) that the walk still hangs. */
const OLDER = ['walkway.station-2', 'walkway.station-3', 'walkway.station-4', 'heritage.mum'];
const manifest = JSON.parse(readFileSync(path.join(ROOT, 'public/media/manifest.json'), 'utf8'));

async function build(slot, j) {
  const src = sharp(j.src, { failOn: 'none' }).rotate();
  const m = await src.metadata();
  const W = m.autoOrient?.width ?? m.width, H = m.autoOrient?.height ?? m.height;
  // The Sunday banner takes a larger share of the landscape frames.
  const foot = j.foot ?? (W > H ? 0.9 : 0.948);
  const [x, y, w, h] = j.crop ?? [0, 0, 1, foot];
  const box = { left: Math.round(x * W), top: Math.round(y * H), width: Math.round(w * W), height: Math.round(h * H) };
  box.width = Math.min(box.width, W - box.left);
  // One decode, at the largest size needed; metadata (camera, GPS) is dropped by sharp.
  const max = Math.min(j.widths.at(-1), box.width);
  const base = await src.extract(box).resize({ width: max }).toColourspace('srgb').png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  const image = { avif: [], webp: [], jpg: [], w: base.info.width, h: base.info.height };
  for (const width of j.widths) {
    if (width > max) continue;
    for (const [fmt, enc] of [['avif', (s) => s.avif({ quality: 52, effort: 3 })], ['webp', (s) => s.webp({ quality: 74 })]]) {
      const buf = await enc(sharp(base.data).resize({ width })).toBuffer();
      const name = `${slot.replace('.', '-')}-${width}.${createHash('sha1').update(buf).digest('hex').slice(0, 8)}.${fmt}`;
      writeFileSync(path.join(OUT, name), buf);
      image[fmt].push({ w: width, url: `/media/photos/${name}` });
    }
  }
  thumbs[slot] = await thumb(base.data);
  return { slot, kind: 'image', status: 'final', image };
}

mkdirSync(OUT, { recursive: true });
const todo = Object.entries(JOBS);
const done = {}, thumbs = {};
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (let n; (n = todo.shift()); ) done[n[0]] = await build(...n);
  }),
);
for (const slot of OLDER) {
  thumbs[slot] = await thumb(path.join(ROOT, 'public', manifest.media[slot].image.webp[0].url));
}
const entries = Object.keys(JOBS).map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(done[k])},`);
writeFileSync(
  path.join(ROOT, 'src/media/photos.generated.ts'),
  `// Generated by scripts/media/photos.mjs. Do not edit.\nimport type { MediaEntry } from '../core/contracts';\n\nexport const photos: Record<string, MediaEntry> = {\n${entries.join('\n')}\n};\n\n/** A tiny blur of each photo, shown until the photo itself lands. */\nexport const thumbs: Record<string, string> = ${JSON.stringify(Object.fromEntries([...Object.keys(JOBS), ...OLDER].map((k) => [k, thumbs[k]])), null, 2)};\n\n/** Chapter 06, in order. */\nexport const sundayPhotos: string[] = Object.keys(photos).filter((k) => k.startsWith('sunday.'));\n`,
);
// Only once every photo is in place: drop the files no slot uses any more.
const used = new Set(Object.values(done).flatMap((d) => [...d.image.avif, ...d.image.webp].map((f) => path.basename(f.url))));
for (const f of readdirSync(OUT)) if (!used.has(f)) rmSync(path.join(OUT, f));
console.log(`${entries.length} photos, ${used.size} files`);
