// Stamp-based annotation brush engine: a JavaScript port of SS_copycat's
// brush_engine.py (SyncSketch-style Ballpoint / Brush / Eraser). Function and
// field names mirror the Python so the two can be kept in step.
//
// Differences from the Python, all so a saved stroke replays to the same pixels:
//  * buffers are sparse 64x64 tiles, so memory follows the inked area;
//  * the provisional "wet tip" draws with its own RNG and restores dab_dir,
//    so how often the tip was redrawn never changes the committed stroke;
//  * the RNG is mulberry32 (seeded per stroke), not numpy's PCG64;
//  * paper-tooth grain tips (2, 3, 5) render as their soft core without grain;
//  * `raw` strokes (shapes) skip the curve smoother so corners stay sharp.
'use strict';

// ---- feel constants (same values as brush_engine.py) -------------------------
const SPEED_FULL = 1.30;
const SPEED_GAMMA = 0.80;
const OPACITY_SPEED_MULT = 2.0;
const OPACITY_GAMMA = 1.3;
const PRESSURE_GAMMA = 0.85;
const SPACING_K = 0.50;
const SMOOTH_MAX_GAP = 0.06;
const DRIVER_TAU = 30.0;
const PRESSURE_TAU = 25.0;
const MIN_DAB_GAP = 0.55;
const CURVE_STEP = 2.4;
const SMOOTH_TAU_MAX = 110.0;
const BEAUTIFY_SIGMA = 30.0;
const BEAUTIFY_STEP = 2.5;
const BEAUTIFY_TURN = 1.0;
const STENCIL_DIR_SIGN = 1.0;
const DIR_RESPONSE = 0.6;
const DIR_MIN_MOVE = 0.35;
const STENCIL_FLOW = 0.14;
const STENCIL_GAP = 0.045;
const STENCIL_SCALE = 1.35;
const NORMAL_SPREAD = 0.16;
const TANGENT_SPREAD = 0.55;
const STENCIL_ANGLE_JIT = 0.7;

const DYN_CONSTANT = 'constant';
const DYN_AUTO = 'auto';
const DYN_PRESSURE = 'pressure';
const DYN_SPEED = 'speed';

const TIP_HARD_ROUND = 0;
const TIP_SOFT_ROUND = 1;
const TIP_SPRAY = 4;
const TIP_SQUARE = 6;
const TIP_COUNT = 7;
const SMOOTH_TIPS = new Set([0, 1, 6]);
const SOFT_CORE_TIPS = new Set([2, 3, 4, 5]);

const bclamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (a) => a * a * (3.0 - 2.0 * a);

// Stencil masks by tip, { w, h, data: Float32Array } (filled in by the app).
const BRUSH_STENCILS = {};

// ---- brush settings ----------------------------------------------------------

const BRUSH_DEFAULTS = {
  name: 'BALLPOINT', tip: TIP_HARD_ROUND,
  size_min: 1.0, size_max: 12.0, size_dyn: DYN_AUTO,
  opacity_min: 1.0, opacity_max: 1.0, opacity_dyn: DYN_AUTO,
  hardness: 0.65, spacing: 60.0,
  var_size: 0.0, var_opacity: 0.0, var_position: 0.0, var_angle: 0.0,
  smoothing: 0.25, beautify: 0.35, grain: 0.0,
};

function brushFromDict(d) {
  const b = { ...BRUSH_DEFAULTS };
  const f = (k, lo, hi) => { const v = Number(d[k] ?? b[k]); return bclamp(Number.isFinite(v) ? v : b[k], lo, hi); };
  b.name = String(d.name ?? b.name).slice(0, 24);
  b.tip = Math.trunc(bclamp(Math.trunc(Number(d.tip ?? b.tip)) || 0, 0, TIP_COUNT - 1));
  b.size_min = f('size_min', 0.1, 400.0);
  b.size_max = f('size_max', 0.1, 400.0);
  b.opacity_min = f('opacity_min', 0.0, 1.0);
  b.opacity_max = f('opacity_max', 0.0, 1.0);
  b.hardness = f('hardness', 0.0, 1.0);
  b.spacing = f('spacing', 1.0, 100.0);
  b.var_size = f('var_size', 0.0, 1.0);
  b.var_opacity = f('var_opacity', 0.0, 1.0);
  b.var_position = f('var_position', 0.0, 1.0);
  b.var_angle = f('var_angle', 0.0, 1.0);
  b.smoothing = f('smoothing', 0.0, 1.0);
  b.beautify = f('beautify', 0.0, 1.0);
  b.grain = f('grain', 0.0, 1.0);
  if (b.size_min > b.size_max) [b.size_min, b.size_max] = [b.size_max, b.size_min];
  if (b.opacity_min > b.opacity_max) [b.opacity_min, b.opacity_max] = [b.opacity_max, b.opacity_min];
  const dyn = new Set([DYN_CONSTANT, DYN_AUTO, DYN_PRESSURE, DYN_SPEED]);
  b.size_dyn = dyn.has(d.size_dyn) ? d.size_dyn : DYN_AUTO;
  b.opacity_dyn = dyn.has(d.opacity_dyn) ? d.opacity_dyn : DYN_AUTO;
  return b;
}

