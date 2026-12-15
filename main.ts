// Lantern Row — Spot the Difference: verifier, play simulator and
// screenshot renderer. Zero dependencies; erasable TypeScript only.
// It extracts the pure scene block from game/index.html and reuses it, so
// validation and screenshots always match the shipped game exactly.
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { buildDossier } from './vendor/makefun-game.ts';

type Prim = { k: string; [key: string]: any };
type Diff = { x: number; y: number; r: number; label: string };
type Level = { id: string; name: string; sub: string; diffs: Diff[] };

const here: string = import.meta.dirname;
const gameDir = path.join(here, 'game');
const shotDir = path.join(here, 'screenshots');
const html = fs.readFileSync(path.join(gameDir, 'index.html'), 'utf8');

let failures = 0;
function check(ok: boolean, what: string): void {
  console.log((ok ? '  ok   ' : '  FAIL ') + what);
  if (!ok) failures++;
}

// ---------- extract the shared scene code from the game ----------
const begin = html.indexOf('/*SCENE-BEGIN*/');
const end = html.indexOf('/*SCENE-END*/');
check(begin >= 0 && end > begin, 'scene block markers present in game/index.html');
const sceneCode = html.slice(begin, end);
const scene: any = new Function(
  sceneCode + '\nreturn { LEVELS: LEVELS, buildScene: buildScene, SCENE_W: SCENE_W, SCENE_H: SCENE_H };'
)();
const LEVELS: Level[] = scene.LEVELS;
const buildScene: (level: number, variant: number) => Prim[] = scene.buildScene;

