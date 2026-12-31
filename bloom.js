/* ==========================================================================
   bloom.js — a living ASCII lily bouquet for the hero.
   Drawn in the spirit of the original generative "lily" renderer: 3D petals,
   smoke-pink light, golden stamens, copper bud and pale-green greenery are
   splatted onto a glyph grid, and the whole bouquet breathes: stems bend,
   leaves flutter, petals open and shimmer, the bud nods and the stamens
   quiver. Classic script (no modules) so the page also works from file://.
   ========================================================================== */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const HALF = 1920 / 1080 / 2;
  const RAD = Math.PI / 180;

  /* ---------------------------------------------------------------- palette */
  const PETAL_PINK = [242, 98, 162];
  const PETAL_DEEP = [208, 46, 124];
  const PETAL_RIM = [255, 228, 242];
  const PETAL_MIDRIB = [255, 196, 218];
  const PETAL_THROAT = [255, 232, 224];
  const PETAL_LIGHT = 0.53, RIM_LIGHT = 1.0, MIDRIB_LIGHT = 0.5, THROAT_LIGHT = 0.30, VEIN_LIGHT = 0.45;
  const VEINS = 7;

  const BUD_PINK = [238, 120, 164], BUD_DEEP = [214, 74, 136], BUD_LIGHT = 0.65, SEAM_LIGHT = 1.4;
  const STEM_COLOR = [186, 228, 160], STEM_LIGHT = 0.55;
  const LEAF_COLOR = [160, 214, 146], LEAF_RIM = [236, 255, 224], LEAF_LIGHT = 0.60;
  const FIBER_COLORS = [[214, 240, 180], [255, 238, 204], [255, 214, 168], [255, 192, 212]];
  const FILAMENT_COLOR = [255, 232, 224], PISTIL_COLOR = [252, 238, 220], STIGMA_COLOR = [246, 214, 206];
  const ANTHER_COLORS = [[[104, 20, 50], [178, 52, 88]], [[150, 78, 34], [232, 150, 72]]];
  const LIGHT_DIR = normalize([-0.30, 0.60, 0.74]);

  /* -------------------------------------------------------------- structure */
  const PETAL_WIDTH = 0.31, SEPAL_WIDTH = 0.23;
  const PETAL_PROFILE = [
    [24.0, 42.87, 61.74, 80.69, 101.64, 126.47],
    [27.85, 48.65, 67.52, 88.39, 111.26, 136.1],
  ];
  const PETAL_SPREAD = 0.983, STAMEN_SCALE = 0.9756;
  const PETAL_CUP = 0.17, PETAL_RUFFLE = 0.05;
  const FILAMENT_REACH = 0.70, FILAMENT_SPREAD = 0.24, PISTIL_REACH = 0.84;
  const ANTHER_LENGTH = 0.13, ANTHER_RADIUS = 0.016;

  const LILIES = [
    { u: 0.53, v: 0.59, z: 0.00, axis: [0.03, 0.62, 0.78], size: 0.52, spin: 8.0, nod: -0.373, anther: 0, lean: 0.55, stamenAxis: [0.03, 0.74, 0.67] },
    { u: 0.29, v: 1.13, z: 0.06, axis: [-0.50, 0.42, 0.75], size: 0.49, spin: 22.0, nod: -1.732, anther: 1, lean: 2.25, stamenAxis: [-0.40, 0.55, 0.73] },
  ];

  const BUD_BASE = [0.69, 1.31, 0.03], BUD_AXIS = [0.36, 0.90, 0.25];
  const BUD_LENGTH = 0.56, BUD_RADIUS = 0.098, BUD_TWIST = 50.0, BUD_NOD = -1.903, BUD_LEAN = 1.15;

  const STEMS = [
    { pts: [[0.54, 0.66], [0.56, 0.98], [0.60, 1.38], [0.61, 1.84]], r: 0.010 },
    { pts: [[0.33, 1.17], [0.44, 1.36], [0.56, 1.58], [0.59, 1.84]], r: 0.009 },
    { pts: [[0.69, 1.31], [0.68, 1.47], [0.65, 1.64], [0.62, 1.84]], r: 0.008 },
  ];
  const STEM_DEPTH = -0.04;

  const LEAVES = [
    { pts: [[0.55, 0.84], [0.68, 0.76], [0.82, 0.71], [0.95, 0.62]], w: 0.034, twist: 60.0, depth: -0.02 },
    { pts: [[0.58, 1.34], [0.72, 1.24], [0.85, 1.16], [0.97, 1.03]], w: 0.030, twist: -50.0, depth: 0.02 },
    { pts: [[0.56, 1.50], [0.43, 1.43], [0.30, 1.37], [0.17, 1.24]], w: 0.030, twist: 40.0, depth: 0.03 },
    { pts: [[0.60, 1.64], [0.68, 1.50], [0.78, 1.42], [0.90, 1.36]], w: 0.024, twist: -30.0, depth: 0.04 },
  ];
  const LEAF_FOLD = 0.25;

  const FIBER_ROOT = [0.60, 1.84];
  const FIBER_TARGETS = [
    [0.53, 0.64], [0.33, 1.17], [0.69, 1.31], [0.93, 0.63], [0.96, 1.04],
    [0.12, 1.30], [0.10, 0.92], [0.88, 0.90], [0.42, 0.82], [0.82, 1.38],
  ];
  const FIBER_COUNT = 10;

  const SWAY = 4.949, ROLL = 0.6046;
  const CAUSTIC_ANGLE = 1.7136;
  const RAMP = '.,:;+*#';

  /* Sampling density: a rich pass for the still frame (reduced motion) and a
     lighter pass that still reads the same at 24–30 animated frames a second. */
  const QUALITY_STILL = {
    petalS: 148, petalV: 41, leafN: 74, leafM: 17, budS: 66, budA: 56,
    stemN: 150, filN: 56, antherA: 19, antherR: 12, stigmaN: 400, fiberN: 82,
  };
  const QUALITY_MOTION = {
    petalS: 86, petalV: 23, leafN: 44, leafM: 11, budS: 38, budA: 30,
    stemN: 64, filN: 30, antherA: 11, antherR: 8, stigmaN: 150, fiberN: 44,
  };

  /* ------------------------------------------------------------ tiny math */
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function normalize(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1e-9;
    return [a[0] / l, a[1] / l, a[2] / l];
  }
  function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }
  function mixNum(a, b, t) { return a + (b - a) * t; }
  function mixRGB(a, b, t) { return [mixNum(a[0], b[0], t), mixNum(a[1], b[1], t), mixNum(a[2], b[2], t)]; }
  function smoothstep(lo, hi, x) {
    let t = (x - lo) / (hi - lo);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  }

  /* 3x3 matrices are row-major and act on column vectors. */
  function matMul(A, B) {
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        C[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
      }
    }
    return C;
  }
  function matVec(A, v) {
    return [
      A[0][0] * v[0] + A[0][1] * v[1] + A[0][2] * v[2],
      A[1][0] * v[0] + A[1][1] * v[1] + A[1][2] * v[2],
      A[2][0] * v[0] + A[2][1] * v[1] + A[2][2] * v[2],
    ];
  }
  function rotation(axis, angle) {
    const a = normalize(axis);
    const x = a[0], y = a[1], z = a[2];
    const c = Math.cos(angle), s = Math.sin(angle), k = 1 - c;
    return [
      [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
      [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
      [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
    ];
  }
  /* Local → world basis of a flower: columns are [side', axis, front']. */
  function flowerBasis(axis, spin) {
    const ax = normalize(axis);
    const side = normalize(cross(ax, [0, 0, 1]));
    const front = cross(side, ax);
    const c = Math.cos(spin), s = Math.sin(spin);
    const a0 = add(scale(side, c), scale(front, s));
    const a2 = sub(scale(front, c), scale(side, s));
    return [
      [a0[0], ax[0], a2[0]],
      [a0[1], ax[1], a2[1]],
      [a0[2], ax[2], a2[2]],
    ];
  }
  function world(x, y, z) { return [x - 0.5, HALF - y, z || 0]; }
  function bezierWorld(points, depth, n) {
    const p = points.map(function (q) { return world(q[0], q[1], depth || 0); });
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), u = 1 - t;
      const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      out.push([
        a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0],
        a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1],
        a * p[0][2] + b * p[1][2] + c * p[2][2] + d * p[3][2],
      ]);
    }
    return out;
  }
  function bezier3(p0, p1, p2, p3, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), u = 1 - t;
      const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      out.push([
        a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
        a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
        a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2],
      ]);
    }
    return out;
  }

  /* Deterministic RNG so every frame of the animation has the same anatomy. */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Petal curves: theta, sin, cos, radius and height for the 240 samples. */
  function buildCurve(kind) {
    const profile = PETAL_PROFILE[kind];
    const steps = 240;
    const r = new Float32Array(steps + 1), h = new Float32Array(steps + 1);
    const sinT = new Float32Array(steps + 1), cosT = new Float32Array(steps + 1);
    let rr = 0.05, hh = 0;
    const dt = 1 / steps;
    for (let i = 0; i <= steps; i++) {
      const f = (i / steps) * (profile.length - 1);
      const k = Math.min(profile.length - 2, Math.floor(f));
      const theta = mixNum(profile[k], profile[k + 1], f - k) * RAD;
      const sn = Math.sin(theta), cs = Math.cos(theta);
      rr += sn * dt; hh += cs * dt;
      r[i] = rr; h[i] = hh; sinT[i] = sn; cosT[i] = cs;
    }
    return { r: r, h: h, sinT: sinT, cosT: cosT };
  }
  const CURVES = [buildCurve(0), buildCurve(1)];

  /* Precomputed per-sample petal tables, cached per sampling density. The
     static anatomy (shape, lighting, palette) is baked once; each animated
     frame only adds motion and the travelling caustic shimmer. */
  const PETAL_CACHES = {};
  function getPetalCache(nS, nV) {
    const key = nS + 'x' + nV;
    if (PETAL_CACHES[key]) return PETAL_CACHES[key];
    const n = nS * nV;
    const pc = {
      nS: nS, nV: nV,
      v: new Float32Array(nV), vv: new Float32Array(nV), vPow: new Float32Array(nV), vSig: new Float32Array(nV), vExp: new Float32Array(nV),
      shape: new Float32Array(nS), s17: new Float32Array(nS),
      cR: [new Float32Array(nS), new Float32Array(nS)], cH: [new Float32Array(nS), new Float32Array(nS)],
      cSin: [new Float32Array(nS), new Float32Array(nS)], cCos: [new Float32Array(nS), new Float32Array(nS)],
      baseR: new Float32Array(n), baseG: new Float32Array(n), baseB: new Float32Array(n),
      shim0: new Float32Array(n), s9: new Float32Array(nS), shimSign: new Float32Array(nS),
    };
    for (let j = 0; j < nV; j++) {
      const v = -1 + (2 * j) / (nV - 1);
      pc.v[j] = v; pc.vv[j] = v * v; pc.vPow[j] = Math.pow(Math.abs(v), 2.5);
      pc.vSig[j] = v < 0 ? -1 : 1; pc.vExp[j] = -0.055 * Math.exp(-(v * v) / 0.0256);
    }
    for (let i = 0; i < nS; i++) {
      const s = i / (nS - 1);
      pc.shape[i] = Math.pow(Math.max(Math.sin(Math.PI * Math.pow(0.07 + 0.93 * s, 0.95)), 0), 0.80);
      pc.s17[i] = 17 * s; pc.s9[i] = s * 9.0; pc.shimSign[i] = 2.5 * s;
      const ci = Math.round(s * 240);
      for (let kd = 0; kd < 2; kd++) {
        const cv = CURVES[kd];
        pc.cR[kd][i] = cv.r[ci]; pc.cH[kd][i] = cv.h[ci];
        pc.cSin[kd][i] = cv.sinT[ci]; pc.cCos[kd][i] = cv.cosT[ci];
      }
      const s045 = smoothstep(0.12, 0.45, s) * smoothstep(1.0, 0.65, s);
      const sMid = smoothstep(0.95, 0.30, s), sThroat = smoothstep(0.30, 0.04, s);
      const sVein = smoothstep(0.08, 0.30, s) * smoothstep(0.98, 0.70, s), sRimS = smoothstep(0.96, 1.0, s);
      for (let j = 0; j < nV; j++) {
        const v = pc.v[j], a = Math.abs(v);
        const idx = i * nV + j;
        const deep = Math.exp(-Math.pow((a - 0.45) / 0.26, 2)) * s045;
        let cr = PETAL_PINK[0] + (PETAL_DEEP[0] - PETAL_PINK[0]) * 0.75 * deep;
        let cg = PETAL_PINK[1] + (PETAL_DEEP[1] - PETAL_PINK[1]) * 0.75 * deep;
        let cb = PETAL_PINK[2] + (PETAL_DEEP[2] - PETAL_PINK[2]) * 0.75 * deep;
        const midrib = Math.exp(-(v * v) / 0.0049) * sMid;
        const throat = sThroat;
        const rim = Math.max(smoothstep(0.93, 1.0, a), sRimS);
        const veinWave = 0.5 + 0.5 * Math.cos(Math.PI * VEINS * v + pc.shimSign[i] * (v < 0 ? -1 : 1));
        const vein = Math.pow(Math.max(veinWave, 0), 12) * sVein;
        const t1 = Math.max(0.6 * midrib, 0.7 * vein);
        cr += (PETAL_MIDRIB[0] - cr) * t1; cg += (PETAL_MIDRIB[1] - cg) * t1; cb += (PETAL_MIDRIB[2] - cb) * t1;
        cr += (PETAL_THROAT[0] - cr) * throat; cg += (PETAL_THROAT[1] - cg) * throat; cb += (PETAL_THROAT[2] - cb) * throat;
        cr += (PETAL_RIM[0] - cr) * rim; cg += (PETAL_RIM[1] - cg) * rim; cb += (PETAL_RIM[2] - cb) * rim;
        const light = PETAL_LIGHT * (0.75 + 0.5 * smoothstep(0.2, 0.9, a)) + RIM_LIGHT * rim +
          MIDRIB_LIGHT * midrib + THROAT_LIGHT * throat + VEIN_LIGHT * vein;
        const m = 0.94 * light * (1 - 0.15 * a * a * a * a * a);
        pc.baseR[idx] = cr * m; pc.baseG[idx] = cg * m; pc.baseB[idx] = cb * m;
        pc.shim0[idx] = TAU * 3.0 * s + 2.2 * v + CAUSTIC_ANGLE;
      }
    }
    PETAL_CACHES[key] = pc;
    return pc;
  }

  /* --------------------------------------------------------------- layers */
  function Layer(cols, rows) {
    const n = cols * rows;
    this.cols = cols; this.rows = rows; this.n = n;
    this.r = new Float32Array(n); this.g = new Float32Array(n); this.b = new Float32Array(n); this.w = new Float32Array(n);
  }
  Layer.prototype.clear = function () {
    this.r.fill(0); this.g.fill(0); this.b.fill(0); this.w.fill(0);
  };
  Layer.prototype.addCell = function (idx, r, g, b, w) {
    this.r[idx] += r * w; this.g[idx] += g * w; this.b[idx] += b * w; this.w[idx] += w;
  };
  Layer.prototype.add = function (px, py, col, weight, cellW, cellH, W, H) {
    this.add3(px, py, col[0], col[1], col[2], weight, cellW, cellH, W, H);
  };
  Layer.prototype.add3 = function (px, py, r, g, b, weight, cellW, cellH, W, H) {
    if (px < -cellW || py < -cellH || px > W + cellW || py > H + cellH) return;
    const cols = this.cols, rows = this.rows;
    const fx = px / cellW - 0.5, fy = py / cellH - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    if (y0 >= 0 && y0 < rows) {
      const rowBase = y0 * cols;
      if (x0 >= 0 && x0 < cols) this.addCell(rowBase + x0, r, g, b, weight * (1 - tx) * (1 - ty));
      if (x0 + 1 >= 0 && x0 + 1 < cols) this.addCell(rowBase + x0 + 1, r, g, b, weight * tx * (1 - ty));
    }
    if (y0 + 1 >= 0 && y0 + 1 < rows) {
      const rowBase = (y0 + 1) * cols;
      if (x0 >= 0 && x0 < cols) this.addCell(rowBase + x0, r, g, b, weight * (1 - tx) * ty);
      if (x0 + 1 >= 0 && x0 + 1 < cols) this.addCell(rowBase + x0 + 1, r, g, b, weight * tx * ty);
    }
  };

  /* ------------------------------------------------------------ scene info */
  function makeScene(W, H, cssW, motion) {
    const cols = motion
      ? clamp(Math.round(cssW / 8.6), 42, 84)
      : clamp(Math.round(cssW / 7.4), 46, 98);
    const cellW = W / cols;
    const fontPx = cellW / 0.60;
    const lineH = fontPx * 0.95;
    const rows = Math.ceil(H / lineH) + 1;

    const naturalW = 0.985, naturalH = 1.56;
    const aspect = W / H;
    let targetW, targetH;
    if (aspect >= naturalW / naturalH) {
      targetH = naturalH; targetW = naturalH * aspect;
    } else {
      targetW = naturalW; targetH = naturalW / aspect;
    }
    const uCenter = 0.53, vCenter = 0.35 + targetH / 2;
    const uLeft = uCenter - targetW / 2, vTop = vCenter - targetH / 2;
    const pxPerU = W / targetW;

    return {
      W: W, H: H, cols: cols, rows: rows, cellW: cellW, lineH: lineH, fontPx: fontPx,
      uLeft: uLeft, vTop: vTop, pxPerU: pxPerU,
      mapPoint: function (pxWorld, pyWorld) {
        const u = pxWorld + 0.5;
        const v = HALF - pyWorld;
        return [(u - uLeft) * pxPerU, (v - vTop) * pxPerU];
      },
    };
  }

  /* ----------------------------------------------------------- world setup */
  function buildWorld(t) {
    const pivot = world(FIBER_ROOT[0], FIBER_ROOT[1], 0);
    const pivotT = pivot;
    /* The whole bouquet leans from its root on a slow, uneven rhythm. */
    const roll = (ROLL + 1.15 * Math.sin(t * 0.52) + 0.28 * Math.sin(t * 1.13 + 0.6)) * RAD;
    const sway = (SWAY + 1.55 * Math.sin(t * 0.39 + 0.8) + 0.3 * Math.sin(t * 0.97 + 1.9)) * RAD;
    const turn = matMul(rotation([0, 0, 1], roll), rotation([0, 1, 0], sway));

    function turned(p) {
      return add(matVec(turn, sub(p, pivotT)), pivotT);
    }

    const lilies = LILIES.map(function (spec, index) {
      const ph = index * 2.1;
      /* Each lily nods, turns a little and breathes independently. */
      const nodA = (spec.nod + 0.048 * Math.sin(t * 0.63 + ph) + 0.012 * Math.sin(t * 1.4 + ph * 1.7)) * RAD;
      const spinA = spec.spin * RAD + 0.055 * Math.sin(t * 0.35 + ph * 1.15);
      const driftU = 0.011 * Math.sin(t * 0.71 + ph * 0.7);
      const driftV = 0.008 * Math.cos(t * 0.58 + ph * 0.9);
      const center = world(spec.u + driftU, spec.v + driftV, spec.z);
      const basis = flowerBasis(spec.axis, spinA);
      const nod = rotation([Math.cos(spec.lean), 0, Math.sin(spec.lean)], nodA);
      const M = matMul(turn, matMul(nod, basis));
      const origin = add(matVec(turn, sub(center, pivotT)), pivotT);
      const upLocal = normalize(spec.stamenAxis);
      const upW = normalize(matVec(M, upLocal));
      const breathe = 1 + 0.016 * Math.sin(t * 0.74 + index * 1.6);
      return { spec: spec, index: index, M: M, origin: origin, upW: upW, breathe: breathe };
    });

    const budPhase = t * 0.66 + 0.5;
    const budCenter = world(BUD_BASE[0] + 0.010 * Math.sin(t * 0.62 + 1.3), BUD_BASE[1] + 0.006 * Math.cos(t * 0.5 + 0.4), BUD_BASE[2]);
    const budOrigin = add(matVec(turn, sub(budCenter, pivotT)), pivotT);
    const budBasis = flowerBasis(BUD_AXIS, 0.07 * Math.sin(t * 0.43 + 1.0));
    const budNod = rotation([Math.cos(BUD_LEAN), 0, Math.sin(BUD_LEAN)], BUD_NOD * RAD + 0.055 * Math.sin(budPhase) + 0.014 * Math.sin(t * 1.31));
    const budM = matMul(turn, matMul(budNod, budBasis));

    return { turn: turn, pivot: pivot, turned: turned, lilies: lilies, budOrigin: budOrigin, budM: budM };
  }

  /* ------------------------------------------------------------- greenery */
  function addStems(scene, wld, layer, t, q) {
    const n = q.stemN;
    for (let si = 0; si < STEMS.length; si++) {
      const stem = STEMS[si];
      const phase = si * 1.45 + 0.3;
      const path = bezierWorld(stem.pts, STEM_DEPTH, n).map(function (p, i) {
        const s = i / (n - 1);
        /* Stems flex around their rooted base, the tip travelling furthest. */
        const bend = Math.sin(t * 0.95 + phase - s * 1.35) * 0.024 * s * s;
        return wld.turned([p[0] + bend * 0.72, p[1] + bend * 0.22, p[2] + bend * 0.2]);
      });
      const pts = path.map(function (p) { return scene.mapPoint(p[0], p[1]); });
      const base = STEM_COLOR.map(function (c) { return c * STEM_LIGHT; });
      for (let i = 0; i < n; i++) {
        const s = i / (n - 1);
        const p = pts[i], prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
        let dx = next[0] - prev[0], dy = next[1] - prev[1];
        const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
        const nx = -dy, ny = dx;
        const radiusPx = stem.r * (scene.W / 0.985) * (0.82 + 0.3 * (1 - s));
        const glow = (0.82 + 0.28 * (1 - s)) * (1 + 0.08 * Math.sin(t * 1.2 + phase + s * 2.0));
        const col = [base[0] * glow, base[1] * glow, base[2] * glow];
        for (let o = -1; o <= 1; o++) {
          layer.add(p[0] + nx * radiusPx * o * 0.8, p[1] + ny * radiusPx * o * 0.8, col, 0.9 * (150 / n), scene.cellW, scene.lineH, scene.W, scene.H);
        }
      }
    }
  }

  function addLeaves(scene, wld, layer, t, q) {
    const n = q.leafN, m = q.leafM;
    const dens = (74 * 17) / (n * m);
    for (let li = 0; li < LEAVES.length; li++) {
      const leaf = LEAVES[li];
      const path = bezierWorld(leaf.pts, leaf.depth, n);
      const tangents = path.map(function (_, i) {
        const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
        return normalize(sub(b, a));
      });
      const twist = leaf.twist * RAD;
      const phase = li * 1.9 + 0.4;
      for (let i = 0; i < n; i++) {
        const s = i / (n - 1);
        const tangent = tangents[i];
        const side0 = normalize(cross(tangent, [0, 0, 1]));
        const normal0 = cross(tangent, side0);
        const ct = Math.cos(twist * s), st = Math.sin(twist * s);
        const side = add(scale(side0, ct), scale(normal0, st));
        const normal = sub(scale(normal0, ct), scale(side0, st));
        const half = leaf.w * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(s, 0.8)), 0), 0.7);
        const s2 = s * s;
        /* Leaves flutter from their base: a slow sway plus a finer shiver. */
        const sway = Math.sin(t * 1.12 + phase - s * 2.2) * 0.044 * s2;
        const shiver = Math.sin(t * 1.75 + phase * 1.7 + s * 4.5) * 0.011 * s2;
        for (let j = 0; j < m; j++) {
          const v = -1 + (2 * j) / (m - 1);
          const across = v * half;
          const base = path[i];
          const g = add(base, add(scale(side, across), scale(normal, LEAF_FOLD * Math.abs(across))));
          const ripple = shiver * (0.65 + 0.35 * Math.abs(v));
          g[0] += sway * 0.70 + ripple;
          g[1] += sway * 0.86 - Math.abs(sway) * 0.22 + ripple * 0.5;
          g[2] += sway * 0.28 + ripple * 0.4;
          const turned = wld.turned(g);
          const px = scene.mapPoint(turned[0], turned[1]);
          const rim = smoothstep(0.70, 1.0, Math.abs(v));
          const mid = Math.exp(-Math.pow(v / 0.12, 2));
          const light = LEAF_LIGHT * (1 + 1.6 * rim + 0.6 * mid) * (1 + 0.09 * Math.sin(t * 1.25 + phase + s * 3.2));
          const col = mixRGB(LEAF_COLOR, LEAF_RIM, rim).map(function (c) { return c * light; });
          layer.add(px[0], px[1], col, dens, scene.cellW, scene.lineH, scene.W, scene.H);
        }
      }
    }
  }

  function addFibers(scene, wld, layer, t, q) {
    const rng = mulberry32(707);
    const gauss = function () { return (rng() + rng() + rng() + rng() - 2) * 1.2; };
    const n = q.fiberN;
    for (let i = 0; i < FIBER_COUNT; i++) {
      const target = FIBER_TARGETS[i % FIBER_TARGETS.length];
      const ph = i * 1.7 + 0.5;
      const tx = target[0] + gauss() * 0.03 + Math.sin(t * 0.85 + ph) * 0.018;
      const ty = target[1] + gauss() * 0.03 + Math.cos(t * 0.7 + ph * 0.8) * 0.012;
      const rx = FIBER_ROOT[0] + gauss() * 0.016, ry = FIBER_ROOT[1];
      const liftX = gauss() * 0.035 + Math.sin(t * 0.8 + ph * 1.3) * 0.02;
      const liftY = -(0.22 + rng() * 0.22);
      const bendX = gauss() * 0.08 + Math.sin(t * 0.75 + ph * 0.6) * 0.022;
      const bendY = 0.08 + rng() * 0.22;
      const depth = (rng() - 0.5) * 0.08;
      const c0 = world(rx, ry, depth);
      const c1 = world(rx + liftX, ry + liftY, depth);
      const c2 = world(tx + bendX, ty + bendY, depth);
      const c3 = world(tx, ty, depth);
      const path = bezier3(c0, c1, c2, c3, n);
      const base = FIBER_COLORS[i % FIBER_COLORS.length];
      const strength = (0.55 + rng() * 0.4) * (1 + 0.12 * Math.sin(t * 1.3 + ph));
      const col = base.map(function (c) { return c * strength; });
      for (let k = 0; k < path.length; k++) {
        const u = k / (n - 1);
        const p = wld.turned(path[k]);
        const px = scene.mapPoint(p[0], p[1]);
        const fade = smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.86, u);
        layer.add(px[0], px[1], col, 1.5 * (0.45 + 0.55 * fade) * (82 / n), scene.cellW, scene.lineH, scene.W, scene.H);
      }
    }
  }

  /* ---------------------------------------------------------------- petals */
  function addPetals(scene, lily, layer, t, q) {
    const spec = lily.spec, M = lily.M, ox = lily.origin[0], oy = lily.origin[1];
    const m00 = M[0][0], m01 = M[0][1], m02 = M[0][2];
    const m10 = M[1][0], m11 = M[1][1], m12 = M[1][2];
    const nS = q.petalS, nV = q.petalV;
    const pc = getPetalCache(nS, nV);
    const cellW = scene.cellW, lineH = scene.lineH, W = scene.W, H = scene.H;
    const uLeft = scene.uLeft, vTop = scene.vTop, ppu = scene.pxPerU;
    const size = spec.size * lily.breathe;
    /* Fewer samples per cell in motion mode, so each sample carries more ink. */
    const dens = (148 * 41) / (nS * nV);
    /* The whole corolla opens and closes a touch, like slow breathing. */
    const openAll = 1 + 0.032 * Math.sin(t * 0.68 + lily.index * 1.5 + 0.5);
    const cols = layer.cols, rows = layer.rows;
    const LR = layer.r, LG = layer.g, LB = layer.b, LW = layer.w;
    const vArr = pc.v, vv = pc.vv, vPow = pc.vPow, vSig = pc.vSig, vExp = pc.vExp;
    const shapes = pc.shape, s17Arr = pc.s17, s9 = pc.s9;
    const baseR = pc.baseR, baseG = pc.baseG, baseB = pc.baseB, shim0 = pc.shim0;
    const shimT = t * 1.05, shimWobT = t * 0.85;

    for (let k = 0; k < 6; k++) {
      const kind = k % 2;
      const width = kind ? SEPAL_WIDTH : PETAL_WIDTH;
      const cR = pc.cR[kind], cH = pc.cH[kind], cSin = pc.cSin[kind], cCos = pc.cCos[kind];
      const phi = (TAU * k) / 6 + Math.sin(k * 2.3 + lily.index * 1.7) * 0.045;
      const cph = Math.cos(phi), sph = Math.sin(phi);
      const phase = k * 1.93 + lily.index * 2.1;
      /* Each petal has its own small opening wave and a rippling edge. */
      const open = openAll * (1 + 0.046 * Math.sin(t * 0.82 + lily.index * 1.3 + k * 0.34));
      const cupK = PETAL_CUP * (1 + 0.20 * Math.sin(t * 0.98 + phase * 0.62));
      const ruffleK = PETAL_RUFFLE * (0.86 + 0.34 * Math.sin(t * 1.22 + phase * 0.8));
      const acrossScale = width * PETAL_SPREAD * open;
      const wOver = width / 0.29;
      const rippleT = t * 1.65 + phase;
      const wobPhase = k * 1.9 + lily.index * 0.8;

      for (let i = 0; i < nS; i++) {
        const shape = shapes[i];
        const baseRad = cR[i], baseH = cH[i];
        const sinT = cSin[i], cosT = cCos[i];
        const wEff = wOver * shape;
        const ruffleAmp = ruffleK * shape;
        const s17 = s17Arr[i] + rippleT;
        const row = i * nV;
        const wobArg = s9[i] + wobPhase - shimWobT;
        for (let j = 0; j < nV; j++) {
          const v = vArr[j];
          let lift = (vv[j] * cupK + vExp[j]) * wEff;
          lift += ruffleAmp * vPow[j] * Math.sin(s17 + 1.2 * vSig[j]);
          const radial = (baseRad - lift * cosT) * open;
          const height = baseH + lift * sinT;
          const across = v * shape * acrossScale;
          const lx = (radial * cph - across * sph) * size;
          const ly = height * size;
          const lz = (radial * sph + across * cph) * size;
          const wx = m00 * lx + m01 * ly + m02 * lz + ox;
          const wy = m10 * lx + m11 * ly + m12 * lz + oy;
          const px = (wx + 0.5 - uLeft) * ppu;
          const py = (HALF - wy - vTop) * ppu;
          if (px < -cellW || py < -lineH || px > W + cellW || py > H + lineH) continue;

          const idx = row + j;
          /* Caustic shimmer: (0.5 + 0.5 cos)^10 as a cheap chain of squares. */
          const sh = 0.5 + 0.5 * Math.cos(shim0[idx] - shimT + 0.6 * Math.sin(wobArg));
          let sq = sh * sh;
          sq *= sq;
          const f = 1 + 0.34 * (sq * sq * sh * sh);
          const r = baseR[idx] * f, g = baseG[idx] * f, b = baseB[idx] * f;

          /* Bilinear splat onto the glyph grid (Layer.add3, inlined). */
          const fx = px / cellW - 0.5, fy = py / lineH - 0.5;
          const x0 = Math.floor(fx), y0 = Math.floor(fy);
          const tx = fx - x0, ty = fy - y0;
          if (y0 >= 0 && y0 < rows) {
            const rowBase = y0 * cols;
            if (x0 >= 0 && x0 < cols) { const w = (1 - tx) * (1 - ty) * dens, id = rowBase + x0; LR[id] += r * w; LG[id] += g * w; LB[id] += b * w; LW[id] += w; }
            if (x0 + 1 >= 0 && x0 + 1 < cols) { const w = tx * (1 - ty) * dens, id = rowBase + x0 + 1; LR[id] += r * w; LG[id] += g * w; LB[id] += b * w; LW[id] += w; }
          }
          if (y0 + 1 >= 0 && y0 + 1 < rows) {
            const rowBase = (y0 + 1) * cols;
            if (x0 >= 0 && x0 < cols) { const w = (1 - tx) * ty * dens, id = rowBase + x0; LR[id] += r * w; LG[id] += g * w; LB[id] += b * w; LW[id] += w; }
            if (x0 + 1 >= 0 && x0 + 1 < cols) { const w = tx * ty * dens, id = rowBase + x0 + 1; LR[id] += r * w; LG[id] += g * w; LB[id] += b * w; LW[id] += w; }
          }
        }
      }
    }
  }

  /* ------------------------------------------------------------------- bud */
  function addBud(scene, wld, layer, t, q) {
    const ns = q.budS, na = q.budA;
    const dens = (66 * 56) / (ns * na);
    for (let i = 0; i < ns; i++) {
      const s = i / (ns - 1);
      /* The spiral seams of the bud wind slowly, so the whole bud feels alive. */
      const swirl = Math.sin(t * 0.72 + s * 2.4) * 0.34 * s;
      for (let j = 0; j < na; j++) {
        const a = (TAU * j) / na;
        const twist = a + BUD_TWIST * RAD * s + swirl;
        const lobes = 1 + 0.08 * Math.cos(3 * twist);
        const r = BUD_RADIUS * Math.max(Math.pow(Math.max(Math.sin(Math.PI * Math.pow(s, 1.6)), 0), 0.7) * lobes, 0.14 * (1 - s));
        const open = 1 + 0.035 * Math.sin(t * 0.8 + s * 2.2);
        const local = [r * open * Math.cos(a), s * BUD_LENGTH, r * open * Math.sin(a)];
        const wp = add(matVec(wld.budM, local), wld.budOrigin);
        const px = scene.mapPoint(wp[0], wp[1]);
        if (px[0] < 0 || px[1] < 0 || px[0] > scene.W || px[1] > scene.H) continue;
        const seam = Math.exp(-(1 + Math.cos(3 * twist)) / 0.05);
        let col = mixRGB(BUD_DEEP, BUD_PINK, smoothstep(0.25, 0.85, s));
        col = mixRGB(col, PETAL_RIM, Math.max(seam, smoothstep(0.88, 1.0, s)));
        col = mixRGB(col, STEM_COLOR, smoothstep(0.14, 0.03, s));
        const light = BUD_LIGHT * (1 + SEAM_LIGHT * seam + 0.8 * smoothstep(0.86, 1.0, s)) *
          (1 + 0.07 * Math.sin(t * 1.1 + s * 4.0));
        const m = light * 1.02;
        layer.add(px[0], px[1], [col[0] * m, col[1] * m, col[2] * m], dens, scene.cellW, scene.lineH, scene.W, scene.H);
      }
    }
  }

  /* --------------------------------------------------------- stamens & co. */
  function addStamens(scene, lily, layer, t, q) {
    const rng = mulberry32(31 + lily.index * 97);
    const M = lily.M, center = lily.origin, upW = lily.upW, size = lily.spec.size;
    const sideW = normalize(cross(upW, [0, 0, 1]));
    const aheadW = cross(upW, sideW);
    const n = q.filN;

    for (let k = 0; k < 7; k++) {
      const pistil = k === 6;
      const ang = (TAU * (k + 0.5)) / 6 + (rng() - 0.5) * 0.3;
      const out = add(scale(sideW, Math.cos(ang)), scale(aheadW, Math.sin(ang)));
      const period = 1.05 * t + k * 1.12 + lily.index * 2.0;
      /* The stamens stretch and lean like little antennae. */
      const reach = (pistil ? PISTIL_REACH : FILAMENT_REACH * (0.92 + rng() * 0.13)) * (1 + 0.045 * Math.sin(period));
      const spread = (pistil ? 0.10 : FILAMENT_SPREAD * (0.85 + rng() * 0.25)) * (1 + 0.09 * Math.sin(period * 0.82 + 0.7));
      const p0 = add(center, scale(upW, 0.05 * size));
      const p1 = add(center, add(scale(upW, reach * 0.4 * size), scale(out, 0.17 * spread * size)));
      const p2 = add(center, add(scale(upW, reach * 0.8 * size), scale(out, 0.38 * spread * size)));
      const p3 = add(center, add(scale(upW, reach * size), scale(out, spread * size)));
      const pathW = bezier3(p0, p1, p2, p3, n);
      const pathPx = pathW.map(function (p) { return scene.mapPoint(p[0], p[1]); });
      const baseColor = (pistil ? PISTIL_COLOR : FILAMENT_COLOR).map(function (c) { return c * 1.12; });
      const baseR = pistil ? 0.016 : 0.012, tipR = pistil ? 0.022 : 0.008;

      for (let i = 0; i < pathPx.length; i++) {
        const s = i / (pathPx.length - 1);
        const p = pathPx[i];
        const a = pathPx[Math.max(0, i - 1)], b = pathPx[Math.min(pathPx.length - 1, i + 1)];
        let dx = b[0] - a[0], dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
        const nx = -dy, ny = dx;
        const radiusPx = Math.max(0.8, mixNum(baseR, tipR, s) * size * (scene.W / 0.985));
        const glow = (0.7 + 0.45 * s) * (1 + 0.12 * Math.sin(t * 1.6 + k * 1.3 + s * 3.0));
        const col = [baseColor[0] * glow, baseColor[1] * glow, baseColor[2] * glow];
        const offsets = radiusPx > 2.2 ? [-0.9, -0.3, 0.3, 0.9] : [-0.6, 0.6];
        for (let o = 0; o < offsets.length; o++) {
          layer.add(p[0] + nx * radiusPx * offsets[o], p[1] + ny * radiusPx * offsets[o], col, 1.25 * (56 / n), scene.cellW, scene.lineH, scene.W, scene.H);
        }
      }

      if (pistil) {
        /* Stigma: three-lobed little pearl at the top of the pistil. */
        for (let s = 0; s < q.stigmaN; s++) {
          const bx = rng() * 2 - 1, by = rng() * 2 - 1, bz = rng() * 2 - 1;
          const l = Math.hypot(bx, by, bz) || 1;
          const nrm = [bx / l, by / l, bz / l];
          const lobes = 1 + 0.22 * Math.cos(3 * Math.atan2(nrm[2], nrm[0]));
          const wp = add(p3, [nrm[0] * 0.040 * lobes * size, nrm[1] * 0.026 * lobes * size, nrm[2] * 0.040 * lobes * size]);
          const px = scene.mapPoint(wp[0], wp[1]);
          const shade = 0.25 + 0.75 * clamp(dot(nrm, LIGHT_DIR), 0, 1);
          const col = STIGMA_COLOR.map(function (c) { return c * (0.62 + 0.55 * shade); });
          layer.add(px[0], px[1], col, 1.2 * (400 / q.stigmaN), scene.cellW, scene.lineH, scene.W, scene.H);
        }
        continue;
      }

      /* Anther: a little glowing capsule on the tip of each filament. */
      const tangent = normalize(sub(pathW[pathW.length - 1], pathW[Math.max(0, pathW.length - 7)]));
      const n1 = normalize(cross(tangent, [0, 0, 1]));
      const n2 = cross(tangent, n1);
      const ends = ANTHER_COLORS[lily.spec.anther];
      const alongN = q.antherA, ringN = q.antherR;
      const pulse = 1 + 0.1 * Math.sin(t * 1.45 + k * 1.6 + lily.index);
      for (let ai = 0; ai < alongN; ai++) {
        const along = -1 + (2 * ai) / (alongN - 1);
        const centerA = add(p3, add(scale(tangent, 0.5 * ANTHER_LENGTH * size * along), scale(out, 0.015 * size * along * along)));
        const rad = ANTHER_RADIUS * size * Math.sqrt(Math.max(0, 1.15 - along * along));
        for (let ri = 0; ri < ringN; ri++) {
          const ra = (TAU * ri) / ringN;
          const dir = add(scale(n1, Math.cos(ra)), scale(n2, Math.sin(ra)));
          const wp = add(centerA, scale(dir, rad));
          const px = scene.mapPoint(wp[0], wp[1]);
          const shade = 0.25 + 0.75 * clamp(dot(dir, LIGHT_DIR), 0, 1);
          const col = mixRGB(ends[0], ends[1], shade).map(function (c) { return c * (1.12 + 0.28 * shade) * pulse; });
          layer.add(px[0], px[1], col, 1.2 * (19 * 12) / (q.antherA * q.antherR), scene.cellW, scene.lineH, scene.W, scene.H);
        }
      }
    }
  }

  /* -------------------------------------------------------------- rasterise */
  function rasterize(scene, layers, t, off) {
    const cols = scene.cols, rows = scene.rows, W = scene.W, H = scene.H;
    if (off.width !== W || off.height !== H) { off.width = W; off.height = H; }
    const octx = off.getContext('2d');
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.clearRect(0, 0, W, H);
    octx.globalCompositeOperation = 'source-over';
    octx.globalAlpha = 1;
    const font = '700 ' + scene.fontPx.toFixed(2) + 'px "JetBrains Mono", "Cascadia Mono", Consolas, "Courier New", monospace';
    octx.font = font;
    octx.textAlign = 'center';
    octx.textBaseline = 'alphabetic';
    const baseY = scene.lineH * 0.5 + scene.fontPx * 0.345;
    const green = layers.green, petal = layers.petal, detail = layers.detail;
    const breathe = 1 + 0.03 * Math.sin(t * 0.9 + 0.4);

    const pick = function (idx) {
      if (detail.w[idx] > 0.72) return { layer: detail, k: 0.075 };
      const pw = petal.w[idx], gw = green.w[idx];
      if (pw >= 0.42 && pw >= gw * 0.6) return { layer: petal, k: 0.042 };
      if (gw >= 0.20) return { layer: green, k: 0.21 };
      if (pw > 0.05) return { layer: petal, k: 0.042 };
      return null;
    };

    const RAMP_LEN = RAMP.length;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const chosen = pick(idx);
        if (!chosen) continue;
        const L = chosen.layer, w = L.w[idx];
        if (w <= 0) continue;
        const inv = 1 / w;
        const cr = L.r[idx] * inv, cg = L.g[idx] * inv, cb = L.b[idx] * inv;
        const cov = 1 - Math.exp(-w * chosen.k);
        if (cov < 0.035) continue;
        const lum = 0.30 * cr + 0.59 * cg + 0.11 * cb;
        const lumN = clamp(lum / 215, 0, 1);
        let level = 0.02 + 0.84 * cov * (0.70 + 0.30 * lumN);
        level = clamp(level, 0, 0.998);
        const charIdx = Math.min(RAMP_LEN - 1, Math.floor(level * RAMP_LEN));
        const ch = RAMP[charIdx];
        const boost = (0.64 + 0.40 * cov) * breathe;
        const rr = Math.min(255, cr * boost + 4 * cov);
        const gg = Math.min(255, cg * boost + 4 * cov);
        const bb = Math.min(255, cb * boost + 4 * cov);
        const x = c * scene.cellW, y = r * scene.lineH;

        /* The densest cells get a translucent ink block underneath the glyph,
           just like the filled character atlas of the original renderer. */
        if (charIdx >= 5) {
          octx.fillStyle = 'rgba(' + (rr | 0) + ',' + (gg | 0) + ',' + (bb | 0) + ',' + (charIdx === 5 ? 0.055 : 0.1) + ')';
          octx.fillRect(x, y, scene.cellW + 0.7, scene.lineH + 0.7);
        }
        octx.fillStyle = 'rgb(' + (rr | 0) + ',' + (gg | 0) + ',' + (bb | 0) + ')';
        octx.fillText(ch, x + scene.cellW * 0.5, y + baseY);
      }
    }

    /* A few hand-placed ASCII glints around the bouquet, gently twinkling. */
    octx.globalCompositeOperation = 'lighter';
    const glints = [
      [0.10, 0.14, '+', 1.0, '255,240,248'], [0.86, 0.09, '+', 0.85, '255,214,235'],
      [0.92, 0.30, '*', 0.7, '255,225,240'], [0.06, 0.40, '·', 0.9, '255,208,230'],
      [0.16, 0.68, '+', 0.75, '255,236,210'], [0.90, 0.56, '+', 0.65, '255,226,240'],
      [0.80, 0.82, '*', 0.55, '255,236,210'], [0.08, 0.86, '+', 0.6, '255,210,232'],
      [0.50, 0.06, '·', 0.55, '255,240,247'], [0.38, 0.90, '+', 0.6, '240,255,226'],
      [0.96, 0.74, '·', 0.65, '255,210,230'], [0.04, 0.58, '+', 0.55, '255,236,210'],
    ];
    octx.font = '700 ' + (scene.fontPx * 1.15).toFixed(2) + 'px "JetBrains Mono", Consolas, monospace';
    for (let g = 0; g < glints.length; g++) {
      const gl = glints[g];
      const tw = 0.42 + 0.58 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.45 + g * 1.93), 2);
      octx.fillStyle = 'rgba(' + gl[4] + ',' + (gl[3] * tw).toFixed(2) + ')';
      octx.fillText(gl[2], gl[0] * W, gl[1] * H + Math.sin(t * 1.05 + g * 1.4) * scene.lineH * 0.55);
    }
    octx.globalCompositeOperation = 'source-over';

    return off;
  }

  /* ------------------------------------------------------------- composite */
  function compose(canvas, off, glow, scene, supportsFilter) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = scene.W, H = scene.H;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    if (supportsFilter) {
      /* Soft halo: blur at a third of the resolution, then let the browser
         upscale it. That keeps the glow wide and lush while costing a
         fraction of the pixels of a full-resolution blur. */
      const gw = glow.width, gh = glow.height;
      const gctx = glow.getContext('2d');
      gctx.setTransform(1, 0, 0, 1, 0, 0);
      gctx.globalCompositeOperation = 'source-over';
      gctx.globalAlpha = 1;
      gctx.clearRect(0, 0, gw, gh);
      gctx.filter = 'blur(' + Math.max(3, scene.cellW * 0.95).toFixed(1) + 'px)';
      gctx.globalAlpha = 0.95;
      gctx.drawImage(off, 0, 0, gw, gh);
      gctx.filter = 'none';
      gctx.globalAlpha = 1;

      ctx.globalAlpha = 0.86;
      ctx.drawImage(glow, 0, 0, W, H);
    } else {
      ctx.globalAlpha = 0.35;
      ctx.drawImage(off, 0, 0);
    }

    ctx.globalAlpha = 1;
    ctx.drawImage(off, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /* ----------------------------------------------------------- animated art */
  function Bloom(canvas) {
    const self = this;
    this.canvas = canvas;
    this.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.fps = this.coarse ? 24 : 30;
    this.dprCap = this.reduced ? 2 : 1.6;
    this.running = true;
    this.dirty = true;
    this.painted = false;
    this.frame = 0;
    this.last = 0;
    this.t0 = performance.now();
    this.cssW = 0; this.cssH = 0; this.dpr = 0;
    this.scene = null; this.layers = null; this.off = null; this.glow = null;
    this.ctx = canvas.getContext('2d');
    this.supportsFilter = !!(this.ctx && typeof this.ctx.filter === 'string');

    this.tick = this.tick.bind(this);
    this.schedule = this.schedule.bind(this);

    this.render(performance.now());

    if (!this.reduced) {
      if ('IntersectionObserver' in window) {
        this.io = new IntersectionObserver(function (entries) {
          for (let i = 0; i < entries.length; i++) self.running = entries[i].isIntersecting;
        }, { rootMargin: '160px 0px' });
        this.io.observe(canvas);
      }
      this.frame = requestAnimationFrame(this.tick);
    }

    if ('ResizeObserver' in window) {
      this.ro = new ResizeObserver(this.schedule);
      this.ro.observe(canvas);
    } else {
      window.addEventListener('resize', this.schedule);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        self.dirty = true;
        if (self.reduced) self.schedule();
      });
    }
    document.addEventListener('visibilitychange', function () {
      self.dirty = true;
      if (!self.reduced && !document.hidden) self.last = 0;
    });
  }

  Bloom.prototype.setup = function (cssW, cssH, dpr) {
    const W = Math.max(1, Math.round(cssW * dpr));
    const H = Math.max(1, Math.round(cssH * dpr));
    this.canvas.width = W;
    this.canvas.height = H;
    const scene = makeScene(W, H, cssW, !this.reduced);
    this.scene = scene;
    this.layers = {
      green: new Layer(scene.cols, scene.rows),
      petal: new Layer(scene.cols, scene.rows),
      detail: new Layer(scene.cols, scene.rows),
    };
    this.off = document.createElement('canvas');
    this.off.width = W; this.off.height = H;
    this.glow = document.createElement('canvas');
    this.glow.width = Math.max(64, Math.round(W / 3));
    this.glow.height = Math.max(64, Math.round(H / 3));
    this.cssW = cssW; this.cssH = cssH; this.dpr = dpr;
  };

  Bloom.prototype.paint = function (t, q) {
    const scene = this.scene, layers = this.layers;
    layers.green.clear();
    layers.petal.clear();
    layers.detail.clear();
    const wld = buildWorld(t);
    addStems(scene, wld, layers.green, t, q);
    addFibers(scene, wld, layers.green, t, q);
    addLeaves(scene, wld, layers.green, t, q);
    addBud(scene, wld, layers.petal, t, q);
    for (let i = 0; i < wld.lilies.length; i++) {
      addPetals(scene, wld.lilies[i], layers.petal, t, q);
    }
    for (let i = 0; i < wld.lilies.length; i++) {
      addStamens(scene, wld.lilies[i], layers.detail, t, q);
    }
    rasterize(scene, layers, t, this.off);
    compose(this.canvas, this.off, this.glow, scene, this.supportsFilter);
    if (!this.painted) {
      this.painted = true;
      this.canvas.dataset.ready = '1';
      this.canvas.dispatchEvent(new CustomEvent('bloom:ready'));
    }
  };

  Bloom.prototype.render = function (now) {
    const cssW = this.canvas.clientWidth, cssH = this.canvas.clientHeight;
    if (!cssW || !cssH) return;
    const dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    if (this.dirty || !this.scene || cssW !== this.cssW || cssH !== this.cssH || dpr !== this.dpr) {
      this.setup(cssW, cssH, dpr);
      this.dirty = false;
    }
    const t = this.reduced ? 0 : Math.max(0, now - this.t0) / 1000;
    this.paint(t, this.reduced ? QUALITY_STILL : QUALITY_MOTION);
  };

  Bloom.prototype.tick = function (now) {
    this.frame = requestAnimationFrame(this.tick);
    if (document.hidden) return;
    if (!this.running && !this.dirty) return;
    const interval = 1000 / this.fps;
    if (!this.dirty && now - this.last < interval - 2) return;
    const gap = this.last ? now - this.last : 0;
    this.last = now;
    this.render(now);
    /* Adaptive safety net: if this device cannot hold the frame rate, ease the
       target fps and resolution down instead of hogging the main thread. */
    if (gap > 0) {
      this.gapAvg = this.gapAvg ? this.gapAvg * 0.86 + gap * 0.14 : gap;
      if (this.gapAvg > 52 && (this.fps > 20 || this.dprCap > 1.1)) {
        this.fps = Math.max(20, this.fps - 5);
        this.dprCap = Math.max(1.1, this.dprCap - 0.2);
        this.dirty = true;
        this.gapAvg = 40;
      }
    }
  };

  Bloom.prototype.schedule = function () {
    this.dirty = true;
    if (this.reduced) {
      const self = this;
      if (this.frame) return;
      this.frame = requestAnimationFrame(function (now) {
        self.frame = 0;
        self.render(now);
      });
    }
  };

  window.BloomArt = Bloom;
})();
