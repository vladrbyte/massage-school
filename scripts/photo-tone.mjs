// Keeps every photo in src/assets/media on one tone: same brightness, contrast
// (shadow/highlight anchors), saturation and warmth.
//   node scripts/photo-tone.mjs check      -> table + exit 1 if a photo is off target
//   node scripts/photo-tone.mjs normalize  -> regrades only the photos that fail the check
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const DIR = "src/assets/media";
const QUALITY = 92;

// target value and allowed deviation for each metric
const TARGET = {
  mean: { value: 158, tol: 6 }, // average luminance (0-255)
  p5: { value: 30, tol: 12 }, // shadow anchor: darkest 5 % of pixels sit here (low contrast = milky blacks)
  p95: { value: 244, tol: 8 }, // highlight anchor
  sat: { value: 80, tol: 8 }, // average HSV saturation (0-255)
  warm: { value: 40, tol: 8 }, // mean(R) - mean(B): colour cast
};

const lumaOf = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const clamp = (v, lo = 0, hi = 255) => (v < lo ? lo : v > hi ? hi : v);

function measure(data, channels) {
  const n = data.length / channels;
  const hist = new Uint32Array(256);
  let lumaSum = 0, satSum = 0, rSum = 0, bSum = 0;
  for (let i = 0; i < data.length; i += channels) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const y = Math.round(lumaOf(r, g, b));
    hist[y]++;
    lumaSum += y;
    const max = Math.max(r, g, b);
    satSum += max === 0 ? 0 : ((max - Math.min(r, g, b)) / max) * 255;
    rSum += r;
    bSum += b;
  }
  const percentile = (p) => {
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= p * n) return i;
    }
    return 255;
  };
  return {
    mean: lumaSum / n,
    p5: percentile(0.05),
    p95: percentile(0.95),
    sat: satSum / n,
    warm: (rSum - bSum) / n,
  };
}

async function load(file, maxWidth) {
  let img = sharp(file).removeAlpha();
  if (maxWidth) img = img.resize({ width: maxWidth, withoutEnlargement: true });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  return { data, info };
}

function deviations(m) {
  return Object.fromEntries(Object.entries(TARGET).map(([k, t]) => [k, m[k] - t.value]));
}

const passes = (m) => Object.entries(TARGET).every(([k, t]) => Math.abs(m[k] - t.value) <= t.tol);

function grade(data, channels) {
  const out = Uint8ClampedArray.from(data);

  // Brightness, saturation, warmth and the contrast anchors pull on each other, so cycle until they settle.
  for (let round = 0; round < 6; round++) {
    let m = measure(out, channels);
    const gamma = Math.min(1.5, Math.max(0.55, Math.log(TARGET.mean.value / 255) / Math.log(Math.max(m.mean, 1) / 255)));
    const lut = Array.from({ length: 256 }, (_, v) => Math.round(255 * (v / 255) ** gamma));
    for (let i = 0; i < out.length; i += channels) for (let c = 0; c < 3; c++) out[i + c] = lut[out[i + c]];

    m = measure(out, channels);
    const f = Math.min(1.6, Math.max(0.55, TARGET.sat.value / Math.max(m.sat, 1)));
    const shift = Math.max(-12, Math.min(12, (TARGET.warm.value - m.warm) / 2));
    for (let i = 0; i < out.length; i += channels) {
      const y = lumaOf(out[i], out[i + 1], out[i + 2]);
      for (let c = 0; c < 3; c++) out[i + c] = clamp(y + (out[i + c] - y) * f);
      out[i] = clamp(out[i] + shift);
      out[i + 2] = clamp(out[i + 2] - shift);
    }

    // one affine curve for all channels keeps the hue while anchoring shadows and highlights
    m = measure(out, channels);
    const scale = (TARGET.p95.value - TARGET.p5.value) / Math.max(m.p95 - m.p5, 1);
    for (let i = 0; i < out.length; i += channels) {
      for (let c = 0; c < 3; c++) out[i + c] = clamp((out[i + c] - m.p5) * scale + TARGET.p5.value);
    }
  }
  return out;
}

const mode = process.argv[2] ?? "check";
const files = (await readdir(DIR)).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();
let failed = 0;
const fmt = (v) => String(Math.round(v)).padStart(4);

console.log(`${"photo".padEnd(20)} mean  p5  p95  sat warm   status`);
for (const name of files) {
  const path = join(DIR, name);
  const { data, info } = await load(path, 700);
  let m = measure(data, info.channels);
  let status = passes(m) ? "ok" : "OFF " + JSON.stringify(Object.fromEntries(Object.entries(deviations(m)).filter(([k, d]) => Math.abs(d) > TARGET[k].tol).map(([k, d]) => [k, Math.round(d)])));

  if (mode === "normalize" && !passes(m)) {
    const full = await load(path);
    const graded = grade(full.data, full.info.channels);
    await sharp(Buffer.from(graded.buffer), { raw: { width: full.info.width, height: full.info.height, channels: full.info.channels } })
      .jpeg({ quality: QUALITY, progressive: true, mozjpeg: true })
      .toFile(path + ".tmp");
    const { rename } = await import("node:fs/promises");
    await rename(path + ".tmp", path);
    const after = await load(path, 700);
    m = measure(after.data, after.info.channels);
    status = (passes(m) ? "regraded, ok" : "regraded, STILL OFF");
  }
  if (!passes(m)) failed++;
  console.log(`${name.padEnd(20)} ${fmt(m.mean)} ${fmt(m.p5)} ${fmt(m.p95)} ${fmt(m.sat)} ${fmt(m.warm)}   ${status}`);
}

console.log(`target: mean ${TARGET.mean.value}±${TARGET.mean.tol}, p5 ${TARGET.p5.value}±${TARGET.p5.tol}, p95 ${TARGET.p95.value}±${TARGET.p95.tol}, sat ${TARGET.sat.value}±${TARGET.sat.tol}, warm ${TARGET.warm.value}±${TARGET.warm.tol}`);
if (failed) {
  console.error(`${failed} photo(s) off tone. Run: npm run photos:normalize`);
  process.exit(1);
}
