// Cutest Cat Photo Contest — make.fun entry (Node 22, standard library only).
// A code-drawn portrait of Momo, a ginger kitten, peeking at the viewer with
// big green eyes and a little red bow. The program renders the picture at 2x
// resolution, downsamples to exactly 1024x1024, and writes a deterministic PNG
// to /output/entry.png (MAKEFUN_OUTPUT_DIR stands in for /output outside the
// grader's container). No network, no external assets, no randomness: two runs
// produce byte-identical files.
//
// The picture is a warm, soft illustration: a big centered kitten face with
// large expressive eyes, pink nose and blush, whiskers, tabby stripes, front
// paws resting at the bottom edge, on a plain warm cream background so the cat
// is the one clear subject.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;
const SS = 2; // supersample factor: render at 2048x2048, downsample for smooth edges
const SW = W * SS;
const SH = H * SS;

// RGBA pixel buffer at supersampled resolution.
const buf = new Uint8ClampedArray(SW * SH * 4);

type RGB = [number, number, number];
type Pt = [number, number];

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------
const GINGER: RGB = [239, 168, 92]; // main fur
const GINGER_DARK: RGB = [196, 122, 46]; // fur outline / rim
const GINGER_LIGHT: RGB = [245, 190, 120]; // soft fur highlight
const STRIPE: RGB = [207, 131, 54]; // tabby stripes
const CREAM: RGB = [255, 243, 218]; // muzzle, chest, paws
const CREAM_DARK: RGB = [240, 217, 174]; // cream outline
const INNER_EAR: RGB = [243, 163, 168]; // pink inner ear
const NOSE: RGB = [232, 123, 123]; // pink nose
const BLUSH: RGB = [242, 160, 160]; // cheek blush
const IRIS: RGB = [127, 174, 87]; // green iris
const IRIS_LIGHT: RGB = [156, 193, 120]; // iris top highlight
const IRIS_RIM: RGB = [79, 112, 49]; // iris rim
const PUPIL: RGB = [33, 26, 20]; // near-black pupil
const WHITE: RGB = [255, 255, 255];
const BROWN: RGB = [138, 90, 48]; // mouth, eye line
const WHISKER: RGB = [255, 248, 234]; // whiskers
const TOE: RGB = [217, 160, 94]; // toe lines
const BOW: RGB = [217, 79, 79]; // red bow
const BOW_DARK: RGB = [183, 58, 58]; // bow knot
const BG_TOP: RGB = [253, 246, 233]; // background gradient, top
const BG_BOTTOM: RGB = [245, 221, 187]; // background gradient, bottom
const GLOW: RGB = [255, 249, 236]; // warm glow behind the cat
const BOKEH: RGB = [255, 243, 214]; // soft background bokeh

// ---------------------------------------------------------------------------
// Pixel helpers (all coordinates in logical 1024 space unless noted)
// ---------------------------------------------------------------------------
function blend(px: number, py: number, r: number, g: number, b: number, a: number): void {
  if (px < 0 || py < 0 || px >= SW || py >= SH || a <= 0) return;
  const i = (py * SW + px) * 4;
  if (a >= 1) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = 255;
    return;
  }
  const ia = 1 - a;
  buf[i] = Math.round(buf[i] * ia + r * a);
  buf[i + 1] = Math.round(buf[i + 1] * ia + g * a);
  buf[i + 2] = Math.round(buf[i + 2] * ia + b * a);
  buf[i + 3] = 255;
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor((cx - rx) * SS));
  const x1 = Math.min(SW - 1, Math.ceil((cx + rx) * SS));
  const y0 = Math.max(0, Math.floor((cy - ry) * SS));
  const y1 = Math.min(SH - 1, Math.ceil((cy + ry) * SS));
  for (let y = y0; y <= y1; y++) {
    const ny = (y / SS - cy) / ry;
    const ny2 = ny * ny;
    for (let x = x0; x <= x1; x++) {
      const nx = (x / SS - cx) / rx;
      if (nx * nx + ny2 <= 1) blend(x, y, c[0], c[1], c[2], a);
    }
  }
}

function fillPoly(pts: Pt[], c: RGB, a = 1): void {
  const P: Pt[] = pts.map(([x, y]) => [x * SS, y * SS]);
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of P) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  minY = Math.max(0, Math.floor(minY));
  maxY = Math.min(SH - 1, Math.ceil(maxY));
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < P.length; i++) {
      const [x1, y1] = P[i];
      const [x2, y2] = P[(i + 1) % P.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil(xs[k]));
      const xb = Math.min(SW - 1, Math.floor(xs[k + 1]));
      for (let x = xa; x <= xb; x++) blend(x, y, c[0], c[1], c[2], a);
    }
  }
}

