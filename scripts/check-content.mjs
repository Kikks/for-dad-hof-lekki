#!/usr/bin/env node
/**
 * Content check for the committee (npm run check:content).
 *  1. Copy guardrail (docs/03-research-dad.md): FAILS on any four-digit year or any
 *     denylisted term inside a string in the story or scene copy.
 *  2. Lists every stand-in: placeholder text in story.ts and media slots not yet 'final'.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

// Denylist terms = every single-quoted string in src/content/denylist.ts's array.
const deny = [...read('src/content/denylist.ts').matchAll(/^\s*'([^']+)',?\s*$/gm)].map((m) => m[1].toLowerCase());

const files = ['src/content/story.ts', 'index.html', ...readdirSync(join(root, 'src/scenes')).filter((f) => f.endsWith('.ts')).map((f) => `src/scenes/${f}`)];

// Pull out string literals (single, double, template) — that is the copy.
const strings = (src) => {
  const out = [];
  const re = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
  let m;
  while ((m = re.exec(src))) {
    const s = m[1] ?? m[2] ?? m[3] ?? '';
    const line = src.slice(0, m.index).split('\n').length;
    out.push({ s, line });
  }
  return out;
};
// The two dates that belong here, word for word: the brief's (chapter 06) and the birthday on the opening.
const ALLOWED = ['Heritage of Faith, Lekki • 20 December 2026', '22 December 2026'];
const isCode = (s) => /^[\w.:\-/#[\]=*>(), %@]+$/.test(s) && !/\s[a-z]+\s[a-z]+\s/i.test(s);

const problems = [];
for (const f of files) {
  const src = f.endsWith('.html') ? read(f).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, (t) => t.replace(/"[^"]*"/g, '""')) : read(f);
  const items = f.endsWith('.html') ? src.split('\n').map((s, i) => ({ s, line: i + 1 })) : strings(src);
  for (const { s, line } of items) {
    if (!s.trim()) continue;
    const low = s.toLowerCase();
    const year = s.match(/\b(1[89]\d{2}|20\d{2})\b/);
    if (year && !ALLOWED.includes(s.replace(/<[^>]+>/g, '').trim()) && !isCode(s) && !/\d{3,4}px|w\b|\.(mp4|jpg|webp|avif|m4a)/.test(s)) problems.push(`${f}:${line}  year "${year[0]}" in: ${s.slice(0, 90)}`);
    for (const t of deny) {
      const re = new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').trim()}\\b`, 'i');
      if (re.test(low)) problems.push(`${f}:${line}  denylisted "${t.trim()}" in: ${s.slice(0, 90)}`);
    }
  }
}

// Stand-ins
const story = read('src/content/story.ts');
const textPlaceholders = (story.match(/status: P\b/g) ?? []).length;
let mediaPending = [];
const manifestPath = join(root, 'src/media/manifest.generated.ts');
const slotsSrc = existsSync(join(root, 'src/media/slots.ts')) ? read('src/media/slots.ts') : '';
const slotKeys = [...slotsSrc.matchAll(/^\s*'?([\w.-]+)'?:\s*\{\s*kind:/gm)].map((m) => m[1]);
const manifest = existsSync(manifestPath) ? readFileSync(manifestPath, 'utf8') : '';
for (const k of slotKeys) {
  const has = manifest.includes(`"${k}"`) || manifest.includes(`'${k}'`);
  const final = new RegExp(`["']${k.replace(/\./g, '\\.')}["'][^}]*?status["']?:\\s*["']final`).test(manifest);
  if (!has) mediaPending.push(`${k}  (no media yet)`);
  else if (!final) mediaPending.push(`${k}  (stand-in)`);
}

console.log('\nFor DAD: content check\n');
console.log(`Text marked placeholder in story.ts: ${textPlaceholders}`);
console.log(`Media slots not final: ${mediaPending.length} of ${slotKeys.length}`);
if (process.argv.includes('--list')) mediaPending.forEach((m) => console.log('  · ' + m));
else if (mediaPending.length) console.log('  (run with --list to see them)');

if (problems.length) {
  console.error(`\nCopy guardrail: ${problems.length} problem(s). No years, no founding dates, no former names, nothing before HOF.\n`);
  problems.forEach((p) => console.error('  ✗ ' + p));
  process.exit(1);
}
console.log('\nCopy guardrail: clean.\n');