// ---- seeded RNG (mulberry32 + polar Box-Muller) --------------------------------

function brushRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  const random = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  const normal = (mu, sigma) => {
    if (spare !== null) { const v = spare; spare = null; return mu + sigma * v; }
    let u, v, s;
    do { u = random() * 2 - 1; v = random() * 2 - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
    const m = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * m;
    return mu + sigma * u * m;
  };
  return { random, normal };
}

// ---- sparse tiled float planes --------------------------------------------------

const BTILE = 64;

class BrushPlane {
  constructor(w, h, ch) { this.w = w; this.h = h; this.ch = ch; this.tw = Math.ceil(w / BTILE); this.tiles = new Map(); }
  tile(tx, ty, create) {
    const k = ty * this.tw + tx;
    let t = this.tiles.get(k);
    if (!t && create) { t = new Float32Array(BTILE * BTILE * this.ch); this.tiles.set(k, t); }
    return t;
  }
  // fn(tile, ox, oy, lx0, ly0, lx1, ly1) for every tile overlapping [x0,x1)x[y0,y1).
  each(x0, y0, x1, y1, create, fn) {
    for (let ty = Math.floor(y0 / BTILE); ty * BTILE < y1; ty++) {
      for (let tx = Math.floor(x0 / BTILE); tx * BTILE < x1; tx++) {
        const t = this.tile(tx, ty, create);
        if (!t) continue;
        const ox = tx * BTILE, oy = ty * BTILE;
        fn(t, ox, oy, Math.max(x0 - ox, 0), Math.max(y0 - oy, 0), Math.min(x1 - ox, BTILE), Math.min(y1 - oy, BTILE));
      }
    }
  }
  clear(x0, y0, x1, y1) {
    const ch = this.ch;
    this.each(x0, y0, x1, y1, false, (t, ox, oy, lx0, ly0, lx1, ly1) => {
      for (let ly = ly0; ly < ly1; ly++) t.fill(0, (ly * BTILE + lx0) * ch, (ly * BTILE + lx1) * ch);
    });
  }
}

// ---- dab shapes ------------------------------------------------------------------

// One dab's alpha patch with exact sub-pixel placement, clipped to w x h.
function stampAlpha(tip, cx, cy, radius, hardness, angle, w, h) {
  const R = Math.max(radius, 0.05);
  let pad;
  if (tip === TIP_SOFT_ROUND || SOFT_CORE_TIPS.has(tip)) pad = R * 2.0 + 1.5;
  else if (tip === TIP_SQUARE) pad = R * 1.5 + 1.5;
  else pad = R * 1.15 + 1.5;
  const x0 = Math.max(Math.floor(cx - pad), 0), x1 = Math.min(Math.ceil(cx + pad) + 1, w);
  const y0 = Math.max(Math.floor(cy - pad), 0), y1 = Math.min(Math.ceil(cy + pad) + 1, h);
  if (x0 >= x1 || y0 >= y1) return null;
  const pw = x1 - x0, ph = y1 - y0;
  const a = new Float32Array(pw * ph);
  const feather = Math.max(Math.pow(1.0 - hardness, 1.5) * R * 0.85, 0.9);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  let sigma2 = 0, cut = 0;
  if (tip === TIP_SOFT_ROUND) { const s = R * (0.62 - 0.30 * hardness); sigma2 = Math.max(s * s, 1e-4); cut = 0.012; }
  else if (tip !== TIP_SQUARE && tip !== TIP_HARD_ROUND) { const s = R * 0.52; sigma2 = Math.max(s * s, 1e-4); cut = 0.010; }
  for (let j = 0; j < ph; j++) {
    const ys = y0 + j + 0.5 - cy;
    for (let i = 0; i < pw; i++) {
      const xs = x0 + i + 0.5 - cx;
      let v;
      if (tip === TIP_HARD_ROUND) {
        v = smoothstep(bclamp((R - Math.sqrt(xs * xs + ys * ys)) / feather, 0, 1));
      } else if (tip === TIP_SQUARE) {
        const xr = xs * ca + ys * sa, yr = -xs * sa + ys * ca;
        v = smoothstep(bclamp((R - Math.max(Math.abs(xr), Math.abs(yr))) / feather, 0, 1));
      } else {
        v = Math.exp((-0.5 * (xs * xs + ys * ys)) / sigma2);
        if (v < cut) v = 0;
      }
      a[j * pw + i] = v;
    }
  }
  if (R < 0.8) { const k = Math.pow(R / 0.8, 1.6); for (let i = 0; i < a.length; i++) a[i] *= k; }
  return { x0, y0, w: pw, h: ph, a };
}

