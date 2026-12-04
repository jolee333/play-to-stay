// Play to Stay · plate
// The drawing of one plate, on its own, so the same rules draw a plate in three places: live on the
// projection, frozen into the Album, and on the catalog from the numbers a shared session sends.
// A plate is drawn from a record of the session, never from a picture of it:
//
//   samples  [{ t, drag, dens }]   sampled every dt seconds
//   dt       seconds between samples
//   flicks   [{ t, y, soft }]      when each flick came, where on the screen, how soft the surface was
//   meters   [t]                   when each meter of distance was passed
//   specks   [{ t, dx, y, c }]     a tracer speck for every 300 px of content drawn
//   ball     0..1                  how deep the weight sits
//   colors   [hex]                 the feed's own colors, for the tracer specks (optional)
//
// Everything random in the plate is a fixed hash of what it belongs to (a line, a moment, a flick),
// never a running random stream, so each redraw is identical to the last except for what is new.

const PLATE = (() => {
  const ONSET = 90, FULL = 330;                              // turbulence begins at 1:30 and is full by 5:30
  const PALETTE_FLOW = ['#d6524b', '#f2b84b', '#5a8fd6', '#7cc576', '#c58fe0', '#f28fb2', '#4fc1c9'];
  let seedOf = 0;
  const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + seedOf * 74.7) * 43758.5453; return v - Math.floor(v); };

  // a sampled value at time t, interpolated and smoothed over ±win samples
  function at(rec, t, key, win = 0) {
    const s = rec.samples; if (!s || !s.length) return 0;
    const f = Math.min(s.length - 1, Math.max(0, t / rec.dt));
    win = Math.round(win * 0.25 / rec.dt);                     // the window is set for quarter-second samples; coarser records use fewer
    let sum = 0, n = 0;
    for (let j = -win; j <= win; j++) {
      const i = Math.min(s.length - 1, Math.max(0, Math.floor(f) + j)), i2 = Math.min(s.length - 1, i + 1), r = f - Math.floor(f);
      sum += s[i][key] * (1 - r) + s[i2][key] * r; n++;
    }
    return sum / n;
  }

  // the streamlines around the weight depend only on the frame size and where the weight sits, so they are kept between redraws
  const field = { w: 0, h: 0, by: -1, data: null };
  function streamlines(w, h, by, a, N, xs) {
    if (field.w === w && field.h === h && Math.abs(field.by - by) < 0.5) return field.data;
    const bx = w * 0.3, data = new Float32Array(N * xs.length);
    for (let k = 0; k < N; k++) {
      const psi = -20 + k * (h + 40) / (N - 1) - by, q = Math.abs(psi);
      for (let i = 0; i < xs.length; i++) {
        const X = xs[i] - bx; let lo = Math.sqrt(Math.max(0, a * a - X * X)), hi = 3000;
        for (let it = 0; it < 22; it++) { const m = (lo + hi) / 2; if (m * (1 - a * a / (X * X + m * m)) < q) lo = m; else hi = m; }
        data[k * xs.length + i] = by + (psi >= 0 ? 1 : -1) * (lo + hi) / 2;
      }
    }
    Object.assign(field, { w, h, by, data });
    return data;
  }

  // rec: the session record; T: seconds drawn so far; frozen: a finished plate fills its frame
  function draw(g, w, h, rec, T, seedBase, frozen) {
    seedOf = seedBase;
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const span = frozen ? Math.max(1, T) : Math.max(60, T), N = 64, xs = [];
    for (let x = 0; x <= w; x += 2) xs.push(x);
    const X = t => (t / span) * w;
    // per column: time, drag, floor, turbulence, and the pulse of every flick that column holds
    const col = xs.map(x => {
      // ahead of now, the floor holds its last height and the flow is undisturbed
      const t = (x / w) * span, has = t <= T, tt = Math.min(t, T);
      return { t, has, drag: has ? at(rec, t, 'drag', 2) : 0, floor: h - 6 - h * 0.18 * at(rec, tt, 'dens', 8), tur: has ? Math.min(1, Math.max(0, (t - ONSET) / (FULL - ONSET))) : 0, pulse: 0 };
    });
    for (const f of rec.flicks) {
      const cx = X(f.t), i0 = Math.max(0, Math.floor((cx - 14) / 2)), i1 = Math.min(col.length - 1, Math.ceil((cx + 14) / 2));
      for (let i = i0; i <= i1; i++) { const d = (xs[i] - cx) / 5; col[i].pulse += 7 * Math.exp(-d * d); }
    }
    const dentsByBin = {};
    for (const f of rec.flicks) { const x = X(f.t), b = Math.floor(x / 60); (dentsByBin[b] = dentsByBin[b] || []).push({ x, y: f.y * h, r: 8 + 26 * f.soft }); }
    const a = h * 0.08, bx = w * 0.3, by = Math.round(h * (0.22 + 0.58 * rec.ball));
    const base = streamlines(w, h, by, a, N, xs);
    g.lineWidth = 0.9; g.lineJoin = 'round';
    for (let k = 0; k < N; k++) {
      const yf = -20 + k * (h + 40) / (N - 1), ph = hash(k, 1) * 6.28;
      if (Math.abs(yf - by) < 0.35 * (h + 40) / (N - 1)) continue;   // a line right on the axis would run flat into the weight and fold round it; leave it out
      g.strokeStyle = `rgba(242,242,242,${(0.55 + 0.4 * hash(k, 2)).toFixed(3)})`; g.beginPath();
      for (let i = 0; i < xs.length; i++) {
        const c = col[i], x = xs[i];
        let y = base[k * xs.length + i];
        const near = Math.max(0, (y - h * 0.6) / (h * 0.4));
        y += c.drag * 16 * near * near * Math.sin(c.t * 0.8 + k * 0.2);
        y -= c.pulse * (1 - Math.abs(yf - h / 2) / h);
        const bin = Math.floor(x / 60);
        for (const list of [dentsByBin[bin - 1], dentsByBin[bin], dentsByBin[bin + 1]]) if (list) for (const d of list) {
          const ex = x - d.x, ey = y - d.y, r = Math.hypot(ex, ey); if (r < d.r) y += (ey / (r || 1)) * (d.r - r) * 0.35;
        }
        const tt = c.tur;
        if (tt > 0) {                                                // waves and jitter anchored to moments in time, so they hold still
          y += tt * tt * 26 * (Math.sin(c.t * 0.55 + ph) * 0.6 + Math.sin(c.t * 1.7 + ph * 2) * 0.4);
          if (tt > 0.3) y += (hash(k, Math.round(c.t * 6)) - 0.5) * tt * 9;
        }
        y = Math.min(y, c.floor - 2);
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
    // eddies where the flow has turned, one set per second of the session
    g.lineWidth = 0.8;
    for (let s = Math.ceil(ONSET); s <= T; s++) {
      const tur = Math.min(1, (s - ONSET) / (FULL - ONSET)), x = X(s);
      for (let e = 0; e < tur * 4; e++) {
        const fl = col[Math.min(col.length - 1, Math.round(x / 2))].floor;     // eddies stay above the floor
        const y = hash(s, e + 10) * (fl - 12), r = 2 + hash(s, e + 30) * 8 * tur, a0 = hash(s, e + 50) * 6.28;
        g.strokeStyle = `rgba(242,242,242,${(0.15 + 0.4 * hash(s, e + 70)).toFixed(3)})`; g.beginPath(); g.arc(x, y, r, a0, a0 + 2 + hash(s, e + 90) * 2); g.stroke();
      }
    }
    g.strokeStyle = 'rgba(242,242,242,0.9)'; g.lineWidth = 1.4; g.beginPath();
    col.forEach((c, i) => i ? g.lineTo(xs[i], c.floor) : g.moveTo(xs[i], c.floor)); g.stroke();
    if (rec.started !== false) { g.fillStyle = '#000'; g.beginPath(); g.arc(bx, by, a - 1, 0, 6.283); g.fill(); }
    // smudge: stipple where the finger went, on about a third of the flicks
    g.fillStyle = 'rgba(242,242,242,0.85)';
    rec.flicks.forEach((f, i) => {
      if (hash(i, 7) > 0.35) return;
      const sx = X(f.t), sy = f.y * h;
      for (let k = 0; k < 120; k++) { const rr = 5 * Math.pow(hash(i * 131 + k, 3), 0.7), an = hash(i * 131 + k, 4) * 6.28; g.fillRect(sx + Math.cos(an) * rr, sy + Math.sin(an) * rr - k * 0.3, 1, 1); }
    });
    // pixels drawn: the feed's colors as tracer particles, one set down for every screen consumed
    const src = (rec.colors && rec.colors.length) ? rec.colors : PALETTE_FLOW;
    for (const p of rec.specks) { g.fillStyle = src[Math.floor(p.c * src.length) % src.length]; g.fillRect(X(p.t) + p.dx, p.y * h, 2, 2); }
    // distance: a small bubble at every meter and a larger one every five, like the markers on a marathon course
    g.fillStyle = '#f2f2f2';
    rec.meters.forEach((t, i) => { const major = (i + 1) % 5 === 0; g.beginPath(); g.arc(X(t), h * 0.1, major ? 3.4 : 1.2, 0, 6.283); g.fill(); });
    // now: a thin line at the leading edge while the session is live
    if (!frozen && rec.started !== false && T < span) { g.strokeStyle = 'rgba(242,242,242,0.35)'; g.lineWidth = 1; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(X(T), 0); g.lineTo(X(T), h); g.stroke(); g.setLineDash([]); }
  }

  // a compact copy of the record, small enough to store with every plate and to send when a session is shared:
  // samples averaged to one a second, numbers rounded to what the drawing can show
  function compact(rec) {
    const r = (v, d) => Math.round(v * d) / d, step = Math.max(1, Math.round(1 / rec.dt)), samples = [];
    for (let i = 0; i < rec.samples.length; i += step) {
      const part = rec.samples.slice(i, i + step), n = part.length;
      samples.push({ drag: r(part.reduce((s, q) => s + q.drag, 0) / n, 1000), dens: r(part.reduce((s, q) => s + q.dens, 0) / n, 1000) });
    }
    return {
      v: 1, dt: step * rec.dt, samples,
      flicks: rec.flicks.map(f => ({ t: r(f.t, 100), y: r(f.y, 1000), soft: r(f.soft, 100) })),
      meters: rec.meters.map(t => r(t, 10)),
      specks: rec.specks.map(p => ({ t: r(p.t, 10), dx: r(p.dx, 10), y: r(p.y, 1000), c: r(p.c, 1000) })),
      ball: r(rec.ball, 1000), colors: (rec.colors || []).slice(0, 16)
    };
  }

  return { draw, compact, ONSET, FULL };
})();