// Move every polygon point away from the centroid by k logical pixels.
function expandPoly(pts: Pt[], k: number): Pt[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.hypot(dx, dy) || 1;
    return [x + (dx / d) * k, y + (dy / d) * k] as Pt;
  });
}

// A filled circle is just an ellipse with equal radii.
function fillCircle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  fillEllipse(cx, cy, r, r, c, a);
}

// Thick line drawn as a chain of discs (round caps included).
function drawThickLine(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB, a = 1): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * SS));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillCircle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w / 2, c, a);
  }
}

// Thin line (1 logical px wide) via DDA.
function drawLine(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 1): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * SS));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    blend(Math.round((x0 + (x1 - x0) * t) * SS), Math.round((y0 + (y1 - y0) * t) * SS), c[0], c[1], c[2], a);
  }
}

// Quadratic bezier as a polyline of thin segments.
function drawQuad(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, c: RGB, a = 1, w = 1): void {
  const segments = 16;
  let px = x0;
  let py = y0;
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
    const y = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
    if (w <= 1) drawLine(px, py, x, y, c, a);
    else drawThickLine(px, py, x, y, w, c, a);
    px = x;
    py = y;
  }
}

// A rounded triangle: polygon + a disc at each vertex.
function fillRoundedTri(pts: Pt[], r: number, c: RGB, a = 1): void {
  fillPoly(pts, c, a);
  for (const [x, y] of pts) fillCircle(x, y, r, c, a);
}

// ---------------------------------------------------------------------------
// Background: warm vertical gradient + soft radial glow + faint bokeh
// ---------------------------------------------------------------------------
function drawBackground(): void {
  for (let y = 0; y < SH; y++) {
    const gy = y / SS;
    const t = y / (SH - 1);
    const br = BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * t;
    const bg = BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * t;
    const bb = BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * t;
    const dy = gy - 460;
    for (let x = 0; x < SW; x++) {
      const gx = x / SS;
      const dx = gx - 512;
      const d2 = (dx * dx + dy * dy) / (430 * 430);
      const glow = Math.max(0, 1 - d2) * 0.35;
      const i = (y * SW + x) * 4;
      buf[i] = Math.round(br + (GLOW[0] - br) * glow);
      buf[i + 1] = Math.round(bg + (GLOW[1] - bg) * glow);
      buf[i + 2] = Math.round(bb + (GLOW[2] - bb) * glow);
      buf[i + 3] = 255;
    }
  }
  // Faint warm bokeh, kept far from the face so nothing distracts.
  const bokeh: Array<[number, number, number, number]> = [
    [180, 180, 70, 0.1],
    [860, 220, 55, 0.09],
    [120, 790, 80, 0.08],
    [900, 830, 65, 0.09],
    [700, 110, 45, 0.08],
  ];
  for (const [x, y, r, a] of bokeh) fillCircle(x, y, r, BOKEH, a);
}

