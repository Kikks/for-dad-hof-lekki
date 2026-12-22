#!/usr/bin/env node
/**
 * Media pipeline: sources.json → public/media/** + src/media/manifest.generated.ts + CREDITS.md
 *
 *   npm run media:fetch   (download remote placeholders into media-src/stock/)
 *   npm run media:build   (this script; incremental via media-src/.work/cache.json)
 *   npm run media:build -- --force   (ignore cache)
 *
 * Swap a placeholder for the real thing: put the file in media-src/final/, set the slot's
 * "src" to "local:media-src/final/<file>" and "status" to "final", then rebuild.
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync, statSync, readdirSync, rmSync, renameSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import sharp from 'sharp';
import { rgbaToThumbHash } from 'thumbhash';
import { ROOT, OUT, WORK, sources, resolveSrc, ffmpeg, run, probe, hash8, pool } from './lib.mjs';
import { renderMotif } from './motif.mjs';

const BUILD_VERSION = 3; // bump to invalidate every cache entry
const FORCE = process.argv.includes('--force');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7);
const S = sources();
const URL_BASE = '/media';
const AAC = (await hasEncoder('aac_at')) ? 'aac_at' : 'aac';

for (const d of ['img', 'video', 'audio', 'sfx', 'captions']) mkdirSync(path.join(OUT, d), { recursive: true });
mkdirSync(WORK, { recursive: true });
const cachePath = path.join(WORK, 'cache.json');
const cache = existsSync(cachePath) && !FORCE ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const produced = new Set(); // every file in public/media we keep
const log = (...a) => console.log(...a);
const jobFiles = new AsyncLocalStorage();

async function hasEncoder(name) {
  const { out } = await run('ffmpeg', ['-hide_banner', '-encoders']);
  return out.includes(` ${name} `);
}

/* ───────────── output helpers ───────────── */

const safe = (slot) => slot.replace(/[^a-z0-9-]+/gi, '-');
/** Move a temp file into public/media/<dir>/<name>.<hash>.<ext>; returns its URL. */
function emit(tmp, dir, name, ext) {
  const h = hash8(readFileSync(tmp));
  const file = `${name}.${h}.${ext}`;
  const dest = path.join(OUT, dir, file);
  renameSync(tmp, dest);
  produced.add(dest);
  jobFiles.getStore()?.push(dest);
  return `${URL_BASE}/${dir}/${file}`;
}
const tmpFile = (ext) => path.join(WORK, `tmp-${Math.random().toString(36).slice(2)}.${ext}`);
const urlToFile = (u) => path.join(OUT, u.slice(URL_BASE.length + 1));

function fileSig(f) {
  if (!f || !existsSync(f)) return 'missing';
  const st = statSync(f);
  return `${st.size}:${Math.round(st.mtimeMs)}`;
}
/** Run `fn` unless an identical job (same key) already produced files that still exist. */
async function cached(key, inputs, fn) {
  const sig = createHash('sha1').update(JSON.stringify({ v: BUILD_VERSION, key, inputs: inputs.map(fileSig) })).digest('hex');
  const hit = cache[key];
  if (hit && hit.sig === sig && hit.files.every((u) => existsSync(urlToFile(u)))) {
    hit.files.forEach((u) => produced.add(urlToFile(u)));
    return hit.result;
  }
  const mine = [];
  const result = await jobFiles.run(mine, fn);
  const files = mine.map((f) => `${URL_BASE}/${path.relative(OUT, f)}`);
  cache[key] = { sig, files, result };
  writeFileSync(cachePath, JSON.stringify(cache));
  return result;
}

/* ───────────── images (sharp) ───────────── */

const IMG_WIDTHS = [480, 828, 1280, 1920];

