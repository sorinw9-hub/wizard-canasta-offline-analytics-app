/* Malerisch machen: anisotroper Kuwahara-Filter (ruhige Flächen mit klaren Kanten, der Form nach gezogen), danach eine feine Pinselspur.
   src: Float32Array RGBA 0 … 1; Alpha = wie fein gemalt wird (0 Hintergrund, 1 Gesicht und Hände). */
function paint(src, w, h, { big = 8, small = 3.2, q = 8, stroke = 0.16, sharpen = 0.45, tens = 2.6, seed = 7 } = {}) {
  const N = w * h;
  const cl = (v, m) => (v < 0 ? 0 : v > m ? m : v);
  const at = (x, y) => cl(y, h - 1) * w + cl(x, w - 1);
  const blur = (A, sg) => {
    const r = Math.ceil(sg * 2.5),
      K = [];
    let S = 0;
    for (let i = -r; i <= r; i++) {
      const v = Math.exp((-i * i) / (2 * sg * sg));
      K.push(v);
      S += v;
    }
    const B = new Float32Array(N),
      C = new Float32Array(N);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let i = -r; i <= r; i++) v += A[y * w + cl(x + i, w - 1)] * K[i + r];
        B[y * w + x] = v / S;
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let i = -r; i <= r; i++) v += B[cl(y + i, h - 1) * w + x] * K[i + r];
        C[y * w + x] = v / S;
      }
    return C;
  };
  const E = new Float32Array(N),
    F = new Float32Array(N),
    G = new Float32Array(N),
    D = new Float32Array(N);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let e = 0,
        f = 0,
        g = 0;
      for (let k = 0; k < 3; k++) {
        const s = (a, b) => src[at(x + a, y + b) * 4 + k];
        const gx = (s(1, -1) + 2 * s(1, 0) + s(1, 1) - s(-1, -1) - 2 * s(-1, 0) - s(-1, 1)) / 4,
          gy = (s(-1, 1) + 2 * s(0, 1) + s(1, 1) - s(-1, -1) - 2 * s(0, -1) - s(1, -1)) / 4;
        e += gx * gx;
        f += gx * gy;
        g += gy * gy;
      }
      const i = y * w + x;
      E[i] = e;
      F[i] = f;
      G[i] = g;
      D[i] = src[i * 4 + 3];
    }
  const e2 = blur(E, tens),
    f2 = blur(F, tens),
    g2 = blur(G, tens),
    det = blur(D, 2.5),
    phi = new Float32Array(N),
    ani = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const e = e2[i],
      f = f2[i],
      g = g2[i],
      d = Math.sqrt((e - g) * (e - g) + 4 * f * f),
      l1 = (e + g + d) / 2,
      l2 = (e + g - d) / 2;
    phi[i] = 0.5 * Math.atan2(2 * f, e - g) + Math.PI / 2;
    ani[i] = l1 + l2 > 1e-7 ? (l1 - l2) / (l1 + l2) : 0;
  }
  const out = new Float32Array(N * 3),
    m = new Float32Array(24),
    s2 = new Float32Array(24),
    ww = new Float32Array(8),
    O = 4 / Math.PI;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        R = big + (small - big) * det[i],
        A = ani[i],
        a = R * (1 + 0.9 * A),
        b = R / (1 + 0.9 * A),
        c = Math.cos(phi[i]),
        s = Math.sin(phi[i]);
      m.fill(0);
      s2.fill(0);
      ww.fill(0);
      const mx = Math.ceil(Math.sqrt(a * a * c * c + b * b * s * s)),
        my = Math.ceil(Math.sqrt(a * a * s * s + b * b * c * c));
      for (let dy = -my; dy <= my; dy++) {
        const yy = cl(y + dy, h - 1) * w;
        for (let dx = -mx; dx <= mx; dx++) {
          const u = (c * dx + s * dy) / a,
            v = (-s * dx + c * dy) / b,
            r2 = u * u + v * v;
          if (r2 > 1) continue;
          const j = (yy + cl(x + dx, w - 1)) * 4,
            g0 = Math.exp(-2.6 * r2),
            r = src[j],
            g = src[j + 1],
            bl = src[j + 2];
          if (r2 < 1e-6) {
            for (let k = 0; k < 8; k++) {
              ww[k] += g0 / 8;
              const t = k * 3;
              m[t] += (g0 * r) / 8;
              m[t + 1] += (g0 * g) / 8;
              m[t + 2] += (g0 * bl) / 8;
              s2[t] += (g0 * r * r) / 8;
              s2[t + 1] += (g0 * g * g) / 8;
              s2[t + 2] += (g0 * bl * bl) / 8;
            }
            continue;
          }
          const an = (Math.atan2(v, u) + 2 * Math.PI) * O,
            k0 = Math.floor(an),
            fr = an - k0;
          for (let n = 0; n < 2; n++) {
            const k = (k0 + n) & 7,
              wk = g0 * (n ? fr : 1 - fr),
              t = k * 3;
            ww[k] += wk;
            m[t] += wk * r;
            m[t + 1] += wk * g;
            m[t + 2] += wk * bl;
            s2[t] += wk * r * r;
            s2[t + 1] += wk * g * g;
            s2[t + 2] += wk * bl * bl;
          }
        }
      }
      let W = 0,
        r = 0,
        g = 0,
        bl = 0;
      for (let k = 0; k < 8; k++) {
        const q0 = ww[k];
        if (!q0) continue;
        const t = k * 3,
          a0 = m[t] / q0,
          a1 = m[t + 1] / q0,
          a2 = m[t + 2] / q0;
        const v = Math.abs(s2[t] / q0 - a0 * a0) + Math.abs(s2[t + 1] / q0 - a1 * a1) + Math.abs(s2[t + 2] / q0 - a2 * a2);
        const al = 1 / (1e-9 + Math.pow(1e-5 + v, q / 2));
        W += al;
        r += al * a0;
        g += al * a1;
        bl += al * a2;
      }
      out[i * 3] = r / W;
      out[i * 3 + 1] = g / W;
      out[i * 3 + 2] = bl / W;
    }
  /* Pinselspur: Rauschen, entlang der Form verwischt; in ruhigen Flächen schwächer */
  let sd = seed;
  const nz = new Float32Array(N);
  for (let i = 0; i < N; i++) nz[i] = (sd = (sd * 16807) % 2147483647) / 2147483647;
  const nb = blur(nz, 1.15),
    lic = new Float32Array(N);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = nb[i],
        n = 1;
      for (const dir of [1, -1]) {
        let px = x,
          py = y,
          pc = Math.cos(phi[i]) * dir,
          ps = Math.sin(phi[i]) * dir;
        for (let t = 0; t < 12; t++) {
          px += pc;
          py += ps;
          const j = at(Math.round(px), Math.round(py));
          v += nb[j];
          n++;
          let c = Math.cos(phi[j]),
            s = Math.sin(phi[j]);
          if (c * pc + s * ps < 0) {
            c = -c;
            s = -s;
          }
          pc = c;
          ps = s;
        }
      }
      lic[i] = v / n;
    }
  let mu = 0,
    va = 0;
  for (const v of lic) mu += v / N;
  for (const v of lic) va += ((v - mu) * (v - mu)) / N;
  va = Math.sqrt(va);
  const lum = new Float32Array(N);
  for (let i = 0; i < N; i++) lum[i] = 0.3 * out[i * 3] + 0.59 * out[i * 3 + 1] + 0.11 * out[i * 3 + 2];
  const lb = blur(lum, 2.4),
    res = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const k = 1 + stroke * (0.12 + 0.88 * ani[i] * ani[i]) * cl((lic[i] - mu) / va + 2, 4) * 0.5 - stroke * (0.12 + 0.88 * ani[i] * ani[i]),
      sh = (lum[i] - lb[i]) * sharpen;
    for (let t = 0; t < 3; t++) res[i * 4 + t] = out[i * 3 + t] * k + sh;
    res[i * 4 + 3] = 1;
  }
  return res;
}