// Bilinear sample of a stencil at float coords; outside -> 0.
function sampleStencil(S, u, v) {
  if (!(u >= 0 && u <= S.w - 1.001 && v >= 0 && v <= S.h - 1.001)) return 0;
  const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, d = S.data, r = y0 * S.w + x0;
  return d[r] * (1 - fx) * (1 - fy) + d[r + 1] * fx * (1 - fy) + d[r + S.w] * (1 - fx) * fy + d[r + S.w + 1] * fx * fy;
}

// Stamp a stencil rotated by angle, its longer side scaled to the dab diameter.
function stampStencil(S, cx, cy, radius, angle, w, h) {
  const R = Math.max(radius, 0.05);
  const scale = (2.0 * R) / Math.max(S.w, S.h);
  const ext = Math.hypot(S.w, S.h) * scale * 0.5 + 2.0;
  const x0 = Math.max(Math.floor(cx - ext), 0), x1 = Math.min(Math.ceil(cx + ext) + 1, w);
  const y0 = Math.max(Math.floor(cy - ext), 0), y1 = Math.min(Math.ceil(cy + ext) + 1, h);
  if (x0 >= x1 || y0 >= y1) return null;
  const pw = x1 - x0, ph = y1 - y0;
  const a = new Float32Array(pw * ph);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const fade = R < 1.2 ? Math.pow(R / 1.2, 1.4) : 1;
  for (let j = 0; j < ph; j++) {
    const dy = y0 + j + 0.5 - cy;
    for (let i = 0; i < pw; i++) {
      const dx = x0 + i + 0.5 - cx;
      const xr = dx * ca + dy * sa, yr = -dx * sa + dy * ca;
      a[j * pw + i] = sampleStencil(S, xr / scale + S.w * 0.5, yr / scale + S.h * 0.5) * fade;
    }
  }
  return { x0, y0, w: pw, h: ph, a };
}

// 1-D Gaussian smooth with edge-extended padding (length preserved).
function convolveEdge(arr, kernel, h) {
  const n = arr.length;
  if (h <= 0 || n === 0) return arr;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k <= 2 * h; k++) {
      let j = i + k - h;
      j = j < 0 ? 0 : j >= n ? n - 1 : j;
      s += arr[j] * kernel[k];
    }
    out[i] = s;
  }
  return out;
}