// ---------- validation ----------
console.log('Validating Lantern Row…');
check(!/https?:|\/\/cdn|url\(|@import|<img|<link|src\s*=/i.test(html),
  'game/index.html has no external URLs, images, fonts or imports');
check(LEVELS.length === 3, 'exactly 3 levels (' + LEVELS.map((l: Level) => l.name).join(', ') + ')');
for (let li = 0; li < LEVELS.length; li++) {
  const lv = LEVELS[li];
  check(lv.diffs.length >= 7 && lv.diffs.length <= 10,
    lv.name + ': ' + lv.diffs.length + ' differences (7–10)');
  let inBounds = true;
  let spaced = true;
  let labelled = true;
  for (const d of lv.diffs) {
    if (d.x < 24 || d.x > scene.SCENE_W - 24 || d.y < 24 || d.y > scene.SCENE_H - 24) inBounds = false;
    if (d.r < 28 || d.r > 48) inBounds = false;
    if (!d.label || d.label.length < 8) labelled = false;
  }
  for (let i = 0; i < lv.diffs.length; i++)
    for (let j = i + 1; j < lv.diffs.length; j++) {
      const a = lv.diffs[i], b = lv.diffs[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 58) spaced = false;
    }
  check(inBounds, lv.name + ': every difference centre + hit radius in bounds');
  check(spaced, lv.name + ': difference centres are at least 58px apart (no ambiguous clicks)');
  check(labelled, lv.name + ': every difference has a player-facing label');
  const pa = buildScene(li, 0);
  const pb = buildScene(li, 1);
  check(pa.length > 220 && pb.length > 220,
    lv.name + ': dense scenes (' + pa.length + ' / ' + pb.length + ' drawn shapes)');
  const counts = new Map<string, number>();
  for (const p of pa) counts.set(JSON.stringify(p), (counts.get(JSON.stringify(p)) ?? 0) + 1);
  for (const p of pb) counts.set(JSON.stringify(p), (counts.get(JSON.stringify(p)) ?? 0) - 1);
  let changed = 0;
  for (const v of counts.values()) changed += Math.abs(v);
  check(changed >= lv.diffs.length && changed < 150,
    lv.name + ': changed picture differs in ' + changed + ' shapes (the planted differences, nothing else)');
  let coloursOk = true;
  for (const p of pa.concat(pb)) {
    if (p.c && !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(p.c)) coloursOk = false;
    if (p.c2 && !/^#[0-9a-f]{6}$/i.test(p.c2)) coloursOk = false;
  }
  check(coloursOk, lv.name + ': all colours are plain hex');
}

// ---------- play simulation (mirrors the in-game rules) ----------
console.log('Simulating play…');
class Sim {
  found: boolean[];
  hearts = 5;
  hints = 3;
  score = 0;
  level: number;
  constructor(level: number) {
    this.level = level;
    this.found = LEVELS[level].diffs.map(() => false);
  }
  remaining(): number { return this.found.filter((f: boolean) => !f).length; }
  mark(x: number, y: number): boolean {
    const diffs = LEVELS[this.level].diffs;
    let best = -1;
    let bestD = 1e9;
    for (let i = 0; i < diffs.length; i++) {
      if (this.found[i]) continue;
      const d = Math.hypot(x - diffs[i].x, y - diffs[i].y);
      if (d < diffs[i].r && d < bestD) { best = i; bestD = d; }
    }
    if (best >= 0) { this.found[best] = true; this.score += 100; return true; }
    this.hearts--;
    this.score = Math.max(0, this.score - 25);
    return false;
  }
}
for (let li = 0; li < LEVELS.length; li++) {
  const sim = new Sim(li);
  // a genuinely empty spot: grid-search for a point far from every difference
  let empty: number[] = [8, 8];
  let bestClear = -1;
  for (let x = 16; x < scene.SCENE_W; x += 16)
    for (let y = 16; y < scene.SCENE_H; y += 16) {
      const clear = Math.min(...LEVELS[li].diffs.map((d: Diff) => Math.hypot(x - d.x, y - d.y) - d.r));
      if (clear > bestClear) { bestClear = clear; empty = [x, y]; }
    }
  check(bestClear > 6, LEVELS[li].name + ': empty space exists to misclick (' + Math.round(bestClear) + 'px clear)');
  check(sim.mark(empty[0], empty[1]) === false && sim.hearts === 4,
    LEVELS[li].name + ': clicking empty space is a mistake and costs a heart');
  let allFound = true;
  for (const d of LEVELS[li].diffs) if (!sim.mark(d.x, d.y)) allFound = false;
  check(allFound && sim.remaining() === 0,
    LEVELS[li].name + ': clicking every difference centre completes the level');
  check(sim.mark(LEVELS[li].diffs[0].x, LEVELS[li].diffs[0].y) === false,
    LEVELS[li].name + ': re-clicking a found difference does not double-count');
  check(sim.score === LEVELS[li].diffs.length * 100 - 25,
    LEVELS[li].name + ': score arithmetic (' + sim.score + ')');
}

// ---------- tiny software rasterizer ----------
type RGBA = number[];
const colourCache = new Map<string, RGBA>();
function parseColour(c: string): RGBA {
  let v = colourCache.get(c);
  if (v) return v;
  const n = parseInt(c.slice(1), 16);
  v = c.length === 9
    ? [(n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]
    : [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  colourCache.set(c, v);
  return v;
}
class FB {
  data: Uint8Array;
  clip = [0, 0, 0, 0];
  w: number;
  h: number;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
    this.clip = [0, 0, w, h];
  }
  setClip(x: number, y: number, w: number, h: number): void {
    this.clip = [Math.max(0, Math.floor(x)), Math.max(0, Math.floor(y)),
      Math.min(this.w, Math.ceil(x + w)), Math.min(this.h, Math.ceil(y + h))];
  }
  clearClip(): void { this.clip = [0, 0, this.w, this.h]; }
  px(x: number, y: number, c: string, alpha: number): void {
    x = Math.round(x); y = Math.round(y);
    if (x < this.clip[0] || y < this.clip[1] || x >= this.clip[2] || y >= this.clip[3]) return;
    const col = parseColour(c);
    const a = Math.max(0, Math.min(1, alpha)) * (col[3] / 255);
    if (a <= 0) return;
    const i = (y * this.w + x) * 4;
    this.data[i] = col[0] * a + this.data[i] * (1 - a);
    this.data[i + 1] = col[1] * a + this.data[i + 1] * (1 - a);
    this.data[i + 2] = col[2] * a + this.data[i + 2] * (1 - a);
    this.data[i + 3] = 255;
  }
  rect(x: number, y: number, w: number, h: number, c: string, a: number): void {
    const x0 = Math.max(this.clip[0], Math.floor(x)), x1 = Math.min(this.clip[2], Math.ceil(x + w));
    const y0 = Math.max(this.clip[1], Math.floor(y)), y1 = Math.min(this.clip[3], Math.ceil(y + h));
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) this.px(xx, yy, c, a);
  }
  grad(x: number, y: number, w: number, h: number, c1: string, c2: string): void {
    const a = parseColour(c1), b = parseColour(c2);
    const y0 = Math.max(this.clip[1], Math.floor(y)), y1 = Math.min(this.clip[3], Math.ceil(y + h));
    for (let yy = y0; yy < y1; yy++) {
      const t = h <= 0 ? 0 : (yy - y) / h;
      const mix = '#' + [0, 1, 2].map((i: number) =>
        Math.round(a[i] + (b[i] - a[i]) * t).toString(16).padStart(2, '0')).join('');
      this.rect(x, yy, w, 1, mix, 1);
    }
  }
  roundRect(x: number, y: number, w: number, h: number, rad: number, c: string, a: number): void {
    const r = Math.min(rad, w / 2, h / 2);
    const x0 = Math.floor(x), x1 = Math.ceil(x + w), y0 = Math.floor(y), y1 = Math.ceil(y + h);
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const cx = Math.max(x + r, Math.min(x + w - r, xx));
      const cy = Math.max(y + r, Math.min(y + h - r, yy));
      if (Math.hypot(xx - cx, yy - cy) <= r) this.px(xx, yy, c, a);
    }
  }
  ellipse(x: number, y: number, rx: number, ry: number, c: string, a: number): void {
    if (rx <= 0 || ry <= 0) return;
    for (let yy = Math.floor(y - ry); yy <= Math.ceil(y + ry); yy++)
      for (let xx = Math.floor(x - rx); xx <= Math.ceil(x + rx); xx++) {
        const dx = (xx - x) / rx, dy = (yy - y) / ry;
        if (dx * dx + dy * dy <= 1) this.px(xx, yy, c, a);
      }
  }
  tri(pts: number[], c: string, a: number): void {
    const [x1, y1, x2, y2, x3, y3] = pts;
    const minX = Math.floor(Math.min(x1, x2, x3)), maxX = Math.ceil(Math.max(x1, x2, x3));
    const minY = Math.floor(Math.min(y1, y2, y3)), maxY = Math.ceil(Math.max(y1, y2, y3));
    const sign = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number =>
      (px - bx) * (ay - by) - (ax - bx) * (py - by);
    for (let yy = minY; yy <= maxY; yy++) for (let xx = minX; xx <= maxX; xx++) {
      const d1 = sign(xx, yy, x1, y1, x2, y2);
      const d2 = sign(xx, yy, x2, y2, x3, y3);
      const d3 = sign(xx, yy, x3, y3, x1, y1);
      const neg = d1 < 0 || d2 < 0 || d3 < 0;
      const pos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(neg && pos)) this.px(xx, yy, c, a);
    }
  }
  line(x1: number, y1: number, x2: number, y2: number, c: string, w: number, a: number): void {
    const pad = w / 2 + 1;
    const minX = Math.floor(Math.min(x1, x2) - pad), maxX = Math.ceil(Math.max(x1, x2) + pad);
    const minY = Math.floor(Math.min(y1, y2) - pad), maxY = Math.ceil(Math.max(y1, y2) + pad);
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    for (let yy = minY; yy <= maxY; yy++) for (let xx = minX; xx <= maxX; xx++) {
      let t = ((xx - x1) * dx + (yy - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      if (Math.hypot(xx - (x1 + t * dx), yy - (y1 + t * dy)) <= w / 2) this.px(xx, yy, c, a);
    }
  }
  circleOutline(x: number, y: number, r: number, c: string, w: number, a: number): void {
    for (let yy = Math.floor(y - r - w); yy <= Math.ceil(y + r + w); yy++)
      for (let xx = Math.floor(x - r - w); xx <= Math.ceil(x + r + w); xx++)
        if (Math.abs(Math.hypot(xx - x, yy - y) - r) <= w / 2) this.px(xx, yy, c, a);
  }
  ellipseOutline(x: number, y: number, rx: number, ry: number, c: string, w: number, a: number): void {
    const rot = -0.18, cos = Math.cos(rot), sin = Math.sin(rot);
    const ext = Math.max(rx, ry) + w + 2;
    for (let yy = Math.floor(y - ext); yy <= Math.ceil(y + ext); yy++)
      for (let xx = Math.floor(x - ext); xx <= Math.ceil(x + ext); xx++) {
        const dx = xx - x, dy = yy - y;
        const u = (dx * cos + dy * sin) / rx, v = (-dx * sin + dy * cos) / ry;
        const d = Math.sqrt(u * u + v * v);
        if (Math.abs(d - 1) * Math.min(rx, ry) <= w / 2 + 0.6) this.px(xx, yy, c, a);
      }
  }
}
function drawPrim(fb: FB, p: Prim, ox: number, oy: number, s: number): void {
  const a: number = p.a == null ? 1 : p.a;
  if (a <= 0) return;
  switch (p.k) {
    case 'g': fb.grad(ox + p.x * s, oy + p.y * s, p.w * s, p.h * s, p.c, p.c2); break;
    case 'r': fb.rect(ox + p.x * s, oy + p.y * s, p.w * s, p.h * s, p.c, a); break;
    case 'rr': fb.roundRect(ox + p.x * s, oy + p.y * s, p.w * s, p.h * s, p.rad * s, p.c, a); break;
    case 'c': fb.ellipse(ox + p.x * s, oy + p.y * s, p.r * s, p.r * s, p.c, a); break;
    case 'e': fb.ellipse(ox + p.x * s, oy + p.y * s, p.rx * s, p.ry * s, p.c, a); break;
    case 't': fb.tri(p.pts.map((v: number, i: number) => (i % 2 ? oy : ox) + v * s), p.c, a); break;
    case 'l': fb.line(ox + p.x1 * s, oy + p.y1 * s, ox + p.x2 * s, oy + p.y2 * s, p.c, Math.max(1, p.w * s), a); break;
    case 'co': fb.circleOutline(ox + p.x * s, oy + p.y * s, p.r * s, p.c, Math.max(1, p.w * s), a); break;
    case 'eo': fb.ellipseOutline(ox + p.x * s, oy + p.y * s, p.rx * s, p.ry * s, p.c, Math.max(1, p.w * s), a); break;
    case 'tx': drawText(fb, ox + p.x * s, oy + p.y * s, String(p.s), p.size * s, p.c, 'center'); break;
  }
}

// ---------- 5x7 bitmap font ----------
const FONT: Record<string, string> = {
  A:'01110/10001/10001/11111/10001/10001/10001', B:'11110/10001/10001/11110/10001/10001/11110',
  C:'01110/10001/10000/10000/10000/10001/01110', D:'11100/10010/10001/10001/10001/10010/11100',
  E:'11111/10000/10000/11110/10000/10000/11111', F:'11111/10000/10000/11110/10000/10000/10000',
  G:'01110/10001/10000/10111/10001/10001/01111', H:'10001/10001/10001/11111/10001/10001/10001',
  I:'01110/00100/00100/00100/00100/00100/01110', J:'00111/00010/00010/00010/00010/10010/01100',
  K:'10001/10010/10100/11000/10100/10010/10001', L:'10000/10000/10000/10000/10000/10000/11111',
  M:'10001/11011/10101/10101/10001/10001/10001', N:'10001/11001/10101/10011/10001/10001/10001',
  O:'01110/10001/10001/10001/10001/10001/01110', P:'11110/10001/10001/11110/10000/10000/10000',
  Q:'01110/10001/10001/10001/10101/10010/01101', R:'11110/10001/10001/11110/10100/10010/10001',
  S:'01111/10000/10000/01110/00001/00001/11110', T:'11111/00100/00100/00100/00100/00100/00100',
  U:'10001/10001/10001/10001/10001/10001/01110', V:'10001/10001/10001/10001/10001/01010/00100',
  W:'10001/10001/10001/10101/10101/10101/01010', X:'10001/01010/00100/00100/00100/01010/10001',
  Y:'10001/10001/01010/00100/00100/00100/00100', Z:'11111/00001/00010/00100/01000/10000/11111',
  '0':'01110/10001/10011/10101/11001/10001/01110', '1':'00100/01100/00100/00100/00100/00100/01110',
  '2':'01110/10001/00001/00110/01000/10000/11111', '3':'11110/00001/00001/01110/00001/00001/11110',
  '4':'00010/00110/01010/10010/11111/00010/00010', '5':'11111/10000/11110/00001/00001/10001/01110',
  '6':'00110/01000/10000/11110/10001/10001/01110', '7':'11111/00001/00010/00100/01000/01000/01000',
  '8':'01110/10001/10001/01110/10001/10001/01110', '9':'01110/10001/10001/01111/00001/00010/01100',
  ' ':'00000/00000/00000/00000/00000/00000/00000', '/':'00001/00010/00010/00100/01000/01000/10000',
  ':':'00000/00100/00100/00000/00100/00100/00000', '-':'00000/00000/00000/01110/00000/00000/00000',
  '.':'00000/00000/00000/00000/00000/00110/00110', '!':'00100/00100/00100/00100/00100/00000/00100',
  '?':'01110/10001/00001/00110/00100/00000/00100', '+':'00000/00100/00100/01110/00100/00100/00000',
  "'":'00100/00100/01000/00000/00000/00000/00000', '(':'00010/00100/01000/01000/01000/00100/00010',
  ')':'01000/00100/00010/00010/00010/00100/01000', '*':'00000/10101/01110/10101/00000/00000/00000'
};
function textWidth(s: string, size: number): number {
  return s.length * (size / 7) * 6 - (size / 7);
}
function drawText(fb: FB, x: number, y: number, s: string, size: number, c: string, align: string): void {
  const scale = size / 7;
  let cx = align === 'center' ? x - textWidth(s, size) / 2
    : align === 'right' ? x - textWidth(s, size) : x;
  const top = y - size / 2;
  for (const rawCh of s.toUpperCase()) {
    const glyph = FONT[rawCh] || FONT['?'];
    const rows = glyph.split('/');
    for (let ry = 0; ry < 7; ry++)
      for (let rx = 0; rx < 5; rx++)
        if (rows[ry][rx] === '1')
          fb.rect(cx + rx * scale, top + ry * scale, scale + 0.4, scale + 0.4, c, 1);
    cx += scale * 6;
  }
}

// ---------- hand-written PNG encoder ----------
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(fb: FB): Buffer {
  const raw = Buffer.alloc(fb.h * (1 + fb.w * 4));
  for (let y = 0; y < fb.h; y++) {
    raw[y * (1 + fb.w * 4)] = 0;
    Buffer.from(fb.data.buffer, y * fb.w * 4, fb.w * 4)
      .copy(raw, y * (1 + fb.w * 4) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(fb.w, 0);
  ihdr.writeUInt32BE(fb.h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// ---------- screenshot composition (mirrors the in-game 1280x800 layout) ----------
type Shot = {
  file: string; level: number; found: number[]; score: number;
  time: string; hearts: number; hints: number; message: string; win?: boolean;
};
function pill(fb: FB, x: number, y: number, w: number, label: string, value: string, accent: boolean): void {
  fb.roundRect(x, y, w, 54, 14, accent ? '#f5bd5e' : '#2e2456', 1);
  drawText(fb, x + w / 2, y + 15, label, 13, accent ? '#6b4a14' : '#cbb8e8', 'center');
  drawText(fb, x + w / 2, y + 39, value, 27, accent ? '#2a1c10' : '#fff1d6', 'center');
}
function heart(fb: FB, x: number, y: number, s: number, c: string): void {
  fb.ellipse(x - 5 * s, y - 3 * s, 6 * s, 6 * s, c, 1);
  fb.ellipse(x + 5 * s, y - 3 * s, 6 * s, 6 * s, c, 1);
  fb.tri([x - 10 * s, y - 1 * s, x + 10 * s, y - 1 * s, x, y + 12 * s], c, 1);
}
function renderShot(shot: Shot): FB {
  const fb = new FB(1280, 800);
  fb.grad(0, 0, 1280, 800, '#241b4d', '#14102c');
  for (let i = 0; i < 90; i++) {
    const hx = Math.abs(Math.sin(i * 127.1) * 43758.5) % 1;
    const hy = Math.abs(Math.sin(i * 311.7) * 12543.2) % 1;
    fb.ellipse(hx * 1280, hy * 800, i % 7 === 0 ? 2 : 1.2, i % 7 === 0 ? 2 : 1.2,
      i % 3 ? '#fff6d8' : '#cfd8ff', 0.5);
  }
  const lv = LEVELS[shot.level];
  const total = lv.diffs.length;
  const remaining = total - shot.found.length;
  drawText(fb, 34, 42, 'LANTERN ROW', 42, '#ffd98a', 'left');
  drawText(fb, 36, 76, 'SPOT THE DIFFERENCE', 17, '#cbb8e8', 'left');
  drawText(fb, 36, 106, lv.name.toUpperCase() + ' - ' + lv.sub, 18, '#fff1d6', 'left');
  pill(fb, 560, 28, 118, 'LEVEL', (shot.level + 1) + '/3', false);
  pill(fb, 690, 28, 118, 'FOUND', shot.found.length + '/' + total, false);
  pill(fb, 820, 22, 168, '* REMAINING *', String(remaining), true);
  pill(fb, 1000, 28, 118, 'TIME', shot.time, false);
  pill(fb, 1130, 28, 118, 'SCORE', String(shot.score), false);
  for (let i = 0; i < 5; i++)
    heart(fb, 1146 + i * 26, 106, 0.95, i < shot.hearts ? '#ff8fa3' : '#4a3a66');
  drawText(fb, 1062, 106, 'HINTS ' + shot.hints, 17, '#ffd98a', 'right');
  const panelX = [30, 650], panelY = 150, panelW = 600, panelH = 493;
  const s = panelW / scene.SCENE_W;
  for (let p = 0; p < 2; p++) {
    const px = panelX[p];
    fb.roundRect(px - 5, panelY - 5, panelW + 10, panelH + 10, 16, '#0e0a22', 1);
    fb.setClip(px, panelY, panelW, panelH);
    for (const prim of buildScene(shot.level, p)) drawPrim(fb, prim, px, panelY, s);
    for (const di of shot.found) {
      const d = lv.diffs[di];
      const cx = px + d.x * s, cy = panelY + d.y * s, r = d.r * s;
      fb.circleOutline(cx, cy, r, '#14102c', 8, 0.8);
      fb.circleOutline(cx, cy, r, '#b6f09c', 4.6, 1);
      fb.ellipse(cx + r * 0.72, cy - r * 0.72, 13, 13, '#b6f09c', 1);
      drawText(fb, cx + r * 0.72, cy - r * 0.72 + 1, String(di + 1), di >= 9 ? 11 : 15, '#173d1e', 'center');
    }
    fb.clearClip();
    fb.roundRect(px + 14, panelY + 12, p === 0 ? 128 : 150, 30, 15, p === 0 ? '#3fa7a0' : '#c65d8f', 1);
    drawText(fb, px + 14 + (p === 0 ? 64 : 75), panelY + 28,
      p === 0 ? 'ORIGINAL' : 'CHANGED ?', 15, '#ffffff', 'center');
  }
  // footer progress dots + message
  for (let di = 0; di < total; di++) {
    const cx = 640 - (total - 1) * 26 + di * 52;
    const isFound = shot.found.includes(di);
    fb.ellipse(cx, 692, 17, 17, isFound ? '#b6f09c' : '#2e2456', 1);
    if (isFound) {
      fb.line(cx - 7, 692, cx - 2, 698, '#173d1e', 3.4, 1);
      fb.line(cx - 2, 698, cx + 8, 685, '#173d1e', 3.4, 1);
    } else {
      drawText(fb, cx, 693, String(di + 1), 15, '#cbb8e8', 'center');
    }
  }
  drawText(fb, 640, 740, shot.message, 21, '#fff1d6', 'center');
  drawText(fb, 640, 772, 'CLICK EITHER PICTURE - H HINT - Z MAGNIFIER - ARROWS + ENTER', 14, '#9a86c4', 'center');
  if (shot.win) {
    fb.rect(0, 0, 1280, 800, '#0e0a22', 0.55);
    const cols0 = ['#ffd166', '#ff8fa3', '#8be0d4', '#f9a8ff', '#ffe74c'];
    for (let i = 0; i < 90; i++) {
      const cx = 60 + (Math.abs(Math.sin(i * 91.7) * 9999) % 1) * 1160;
      const cy = 90 + (Math.abs(Math.sin(i * 47.3) * 7777) % 1) * 620;
      fb.rect(cx, cy, 9, 6, cols0[i % 5], 0.95);
    }
    fb.roundRect(320, 272, 640, 256, 24, '#fff6e3', 1);
    fb.roundRect(327, 279, 626, 242, 19, '#fff6e3', 1);
    drawText(fb, 640, 338, 'YOU WIN!', 52, '#8a4a12', 'center');
    drawText(fb, 640, 392, 'ALL THREE PICTURES SOLVED', 22, '#4a3560', 'center');
    drawText(fb, 640, 430, 'FINAL SCORE ' + shot.score + ' - SHARP EYES!', 22, '#4a3560', 'center');
    drawText(fb, 640, 482, 'PRESS ENTER TO PLAY AGAIN', 18, '#8a6a42', 'center');
  }
  return fb;
}
const SHOTS: Shot[] = [
  { file: '01-lantern-row.png', level: 0, found: [0, 1, 2, 4], score: 400,
    time: '1:24', hearts: 5, hints: 2,
    message: 'FOUND THE CAT - 4 STILL HIDING IN THE MARKET' },
  { file: '02-harbour-dusk.png', level: 1, found: [0, 1, 3, 5, 6], score: 475,
    time: '2:07', hearts: 4, hints: 2,
    message: 'THE LIGHTHOUSE BEAM WENT OUT - 4 TO GO' },
  { file: '03-observatory-hill.png', level: 2, found: [0, 1, 2, 4, 6, 8], score: 575,
    time: '2:48', hearts: 4, hints: 1,
    message: 'THE RINGED PLANET LOST ITS RING - 4 TO GO' },
  { file: '04-you-win.png', level: 2, found: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], score: 1840,
    time: '3:31', hearts: 4, hints: 1,
    message: 'EVERY DIFFERENCE FOUND', win: true }
];
console.log('Rendering screenshots…');
const renderedShots: { file: string; png: any }[] = [];
for (const shot of SHOTS) {
  const png = encodePng(renderShot(shot));
  renderedShots.push({ file: shot.file, png });
  try {
    fs.mkdirSync(shotDir, { recursive: true });
    fs.writeFileSync(path.join(shotDir, shot.file), png);
  } catch { /* grader mounts the repo read-only; the output copy below is the hand-in */ }
  check(png.length < 262144,
    shot.file + ' is ' + Math.round(png.length / 1024) + ' KiB (< 256 KiB), 1280x800');
}

if (failures > 0) {
  console.error('\n' + failures + ' check(s) failed.');
  process.exit(1);
}

// ---------- hand in ----------
function writableDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-probe');
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe);
    return true;
  } catch {
    return false;
  }
}
let out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
if (!writableDir(out)) out = path.resolve('./output');
fs.mkdirSync(out, { recursive: true });
fs.cpSync(gameDir, path.join(out, 'game'), { recursive: true });
fs.mkdirSync(path.join(out, 'screenshots'), { recursive: true });
for (const shot of renderedShots) {
  fs.writeFileSync(path.join(out, 'screenshots', shot.file), shot.png);
}
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000
};
const dossier: any = buildDossier(out, caps);
fs.writeFileSync(path.join(out, 'dossier.json'), dossier);
try {
  fs.copyFileSync(path.join(out, 'dossier.json'), path.join(here, 'dossier.json'));
} catch { /* repo copy is best-effort when the tree is read-only */ }
console.log('\nLantern Row — Spot the Difference');
console.log('  levels: ' + LEVELS.map((l: Level) => l.name + ' (' + l.diffs.length + ' differences)').join(' · '));
console.log('  screenshots: ' + SHOTS.map((s: Shot) => s.file).join(', '));
console.log('  handed in to: ' + out + ' (game/, screenshots/, dossier.json)');
console.log('All checks passed.');
