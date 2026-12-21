// Treasure Scan engine. Finds a known item in a camera frame, on the device, with no server and no library.
// Corners (FAST) -> 256-bit descriptors (rotated BRIEF) -> nearest matches -> RANSAC homography.
(function (root) {
  const LEVELS = 7, STEP = 1.25, PATCH = 15, MAXKP = 900;

  // fixed sampling pattern, so saved fingerprints stay valid
  const PATTERN = (() => {
    let s = 20261221;
    const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    const g = () => { let v; do v = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283185 * rnd()) * 5.6; while (Math.abs(v) > 12); return v; };
    return Float32Array.from({ length: 1024 }, g);
  })();
  const CIRCLE = [[0, -3], [1, -3], [2, -2], [3, -1], [3, 0], [3, 1], [2, 2], [1, 3], [0, 3], [-1, 3], [-2, 2], [-3, 1], [-3, 0], [-3, -1], [-2, -2], [-1, -3]];

  function gray(rgba, w, h) {
    const g = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return g;
  }
  function shrink(src, w, h, nw, nh) {
    const out = new Uint8Array(nw * nh), sx = w / nw, sy = h / nh;
    for (let y = 0; y < nh; y++) {
      const fy = Math.max(0, Math.min(h - 1.001, (y + .5) * sy - .5)), y0 = fy | 0, v = fy - y0;
      for (let x = 0; x < nw; x++) {
        const fx = Math.max(0, Math.min(w - 1.001, (x + .5) * sx - .5)), x0 = fx | 0, u = fx - x0, i = y0 * w + x0;
        out[y * nw + x] = (src[i] * (1 - u) + src[i + 1] * u) * (1 - v) + (src[i + w] * (1 - u) + src[i + w + 1] * u) * v + .5;
      }
    }
    return out;
  }
  function blur(src, w, h) { // 5-tap binomial, two passes
    const t = new Uint16Array(w * h), o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = y * w, a = src[r + Math.max(0, x - 2)], b = src[r + Math.max(0, x - 1)], c = src[r + x], d = src[r + Math.min(w - 1, x + 1)], e = src[r + Math.min(w - 1, x + 2)];
      t[r + x] = a + 4 * b + 6 * c + 4 * d + e;
    }
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - 2) * w, b = Math.max(0, y - 1) * w, c = y * w, d = Math.min(h - 1, y + 1) * w, e = Math.min(h - 1, y + 2) * w;
      for (let x = 0; x < w; x++) o[c + x] = (t[a + x] + 4 * t[b + x] + 6 * t[c + x] + 4 * t[d + x] + t[e + x] + 128) >> 8;
    }
    return o;
  }
  function corners(g, w, h, want) {
    const off = CIRCLE.map(([x, y]) => y * w + x), B = PATCH + 3, found = [];
    for (let y = B; y < h - B; y++) for (let x = B; x < w - B; x++) {
      const i = y * w + x, c = g[i], T = 9, hi = c + T, lo = c - T;
      const a = g[i + off[0]], b = g[i + off[8]], d = g[i + off[4]], e = g[i + off[12]];
      if ((a > hi) + (b > hi) + (d > hi) + (e > hi) < 2 && (a < lo) + (b < lo) + (d < lo) + (e < lo) < 2) continue;
      let up = 0, dn = 0, ok = false;
      for (let k = 0; k < 25 && !ok; k++) { const v = g[i + off[k & 15]]; if (v > hi) { up++; dn = 0; } else if (v < lo) { dn++; up = 0; } else up = dn = 0; ok = up > 8 || dn > 8; }
      if (!ok) continue;
      let p = 0, q = 0, r = 0;
      for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const n = i + v * w + u, gx = g[n + 1] - g[n - 1], gy = g[n + w] - g[n - w]; p += gx * gx; q += gy * gy; r += gx * gy; }
      const s = p * q - r * r - .05 * (p + q) * (p + q);
      if (s > 0) found.push([s, x, y]);
    }
    found.sort((a, b) => b[0] - a[0]);
    // spread the points, one bright logo must not take them all
    const cell = 24, cw = Math.ceil(w / cell), cap = Math.max(2, Math.ceil(want / (cw * Math.ceil(h / cell)) * 2.5)), cnt = new Map(), taken = new Uint8Array(w * h), out = [];
    for (const [s, x, y] of found) {
      const k = ((y / cell) | 0) * cw + ((x / cell) | 0);
      if ((cnt.get(k) || 0) >= cap || taken[y * w + x]) continue;
      cnt.set(k, (cnt.get(k) || 0) + 1);
      for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) taken[(y + v) * w + x + u] = 1;
      out.push([x, y]);
      if (out.length >= want) break;
    }
    return out;
  }

  // gray image -> { xy: Float32Array(2n), d: Uint32Array(8n), n }
  function features(g0, w0, h0, max = MAXKP) {
    const xy = [], d = [];
    let total = 0; for (let l = 0; l < LEVELS; l++) total += STEP ** (-2 * l);
    for (let l = 0; l < LEVELS; l++) {
      const f = STEP ** l, w = Math.round(w0 / f), h = Math.round(h0 / f);
      if (Math.min(w, h) < 60) break;
      const g = l ? shrink(g0, w0, h0, w, h) : g0, b = blur(g, w, h);
      for (const [x, y] of corners(b, w, h, Math.round(max * f ** -2 / total) + 8)) {
        let mx = 0, my = 0;
        for (let v = -PATCH; v <= PATCH; v += 1) { const m = Math.sqrt(PATCH * PATCH - v * v) | 0; for (let u = -m; u <= m; u++) { const q = b[(y + v) * w + x + u]; mx += u * q; my += v * q; } }
        const L = Math.hypot(mx, my) || 1, c = mx / L, s = my / L;
        const at = (k) => { const px = PATTERN[k], py = PATTERN[k + 1]; return b[Math.round(y + px * s + py * c) * w + Math.round(x + px * c - py * s)]; };
        for (let k = 0; k < 8; k++) { let bits = 0; for (let i = 0; i < 32; i++) { const p = (k * 32 + i) * 4; if (at(p) < at(p + 2)) bits |= 1 << i; } d.push(bits >>> 0); }
        xy.push(x * f, y * f);
      }
    }
    return { xy: Float32Array.from(xy), d: Uint32Array.from(d), n: xy.length / 2 };
  }

  const pop = (v) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
  function match(a, b) { // a: saved item, b: frame. Two-way nearest with a ratio test
    const best = new Int32Array(b.n).fill(-1), bd = new Int32Array(b.n).fill(999), out = [];
    const cand = [];
    for (let i = 0; i < a.n; i++) {
      let d1 = 999, d2 = 999, j1 = -1;
      for (let j = 0; j < b.n; j++) {
        let s = 0; const p = i * 8, q = j * 8;
        for (let k = 0; k < 8; k++) { s += pop(a.d[p + k] ^ b.d[q + k]); if ((k === 1 && s > 31) || (k === 3 && s > 50)) { s = 999; break; } }
        if (s < bd[j]) { bd[j] = s; best[j] = i; }
        if (s < d1) { d2 = d1; d1 = s; j1 = j; } else if (s < d2 && Math.hypot(b.xy[2 * j] - b.xy[2 * j1], b.xy[2 * j + 1] - b.xy[2 * j1 + 1]) > 8) d2 = s;
      }
      if (j1 >= 0 && d1 < 74 && d1 < .86 * d2) cand.push([i, j1, d1]);
    }
    for (const c of cand) if (best[c[1]] === c[0]) out.push(c);
    return out;
  }

  function solve8(P, W) { // 4+ pairs [x,y,u,v] -> homography, normal equations
    const M = Array.from({ length: 8 }, () => new Float64Array(9));
    P.forEach(([x, y, u, v], n) => { const k = W ? W[n] : 1; for (const r of [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]])
      for (let i = 0; i < 8; i++) for (let j = 0; j < 9; j++) M[i][j] += k * r[i] * r[j]; });
    for (let i = 0; i < 8; i++) {
      let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
      if (Math.abs(M[p][i]) < 1e-12) return null;
      [M[i], M[p]] = [M[p], M[i]];
      for (let r = 0; r < 8; r++) if (r !== i) { const k = M[r][i] / M[i][i]; for (let c = i; c < 9; c++) M[r][c] -= k * M[i][c]; }
    }
    return M.map((r, i) => r[8] / r[i]);
  }
  const project = (h, x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
  function sane(h, w, hh, min = 900) { // the outline must look like a card seen at an angle, not a bow tie
    const q = [[0, 0], [w, 0], [w, hh], [0, hh]].map(([x, y]) => project(h, x, y));
    let area = 0; const cr = [], side = [];
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
      cr.push((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]));
      area += a[0] * b[1] - b[0] * a[1]; side.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    if (!cr.every((v) => v > 0) || area / 2 < min) return null;
    if (Math.max(side[0] / side[2], side[2] / side[0], side[1] / side[3], side[3] / side[1]) > 2) return null;
    const r = (side[0] + side[2]) / (side[1] + side[3]) / (w / hh);
    return r > .5 && r < 2 ? q : null;
  }
  // where is the saved item in the frame. Returns { inliers, quad, h, pts } or null
  function locate(item, frame, need = 18) {
    const m = match(item, frame);
    if (m.length < 8) return null;
    const P = m.map(([i, j]) => [item.xy[2 * i] / item.w, item.xy[2 * i + 1] / item.w, frame.xy[2 * j] / 100, frame.xy[2 * j + 1] / 100]);
    const T = .05, ih = item.h / item.w;
    let s = 77, bestIn = [], tries = 700;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const fit = (h) => P.filter(([x, y, u, v]) => { const q = project(h, x, y); return Math.hypot(q[0] - u, q[1] - v) < T; });
    for (let t = 0; t < tries; t++) {
      const ids = new Set(); while (ids.size < 4) ids.add((rnd() * P.length) | 0);
      const h = solve8([...ids].map((i) => P[i])); if (!h) continue;
      if (!sane(h, 1, ih, .09)) continue;
      const inl = fit(h);
      if (inl.length > bestIn.length) { bestIn = inl; tries = Math.min(tries, Math.max(60, Math.log(.005) / Math.log(1 - Math.min(.99, (inl.length / P.length) ** 4)))); }
    }
    if (bestIn.length < 8) return null;
    let h = solve8(bestIn); if (!h) return null;
    for (let k = 0; k < 4; k++) { const inl = fit(h); if (inl.length < 8) return null; bestIn = inl; h = solve8(inl); if (!h) return null; }
    // second pass, with the position known even weak points find their pair, so the far corners sit right
    let pts = bestIn;
    for (const reach of [.09, .05]) {
      const more = [];
      for (let i = 0; i < item.n; i++) {
        const x = item.xy[2 * i] / item.w, y = item.xy[2 * i + 1] / item.w, [u, v] = project(h, x, y); let bd = 78, bj = -1;
        for (let j = 0; j < frame.n; j++) {
          const du = frame.xy[2 * j] / 100 - u, dv = frame.xy[2 * j + 1] / 100 - v; if (du * du + dv * dv > reach * reach) continue;
          let q = 0; for (let k = 0; k < 8; k++) q += pop(item.d[i * 8 + k] ^ frame.d[j * 8 + k]);
          if (q < bd) { bd = q; bj = j; }
        }
        if (bj >= 0) more.push([x, y, frame.xy[2 * bj] / 100, frame.xy[2 * bj + 1] / 100]);
      }
      if (more.length < bestIn.length) break;
      // even weight over the card, a busy jersey must not outvote the quiet edges
      const cell = new Map(), key = (p) => ((p[0] * 5) | 0) + 9 * ((p[1] * 5) | 0);
      for (const p of more) cell.set(key(p), (cell.get(key(p)) || 0) + 1);
      let w = more.map((p) => 1 / Math.sqrt(cell.get(key(p)))), next = h;
      for (let k = 0; k < 5; k++) {
        const h2 = solve8(more, w); if (!h2 || !sane(h2, 1, ih, .09)) { next = null; break; }
        next = h2; w = more.map((p) => { const q = project(h2, p[0], p[1]), e = Math.hypot(q[0] - p[2], q[1] - p[3]) / .025; return 1 / Math.sqrt(cell.get(key(p))) / (1 + e * e) ** 2; });
      }
      if (!next) break;
      h = next; pts = more.filter(([x, y, u, v]) => { const q = project(h, x, y); return Math.hypot(q[0] - u, q[1] - v) < .03; });
    }
    const big = [h[0] * 100, h[1] * 100, h[2] * 100, h[3] * 100, h[4] * 100, h[5] * 100, h[6], h[7]];
    const quad = sane(big, 1, ih);
    if (!quad || bestIn.length < need) return null;
    return { inliers: bestIn.length, matches: m.length, quad, h: big, pts: pts.map(([x, y, u, v]) => [x, y / ih, u * 100, v * 100]) };
  }
  const pack = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
  const bytes = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)).buffer;
  // fingerprint of a photo: points and descriptors only, the photo itself is not stored
  function print(g, w, h, max = 700) { const f = features(g, w, h, max); return { w, h, n: f.n, xy: pack(Uint16Array.from(f.xy, (v) => Math.round(v * 16))), d: pack(f.d) }; }
  function open(p) { return { w: p.w, h: p.h, n: p.n, xy: Float32Array.from(new Uint16Array(bytes(p.xy)), (v) => v / 16), d: new Uint32Array(bytes(p.d)) }; }

  root.Engine = { gray, shrink, features, match, locate, print, open, project };
})(typeof self !== "undefined" ? self : globalThis);
