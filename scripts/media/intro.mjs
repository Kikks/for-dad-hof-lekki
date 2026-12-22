/** The envelope opening's two pictures, from the designer's JPEGs (Intro Screen/) to AVIF and WebP. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const IN = path.join(ROOT, 'Intro Screen/For-DAD-With-Love/public/with-love');
const OUT = path.join(ROOT, 'public/intro');
await Promise.all(
  ['envelope', 'shore'].flatMap((n) => [
    sharp(path.join(IN, `${n}.jpg`)).avif({ quality: 62, effort: 6 }).toFile(path.join(OUT, `${n}.avif`)),
    sharp(path.join(IN, `${n}.jpg`)).webp({ quality: 82 }).toFile(path.join(OUT, `${n}.webp`)),
  ]),
);