async function thumbhash(input) {
  const { data, info } = await sharp(input).resize(100, 100, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return Buffer.from(rgbaToThumbHash(info.width, info.height, data)).toString('base64');
}

/**
 * Build responsive AVIF/WebP/JPEG variants.
 * opts: crop {x,y,w,h} fractions | aspect 'W:H' + focus [x,y] | grade 'moody' | widths
 */
async function buildImage(name, input, opts = {}) {
  let img = sharp(input, { failOn: 'none' }).rotate();
  const meta = await img.metadata();
  let W = meta.autoOrient?.width ?? meta.width, H = meta.autoOrient?.height ?? meta.height;
  let buf = await img.toColourspace('srgb').toBuffer();
  if (opts.crop) {
    const c = opts.crop;
    const left = Math.round(c.x * W), top = Math.round(c.y * H);
    const w = Math.min(W - left, Math.round(c.w * W)), h = Math.min(H - top, Math.round(c.h * H));
    buf = await sharp(buf).extract({ left, top, width: w, height: h }).toBuffer();
    W = w; H = h;
  }
  if (opts.aspect) {
    const [aw, ah] = opts.aspect.split(':').map(Number);
    const [fx, fy] = opts.focus ?? [0.5, 0.5];
    let w = W, h = Math.round((W * ah) / aw);
    if (h > H) { h = H; w = Math.round((H * aw) / ah); }
    const left = Math.round(Math.min(Math.max(fx * W - w / 2, 0), W - w));
    const top = Math.round(Math.min(Math.max(fy * H - h / 2, 0), H - h));
    buf = await sharp(buf).extract({ left, top, width: w, height: h }).toBuffer();
    W = w; H = h;
  }
  if (opts.grade === 'moody') {
    // Pull product shots toward the candle-lit table: darker, warmer, less saturated, vignetted.
    const vignette = Buffer.from(`<svg width="${W}" height="${H}"><defs><radialGradient id="g" cx="50%" cy="48%" r="70%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.75"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
    buf = await sharp(buf).modulate({ brightness: 0.82, saturation: 0.8 }).tint({ r: 255, g: 226, b: 190 }).composite([{ input: vignette }]).toBuffer();
  }
  if (opts.grade === 'warm') {
    // Keep colour; darker, warmer, vignetted (prayer backdrop, posters).
    const vignette = Buffer.from(`<svg width="${W}" height="${H}"><defs><radialGradient id="g" cx="50%" cy="45%" r="75%"><stop offset="50%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.7"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
    buf = await sharp(buf).modulate({ brightness: 0.78, saturation: 0.82 }).linear([1.08, 1.0, 0.84], [4, 0, -6]).composite([{ input: vignette }]).toBuffer();
  }
  let widths = (opts.widths ?? [...IMG_WIDTHS, ...(opts.hero ? [2560] : [])]).filter((w) => w <= W);
  if (!widths.length || widths[widths.length - 1] < Math.min(W, (opts.widths ?? IMG_WIDTHS).at(-1))) widths.push(W);
  widths = [...new Set(widths)].sort((a, b) => a - b);
  const out = { avif: [], webp: [], jpg: [], w: W, h: H, thumbhash: await thumbhash(buf) };
  for (const w of widths) {
    const base = sharp(buf).resize({ width: w, withoutEnlargement: true });
    const jobs = [
      ['avif', (s) => s.avif({ quality: 50, effort: 4 })],
      ['webp', (s) => s.webp({ quality: 72 })],
      ['jpg', (s) => s.jpeg({ quality: 78, mozjpeg: true, progressive: true })],
    ];
    for (const [fmt, enc] of jobs) {
      const t = tmpFile(fmt);
      await enc(base.clone()).toFile(t);
      out[fmt].push({ w, url: emit(t, 'img', `${name}-${w}`, fmt) });
    }
  }
  return out;
}

/** Extract a still frame (PNG) from a video at time t. */
async function frame(video, t) {
  const f = tmpFile('png');
  await ffmpeg(['-ss', String(t), '-i', video, '-frames:v', '1', f]);
  return f;
}

/* ───────────── video (ffmpeg) ───────────── */

const X264 = ['-c:v', 'libx264', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-g', '48'];

/** Atmosphere clip: muted, 720p, optional seamless loop (crossfaded seam). Returns MediaEntry.video. */
async function buildClip(name, input, e) {
  const vf = [];
  if (e.blur) vf.push(`gblur=sigma=${e.blur}`);
  if (e.vf) vf.push(e.vf); // per-slot grade (ffmpeg filter chain)
  const encode = async (extraVf, crf, label) => {
    const t = tmpFile('mp4');
    const post = [...vf, ...extraVf].join(',') || 'null';
    if (e.loop) {
      const { start, len, xf } = e.loop;
      await ffmpeg(['-ss', String(start), '-t', String(len + xf), '-i', input, '-filter_complex',
        `[0:v]split[a][b];[a]trim=${xf}:${len + xf},setpts=PTS-STARTPTS[body];[b]trim=0:${xf},setpts=PTS-STARTPTS[head];` +
        `[body][head]xfade=transition=fade:duration=${xf}:offset=${len - xf},${post},format=yuv420p[v]`,
        '-map', '[v]', '-an', ...X264, '-crf', String(crf), '-t', String(len), t]);
    } else {
      const { start = 0, len = 10 } = e.trim ?? {};
      await ffmpeg(['-ss', String(start), '-t', String(len), '-i', input, '-vf', `${post},format=yuv420p`, '-an', ...X264, '-crf', String(crf), t]);
    }
    return emit(t, 'video', `${name}${label}`, 'mp4');
  };
  const p720 = await encode(['scale=-2:720'], e.crf ?? 26, '-720');
  const portrait = e.portrait ? await encode([`crop=ih*9/16:ih:(iw-ih*9/16)*${e.focusX ?? 0.5}:0`, 'scale=540:960'], (e.crf ?? 26) + 1, '-portrait') : undefined;
  return videoMeta(name, p720, portrait);
}

async function videoMeta(name, p720, portrait, p1080) {
  const f = urlToFile(p720);
  const meta = await probe(f);
  const pf = await frame(f, Math.min(1, meta.duration / 3));
  const pt = tmpFile('jpg');
  await sharp(pf).resize({ width: 1280, withoutEnlargement: true }).jpeg({ quality: 72, mozjpeg: true, progressive: true }).toFile(pt);
  rmSync(pf);
  const poster = emit(pt, 'video', `${name}-poster`, 'jpg');
  return { p720, ...(p1080 ? { p1080 } : {}), ...(portrait ? { portrait } : {}), poster, duration: meta.duration, w: meta.w, h: meta.h };
}

/** Ken Burns segment from a still. */
async function kenBurns(img, secs, W, H, dir, i) {
  const t = tmpFile('mp4');
  const fps = 30, d = Math.round(secs * fps);
  const zin = i % 2 === 0;
  const z = zin ? `min(1.0+0.10*on/${d},1.10)` : `max(1.10-0.10*on/${d},1.0)`;
  const x = `iw/2-(iw/zoom/2)+${dir}*on*0.35`;
  await ffmpeg(['-loop', '1', '-i', img, '-filter_complex',
    `[0:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},` +
    `zoompan=z='${z}':x='${x}':y='ih/2-(ih/zoom/2)':d=${d}:s=${W}x${H}:fps=${fps},` +
    `eq=saturation=0.92,colorbalance=rh=0.04:gh=0.02:bh=-0.04,vignette=PI/5,` +
    `fade=t=in:st=0:d=0.7,fade=t=out:st=${(secs - 0.7).toFixed(2)}:d=0.7,format=yuv420p[v]`,
    '-map', '[v]', '-t', String(secs), '-r', String(fps), ...X264, '-crf', '18', '-an', t]);
  return t;
}

async function stockSegment(src, start, len, W, H) {
  const t = tmpFile('mp4');
  await ffmpeg(['-ss', String(start), '-t', String(len), '-i', src, '-vf',
    `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30,eq=saturation=0.85,fade=t=in:st=0:d=0.7,fade=t=out:st=${len - 0.7}:d=0.7,format=yuv420p`,
    ...X264, '-crf', '18', '-an', t]);
  return t;
}

async function concatSegments(segs) {
  const list = tmpFile('txt');
  writeFileSync(list, segs.map((s) => `file '${s}'`).join('\n'));
  const t = tmpFile('mp4');
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', t]);
  rmSync(list); segs.forEach((s) => rmSync(s));
  return t;
}

/** The placeholder film: DAD's photos + two stock clips + music, with a WebVTT. */
let _reel;
function buildReel() { return (_reel ??= buildReelImpl()); }
async function buildReelImpl() {
  const R = S.reel;
  const photos = R.photos.map((p) => path.join(ROOT, 'media-src/dad', p));
  const inputs = [...photos, resolveSrc(R.music), ...R.clips.map((c) => resolveSrc(c.src))];
  return cached('recipe:reel', inputs, async () => {
    const W = 1920, H = 1080, PH = 7;
    const segs = [await stockSegment(resolveSrc(R.clips[0].src), R.clips[0].start, R.clips[0].len, W, H)];
    for (let i = 0; i < photos.length; i++) segs.push(await kenBurns(photos[i], PH, W, H, i % 2 ? 1 : -1, i));
    segs.push(await stockSegment(resolveSrc(R.clips[1].src), R.clips[1].start, R.clips[1].len, W, H));
    const silent = await concatSegments(segs);
    const dur = (await probe(silent)).duration;
    const music = tmpFile('m4a');
    await ffmpeg(['-i', resolveSrc(R.music), '-t', String(dur), '-af', `afade=t=in:d=2,afade=t=out:st=${dur - 4}:d=4,loudnorm=I=-16:TP=-1.5`, '-ar', '48000', '-c:a', AAC, '-b:a', '128k', music]);
    const enc = async (scale, crf, label, maxrate) => {
      const t = tmpFile('mp4');
      await ffmpeg(['-i', silent, '-i', music, '-map', '0:v', '-map', '1:a', '-vf', `scale=${scale}`, ...X264, '-crf', String(crf), '-maxrate', maxrate, '-bufsize', '8M', '-c:a', 'copy', '-shortest', t]);
      return emit(t, 'video', `film-reel${label}`, 'mp4');
    };
    const p720 = await enc('-2:720', 25, '-720', '2.5M');
    const p1080 = await enc('-2:1080', 24, '-1080', '4.5M');
    rmSync(silent); rmSync(music);
    for (const u of [p720, p1080]) {
      const mb = statSync(urlToFile(u)).size / 1e6;
      if (mb > 25) throw new Error(`reel ${u} is ${mb.toFixed(1)} MB (> 25 MB rule)`);
    }
    const vtt = tmpFile('vtt');
    const fmt = (s) => new Date(s * 1000).toISOString().slice(11, 23);
    writeFileSync(vtt, `WEBVTT\n\n00:00:00.500 --> 00:00:06.000\nA placeholder film, made from photographs of you.\n\n00:00:07.000 --> 00:00:13.000\nThe film from your children in Lekki arrives on the day.\n\n${fmt(dur - 7)} --> ${fmt(dur - 1)}\nHappy birthday, DAD.\n`);
    const captions = emit(vtt, 'captions', 'film-reel', 'vtt');
    return { video: await videoMeta('film-reel', p720, undefined, p1080), captions };
  });
}

async function buildWalls(byFile) {
  const tiles = ['hof_Image-4.jpg', 'FLOWERS', 'hof_Stronger_together_banner_with_Dad.jpg', 'hof_Image-3-1.jpg', 'FLOWERS', 'pam_Reverend-Peter-Alabi-Teaching-Ministries.jpg'];
  const flowers = byFile.flowers;
  const files = tiles.map((t) => (t === 'FLOWERS' ? flowers : path.join(ROOT, 'media-src/dad', t)));
  return cached('recipe:walls', files, async () => {
    const tw = Math.floor(2048 / tiles.length);
    const comps = [];
    for (let i = 0; i < files.length; i++) {
      const b = await sharp(files[i]).rotate().resize(tw, 512, { fit: 'cover', position: 'attention' }).modulate({ saturation: 0.85 }).toBuffer();
      comps.push({ input: b, left: i * tw, top: 0 });
    }
    const strip = await sharp({ create: { width: 2048, height: 512, channels: 3, background: '#0A1322' } }).composite(comps).png().toBuffer();
    const t = tmpFile('png'); writeFileSync(t, strip);
    const image = await buildImage('turn-walls', t, { widths: [1024, 2048] });
    rmSync(t);
    return { image };
  });
}

/* ───────────── audio ───────────── */

async function measureLoudness(file, I, TP) {
  const { err } = await run('ffmpeg', ['-hide_banner', '-i', file, '-af', `loudnorm=I=${I}:TP=${TP}:LRA=11:print_format=json`, '-f', 'null', '-']);
  const m = [...err.matchAll(/\{[^{}]*"input_i"[^{}]*\}/g)].at(-1);
  return JSON.parse(m[0]);
}
/** Two-pass loudnorm filter string for a (pre-processed) file. */
async function loudnormFilter(file, I, TP = -1.5) {
  const m = await measureLoudness(file, I, TP);
  if (!isFinite(+m.input_i)) return 'anull';
  return `loudnorm=I=${I}:TP=${TP}:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
}

async function peaks(file, n = 256) {
  const { out } = await run('bash', ['-c', `ffmpeg -v error -i "${file}" -ac 1 -ar 8000 -f s16le - | base64`]);
  const pcm = Buffer.from(out.replace(/\s+/g, ''), 'base64');
  const s = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2));
  const step = Math.max(1, Math.floor(s.length / n));
  const res = [];
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = i * step; j < Math.min(s.length, (i + 1) * step); j++) m = Math.max(m, Math.abs(s[j]));
    res.push(m);
  }
  const max = Math.max(...res) || 1;
  return res.map((v) => +(v / max).toFixed(3));
}

const ROLE = {
  music: { I: -16, br: '96k', ch: 2, fade: [2, 3] },
  ambience: { I: -20, br: '64k', ch: 2, fade: [0, 0] },
  song: { I: -14, br: '160k', ch: 2, fade: [0.5, 2] },
  sfx: { I: -18, br: '96k', ch: 2, fade: [0, 0.5] },
  motif: { I: -18, br: '128k', ch: 2, fade: [0, 0] },
};

/** Pre-mix (layers / trim / seamless loop) to WAV, normalise, encode m4a + webm. */
async function buildAudio(name, e, role = e.role ?? 'music') {
  const R = ROLE[role];
  const pre = tmpFile('wav');
  const layers = e.layers ?? [{ src: e.src, gain: 0 }];
  const ins = layers.flatMap((l) => ['-i', resolveSrc(l.src)]);
  const lg = layers.map((l, i) => `[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${l.gain ?? 0}dB[l${i}]`).join(';');
  const mix = layers.length > 1 ? `${layers.map((_, i) => `[l${i}]`).join('')}amix=inputs=${layers.length}:normalize=0:duration=longest[m]` : `[l0]anull[m]`;
  let tail;
  if (e.loop) {
    const { start, len, xf } = e.loop;
    tail = `[m]atrim=${start}:${start + len + xf},asetpts=PTS-STARTPTS,asplit[a][b];[a]atrim=${xf}:${len + xf},asetpts=PTS-STARTPTS[body];[b]atrim=0:${xf},asetpts=PTS-STARTPTS[head];[body][head]acrossfade=d=${xf}:c1=qsin:c2=qsin[o]`;
  } else {
    const { start = 0, len } = e.trim ?? {};
    const trim = len ? `atrim=${start}:${start + len},` : start ? `atrim=start=${start},` : '';
    tail = `[m]${trim}asetpts=PTS-STARTPTS[o]`;
  }
  await ffmpeg([...ins, '-filter_complex', `${lg};${mix};${tail}`, '-map', '[o]', '-ar', '44100', pre]);
  const dur = (await probe(pre)).duration;
  const [fi, fo] = R.fade;
  const fades = [fi ? `afade=t=in:d=${fi}` : '', fo ? `afade=t=out:st=${Math.max(0, dur - fo)}:d=${fo}` : ''].filter(Boolean);
  const norm = await loudnormFilter(pre, R.I);
  const af = [norm, ...fades].join(',');
  const m4a = tmpFile('m4a');
  await ffmpeg(['-i', pre, '-af', af, '-ac', String(R.ch), '-ar', '44100', '-c:a', AAC, '-b:a', R.br, '-movflags', '+faststart', m4a]);
  const webm = tmpFile('webm');
  await ffmpeg(['-i', pre, '-af', af, '-ac', String(R.ch), '-ar', '48000', '-c:a', 'libopus', '-b:a', R.br === '160k' ? '128k' : R.br === '64k' ? '48k' : '80k', webm]);
  const pk = e.peaks ? await peaks(pre) : undefined;
  rmSync(pre);
  return { m4a: emit(m4a, 'audio', name, 'm4a'), webm: emit(webm, 'audio', name, 'webm'), duration: +dur.toFixed(2), ...(pk ? { peaks: pk } : {}) };
}

/* ───────────── SFX sprite ───────────── */

async function buildSprite() {
  const cues = S.sfx;
  const inputs = cues.flatMap((c) => (c.mix ? c.mix.map((m) => resolveSrc(m.src)) : [resolveSrc(c.src)]));
  return cached('sprite', [...inputs, path.join(ROOT, 'scripts/media/sources.json')], async () => {
    const ir = path.join(WORK, 'ir-hall.wav');
    if (!existsSync(ir)) await ffmpeg(['-f', 'lavfi', '-i', 'anoisesrc=d=3:c=pink:r=44100:a=0.6:s=7', '-f', 'lavfi', '-i', 'anoisesrc=d=3:c=pink:r=44100:a=0.6:s=11', '-filter_complex', '[0][1]amerge=inputs=2,afade=t=out:st=0:d=3:curve=exp,highpass=f=250,lowpass=f=4500', ir]);
    const parts = [];
    for (const c of cues) {
      const raw = tmpFile('wav');
      if (c.mix) {
        const ins = c.mix.flatMap((m) => ['-i', resolveSrc(m.src)]);
        const ch = c.mix.map((m, i) => `[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo,atrim=start=${m.start},asetpts=PTS-STARTPTS,stereotools=balance_out=${m.pan ?? 0},volume=${m.gain}dB,adelay=${Math.round((m.delay ?? 0) * 1000)}:all=1[c${i}]`).join(';');
        await ffmpeg([...ins, '-filter_complex', `${ch};${c.mix.map((_, i) => `[c${i}]`).join('')}amix=inputs=${c.mix.length}:normalize=0:duration=longest,atrim=0:${c.len}[o]`, '-map', '[o]', raw]);
      } else {
        const onset = c.start === 'auto' ? 'silenceremove=start_periods=1:start_threshold=-38dB:start_silence=0.02,' : `atrim=start=${c.start},asetpts=PTS-STARTPTS,`;
        const rev = c.reverb ? `,apad=pad_dur=${c.reverb}` : '';
        const tail = c.len + (c.reverb ?? 0);
        if (c.reverb) {
          await ffmpeg(['-i', resolveSrc(c.src), '-i', ir, '-filter_complex', `[0:a]aformat=sample_rates=44100:channel_layouts=stereo,${onset}atrim=0:${c.len}${rev},asplit[d][w0];[w0][1:a]afir=gtype=none,volume=0.12[w];[d][w]amix=inputs=2:normalize=0,atrim=0:${tail}[o]`, '-map', '[o]', raw]);
        } else {
          await ffmpeg(['-i', resolveSrc(c.src), '-af', `aformat=sample_rates=44100:channel_layouts=stereo,${onset}atrim=0:${c.len}`, raw]);
        }
      }
      // peak-normalise to −6 dBFS, then the cue gain; short fades to avoid clicks
      const { err } = await run('ffmpeg', ['-hide_banner', '-i', raw, '-af', 'volumedetect', '-f', 'null', '-']);
      const max = +(/max_volume: (-?[\d.]+) dB/.exec(err)?.[1] ?? 0);
      const d = (await probe(raw)).duration;
      const fo = c.fadeOut ?? 0.03, fi = c.fadeIn ?? 0.005;
      const done = tmpFile('wav');
      await ffmpeg(['-i', raw, '-af', `volume=${(-6 - max + c.gain).toFixed(2)}dB,afade=t=in:d=${fi},afade=t=out:st=${Math.max(0, d - fo).toFixed(3)}:d=${fo}`, '-ar', '44100', '-ac', '2', done]);
      rmSync(raw);
      parts.push({ name: c.name, file: done, dur: (await probe(done)).duration });
    }
    const LEAD = 0.1, GAP = 0.3;
    const sprite = {}; let t = LEAD;
    const ins = [], chain = [];
    parts.forEach((p, i) => {
      sprite[p.name] = [+t.toFixed(3), +p.dur.toFixed(3)];
      t += p.dur + GAP;
      ins.push('-i', p.file);
      chain.push(`[${i + 1}:a]apad=pad_dur=${GAP}[p${i}]`);
    });
    const wav = tmpFile('wav');
    await ffmpeg(['-f', 'lavfi', '-t', String(LEAD), '-i', 'anullsrc=r=44100:cl=stereo', ...ins, '-filter_complex',
      `${chain.join(';')};[0:a]${parts.map((_, i) => `[p${i}]`).join('')}concat=n=${parts.length + 1}:v=0:a=1[o]`, '-map', '[o]', wav]);
    parts.forEach((p) => rmSync(p.file));
    const m4a = tmpFile('m4a'), webm = tmpFile('webm');
    await ffmpeg(['-i', wav, '-c:a', AAC, '-b:a', '128k', m4a]);
    await ffmpeg(['-i', wav, '-c:a', 'libopus', '-b:a', '96k', webm]);
    const duration = (await probe(wav)).duration;
    rmSync(wav);
    return { audio: { m4a: emit(m4a, 'sfx', 'sfx', 'm4a'), webm: emit(webm, 'sfx', 'sfx', 'webm'), duration }, sprite };
  });
}

/* ───────────── per-slot dispatch ───────────── */

const prevPath = path.join(OUT, 'manifest.json');
const manifest = ONLY && existsSync(prevPath) ? JSON.parse(readFileSync(prevPath, 'utf8')).media : {};
const missing = [];
let walls;

async function buildSlot(e) {
  const name = safe(e.slot);
  const base = { slot: e.slot, status: e.status, ...(e.credit ? { credit: e.credit } : {}), ...(e.license ? { license: S.licenses[e.license] ?? e.license } : {}) };
  if (e.kind === 'youtube') {
    const posterSrc = resolveSrc(e.poster);
    const opts = { aspect: '2:3', focus: [e.posterFocus ?? 0.5, 0.45], widths: [480, 828] };
    const r = await cached(`slot:${e.slot}:${createHash('sha1').update(JSON.stringify(opts)).digest('hex').slice(0, 8)}`, [posterSrc], async () => ({
      image: await buildImage(name, posterSrc, opts),
    }));
    return { ...base, kind: 'youtube', youtube: { ...e.youtube, poster: r.image.jpg.at(-1).url }, image: r.image };
  }
  if (e.recipe === 'reel') { const r = await buildReel(); return { ...base, kind: 'video', ...r }; }
  if (e.recipe === 'doors') { const r = await buildDoors(); return { ...base, kind: 'image', image: r.image }; }
  if (e.recipe === 'crowd') { const r = await buildCrowd(); return { ...base, kind: 'image', image: r.image }; }
  if (e.recipe === 'crowd-pan') { const r = await buildCrowdPan(); return { ...base, kind: 'video', ...r }; }
  if (e.src === null && e.poster) return buildPosterOnly(e, base, name);
  if (e.recipe === 'walls') { walls = walls ?? (await buildWalls({ flowers: await flowersFrame() })); return { ...base, kind: 'image', image: walls.image }; }
  const src = resolveSrc(e.src) ?? (e.layers ? resolveSrc(e.layers[0].src) : null);
  if (!src) { missing.push(e.slot); return null; }
  const inputs = [src, ...(e.layers ?? []).map((l) => resolveSrc(l.src))];
  const cfg = JSON.stringify(e);
  const r = await cached(`slot:${e.slot}:${createHash('sha1').update(cfg).digest('hex').slice(0, 8)}`, inputs, async () => {
    if (e.kind === 'image') {
      let input = src, tmp;
      if (e.frameAt !== undefined) input = tmp = await frame(src, e.frameAt);
      const image = await buildImage(name, input, { crop: e.crop, grade: e.grade, hero: e.hero });
      if (tmp) rmSync(tmp);
      return { image };
    }
    if (e.kind === 'video') return { video: await buildClip(name, src, e) };
    if (e.kind === 'audio') return { audio: await buildAudio(name, e) };
    throw new Error(`unknown kind ${e.kind}`);
  });
  return { ...base, kind: e.kind, ...r };
}

/**
 * Pending media with a poster: the entry keeps its kind but carries only `image`, so
 * playable(slot) stays undefined while entry(slot).image renders a real poster.
 */
async function buildPosterOnly(e, base, name) {
  const p = e.poster;
  const src = resolveSrc(p.src);
  const opts = { crop: p.crop, aspect: p.aspect, focus: p.focus, grade: p.grade, widths: [480, 828, 1280] };
  const r = await cached(`poster:${e.slot}:${createHash('sha1').update(JSON.stringify(p)).digest('hex').slice(0, 8)}`, [src], async () => {
    let input = src, tmp;
    if (p.frameAt !== undefined) input = tmp = await frame(src, p.frameAt);
    const image = await buildImage(`${name}-poster`, input, opts);
    if (tmp) rmSync(tmp);
    return { image };
  });
  const credit = p.credit ?? base.credit, license = S.licenses[p.license] ?? p.license ?? base.license;
  missing.push(e.slot);
  return { ...base, ...(credit ? { credit } : {}), ...(license ? { license } : {}), kind: e.kind, image: r.image };
}

/* ───────────── The Turn: doors, crowd ───────────── */

/** Tall double doors, slightly open, light behind; drawn to match the Film scene's CSS doors. */
async function buildDoors() {
  return cached('recipe:doors:v1', [], async () => {
    const W = 2560, H = 1440;
    const dw = 560, dh = 1180, gap = 34, top = 150, cx = W / 2;
    const lx = cx - gap / 2 - dw, rx = cx + gap / 2;
    const leaf = (x, side) => {
      const inX = x + dw * 0.14, inW = dw * 0.72;
      const handleX = side === 'l' ? x + dw - 26 : x + 23;
      return `
      <rect x="${x}" y="${top}" width="${dw}" height="${dh}" fill="url(#wood${side})"/>
      <rect x="${inX}" y="${top + dh * 0.09}" width="${inW}" height="${dh * 0.5}" fill="none" stroke="#e6b56a" stroke-opacity="0.45" stroke-width="3"/>
      <rect x="${inX}" y="${top + dh * 0.64}" width="${inW}" height="${dh * 0.27}" fill="none" stroke="#e6b56a" stroke-opacity="0.45" stroke-width="3"/>
      <rect x="${inX + 14}" y="${top + dh * 0.09 + 14}" width="${inW - 28}" height="${dh * 0.5 - 28}" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="6"/>
      <rect x="${handleX}" y="${top + dh / 2 - 70}" width="4" height="140" rx="2" fill="#e6b56a" fill-opacity="0.8"/>
      <rect x="${side === 'l' ? x + dw - 8 : x}" y="${top}" width="8" height="${dh}" fill="#f7d9a8" fill-opacity="0.55" filter="url(#soft)"/>`;
    };
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07101d"/><stop offset="0.72" stop-color="#0a1322"/><stop offset="1" stop-color="#05080f"/></linearGradient>
    <linearGradient id="woodl" x1="0" x2="1"><stop offset="0" stop-color="#120c08"/><stop offset="0.4" stop-color="#23180f"/><stop offset="1" stop-color="#2c1e12"/></linearGradient>
    <linearGradient id="woodr" x1="1" x2="0"><stop offset="0" stop-color="#120c08"/><stop offset="0.4" stop-color="#23180f"/><stop offset="1" stop-color="#2c1e12"/></linearGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6e6"/><stop offset="0.5" stop-color="#f7d9a8"/><stop offset="1" stop-color="#e6b56a"/></linearGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7d9a8" stop-opacity="0.75"/><stop offset="1" stop-color="#e6b56a" stop-opacity="0"/></linearGradient>
    <radialGradient id="halo" cx="0.5" cy="0.45" r="0.5"><stop offset="0" stop-color="#f7d9a8" stop-opacity="0.35"/><stop offset="1" stop-color="#f7d9a8" stop-opacity="0"/></radialGradient>
    <radialGradient id="vig" cx="0.5" cy="0.5" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.7"/></radialGradient>
    <filter id="soft" x="-50%" y="-5%" width="200%" height="110%"><feGaussianBlur stdDeviation="10"/></filter>
    <filter id="bloom" x="-200%" y="-10%" width="500%" height="120%"><feGaussianBlur stdDeviation="40"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.06"/></feComponentTransfer></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect x="0" y="${top + dh}" width="${W}" height="${H - top - dh}" fill="#060a12"/>
  <ellipse cx="${cx}" cy="${top + dh * 0.45}" rx="${dw * 1.6}" ry="${dh * 0.8}" fill="url(#halo)"/>
  <rect x="${lx - 46}" y="${top - 46}" width="${dw * 2 + gap + 92}" height="${dh + 46}" fill="#0d1726"/>
  <rect x="${lx - 46}" y="${top - 46}" width="${dw * 2 + gap + 92}" height="${dh + 46}" fill="none" stroke="#e6b56a" stroke-opacity="0.22" stroke-width="2"/>
  <rect x="${cx - gap / 2 - 30}" y="${top}" width="${gap + 60}" height="${dh}" fill="#f7d9a8" filter="url(#bloom)"/>
  <rect x="${cx - gap / 2}" y="${top}" width="${gap}" height="${dh}" fill="url(#beam)"/>
  <polygon points="${cx - gap / 2},${top + dh} ${cx + gap / 2},${top + dh} ${cx + 520},${H} ${cx - 520},${H}" fill="url(#floor)" filter="url(#soft)"/>
  ${leaf(lx, 'l')}
  ${leaf(rx, 'r')}
  <rect width="${W}" height="${H}" fill="url(#vig)"/>
  <rect width="${W}" height="${H}" filter="url(#grain)"/>
</svg>`;
    const t = tmpFile('png');
    await sharp(Buffer.from(svg)).png().toFile(t);
    const image = await buildImage('turn-front', t, { widths: [828, 1280, 1920, 2560] });
    rmSync(t);
    return { image };
  });
}

const DAD = (f) => path.join(ROOT, 'media-src/dad', f);
/** Montage tiles: [file, crop (fractions) | null]. Congregation halves first; the peace-sign portrait is never central. */
const CROWD = {
  heroCong: [DAD('hof_DAD-Hero-Image.jpg'), { x: 0, y: 0.32, w: 0.62, h: 0.68 }],
  img1Cong: [DAD('hof_Image-1.jpg'), { x: 0, y: 0.45, w: 1, h: 0.55 }],
  p2: [DAD('hof_People-2-Updated.jpg'), null],
  p3: [DAD('hof_People-3-Updated.jpg'), null],
  p4: [DAD('hof_People-4-Updated.jpg'), null],
  p1: [DAD('hof_People-1-Updated.jpg'), null],
  h1: [DAD('hof_This-is-home-1.jpg'), null],
  h2: [DAD('hof_This-is-home-2.jpg'), null],
  h3: [DAD('hof_This-is-home-3.jpg'), null],
  choir: [DAD('hof_Image-3-1.jpg'), null],
};

async function tile([file, crop], w, h) {
  let img = sharp(file, { failOn: 'none' }).rotate();
  if (crop) {
    const m = await sharp(file).metadata();
    img = img.extract({ left: Math.round(crop.x * m.width), top: Math.round(crop.y * m.height), width: Math.round(crop.w * m.width), height: Math.round(crop.h * m.height) });
    img = sharp(await img.toBuffer());
  }
  return img.resize(w, h, { fit: 'cover', position: 'attention' }).toBuffer();
}

/** Lay tiles on a grid of `cols` x 2 rows; each item spans 1 or 2 columns. Warm sunrise grade from behind. */
async function crowdMontage(W, H, rows, scale = 1) {
  const g = 8 * scale, rh = (H - g) / 2, cols = rows[0].reduce((a, [, span]) => a + span, 0);
  const cw = (W - g * (cols - 1)) / cols;
  const comps = [];
  for (let r = 0; r < 2; r++) {
    let c = 0;
    for (const [key, span] of rows[r]) {
      const w = Math.round(cw * span + g * (span - 1)), h = Math.round(rh);
      comps.push({ input: await tile(CROWD[key], w, h), left: Math.round(c * (cw + g)), top: Math.round(r * (rh + g)) });
      c += span;
    }
  }
  const glow = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
    <radialGradient id="sun" cx="0.5" cy="-0.05" r="0.75"><stop offset="0" stop-color="#fff1d6" stop-opacity="0.85"/><stop offset="0.35" stop-color="#f7d9a8" stop-opacity="0.45"/><stop offset="1" stop-color="#e6b56a" stop-opacity="0"/></radialGradient>
    <linearGradient id="foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0.55" stop-color="#0a1322" stop-opacity="0"/><stop offset="1" stop-color="#0a1322" stop-opacity="0.75"/></linearGradient>
  </defs><rect width="100%" height="100%" fill="url(#sun)"/><rect width="100%" height="100%" fill="url(#foot)"/></svg>`);
  const base = await sharp({ create: { width: W, height: H, channels: 3, background: '#0A1322' } }).composite(comps).png().toBuffer();
  const warm = await sharp(base).modulate({ saturation: 0.9, brightness: 0.92 }).linear([1.1, 1.0, 0.82], [6, 0, -8]).png().toBuffer();
  return sharp(warm).composite([{ input: glow, blend: 'screen' }]).png().toBuffer();
}

const CROWD_FILES = Object.values(CROWD).map(([f]) => f);
async function buildCrowd() {
  return cached('recipe:crowd:v2', CROWD_FILES, async () => {
    const png = await crowdMontage(2560, 1440, [
      [['heroCong', 2], ['p2', 1], ['h1', 1]],
      [['p3', 1], ['p4', 1], ['img1Cong', 2]],
    ]);
    const t = tmpFile('png'); writeFileSync(t, png);
    const image = await buildImage('turn-back', t, { widths: [828, 1280, 1920, 2560] });
    rmSync(t);
    return { image };
  });
}

/** Slow pan across a wide 6x2 montage of many members (landscape and portrait windows). */
async function buildCrowdPan() {
  return cached('recipe:crowd-pan:v2', CROWD_FILES, async () => {
    const S2 = 2, W = 3840 * S2, H = 1440 * S2, secs = 18, fps = 30;
    const png = await crowdMontage(W, H, [
      [['h2', 1], ['heroCong', 2], ['p2', 1], ['choir', 1], ['p1', 1]],
      [['h3', 1], ['p3', 1], ['img1Cong', 2], ['p4', 1], ['h1', 1]],
    ], S2);
    const src = tmpFile('jpg');
    await sharp(png).jpeg({ quality: 92 }).toFile(src);
    const make = async (ow, oh, crf, label) => {
      const vw = Math.round((H * ow) / oh); // window width at full montage height
      const t = tmpFile('mp4');
      await ffmpeg(['-loop', '1', '-framerate', String(fps), '-t', String(secs), '-i', src, '-filter_complex',
        `[0:v]crop=${vw}:${H}:x='(iw-${vw})*(0.5-0.5*cos(PI*t/${secs}))':y=0,scale=${ow}:${oh},` +
        `fade=t=in:st=0:d=0.8,fade=t=out:st=${secs - 0.8}:d=0.8,format=yuv420p[v]`,
        '-map', '[v]', '-r', String(fps), ...X264, '-crf', String(crf), '-an', t]);
      return emit(t, 'video', `turn-video${label}`, 'mp4');
    };
    const p720 = await make(1280, 720, 26, '-720');
    const portrait = await make(720, 1280, 27, '-portrait');
    rmSync(src);
    return { video: await videoMeta('turn-video', p720, portrait) };
  });
}

let _flowers;
async function flowersFrame() {
  if (!_flowers) _flowers = await frame(resolveSrc('https://assets.mixkit.co/videos/1187/1187-720.mp4'), 4);
  return _flowers;
}

/* ───────────── main ───────────── */

const t0 = Date.now();
const slots = S.slots.filter((e) => !ONLY || e.slot.startsWith(ONLY));
await pool(slots, 3, async (e) => {
  try {
    const entry = await buildSlot(e);
    if (entry) { manifest[e.slot] = entry; log(`✓ ${e.slot}`); }
  } catch (err) {
    console.error(`✗ ${e.slot}: ${err.message}`);
    process.exitCode = 1;
  }
});

// Motif (engine-internal)
const motifInputs = ['scripts/media/motif.mjs'].map((f) => path.join(ROOT, f));
const motif = await cached('motif', motifInputs, async () => {
  const dir = path.join(WORK, 'motif'); mkdirSync(dir, { recursive: true });
  const files = await renderMotif(dir);
  const res = {};
  for (const [take, wav] of Object.entries(files)) res[take] = await buildAudio(`motif-${take}`, { src: `local:${path.relative(ROOT, wav)}` }, 'motif');
  return res;
});
for (const [take, audio] of Object.entries(motif)) manifest[`motif.${take}`] = { slot: `motif.${take}`, kind: 'audio', status: 'placeholder', credit: S.motif.credit, license: S.licenses[S.motif.license], audio };

// SFX sprite
const sfx = await buildSprite();
manifest.sfx = { slot: 'sfx', kind: 'audio', status: 'placeholder', credit: 'Mixkit; Freesound (klankbeeld, CC BY 4.0)', audio: sfx.audio };
if (_flowers) rmSync(_flowers, { force: true });

/* ───────────── write manifest, credits, clean stale ───────────── */

const ordered = Object.fromEntries(Object.keys(manifest).sort().map((k) => [k, manifest[k]]));
writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ media: ordered, sfx: sfx.sprite }, null, 1));
produced.add(path.join(OUT, 'manifest.json'));
writeFileSync(path.join(ROOT, 'src/media/manifest.generated.ts'), `// AUTO-GENERATED by scripts/media/build.mjs — do not edit by hand.
// Rebuild: npm run media:build. Pending slots (src: null in sources.json) are absent → media() returns undefined.
import type { MediaEntry } from '../core/contracts';
import { SLOTS, type SlotKey } from './slots';

export const slots = SLOTS;
export type { SlotKey };

const MANIFEST: Partial<Record<string, MediaEntry>> = ${JSON.stringify(ordered)};

/** SFX sprite offsets: name → [start s, duration s] within media('sfx'). */
export const sfxSprite: Record<string, [number, number]> = ${JSON.stringify(sfx.sprite)};

/** Slots still waiting for real media (null src). */
export const pending: readonly string[] = ${JSON.stringify(S.slots.filter((e) => e.src === null).map((e) => e.slot))};

export function media(slot: SlotKey | (string & {})): MediaEntry | undefined {
  return MANIFEST[slot];
}
`);

if (!ONLY) {
  // Remove files from previous builds that nothing references any more.
  for (const d of ['img', 'video', 'audio', 'sfx', 'captions']) {
    for (const f of readdirSync(path.join(OUT, d))) {
      const full = path.join(OUT, d, f);
      if (!produced.has(full)) rmSync(full);
    }
  }
  writeCredits();
}
for (const f of readdirSync(WORK)) if (f.startsWith('tmp-')) rmSync(path.join(WORK, f), { force: true });

const total = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((s, d) => s + (d.isDirectory() ? total(path.join(dir, d.name)) : statSync(path.join(dir, d.name)).size), 0);
log(`\n${Object.keys(manifest).length} entries, ${missing.length} pending (${missing.join(', ')})`);
log(`public/media: ${(total(OUT) / 1e6).toFixed(1)} MB  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

function writeCredits() {
  const lines = ['# Credits', '', 'Generated by `scripts/media/build.mjs` from `scripts/media/sources.json`. Placeholder media is replaced as the committee supplies the real recordings, films and photographs.', ''];
  lines.push('## Photographs of DAD and the HOF family', '', `${S.licenses.hof}`, '');
  const rows = [];
  const add = (what, credit, lic, url) => rows.push(`| ${what} | ${credit} | ${S.licenses[lic] ?? lic ?? ''} | ${url ? `<${url}>` : ''} |`);
  for (const e of S.slots) {
    if (typeof e.poster === 'object' && e.poster.license !== 'hof') add(`${e.slot} (poster)`, e.poster.credit, e.poster.license, e.poster.src);
    if (e.license === 'original') add(e.slot, e.credit, e.license, '');
    if (e.license === 'hof' || (!e.src && !e.layers)) continue;
    if (e.layers) e.layers.forEach((l) => add(e.slot, l.credit, e.license, l.src));
    else add(e.slot, e.credit, e.license, e.src);
  }
  add('film placeholder: music', 'Mixkit: Staring at the Night Sky', 'mixkit', S.reel.music);
  S.reel.clips.forEach((c) => add('film placeholder: footage', c.credit, 'mixkit', c.src));
  for (const c of S.sfx) add(`sfx: ${c.name}`, c.credit, c.license ?? 'mixkit', c.src ?? [...new Set(c.mix.map((m) => m.src))].join('> <'));
  add('piano motif', S.motif.credit, S.motif.license, S.motif.samples);
  lines.push('## Stock placeholders', '', '| Slot | Credit | Licence | Source |', '|---|---|---|---|', ...rows, '');
  lines.push('## YouTube teaching clips (embedded, not copied)', '', 'Embedded from the official channel of Rev. Peter Ayo-Alabi (youtube.com/@OfficialPeterAlabi) via youtube-nocookie.', '');
  for (const e of S.slots.filter((x) => x.kind === 'youtube')) lines.push(`- ${e.slot}: https://www.youtube.com/watch?v=${e.youtube.id}&t=${e.youtube.start}s`);
  lines.push('');
  writeFileSync(path.join(ROOT, 'CREDITS.md'), lines.join('\n'));
}