// ---------------------------------------------------------------------------
// The cat
// ---------------------------------------------------------------------------
function drawCat(): void {
  // Body: a big rounded mass filling the bottom of the frame.
  fillEllipse(512, 980, 340, 320, GINGER);
  // Cream chest patch.
  fillEllipse(512, 900, 185, 180, CREAM);

  // Ears (drawn before the head so their bases tuck behind it).
  const earL: Pt[] = [
    [295, 285],
    [278, 160],
    [408, 215],
  ];
  const earR: Pt[] = [
    [729, 285],
    [746, 160],
    [616, 215],
  ];
  const innerL: Pt[] = [
    [307, 258],
    [295, 186],
    [378, 214],
  ];
  const innerR: Pt[] = [
    [717, 258],
    [729, 186],
    [646, 214],
  ];
  for (const ear of [earL, earR]) {
    fillRoundedTri(expandPoly(ear, 7), 14, GINGER_DARK);
    fillRoundedTri(ear, 12, GINGER);
  }
  for (const ear of [innerL, innerR]) {
    fillRoundedTri(ear, 10, INNER_EAR);
  }

  // Head: a darker rim first, then the face.
  fillEllipse(512, 440, 311, 291, GINGER_DARK);
  fillEllipse(512, 440, 305, 285, GINGER);
  // Soft lighter wash on the top of the head (very low alpha, no hard edge).
  fillEllipse(512, 300, 260, 170, GINGER_LIGHT, 0.3);

  // Forehead tabby stripes.
  drawThickLine(512, 175, 512, 250, 20, STRIPE);
  drawThickLine(455, 190, 445, 255, 18, STRIPE);
  drawThickLine(569, 190, 579, 255, 18, STRIPE);
  // Cheek stripes.
  drawThickLine(300, 480, 330, 500, 12, STRIPE);
  drawThickLine(295, 520, 325, 540, 12, STRIPE);
  drawThickLine(724, 480, 694, 500, 12, STRIPE);
  drawThickLine(729, 520, 699, 540, 12, STRIPE);

  // Eyes: big, round, green, looking slightly up at the viewer.
  for (const ex of [398, 626]) {
    // Dark rim, then iris, then a lighter top, then pupil, then sparkle.
    fillEllipse(ex, 450, 66, 76, IRIS_RIM);
    fillEllipse(ex, 450, 58, 68, IRIS);
    fillEllipse(ex, 425, 45, 40, IRIS_LIGHT, 0.7);
    fillEllipse(ex, 445, 26, 36, PUPIL);
    fillEllipse(ex - 20, 425, 16, 20, WHITE);
    fillEllipse(ex + 22, 478, 7, 9, WHITE);
    // Gentle upper eyelid line, hugging the top of the eye.
    drawQuad(ex - 58, 390, ex, 368, ex + 58, 390, BROWN, 1, 5);
  }

  // Blush, low alpha so it stays soft.
  fillEllipse(335, 585, 52, 28, BLUSH, 0.32);
  fillEllipse(689, 585, 52, 28, BLUSH, 0.32);

  // Muzzle: cream, with a slightly darker rim.
  fillEllipse(512, 610, 160, 105, CREAM_DARK);
  fillEllipse(512, 610, 155, 100, CREAM);

  // Nose: a small rounded triangle, pink, with a tiny highlight.
  fillRoundedTri(
    [
      [488, 552],
      [536, 552],
      [512, 580],
    ],
    8,
    NOSE,
  );
  fillEllipse(500, 558, 8, 5, WHITE, 0.5);

  // Mouth: a small "w" under the nose.
  drawQuad(512, 588, 498, 614, 480, 602, BROWN, 1, 6);
  drawQuad(512, 588, 526, 614, 544, 602, BROWN, 1, 6);

  // Whiskers: three per side, thin, cream, gently curved.
  const whiskersL: Array<[number, number, number, number, number, number]> = [
    [380, 590, 310, 565, 250, 560],
    [375, 615, 305, 612, 245, 615],
    [380, 640, 315, 655, 255, 670],
  ];
  for (const [x0, y0, cx, cy, x1, y1] of whiskersL) {
    drawQuad(x0, y0, cx, cy, x1, y1, WHISKER, 0.85, 3);
    drawQuad(1024 - x0, y0, 1024 - cx, cy, 1024 - x1, y1, WHISKER, 0.85, 3);
  }

  // A little red bow on the right ear's base.
  fillPoly(
    [
      [690, 265],
      [640, 235],
      [640, 295],
    ],
    BOW,
  );
  fillPoly(
    [
      [690, 265],
      [740, 235],
      [740, 295],
    ],
    BOW,
  );
  fillCircle(690, 265, 14, BOW_DARK);
  fillCircle(685, 260, 5, 3, WHITE, 0.7);

  // Front paws resting at the bottom edge, with toe lines.
  for (const px of [395, 629]) {
    fillEllipse(px, 990, 105, 70, CREAM_DARK);
    fillEllipse(px, 990, 100, 65, CREAM);
    drawQuad(px - 25, 958, px - 25, 980, px - 25, 1002, TOE, 1, 4);
    drawQuad(px + 25, 958, px + 25, 980, px + 25, 1002, TOE, 1, 4);
  }
}

// ---------------------------------------------------------------------------
// Downsample 2x -> 1x with a very subtle vignette, then PNG-encode (RGB)
// ---------------------------------------------------------------------------
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([len, typeAndData, crc]);
}

function encodePng(): Buffer {
  const rgb = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = ((y * SS + dy) * SW + (x * SS + dx)) * 4;
          r += buf[i];
          g += buf[i + 1];
          b += buf[i + 2];
        }
      }
      // Very subtle vignette: corners up to 10% darker, centre untouched.
      const nx = (x + 0.5) / W - 0.5;
      const ny = (y + 0.5) / H - 0.5;
      const d2 = nx * nx + ny * ny;
      const f = 1 - 0.1 * (Math.max(0, d2 - 0.12) / 0.38);
      const o = (y * W + x) * 3;
      rgb[o] = Math.round((r / 4) * f);
      rgb[o + 1] = Math.round((g / 4) * f);
      rgb[o + 2] = Math.round((b / 4) * f);
    }
  }

  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: None
    rgb.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const idat = deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function main(): void {
  drawBackground();
  drawCat();
  const png = encodePng();
  const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'entry.png'), png);
}

main();