function gaussKernel(h, sig) {
  const k = new Float64Array(2 * h + 1);
  let sum = 0;
  for (let i = -h; i <= h; i++) { k[i + h] = Math.exp(-0.5 * (i / sig) ** 2); sum += k[i + h]; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  return k;
}

// ---- stroke state ------------------------------------------------------------------

// Verts are arrays [x, y, t, tsize, top, dx, dy].
class BrushStroke {
  constructor(brush, erase, color, sizeMult, flowMult, isPen, seed, pxScale, raw) {
    this.brush = brush;
    this.erase = erase;
    this.color = [color[0] / 255, color[1] / 255, color[2] / 255];
    this.sizeMult = Math.max(sizeMult, 0.01);
    this.flowMult = bclamp(flowMult, 0, 1);
    this.isPen = isPen;
    this.seed = seed;
    this.rng = brushRng(seed);
    this.scale = Math.max(pxScale, 0.25);
    this.vFull = SPEED_FULL * this.scale;
    this.raw = !!raw;

    this.stencil = BRUSH_STENCILS[brush.tip] || null;
    this.downVert = null;
    this.buildup = !!this.stencil;

    this.sx = 0; this.sy = 0;
    this.rawPrev = null; this.rawLast = null; this.prev = null;
    this.have = 0; this.vEma = 0; this.pEma = null;

    this.p1 = null; this.p2 = null; this.midPrev = null;

    this.step = BEAUTIFY_STEP * this.scale;
    this.res = [];
    this.resResid = 0;

    const sig = brush.beautify * (BEAUTIFY_SIGMA / BEAUTIFY_STEP);
    this.h = sig < 0.45 ? 0 : Math.min(Math.ceil(3 * sig), 40);
    this.kernel = this.h ? gaussKernel(this.h, sig) : null;
    this.w = Math.max(2, Math.floor(this.h / 3));
    this.corners = [];
    this.cornerSet = new Set();
    this.cornerChecked = 1;
    this.committed = 0;

    const maxdiam = brush.size_max * this.sizeMult;
    const dwin = Math.min(Math.max(maxdiam * 0.8, 16 * this.scale), 80 * this.scale);
    const dsig = dwin / this.step / 3;
    this.dh = dsig < 0.5 ? 0 : Math.min(Math.ceil(3 * dsig), 48);
    this.dkernel = this.dh ? gaussKernel(this.dh, dsig) : null;
    this.smTs = null; this.smOp = null;

    this.wlast = null;
    this.residual = 0;
    this.lastDir = [1, 0];
    this.dirX = 1; this.dirY = 0; this.dirSet = false;
    this.dabDir = [1, 0];
    this.bbox = null;
  }

  driver(mode, p, s) {
    if (mode === DYN_CONSTANT) return 1;
    if (mode === DYN_PRESSURE) return p;
    if (mode === DYN_SPEED) return s;
    return this.isPen ? p : s;
  }

  // Feed one raw input sample; returns the stabilized vertex.
  sample(x, y, pressure, t) {
    const b = this.brush;
    if (this.have === 0) {
      this.sx = x; this.sy = y;
      this.pEma = bclamp(pressure, 0, 1);
      this.vEma = this.vFull * 0.4;
    } else {
      const [rx, ry, rt] = this.rawPrev;
      const dt = Math.max(t - rt, 1);
      const v = Math.hypot(x - rx, y - ry) / dt;
      this.vEma += (v - this.vEma) * (1 - Math.exp(-dt / DRIVER_TAU));
      this.pEma += (bclamp(pressure, 0, 1) - this.pEma) * (1 - Math.exp(-dt / PRESSURE_TAU));
      const tau = b.smoothing * SMOOTH_TAU_MAX;
      const k = tau <= 0 ? 1 : 1 - Math.exp(-dt / tau);
      this.sx += (x - this.sx) * k;
      this.sy += (y - this.sy) * k;
      const mvx = x - rx, mvy = y - ry, ml = Math.hypot(mvx, mvy);
      if (ml > DIR_MIN_MOVE) {
        const ndx = mvx / ml, ndy = mvy / ml;
        if (this.dirSet) {
          this.dirX += (ndx - this.dirX) * DIR_RESPONSE;
          this.dirY += (ndy - this.dirY) * DIR_RESPONSE;
          const dl = Math.hypot(this.dirX, this.dirY);
          if (dl > 1e-6) { this.dirX /= dl; this.dirY /= dl; }
        } else {
          this.dirX = ndx; this.dirY = ndy; this.dirSet = true;
        }
      }
    }
    this.rawPrev = [x, y, t];
    this.rawLast = [x, y, t];
    const sNorm = Math.pow(bclamp(this.vEma / this.vFull, 0, 1), SPEED_GAMMA);
    const sOp = Math.pow(bclamp(this.vEma / (this.vFull * OPACITY_SPEED_MULT), 0, 1), OPACITY_GAMMA);
    const pNorm = Math.pow(bclamp(this.pEma, 0, 1), PRESSURE_GAMMA);
    const vert = [this.sx, this.sy, t, this.driver(b.size_dyn, pNorm, sNorm), this.driver(b.opacity_dyn, pNorm, sOp), this.dirX, this.dirY];
    this.prev = vert;
    this.have += 1;
    return vert;
  }

  dabSize(tsize) { const b = this.brush; return (b.size_min + (b.size_max - b.size_min) * tsize) * this.sizeMult; }
  dabAlpha(top) { const b = this.brush; return (b.opacity_min + (b.opacity_max - b.opacity_min) * top) * this.flowMult; }
}

// ---- engine ----------------------------------------------------------------------

const growBox = (box, x0, y0, x1, y1) => (box ? [Math.min(box[0], x0), Math.min(box[1], y0), Math.max(box[2], x1), Math.max(box[3], y1)] : [x0, y0, x1, y1]);

// Owns the layer (straight RGB + alpha) and the active stroke.
class BrushEngine {
  constructor(w, h) {
    this.w = Math.round(w);
    this.h = Math.round(h);
    this.base = new BrushPlane(this.w, this.h, 4);
    this.strokeA = new BrushPlane(this.w, this.h, 1);
    this.tipA = new BrushPlane(this.w, this.h, 1);
    this.stroke = null;
    this.batchBox = null;
    this.tipBox = null;
    this.tipMode = false;
    this.inkBox = null; // everything ever inked into the base
  }

  takeBatchBox() { const b = this.batchBox; this.batchBox = null; return b; }

  // rec: { brush, color, erase, sizeMult, flowMult, isPen, seed, pxScale, raw }, pt: [x, y, pressure, t]
  beginStroke(rec, pt) {
    if (this.stroke) this.endStroke();
    const st = this.stroke = new BrushStroke(brushFromDict(rec.brush || {}), !!rec.erase, rec.color || [245, 44, 32],
      rec.sizeMult ?? 1, rec.flowMult ?? 1, !!rec.isPen, rec.seed >>> 0, rec.pxScale ?? 1, rec.raw);
    if (pt) {
      const v = st.sample(pt[0], pt[1], pt[2], pt[3]);
      st.p1 = v;
      st.downVert = v;
      if (!st.stencil) this.dab(v[0], v[1], v[3], v[4]);
    }
  }

  addPoints(pts) {
    const st = this.stroke;
    if (!st) return;
    for (const p of pts) {
      const v = st.sample(p[0], p[1], p[2], p[3]);
      if (st.raw) { if (st.p1) this.feed(st.p1, v); st.p1 = v; } else this.emit(v);
    }
    this.advance(false);
  }

  endStroke() {
    const st = this.stroke;
    if (!st) return null;
    if (!st.raw && st.midPrev && st.prev) {
      this.feed(st.midPrev, st.prev);
      const [lx, ly, lt] = st.rawLast;
      if (Math.hypot(lx - st.prev[0], ly - st.prev[1]) > 0.01) {
        this.feed(st.prev, [lx, ly, lt, st.prev[3], st.prev[4], st.prev[5], st.prev[6]]);
      }
    }
    const tipOld = this.tipBox ? this.tipBox.slice() : null;
    this.advance(true);
    if (!st.bbox && st.stencil && st.downVert) {
      const dv = st.downVert;
      this.dab(dv[0], dv[1], dv[3], dv[4]);
    }
    const box = st.bbox;
    if (box) {
      this.compositeIntoBase(box[0], box[1], box[2], box[3]);
      this.strokeA.clear(box[0], box[1], box[2], box[3]);
      this.inkBox = growBox(this.inkBox, ...box);
    }
    this.stroke = null;
    const out = box && tipOld ? growBox(box, ...tipOld) : box || tipOld;
    if (out) this.batchBox = growBox(this.batchBox, ...out);
    return out;
  }

  // Throw the live stroke away (shape previews redraw from scratch on every move).
  cancelStroke() {
    const st = this.stroke;
    if (!st) return null;
    let box = st.bbox;
    if (this.tipBox) box = box ? growBox(box, ...this.tipBox) : this.tipBox.slice();
    if (box) { this.strokeA.clear(...box); this.tipA.clear(...box); this.batchBox = growBox(this.batchBox, ...box); }
    this.tipBox = null;
    this.stroke = null;
    return box;
  }

  // Quadratic curve through sample midpoints.
  emit(vert) {
    const st = this.stroke;
    let p1 = st.p1;
    if (!p1) { st.p1 = vert; return; }
    let m2;
    if (!st.p2) {
      p1 = [p1[0], p1[1], p1[2], p1[3], p1[4], vert[5], vert[6]];
      m2 = p1.map((c, i) => (c + vert[i]) * 0.5);
      this.feed(p1, m2);
    } else {
      m2 = p1.map((c, i) => (c + vert[i]) * 0.5);
      const m1 = st.midPrev;
      const approx = Math.hypot(p1[0] - m1[0], p1[1] - m1[1]) + Math.hypot(m2[0] - p1[0], m2[1] - p1[1]);
      const n = Math.max(2, Math.min(28, Math.floor(approx / CURVE_STEP) + 1));
      let last = m1;
      for (let i = 1; i <= n; i++) {
        const t = i / n, omt = 1 - t;
        const q = new Array(7);
        for (let j = 0; j < 7; j++) q[j] = omt * omt * m1[j] + 2 * omt * t * p1[j] + t * t * m2[j];
        this.feed(last, q);
        last = q;
      }
    }
    st.midPrev = m2;
    st.p2 = p1;
    st.p1 = vert;
  }

  // Uniform arc-length resample of segment a->b into the refit buffer.
  feed(a, b) {
    const st = this.stroke;
    const ax = a[0], ay = a[1];
    const seg = Math.hypot(b[0] - ax, b[1] - ay);
    if (seg < 1e-9) return;
    let pos = st.resResid;
    while (pos <= seg) {
      const t = pos / seg;
      st.res.push([ax + (b[0] - ax) * t, ay + (b[1] - ay) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t,
        a[4] + (b[4] - a[4]) * t, a[5] + (b[5] - a[5]) * t, a[6] + (b[6] - a[6]) * t]);
      pos += st.step;
    }
    st.resResid = pos - seg;
  }

  detectCorners(limit) {
    const st = this.stroke, res = st.res, w = st.w;
    while (st.cornerChecked < limit) {
      const c = st.cornerChecked++;
      if (c < w || c + w >= res.length) continue;
      const ax = res[c][0] - res[c - w][0], ay = res[c][1] - res[c - w][1];
      const bx = res[c + w][0] - res[c][0], by = res[c + w][1] - res[c][1];
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la < 1e-6 || lb < 1e-6) continue;
      const ang = Math.acos(bclamp((ax * bx + ay * by) / (la * lb), -1, 1));
      if (ang > BEAUTIFY_TURN && (!st.corners.length || c - st.corners[st.corners.length - 1] > 2 * w)) {
        st.corners.push(c);
        st.cornerSet.add(c);
      }
    }
  }

  // Refit res[i]: position beautified within its corner-free run; width/opacity low-passed.
  smVert(i, n, endPin) {
    const st = this.stroke, res = st.res, v = res[i];
    let px = v[0], py = v[1], ts = v[3], top = v[4];
    const h = st.h;
    if (h && !st.cornerSet.has(i)) {
      let runL = 0, runR = n - 1;
      for (const c of st.corners) {
        if (c <= i) runL = c;
        else { runR = c; break; }
      }
      const k = st.kernel;
      let xs = 0, ys = 0;
      for (let o = -h; o <= h; o++) {
        let j = i + o;
        j = j < runL ? runL : j > runR ? runR : j;
        xs += res[j][0] * k[o + h];
        ys += res[j][1] * k[o + h];
      }
      let f = 1;
      if (runL === 0 && i < h) f = Math.min(f, i / h);
      if (endPin && runR === n - 1 && n - 1 - i < h) f = Math.min(f, (n - 1 - i) / h);
      px = v[0] * (1 - f) + xs * f;
      py = v[1] * (1 - f) + ys * f;
    }
    if (st.dh && st.smTs && i < st.smTs.length) { ts = st.smTs[i]; top = st.smOp[i]; }
    return [px, py, v[2], ts, top, v[5], v[6]];
  }

  // Commit refit verts that can no longer change; redraw the provisional wet tip.
  advance(final) {
    const st = this.stroke;
    if (this.tipBox) {
      this.tipA.clear(...this.tipBox);
      this.batchBox = growBox(this.batchBox, ...this.tipBox);
      this.tipBox = null;
    }
    const n = st.res.length;
    if (n === 0) return;
    if (st.h) this.detectCorners(final ? n : n - st.w);
    if (st.dh) {
      const ts = new Float64Array(n), op = new Float64Array(n);
      for (let i = 0; i < n; i++) { ts[i] = st.res[i][3]; op[i] = st.res[i][4]; }
      st.smTs = convolveEdge(ts, st.dkernel, st.dh);
      st.smOp = convolveEdge(op, st.dkernel, st.dh);
    }
    const lookahead = Math.max(st.h + st.w, st.dh);
    const commitTo = final || lookahead === 0 ? n : Math.max(st.committed, n - lookahead);
    for (let i = st.committed; i < commitTo; i++) {
      const v = this.smVert(i, n, final);
      if (!st.wlast) { this.setDabDir(v); this.dab(v[0], v[1], v[3], v[4]); } else this.walk(st.wlast, v);
      st.wlast = v;
    }
    st.committed = commitTo;
    if (final || commitTo >= n) return;
    const save = [st.wlast, st.residual, st.lastDir, st.dabDir, st.rng];
    this.tipMode = true;
    st.rng = brushRng(st.seed ^ 0x5bd1e995); // same tip every redraw, committed RNG untouched
    for (let i = commitTo; i < n; i++) {
      const v = this.smVert(i, n, false);
      if (!st.wlast) { this.setDabDir(v); this.dab(v[0], v[1], v[3], v[4]); } else this.walk(st.wlast, v);
      st.wlast = v;
    }
    this.tipMode = false;
    [st.wlast, st.residual, st.lastDir, st.dabDir, st.rng] = save;
  }

  setDabDir(v) {
    const dl = Math.hypot(v[5], v[6]);
    if (dl > 1e-6) this.stroke.dabDir = [v[5] / dl, v[6] / dl];
  }

  spacingPx(size) {
    const st = this.stroke, b = st.brush;
    let gap = size * (b.spacing / 100) * SPACING_K;
    if (st.stencil) gap = Math.min(gap, size * STENCIL_GAP);
    else if (SMOOTH_TIPS.has(b.tip)) gap = Math.min(gap, size * SMOOTH_MAX_GAP);
    return Math.max(gap, MIN_DAB_GAP);
  }

  walk(a, b) {
    const st = this.stroke;
    const [ax, ay, , ats, ato, adx, ady] = a;
    const [bx, by, , bts, bto, bdx, bdy] = b;
    const seg = Math.hypot(bx - ax, by - ay);
    if (seg < 1e-6) return;
    const dx = (bx - ax) / seg, dy = (by - ay) / seg;
    st.lastDir = [dx, dy];
    let pos = st.residual;
    while (pos <= seg) {
      const t = pos / seg;
      const ts = ats + (bts - ats) * t, to = ato + (bto - ato) * t;
      const ddx = adx + (bdx - adx) * t, ddy = ady + (bdy - ady) * t, dl = Math.hypot(ddx, ddy);
      if (dl > 1e-6) st.dabDir = [ddx / dl, ddy / dl];
      this.dab(ax + dx * pos, ay + dy * pos, ts, to);
      pos += this.spacingPx(st.dabSize(ts));
    }
    st.residual = pos - seg;
  }

  dab(x, y, tsize, top) {
    const st = this.stroke, b = st.brush, rng = st.rng;
    let size = st.dabSize(tsize);
    let alpha = st.dabAlpha(top);
    if (b.var_size > 0) size *= Math.max(1 + b.var_size * (rng.random() * 2 - 1) * 0.75, 0.08);
    if (b.var_opacity > 0) alpha *= 1 - b.var_opacity * rng.random();
    if (b.var_position > 0) {
      const sig = b.var_position * size * 0.85;
      const nx = -st.lastDir[1], ny = st.lastDir[0];
      const g1 = rng.normal(0, sig), g2 = rng.normal(0, sig);
      x += nx * g1 + st.lastDir[0] * g2;
      y += ny * g1 + st.lastDir[1] * g2;
    }
    let angle = 0;
    if (b.var_angle > 0) angle = b.var_angle * (rng.random() * 2 - 1) * Math.PI;
    if (alpha <= 0.001 || size <= 0) return;
    let deposit = alpha, out;
    if (st.stencil) {
      const dirAng = Math.atan2(st.dabDir[1], st.dabDir[0]);
      angle = STENCIL_DIR_SIGN * dirAng + STENCIL_ANGLE_JIT * (rng.random() * 2 - 1);
      if (b.var_angle > 0) angle += b.var_angle * (rng.random() * 2 - 1) * Math.PI;
      const nrm = dirAng + Math.PI * 0.5;
      const nr = NORMAL_SPREAD * size * (rng.random() - 0.5);
      const tr = TANGENT_SPREAD * size * (rng.random() - 0.5);
      x += Math.cos(nrm) * nr + Math.cos(dirAng) * tr;
      y += Math.sin(nrm) * nr + Math.sin(dirAng) * tr;
      out = stampStencil(st.stencil, x, y, size * 0.5 * STENCIL_SCALE, angle, this.w, this.h);
      deposit = alpha * STENCIL_FLOW;
    } else {
      out = stampAlpha(b.tip, x, y, size * 0.5, b.hardness, angle, this.w, this.h);
    }
    if (!out) return;
    const buf = this.tipMode ? this.tipA : this.strokeA;
    const { x0, y0, w: pw, h: ph, a } = out;
    const buildup = st.buildup;
    buf.each(x0, y0, x0 + pw, y0 + ph, true, (t, ox, oy, lx0, ly0, lx1, ly1) => {
      for (let ly = ly0; ly < ly1; ly++) {
        const arow = (oy + ly - y0) * pw - x0 + ox;
        const trow = ly * BTILE;
        for (let lx = lx0; lx < lx1; lx++) {
          const s = a[arow + lx] * deposit;
          const i = trow + lx;
          if (buildup) t[i] += s * (1 - t[i]);
          else if (s > t[i]) t[i] = s;
        }
      }
    });
    if (this.tipMode) this.tipBox = growBox(this.tipBox, x0, y0, x0 + pw, y0 + ph);
    else st.bbox = growBox(st.bbox, x0, y0, x0 + pw, y0 + ph);
    this.batchBox = growBox(this.batchBox, x0, y0, x0 + pw, y0 + ph);
  }

  // Base + live stroke for a rect; fn(baseTile, q, px, py, r, g, b, a) per pixel
  // (straight RGB). Tiles with no ink are skipped; `write` creates base tiles
  // where the stroke has ink.
  compositeRect(x0, y0, x1, y1, write, fn) {
    const st = this.stroke;
    const col = st ? st.color : null;
    for (let ty = Math.floor(y0 / BTILE); ty * BTILE < y1; ty++) {
      for (let tx = Math.floor(x0 / BTILE); tx * BTILE < x1; tx++) {
        const sa1 = st ? this.strokeA.tile(tx, ty, false) : null;
        const sa2 = st ? this.tipA.tile(tx, ty, false) : null;
        const bt = this.base.tile(tx, ty, write && !!(sa1 || sa2) && !(st && st.erase));
        if (!bt && !sa1 && !sa2) continue;
        if (write && !bt) continue; // erasing where there's nothing
        const ox = tx * BTILE, oy = ty * BTILE;
        this.compositeTile(bt, sa1, sa2, col, st && st.erase, ox, oy,
          Math.max(x0 - ox, 0), Math.max(y0 - oy, 0), Math.min(x1 - ox, BTILE), Math.min(y1 - oy, BTILE), fn);
      }
    }
  }

  compositeTile(bt, sa1, sa2, col, erase, ox, oy, lx0, ly0, lx1, ly1, fn) {
    for (let ly = ly0; ly < ly1; ly++) {
      for (let lx = lx0; lx < lx1; lx++) {
        const i = ly * BTILE + lx, q = i * 4;
        let r = 0, g = 0, b = 0, ba = 0;
        if (bt) { r = bt[q]; g = bt[q + 1]; b = bt[q + 2]; ba = bt[q + 3]; }
        let sa = 0;
        if (sa1 && sa1[i] > sa) sa = sa1[i];
        if (sa2 && sa2[i] > sa) sa = sa2[i];
        if (sa > 0) {
          if (erase) {
            ba = ba * (1 - sa);
          } else {
            const oa = sa + ba * (1 - sa);
            const keep = ba * (1 - sa);
            if (oa > 1e-5) {
              r = (col[0] * sa + r * keep) / oa;
              g = (col[1] * sa + g * keep) / oa;
              b = (col[2] * sa + b * keep) / oa;
            } else { r = g = b = 0; }
            ba = oa;
          }
        }
        fn(bt, q, ox + lx, oy + ly, r, g, b, ba);
      }
    }
  }

  compositeIntoBase(x0, y0, x1, y1) {
    this.compositeRect(x0, y0, x1, y1, true, (bt, q, px, py, r, g, b, a) => { bt[q] = r; bt[q + 1] = g; bt[q + 2] = b; bt[q + 3] = a; });
  }

  // Straight-alpha RGBA8 for a rect (what putImageData wants).
  renderRectRGBA8(x0, y0, x1, y1) {
    const w = x1 - x0, out = new Uint8ClampedArray(w * (y1 - y0) * 4);
    this.compositeRect(x0, y0, x1, y1, false, (bt, q, px, py, r, g, b, a) => {
      const o = ((py - y0) * w + (px - x0)) * 4;
      out[o] = r * 255 + 0.5; out[o + 1] = g * 255 + 0.5; out[o + 2] = b * 255 + 0.5; out[o + 3] = a * 255 + 0.5;
    });
    return out;
  }
}
