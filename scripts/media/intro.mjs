/**
 * The envelope opening's two pictures, from the designer's JPEGs to AVIF and WebP: the shore from
 * Intro Screen/, the envelope (HOF Lekki seal) from "updated assets/". The link preview picture is
 * the designer's own file, copied as it is.
 */
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NEW = path.join(ROOT, 'updated assets');
const PICTURES = {
  envelope: path.join(NEW, 'envelope.jpg'),
  shore: path.join(ROOT, 'Intro Screen/For-DAD-With-Love/public/with-love/shore.jpg'),
};
const OUT = path.join(ROOT, 'public/intro');
await Promise.all([
  ...Object.entries(PICTURES).flatMap(([n, src]) => [
    sharp(src).avif({ quality: 62, effort: 6 }).toFile(path.join(OUT, `${n}.avif`)),
    sharp(src).webp({ quality: 82 }).toFile(path.join(OUT, `${n}.webp`)),
  ]),
  copyFile(path.join(NEW, 'preview.jpg'), path.join(OUT, 'preview.jpg')),
]);
