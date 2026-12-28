// Рушій графіка на canvas: свічки, осі, індикатори, малювання, лінії угод.
// скільки точок ставить користувач; path — скільки завгодно, brush — від руки
const NEED = { hray: 1, note: 1, text: 1, pin: 1, long: 1, short: 1, trend: 2, rect: 2, fib: 2, curve: 2, drange: 2, prange: 2, hline: 1, vline: 1 };
const TEXTY = { note: 1, text: 1, pin: 1 };

class Chart {
  // app: { data(), agg(tf), cur(), drawings, prefs, trades(), draft(), tool, … } — див. app.js
  constructor(host, app, tf) {
    this.app = app; this.tf = tf; this.bw = 7; this.right = null; this.auto = true; this.lo = 0; this.hi = 1; this.mouse = null; this.ptr = new Map();
    this.el = document.createElement('div'); this.el.className = 'chart';
    this.cv = document.createElement('canvas'); this.cv.tabIndex = 0; this.cv.setAttribute('role', 'img'); this.cv.setAttribute('aria-label', 'Графік ціни');
    this.lg = document.createElement('div'); this.lg.className = 'legend';
    this.el.append(this.cv, this.lg); host.append(this.el); this.g = this.cv.getContext('2d');
    this.ro = new ResizeObserver(() => this.paint()); this.ro.observe(this.el);
    this.bind();
  }
  destroy() { this.ro.disconnect(); this.el.remove(); this.dead = true; }
  paint() { if (this.raf || this.dead) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }

  // ── дані на момент курсора
  sync() {
    const d = this.app.data(), cur = this.app.cur(), part = this.app.part || 0, key = this.tf + ':' + cur + ':' + part;
    if (this.d === d && this.key === key) return;
    const fresh = this.d !== d || this.vtf !== this.tf, last = this.w ? this.w.n - 1 : 0;
    const following = this.right != null && this.right >= last - 1;
    this.a = this.app.agg(this.tf); this.w = Core.view(d, this.a, cur, part); this.d = d; this.key = key; this.vtf = this.tf; 
    const now = this.w.n - 1;
    if (this.hold != null) { this.right = now + this.hold; this.hold = null; return; } // дані доповнено: вигляд не зсувається
    if (fresh || this.right == null) { this.right = now + 10; this.auto = true; }
    else if (following && now !== last) { if (Math.abs(now - last) > 200) this.right = now + 10; else this.right += now - last; }
    else if (this.right - this.count() > now) this.right = now + 10;
  }
  keep() { if (this.w && this.right != null) this.hold = this.right - (this.w.n - 1); }
  ind(name, warm, f) { return Core.indicator(this.w, name, warm, f); }
  count() { return this.pw / this.bw; }
  goto(t) { this.sync(); this.right = Core.lastLE(this.w.t, t, this.w.n) + this.count() * .4; this.auto = true; this.paint(); }
  reset() { this.right = null; this.bw = 7; this.auto = true; this.key = ''; this.paint(); }

  // ── координати
  x(i) { return this.pw - (this.right - i) * this.bw; }
  ix(x) { return this.right - (this.pw - x) / this.bw; }
  y(p) { return 8 + (this.hi - p) / (this.hi - this.lo) * (this.ph - 16); }
  py(y) { return this.hi - (y - 8) / (this.ph - 16) * (this.hi - this.lo); }
  ti(t) { // час → індекс, за краєм історії продовжуємо сітку
    const w = this.w, ms = this.tf * Core.MIN;
    if (t < w.t[0]) return (t - w.t[0]) / ms;
    const k = Core.lastLE(w.t, t, w.n);
    return k < w.n - 1 ? k : k + Math.floor((t - w.t[k]) / ms);
  }
  it(i) { const w = this.w, ms = this.tf * Core.MIN; i = Math.round(i); return i < 0 ? w.t[0] + i * ms : i < w.n ? w.t[i] : w.t[w.n - 1] + (i - w.n + 1) * ms; }
  // те саме з частками свічки — для пензля
  tf_(t) { const w = this.w, ms = this.tf * Core.MIN; if (t < w.t[0]) return (t - w.t[0]) / ms; const k = Core.lastLE(w.t, t, w.n), f = (t - w.t[k]) / ms; return k + (k < w.n - 1 ? Math.min(.999, f) : f); }
  fit(i) { const k = Math.floor(i); return this.itx(k) + (i - k) * this.tf * Core.MIN; }
  itx(i) { const w = this.w, ms = this.tf * Core.MIN; return i < 0 ? w.t[0] + i * ms : i < w.n ? w.t[i] : w.t[w.n - 1] + (i - w.n + 1) * ms; }
  xy(o) { const T = o.type === 'brush' ? t => this.tf_(t) : t => this.ti(t); return o.pts.map(p => [this.x(T(p.t)), this.y(p.p)]); }
  // магніт: вершина й низ свічки, верх і низ її тіла — найближча до курсора точка
  magnet(x, y) {
    if (!this.app.prefs.magnet || !this.w) return null; const r = this.touch ? 26 : this.app.prefs.magR ?? 16, w = this.w, a = Math.max(0, Math.floor(this.ix(x - r))), b = Math.min(w.n - 1, Math.ceil(this.ix(x + r))); let best = null, d = r;
    const own = Math.round(this.ix(x)), look = i => { for (const k of ['h', 'l', 'o', 'c']) { const p = w[k][i], X = this.x(i), Y = this.y(p), e = Math.hypot(Math.max(0, Math.abs(X - x) - this.bw / 2), Y - y); if (e < d) { d = e; best = { i, p, x: X, y: Y }; } } };
    if (own >= a && own <= b) look(own); if (!best) for (let i = a; i <= b; i++) look(i); return best; // спершу свічка під курсором, потім сусідні
  }
  pt(x, y) { const m = this.magnet(x, y); return m ? { t: this.w.t[m.i], p: m.p } : { t: this.it(this.ix(x)), p: this.round(this.py(y)) }; }
  round(p) { return +p.toFixed(this.d.prec); }
  fmt(p) { return this.app.fmt(p); }
  shown(o) { const t = o.s?.tfs; return !this.app.prefs.hide && (!t || t.includes(this.tf)); } // видимість на цьому таймфреймі

  // ── малювання кадру
  draw() {
    if (!this.app.data()) return;
    const W = this.el.clientWidth, H = this.el.clientHeight, dpr = devicePixelRatio || 1, g = this.g, C = this.app.colors, P = this.app.prefs;
    if (W < 40 || H < 40) return;
    if (this.cv.width !== Math.round(W * dpr) || this.cv.height !== Math.round(H * dpr)) { this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr); }
    this.tags = []; this.btns = []; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    g.font = '500 12px ' + FONT; g.textBaseline = 'middle';
    this.W = W; this.H = H;
    const subs = ['rsi', 'macd'].filter(k => P.ind[k]), sh = subs.length ? Math.min(96, H * .2) : 0;
    this.axW = Math.max(56, g.measureText(this.fmt(this.app.data().h[this.app.cur()])).width + 18);
    this.pw = W - this.axW; this.ph = H - 26 - sh * subs.length;
    this.sync();
    const w = this.w, a = Math.max(0, Math.floor(this.ix(0))), b = Math.min(w.n - 1, Math.ceil(this.ix(this.pw)));
    this.vis = [a, b];
    if (this.auto && b >= a) {
      let lo = Infinity, hi = -Infinity;
      for (let i = a; i <= b; i++) { if (w.l[i] < lo) lo = w.l[i]; if (w.h[i] > hi) hi = w.h[i]; }
      const pad = (hi - lo || hi * .001) * .1; this.lo = lo - pad; this.hi = hi + pad;
    }
    g.save(); g.beginPath(); g.rect(0, 0, this.pw, H - 26); g.clip();
    if (this.tf <= 60) this.hours(a, b);
    const ticks = this.priceTicks(), times = this.timeTicks(a);
    if (P.grid) { g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath();
    for (const p of ticks) { const y = Math.round(this.y(p)) + .5; g.moveTo(0, y); g.lineTo(this.pw, y); }
    for (const q of times) { const x = Math.round(q.x) + .5; g.moveTo(x, 0); g.lineTo(x, H - 26); }
    g.stroke(); }
    g.save(); g.beginPath(); g.rect(0, 0, this.pw, this.ph); g.clip();
    if (P.ind.vol) this.volume(a, b);
    this.candles(a, b); this.overlays(a, b); this.closedTrades();
    for (const o of this.app.drawings()) if (this.shown(o)) this.shape(o, o === this.app.sel);
    if (this.temp) this.shape(this.temp, true);
    g.restore();
    subs.forEach((k, j) => this.sub(k, this.ph + sh * j, sh, a, b));
    g.restore();
    // осі
    this.span();
    g.fillStyle = C.dim; g.textAlign = 'left';
    this.ticks = ticks;
    g.textAlign = 'center';
    for (const q of times) { g.fillStyle = q.big ? C.ink : C.dim; g.fillText(q.s, q.x, H - 12); }
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(this.pw + .5, 0); g.lineTo(this.pw + .5, H); g.moveTo(0, H - 25.5); g.lineTo(W, H - 25.5); g.stroke();
    this.lines(); const lc = w.c[w.n - 1]; this.tag(lc, lc >= w.o[w.n - 1] ? C.up : C.dn, 2); this.flush();
    this.newsRow(a); this.cross(); const nh = this.mouse && this.newsAt(this.mouse); if (nh) this.newsTip(nh); this.legend();
  }
  priceTicks() {
    const raw = (this.hi - this.lo) / Math.max(2, this.ph / 56), e = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].find(k => k * e >= raw) * e, r = [];
    for (let i = Math.ceil(this.lo / s); i * s < this.hi && r.length < 60; i++) if (this.y(i * s) > 8 && this.y(i * s) < this.ph - 6) r.push(i * s);
    return r;
  }
  timeTicks(a) {
    const U = [5, 15, 30, 60, 120, 240, 480, 720, 1440, 2880, 10080, 43200, 129600, 525600], u = U.find(k => k / this.tf * this.bw >= 74 && k >= this.tf) || 525600, r = [];
    const off = this.app.tz, key = t => { t += off(t); if (u < 43200) return u === 10080 ? Core.bucket(t, u) : Math.floor(t / (u * Core.MIN)); const d = new Date(t), m = d.getUTCFullYear() * 12 + d.getUTCMonth(); return Math.floor(m / (u === 43200 ? 1 : u === 129600 ? 3 : 12)); };
    const end = Math.ceil(this.ix(this.pw)); let prev = key(this.it(a - 1)), lx = -99;
    for (let i = a; i <= end; i++) {
      const t = this.it(i), k = key(t); if (k === prev) continue; prev = k;
      const x = this.x(i); if (x - lx < 56 || x < 20 || x > this.pw - 20) continue; lx = x;
      const s = new Date(t + off(t)), y = new Date(this.it(i - 1) + off(t)), day = s.getUTCDate() !== y.getUTCDate() || u >= 1440;
      r.push({ x, big: day, s: u >= 525600 ? String(s.getUTCFullYear()) : u >= 43200 ? MON[s.getUTCMonth()] + (s.getUTCMonth() < 3 ? ' ' + s.getUTCFullYear() : '') : day ? s.getUTCDate() + ' ' + MON[s.getUTCMonth()] : p2(s.getUTCHours()) + ':' + p2(s.getUTCMinutes()) });
    }
    return r;
  }
  hours(a, b) { // обрані користувачем години, у часовому поясі графіка
    const g = this.g, C = this.app.colors, on = this.app.bands().filter(h => h.on && h.a !== h.b);
    on.forEach((h, j) => {
      let s = -1; const inside = i => bandAt(h, this.w.t[i]);
      for (let i = a; i <= b + 1; i++) {
        const z = i <= b && inside(i) && (s < 0 || this.w.t[i] - this.w.t[i - 1] < 720 * Core.MIN); if (z === s >= 0) continue; if (z) { s = i; continue; }
        const x = this.x(s - .5), w = this.x(i - .5) - x; g.fillStyle = h.c; if (this.app.prefs.bandFill) { g.globalAlpha = .12; g.fillRect(x, 0, w, this.ph); g.globalAlpha = 1; } g.fillRect(x, this.ph - 4 - j * 5, w, 3);
        if (w > g.measureText(h.n).width + 10) { g.fillStyle = C.ink; g.textAlign = 'left'; g.fillText(h.n, x + 5, this.ph - 28 - j * 15); } s = -1; if (i <= b && inside(i)) s = i;
      }
    });
  }
  candles(a, b) {
    const g = this.g, w = this.w, C = this.app.colors, bw = this.bw, body = Math.max(1, Math.round(bw * .8)), edge = body >= 5;
    g.fillStyle = C.edge; for (let i = a; i <= b; i++) { const h = this.y(w.h[i]); g.fillRect(Math.round(this.x(i)), h, 1, Math.max(1, this.y(w.l[i]) - h)); }
    if (bw <= 2.5) { for (let i = a; i <= b; i++) { g.fillStyle = w.c[i] >= w.o[i] ? C.up : C.dn; const t = this.y(Math.max(w.o[i], w.c[i])); g.fillRect(Math.round(this.x(i)), t, 1, Math.max(1, this.y(Math.min(w.o[i], w.c[i])) - t)); } return; }
    for (let i = a; i <= b; i++) {
      const up = w.c[i] >= w.o[i], x = Math.round(this.x(i)) - (body >> 1), t = Math.round(this.y(Math.max(w.o[i], w.c[i]))), h = Math.max(1, Math.round(this.y(Math.min(w.o[i], w.c[i]))) - t);
      g.fillStyle = edge || h < 2 ? C.edge : up ? C.up : C.dn; g.fillRect(x, t, body, h); if (edge && h > 2) { g.fillStyle = up ? C.up : C.dn; g.fillRect(x + 1, t + 1, body - 2, h - 2); }
    }
  }
  volume(a, b) {
    const g = this.g, w = this.w, C = this.app.colors; let m = 0; for (let i = a; i <= b; i++) m = Math.max(m, w.v[i]); if (!m) return;
    g.globalAlpha = .22; const bw = Math.max(1, this.bw * .72), H = this.ph * .16;
    for (let i = a; i <= b; i++) { const h = w.v[i] / m * H; g.fillStyle = w.c[i] >= w.o[i] ? C.up : C.dn; g.fillRect(this.x(i) - bw / 2, this.ph - h, bw, h); }
    g.globalAlpha = 1;
  }
  poly(arr, a, b, col, Y = p => this.y(p), lw = 1.5) {
    const g = this.g; g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); let on = false;
    for (let i = a; i <= b; i++) { if (!Number.isFinite(arr[i])) { on = false; continue; } const x = this.x(i), y = Y(arr[i]); on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; }
    g.stroke(); g.lineWidth = 1;
  }
  series() { // накладні індикатори: [назва, колір, значення]
    const I = this.app.prefs.ind, L = this.app.prefs.len, w = this.w, S = this.app.colors.s, r = [];
    ['ema1', 'ema2', 'ema3'].forEach((k, j) => { if (I[k]) r.push(['EMA ' + L[k], S[j], this.ind(k + L[k], L[k] * 20, q => Core.ema(q.c, L[k]))]); });
    if (I.sma) r.push(['SMA ' + L.sma, S[3], this.ind('sma' + L.sma, L.sma, q => Core.sma(q.c, L.sma))]);
    if (I.vwap && this.tf < 1440) r.push(['VWAP', S[4], this.ind('vwap', 1500, q => Core.vwap(q))]);
    return r;
  }
  overlays(a, b) {
    const { ind: I, len: L } = this.app.prefs, C = this.app.colors, from = Math.max(0, a - 1);
    if (I.bb) { const q = this.ind('bb' + L.bb, L.bb, w => Core.bb(w.c, L.bb, 2)); for (const k of ['up', 'dn']) this.poly(q[k], from, b, C.dim, undefined, 1); this.g.setLineDash([3, 3]); this.poly(q.mid, from, b, C.dim, undefined, 1); this.g.setLineDash([]); }
    for (const [, c, v] of this.series()) this.poly(v, from, b, c);
  }
  sub(k, top, h, a, b) {
    const g = this.g, C = this.app.colors, L = this.app.prefs.len;
    g.save(); g.beginPath(); g.rect(0, top, this.pw, h); g.clip(); g.fillStyle = C.bg; g.fillRect(0, top, this.pw, h);
    g.strokeStyle = C.line; g.beginPath(); g.moveTo(0, top + .5); g.lineTo(this.pw, top + .5); g.stroke();
    let label;
    if (k === 'rsi') {
      const r = this.ind('rsi' + L.rsi, L.rsi * 30, w => Core.rsi(w.c, L.rsi)), Y = v => top + 6 + (100 - v) / 100 * (h - 12);
      g.fillStyle = C.plane; g.globalAlpha = .6; g.fillRect(0, Y(70), this.pw, Y(30) - Y(70)); g.globalAlpha = 1;
      this.poly(r, a, b, C.s[0], Y); const v = r[Math.min(b, this.hover() ?? b)]; label = `RSI ${L.rsi}  ${Number.isFinite(v) ? v.toFixed(1) : '—'}`;
    } else {
      const q = this.ind('macd', 600, w => Core.macd(w.c)); let m = 0;
      for (let i = a; i <= b; i++) for (const z of [q.m[i], q.s[i], q.h[i]]) if (Number.isFinite(z)) m = Math.max(m, Math.abs(z));
      const Y = v => top + h / 2 - v / (m || 1) * (h / 2 - 8), bw = Math.max(1, this.bw * .6);
      g.globalAlpha = .4; for (let i = a; i <= b; i++) if (Number.isFinite(q.h[i])) { g.fillStyle = q.h[i] >= 0 ? C.up : C.dn; g.fillRect(this.x(i) - bw / 2, Math.min(Y(0), Y(q.h[i])), bw, Math.max(1, Math.abs(Y(q.h[i]) - Y(0)))); } g.globalAlpha = 1;
      this.poly(q.m, a, b, C.s[0], Y); this.poly(q.s, a, b, C.s[1], Y); label = 'MACD 12 26 9';
    }
    g.fillStyle = C.ink; g.textAlign = 'left'; g.fillText(label, 10, top + 13); g.restore();
  }
  // ── позначки ціни на шкалі: збираються за кадр, потім розсуваються, щоб не перекривались
  tag(p, bg, pri = 0) { const y = this.y(p); if (y >= 0 && y <= this.ph) this.tags.push({ y, s: this.fmt(p), bg, pri }); }
  flush() {
    const T = this.tags.sort((a, b) => a.y - b.y), n = 21, uniq = T.filter((t, i) => !T.some((z, j) => j !== i && z.s === t.s && (z.pri > t.pri || z.pri === t.pri && j > i)));
    for (const t of uniq) t.Y = t.y; // сусідні мітки збираються в групи навколо спільного центру
    const G = []; for (const t of uniq) { let g = { L: [t], c: t.y }; while (G.length && G[G.length - 1].c + G[G.length - 1].L.length * n / 2 > g.c - g.L.length * n / 2) { const h = G.pop(); g = { L: [...h.L, ...g.L] }; g.c = g.L.reduce((a, z) => a + z.y, 0) / g.L.length; } G.push(g); }
    this.g.fillStyle = this.app.colors.dim; this.g.textAlign = 'left'; for (const p of this.ticks) { const y = this.y(p); if (!G.some(g => Math.abs(y - g.c) < g.L.length * n / 2 + 7)) this.g.fillText(this.fmt(p), this.pw + 8, y); }
    for (const g of G) g.L.forEach((t, i) => this.label(Math.max(10, Math.min(this.ph - 10, g.c + (i - (g.L.length - 1) / 2) * n)), t.s, t.bg));
  }
  label(y, s, bg, fg = this.app.contrast(bg)) { const g = this.g; g.fillStyle = bg; this.rr(this.pw + 3, Math.round(y) - 10, this.axW - 6, 20, 5); g.fill(); g.fillStyle = fg; g.textAlign = 'left'; g.fillText(s, this.pw + 8, Math.round(y) + .5); }
  // натискна кнопка на полотні
  button(s, x, y, bg, run) { const g = this.g, w = g.measureText(s).width + 20; x = Math.min(x, this.pw - w - 6); g.setLineDash([]); g.fillStyle = bg; this.rr(x, y - 13, w, 26, 8); g.fill(); g.fillStyle = this.app.contrast(bg); g.textAlign = 'left'; g.fillText(s, x + 10, y + .5); this.btns.push({ x, y: y - 13, w, h: 26, run }); }
  btnAt(m) { return this.btns?.find(b => m.x >= b.x && m.x <= b.x + b.w && m.y >= b.y && m.y <= b.y + b.h); }
  rr(x, y, w, h, r) { const g = this.g; g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, Math.abs(w) / 2, h / 2)); }
  span() { // смуга на шкалах біля виділеної фігури
    const o = this.app.sel, g = this.g, C = this.app.colors; if (!o || !this.shown(o) || o.pts.length < 2) return; const q = this.xy(o), X = q.map(z => z[0]), Y = q.map(z => z[1]), a = Math.max(0, Math.min(...Y)), b = Math.min(this.ph, Math.max(...Y)), l = Math.max(0, Math.min(...X)), r = Math.min(this.pw, Math.max(...X));
    g.fillStyle = rgba(C.acc, .3); if (b > a) g.fillRect(this.pw + 1, a, this.axW, b - a); if (r > l) g.fillRect(l, this.H - 25, r - l, 25);
    if (this.app.prefs.labels && !/brush|path|long|short|pos/.test(o.type)) for (const z of o.pts) this.tag(z.p, C.acc, 1);
  }

  // ── угоди
  closedTrades() {
    const g = this.g, C = this.app.colors, now = this.w.t[this.w.n - 1] + this.tf * Core.MIN;
    for (const o of this.app.trades()) {
      if (o.tF == null || o.tF > now) continue;
      const x = this.x(this.ti(o.tF)), y = this.y(o.entry), c = o.side > 0 ? C.gain : C.loss;
      if (o.tX != null && o.tX <= now) {
        const X = this.x(this.ti(o.tX)), Y = this.y(o.exit); if (Math.max(x, X) < -20 || Math.min(x, X) > this.pw + 20) continue;
        g.strokeStyle = C.ink; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); g.setLineDash([]);
        g.fillStyle = C.bg; g.strokeStyle = C.ink; g.lineWidth = 1.5; g.beginPath(); g.arc(X, Y, 4, 0, 7); g.fill(); g.stroke(); g.lineWidth = 1;
      }
      g.fillStyle = c; g.strokeStyle = C.bg; g.beginPath(); const s = o.side > 0 ? 1 : -1; g.moveTo(x, y); g.lineTo(x - 6, y + 11 * s); g.lineTo(x + 6, y + 11 * s); g.closePath(); g.fill(); g.stroke();
    }
  }
  tradeLines() { // [{p, label, color, dash, o, k}] — k є в тих, що тягнуться
    const C = this.app.colors, r = [], push = (o, draft) => {
      const c = o.side > 0 ? C.gain : C.loss, e = o.entry ?? o.price, pr = p => this.app.moneyAt(o, p), q = this.app.lots(o.qty);
      if (e != null) r.push({ p: e, q, label: o.tF != null ? pr(this.w.c[this.w.n - 1]) : (o.side > 0 ? 'Купити' : 'Продати') + ', ' + { market: 'ринок', limit: 'ліміт', stop: 'стоп' }[o.type], color: o.tF != null ? c : C.acc, dash: o.tF == null, o, k: o.tF == null && (draft || o.type !== 'market') ? 'price' : null, x: () => this.app.drop(o, o.tF != null ? 'close' : 'drop') });
      if (o.sl != null) r.push({ p: o.sl, q, label: pr(o.sl), color: C.loss, dash: true, o, k: 'sl', x: () => this.app.drop(o, 'sl') });
      if (o.tp != null) r.push({ p: o.tp, q, label: pr(o.tp), color: C.gain, dash: true, o, k: 'tp', x: () => this.app.drop(o, 'tp') });
    };
    for (const o of this.app.trades()) if (!Core.isClosed(o)) push(o); const d = this.app.draft(); if (d) push(d, true);
    return r;
  }
  lines() {
    const g = this.g, C = this.app.colors;
    const L = this.tradeLines(), busy = this.btns.map(b => ({ ...b })); // спершу всі лінії, потім підписи: близькі стають поруч, а не один на одного
    for (const l of L) {
      const y = Math.round(this.y(l.p)) + .5; if (y < 0 || y > this.ph) continue;
      g.strokeStyle = l.color; g.setLineDash(l.dash ? [6, 4] : []); g.beginPath(); g.moveTo(0, y); g.lineTo(this.pw, y); g.stroke(); g.setLineDash([]); this.tag(l.p, l.color, 3);
    }
    for (const l of L) {
      const y = Math.round(this.y(l.p)) + .5; if (y < 0 || y > this.ph) continue; const d = this.app.contrast(l.color);
      const a = g.measureText(l.q).width + 14, b = g.measureText(l.label).width + 14, w = a + b + 22; let x = this.pw - w - 12; for (let n = 0; n < 12; n++) { const h = busy.find(r => x < r.x + r.w + 4 && x + w + 4 > r.x && y - 11 < r.y + r.h && y + 11 > r.y); if (!h) break; x = h.x - w - 6; } if (x < 70) x = this.pw - w - 12; busy.push({ x, y: y - 11, w, h: 22 }); g.fillStyle = l.color; this.rr(x, y - 11, w, 22, 6); g.fill(); g.fillStyle = d; g.textAlign = 'left'; g.fillText(l.q, x + 7, y + .5); g.fillText(l.label, x + a + 7, y + .5);
      g.strokeStyle = d; g.globalAlpha = .35; g.beginPath(); g.moveTo(x + a, y - 11); g.lineTo(x + a, y + 11); g.moveTo(x + a + b, y - 11); g.lineTo(x + a + b, y + 11); g.stroke(); g.globalAlpha = 1; const k = x + a + b + 11; g.lineWidth = 1.5; g.beginPath(); g.moveTo(k - 3.5, y - 3.5); g.lineTo(k + 3.5, y + 3.5); g.moveTo(k + 3.5, y - 3.5); g.lineTo(k - 3.5, y + 3.5); g.stroke(); g.lineWidth = 1; this.btns.push({ x: x + a + b, y: y - 11, w: 22, h: 22, run: l.x });
    }
  }

  // ── новини: позначки над шкалою часу; факт видно лише тоді, коли він уже вийшов
  newsRow(a) {
    this.news = []; const N = this.app.news(), g = this.g, C = this.app.colors; if (!N?.length) return; const t0 = this.it(a), t1 = this.it(Math.ceil(this.ix(this.pw))), at = Core.lastLE(N.t, t0 - 1) + 1, m = new Map();
    for (let i = at; i < N.length && N[i].t * 1000 <= t1; i++) { const k = this.ti(N[i].t * 1000); if (!m.has(k)) m.set(k, []); m.get(k).push(N[i]); }
    const y = this.H - 26 - 11; let px = -99;
    for (const [i, L] of m) { const x = this.x(i); if (x < 4 || x > this.pw - 4) continue; const I = Math.max(...L.map(e => e.i)); if (x - px < 9 && this.news.length) { const q = this.news[this.news.length - 1]; q.L.push(...L); q.I = Math.max(q.I, I); continue; } px = x; this.news.push({ x, y, L: [...L], I }); }
    for (const q of this.news) { g.fillStyle = NEWS[q.I][1]; g.strokeStyle = C.bg; g.lineWidth = 1.5; g.beginPath(); g.moveTo(q.x, y - 6); g.lineTo(q.x + 6, y); g.lineTo(q.x, y + 6); g.lineTo(q.x - 6, y); g.closePath(); g.fill(); g.stroke(); } g.lineWidth = 1;
  }
  newsAt(m) { return this.news?.find(q => Math.abs(q.x - m.x) < 8 && Math.abs(q.y - m.y) < 9); }
  newsTip(q) {
    const g = this.g, C = this.app.colors, now = this.app.now(), L = [...q.L].sort((a, b) => b.i - a.i || a.t - b.t), S = L.slice(0, 7).map(e => ({ e, s: `${this.app.when(e.t * 1000).slice(-5)}  ${e.c}  ${e.n}`, d: [e.a && e.t * 1000 <= now ? 'факт ' + e.a : '', e.f && 'прогноз ' + e.f, e.p && 'було ' + e.p].filter(Boolean).join('   ') })); if (L.length > 7) S.push({ s: `ще ${L.length - 7}, натисніть, щоб побачити всі`, d: '' });
    const w = Math.max(...S.map(z => Math.max(g.measureText(z.s).width, g.measureText(z.d).width))) + 34, h = S.reduce((a, z) => a + (z.d ? 36 : 21), 0) + 14, x = Math.max(6, Math.min(this.pw - w - 6, q.x - w / 2)); let y = q.y - 14 - h; g.fillStyle = C.ink; this.rr(x, y, w, h, 10); g.fill(); y += 7; g.textAlign = 'left';
    for (const z of S) { if (z.e) { g.fillStyle = NEWS[z.e.i][1]; g.beginPath(); g.arc(x + 13, y + 11, 4, 0, 7); g.fill(); } g.fillStyle = C.bg; g.fillText(z.s, x + 24, y + 11); if (z.d) { g.globalAlpha = .7; g.fillText(z.d, x + 24, y + 26); g.globalAlpha = 1; } y += z.d ? 36 : 21; }
  }

  // ── фігури
  shape(o, sel) {
    const g = this.g, C = this.app.colors, T = o.type, s = STY(o), q = this.xy(o), [x, y] = q[0], [X, Y] = q[1] || q[0], hot = sel || o === this.app.hov, lab = this.app.prefs.labels && s.lab !== 0, tags = this.app.prefs.labels && s.tag, base = s.col ?? C.draw, col = rgba(base, s.a), tint = (k, a = s[ALPHA[k]]) => rgba(TINT(s, k, C), a);
    const pen = (c = col, w = s.w, d = s.d) => { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(DASH(d, w)); }, sharp = v => Math.round(v) + (s.w % 2 ? .5 : 0);
    pen(); g.fillStyle = col; g.textAlign = 'left'; g.lineJoin = 'round'; g.lineCap = s.d ? 'butt' : 'round';
    const seg = (a, b, c, d) => { if (a === c) a = c = sharp(a); if (b === d) b = d = sharp(b); g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }, run = () => { g.beginPath(); q.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.stroke(); };
    const head = (a, b, c, d) => { const r = Math.atan2(d - b, c - a), n = 8 + s.w * 1.5; g.setLineDash([]); g.beginPath(); g.moveTo(c - n * Math.cos(r - .5), d - n * Math.sin(r - .5)); g.lineTo(c, d); g.lineTo(c - n * Math.cos(r + .5), d - n * Math.sin(r + .5)); g.stroke(); g.setLineDash(DASH(s.d, s.w)); };
    const ends = L => { const n = L.length; if (n < 2) return; const e = (k, a, b) => { if (k === 1) head(...a, ...b); if (k === 2) { g.setLineDash([]); g.fillStyle = C.bg; g.beginPath(); g.arc(...b, 3 + s.w * .7, 0, 7); g.fill(); g.stroke(); g.setLineDash(DASH(s.d, s.w)); } }; e(s.e1, L[1], L[0]); e(s.e2, L[n - 2], L[n - 1]); };
    const box = (c, y1 = y, y2 = Y) => { g.fillStyle = c; g.fillRect(x, y1, X - x, y2 - y1); };
    if (T === 'hline' || T === 'hray') { seg(T === 'hray' ? x : 0, y, this.pw, y); if (tags) this.tag(o.pts[0].p, base); this.words(o, s, [T === 'hray' ? x : 0, y], [this.pw, y]); }
    if (T === 'vline') seg(x, 0, x, this.ph);
    if (T === 'trend') { seg(x, y, X, Y); ends(q); this.words(o, s, ...(x <= X ? [q[0], q[1]] : [q[1], q[0]])); }
    if (T === 'ray') seg(x, y, ...this.rayEnd(x, y, X, Y));
    if (T === 'rect') { box(tint('fill')); const a = sharp(x), b = sharp(y); if (s.w && s.a) g.strokeRect(a, b, sharp(X) - a, sharp(Y) - b); this.inside(o, s, Math.min(x, X), Math.min(y, Y), Math.abs(X - x), Math.abs(Y - y)); }
    if (T === 'path') { run(); ends(q); }
    if (T === 'brush') run();
    if (T === 'curve') { const c = this.ctrl(q); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(...c, X, Y); g.stroke(); }
    if (T === 'fib') {
      const [a, b] = o.pts, l = s.ext === 'both' ? 0 : Math.min(x, X), r = s.ext ? this.pw : Math.max(x, X, l + 40), L = s.lv.filter(v => v.on).map(v => ({ ...v, y: this.y(b.p + (a.p - b.p) * v.v), p: b.p + (a.p - b.p) * v.v })).sort((m, n) => m.v - n.v), lc = v => v.c ?? base;
      if (s.bands) L.forEach((v, i) => { if (i) { g.fillStyle = rgba(lc(v), s.fa); g.fillRect(l, v.y, r - l, L[i - 1].y - v.y); } });
      if (s.tlon) { pen(tint('tl'), 1, 1); seg(x, y, X, Y); }
      for (const v of L) { const c = rgba(lc(v), v.a * s.a); pen(c); seg(l, v.y, r, v.y); if (lab) { g.fillStyle = C.ink; g.textAlign = 'left'; g.fillText(`${v.v}  ${this.fmt(v.p)}`, s.ext ? l + 8 : r + 6, v.y - (s.ext ? 9 : 0)); } }
    }
    if (T === 'drange') { const m = (y + Y) / 2, [a, b] = o.pts, n = this.ti(b.t) - this.ti(a.t), h = Math.abs(b.t - a.t) / 36e5; box(tint('fill')); seg(x, y, x, Y); seg(X, y, X, Y); seg(x, m, X, m); head(x, m, X, m); if (lab) this.pill(`${n} бар.  ${h >= 48 ? (h / 24).toFixed(1) + ' дн' : +h.toFixed(1) + ' год'}`, (x + X) / 2, Math.max(y, Y) + 16, base); this.under(o, s, (x + X) / 2, Math.max(y, Y) + 30); }
    if (T === 'prange') { const m = (x + X) / 2, [a, b] = o.pts, d = b.p - a.p, c = base; box(tint('fill')); seg(x, y, X, y); seg(x, Y, X, Y); seg(m, y, m, Y); head(m, y, m, Y); const at = Y + (d >= 0 ? -16 : 16); if (lab) this.pill(`${d >= 0 ? '+' : '−'}${this.fmt(Math.abs(d))}  ${(d / a.p * 100).toFixed(2)}%  ${this.app.pips(d)}`.trim(), m, at, c); this.under(o, s, m, d >= 0 ? at - 16 - this.lines_(o, s).length * s.ts * 1.3 : at + 14); }
    if (TEXTY[T]) {
      const [bx, by, bw, bh, ls] = this.box(o, x, y); g.setLineDash([]);
      if (T !== 'text') { g.fillStyle = tint('bg'); pen(tint('bd'), s.w, s.d); this.rr(bx, by, bw, bh, 7); if (T === 'note') { g.moveTo(bx + 1, by + bh - 14); g.lineTo(x, y); g.lineTo(bx + 14, by + bh - 1); } g.fill(); this.rr(bx, by, bw, bh, 7); g.stroke(); if (T === 'note') { g.beginPath(); g.moveTo(bx + 1, by + bh - 8); g.lineTo(x, y); g.lineTo(bx + 12, by + bh); g.stroke(); } else seg(x, by + bh, x, y); }
      g.setLineDash([]); g.font = this.font(s); g.fillStyle = T === 'text' ? tint('tc') : rgba(s.tc ?? this.app.contrast(TINT(s, 'bg', C)), s.ta); g.textAlign = 'left'; ls.forEach((l, i) => g.fillText(l, bx + 9, by + 7 + s.ts * 1.3 * (i + .5))); g.font = this.font();
    }
    if (o.pts.length === 3 && /long|short|pos/.test(T)) {
      s.loss ??= C.dn; const [e, t, l] = o.pts, ty = q[1][1], sy = q[2][1], w = X - x, K = this.app.pos(o); g.setLineDash([]);
      box(rgba(s.gain, s.ga), y, ty); box(rgba(s.loss, s.la), y, sy); pen(); seg(x, y, X, y); g.setLineDash([]); if (tags) { this.tag(t.p, s.gain); this.tag(l.p, s.loss); }
      if (lab && s.lab !== 'off' && (hot || s.lab === 'on')) {
        const m = x + w / 2, r = this.result(o), d = p => `${this.fmt(Math.abs(p - e.p))} (${(Math.abs(p - e.p) / e.p * 100).toFixed(2)}%) ${this.app.pips(p - e.p)}`.trim();
        this.pill(`Ціль ${d(t.p)}, рахунок ${K.win}`, m, ty + (ty < y ? -14 : 14), s.gain); this.pill(`Стоп ${d(l.p)}, рахунок ${K.lose}`, m, sy + (sy < y ? -14 : 14), s.loss);
        this.pill([`${r.why} ${this.app.pnlAt(o, r.p)}, розмір ${K.qty}`, `Ризик до прибутку 1 : ${K.rr}`], m, y + (sy > y ? 24 : -24), r.p * K.side >= e.p * K.side ? s.gain : s.loss);
      }
    }
    if (sel && o.pts.length === 3 && /long|short|pos/.test(T) && !this.app.ordered(o)) this.button('Поставити ордер', Math.max(x, X) + 12, y, C.acc, () => this.app.quick(o));
    g.setLineDash([]);
    if (o.al) { const bx = T === 'trend' ? (x + X) / 2 : this.pw - 14, by = T === 'trend' ? (y + Y) / 2 : y; g.fillStyle = C.acc; g.beginPath(); g.arc(bx, by, 7, 0, 7); g.fill(); g.strokeStyle = this.app.contrast(C.acc); g.lineWidth = 1.5; g.beginPath(); g.moveTo(bx, by - 3.5); g.lineTo(bx, by); g.lineTo(bx + 2.5, by + 1.5); g.stroke(); }
    if (sel) for (const [a, b] of this.handles(o)) { g.fillStyle = C.bg; g.strokeStyle = C.acc; g.lineWidth = 2; g.beginPath(); o.lock ? g.rect(a - 3, b - 3, 6, 6) : g.arc(a, b, 5, 0, 7); g.fill(); g.stroke(); }
    g.lineWidth = 1; g.lineJoin = 'miter'; g.lineCap = 'butt'; g.textAlign = 'left';
  }
  // чим закінчилась намальована позиція на видимій історії; стоп перевіряється першим
  result(o) {
    const w = this.w, [e, t, l] = o.pts, up = t.p >= e.p, to = Math.min(w.n - 1, this.ti(Math.max(t.t, e.t)));
    for (let i = Math.max(0, this.ti(e.t)) + 1; i <= to; i++) { if (up ? w.l[i] <= l.p : w.h[i] >= l.p) return { p: l.p, why: 'Стоп' }; if (up ? w.h[i] >= t.p : w.l[i] <= t.p) return { p: t.p, why: 'Ціль' }; }
    return { p: w.c[Math.max(0, to)], why: 'Зараз' };
  }
  font(s) { return (s ? `${s.ti ? 'italic ' : ''}${s.tb ? 700 : 500} ${s.ts}px` : '500 12px') + ' ' + FONT; }
  lines_(o, s) { // рядки тексту фігури, з перенесенням за словами
    if (!o.text) return []; const L = o.text.split('\n'); if (!TEXTY[o.type] || !s.wrap) return L; const g = this.g, r = []; g.font = this.font(s); const max = s.ts * 18;
    for (const l of L) { let c = ''; for (const w of l.split(' ')) { const n = c ? c + ' ' + w : w; if (c && g.measureText(n).width > max) { r.push(c); c = w; } else c = n; } r.push(c); } g.font = this.font(); return r;
  }
  words(o, s, [x, y], [X, Y]) { // текст уздовж лінії
    const L = this.lines_(o, s); if (!L.length) return; const g = this.g, lh = s.ts * 1.3, len = Math.hypot(X - x, Y - y), k = s.th === 'left' ? 0 : s.th === 'center' ? .5 : 1, pad = [8, 0, -8][k * 2];
    g.save(); g.setLineDash([]); g.translate(x, y); g.rotate(Math.atan2(Y - y, X - x)); g.font = this.font(s); g.fillStyle = rgba(TINT(s, 'tc', this.app.colors), s.ta); g.textAlign = ['left', 'center', 'right'][k * 2];
    const top = s.tv === 'top' ? -L.length * lh - 3 : s.tv === 'bottom' ? 4 : -L.length * lh / 2; if (s.tv === 'middle') { const w = Math.max(...L.map(l => g.measureText(l).width)) + 10, a = len * k + pad; g.save(); g.fillStyle = this.app.colors.bg; g.fillRect(a - w * k + (k - .5) * 10, top, w, L.length * lh); g.restore(); }
    L.forEach((l, i) => g.fillText(l, len * k + pad, top + lh * (i + .5))); g.restore();
  }
  inside(o, s, x, y, w, h) {
    const L = this.lines_(o, s); if (!L.length) return; const g = this.g, lh = s.ts * 1.3, k = s.th === 'left' ? 0 : s.th === 'center' ? .5 : 1, H = L.length * lh, top = s.tv === 'top' ? y + 6 : s.tv === 'bottom' ? y + h - H - 6 : s.tv === 'above' ? y - H - 4 : y + (h - H) / 2;
    g.font = this.font(s); g.fillStyle = rgba(TINT(s, 'tc', this.app.colors), s.ta); g.textAlign = ['left', 'center', 'right'][k * 2]; L.forEach((l, i) => g.fillText(l, x + 8 + (w - 16) * k, top + lh * (i + .5))); g.font = this.font(); g.textAlign = 'left';
  }
  under(o, s, x, y) { const L = this.lines_(o, s), g = this.g; if (!L.length) return; g.font = this.font(s); g.fillStyle = rgba(TINT(s, 'tc', this.app.colors), s.ta); g.textAlign = 'center'; L.forEach((l, i) => g.fillText(l, x, y + s.ts * 1.3 * (i + .5))); g.font = this.font(); g.textAlign = 'left'; }
  box(o, x, y) { const g = this.g, s = STY(o), ls = o.text ? this.lines_(o, s) : ['Текст']; g.font = this.font(s); const w = Math.max(...ls.map(l => g.measureText(l).width)) + 18, h = ls.length * s.ts * 1.3 + 14; g.font = this.font(); return o.type === 'text' ? [x, y - h / 2, w, h, ls] : o.type === 'pin' ? [x - w / 2, y - h - 34, w, h, ls] : [x + 16, y - h - 16, w, h, ls]; }
  // крива проходить через третю точку
  ctrl(q) { const [a, b] = q, m = q[2] || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - Math.hypot(b[0] - a[0], b[1] - a[1]) * .18]; return [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2]; }
  pill(s, x, y, bg) { const g = this.g, L = [].concat(s), w = Math.max(...L.map(l => g.measureText(l).width)) + 16, h = L.length * 16 + 5; g.setLineDash([]); g.fillStyle = bg; this.rr(x - w / 2, y - h / 2, w, h, 5); g.fill(); g.fillStyle = this.app.contrast(bg); g.textAlign = 'center'; L.forEach((l, i) => g.fillText(l, x, y + (i - (L.length - 1) / 2) * 16 + .5)); g.textAlign = 'left'; }
  rayEnd(x, y, X, Y) { if (X === x && Y === y) return [x, y]; const k = 1e4 / Math.hypot(X - x, Y - y); return [x + (X - x) * k, y + (Y - y) * k]; }
  handles(o) { return o.type === 'brush' ? [] : this.xy(o).map(([x, y]) => [o.type === 'hline' ? this.pw / 2 : x, o.type === 'vline' ? this.ph / 2 : y]); }
  hit(o, x, y) { // null | {h: номер ручки} | {body}
    const H = this.handles(o), j = H.findIndex(([a, b]) => Math.hypot(a - x, b - y) < (this.touch ? 18 : 9)); if (j >= 0 && !o.lock) return { h: j };
    const D = ([x1, y1], [x2, y2]) => { const l = (x2 - x1) ** 2 + (y2 - y1) ** 2, t = l ? Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / l)) : 0; return Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1)); };
    const q = this.xy(o), [a, b] = q, T = o.type, n = this.touch ? 14 : 6, box = (y1, y2) => x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0]) && y >= Math.min(y1, y2) && y <= Math.max(y1, y2), chain = L => L.some((p, i) => i && D(L[i - 1], p) < n);
    let ok;
    if (T === 'hline') ok = Math.abs(y - a[1]) < n; else if (T === 'hray') ok = Math.abs(y - a[1]) < n && x > a[0] - n; else if (T === 'vline') ok = Math.abs(x - a[0]) < n;
    else if (T === 'trend' || T === 'path' || T === 'brush') ok = chain(q); else if (T === 'ray') ok = D(a, this.rayEnd(...a, ...b)) < n;
    else if (T === 'curve') { const c = this.ctrl(q); ok = chain(Array.from({ length: 17 }, (_, i) => { const t = i / 16, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; })); }
    else if (TEXTY[T]) { const [X, Y, w, h] = this.box(o, ...a); ok = x >= X && x <= X + w && y >= Y && y <= Y + h; } else if (q.length === 3) ok = box(b[1], q[2][1]); else ok = box(a[1], b[1]);
    return ok ? { body: 1 } : null;
  }

  // ── перехрестя й легенда
  hover() { const m = this.app.hoverT; if (m == null) return null; const i = this.ti(m); return i >= 0 && i < this.w.n ? i : null; }
  cross() {
    const m = this.mouse, g = this.g, C = this.app.colors, ht = this.app.hoverT; if (ht == null) return;
    const z = m && ((this.app.tool && this.app.tool !== 'cut' && this.app.tool !== 'brush') || /place|path/.test(this.act?.k) || (this.act?.k === 'draw' && this.act.h.h != null)) && !this.app.shift ? this.magnet(m.x, m.y) : null; if (z) { g.strokeStyle = C.acc; g.lineWidth = 2; g.beginPath(); g.arc(z.x, z.y, 6, 0, 7); g.stroke(); g.lineWidth = 1; }
    const i = m ? Math.round(this.ix(m.x)) : this.ti(ht), x = Math.round(this.x(i)) + .5; if (x < 0 || x > this.pw) return;
    if (this.app.tool === 'cut' && m) { g.fillStyle = C.plane; g.globalAlpha = .7; g.fillRect(x + this.bw / 2, 0, this.pw - x - this.bw / 2, this.ph); g.globalAlpha = 1; g.fillStyle = C.mark; g.fillRect(x + this.bw / 2, 0, 3, this.ph); }
    // перехрестя: маленький плюс, повні лінії або нічого; на сусідньому графіку плюса немає де ставити, там лінія
    const S = this.app.prefs.cross, on = m && m.y < this.ph, y = m ? Math.round(m.y) + .5 : 0; g.strokeStyle = S.auto ? C.dim : S.c; g.lineWidth = S.w; if (S.dash) g.setLineDash([3, 3]); g.beginPath();
    if (S.k === 'line' || !m && S.k !== 'off') { g.moveTo(x, 0); g.lineTo(x, this.H - 26); if (on) { g.moveTo(0, y); g.lineTo(this.pw, y); } }
    else if (S.k === 'plus' && on) { const X = Math.round(m.x) + .5; g.moveTo(X - S.size, y); g.lineTo(X + S.size, y); g.moveTo(X, y - S.size); g.lineTo(X, y + S.size); }
    g.stroke(); g.setLineDash([]); g.lineWidth = 1; if (!S.tags) return;
    if (on) this.label(m.y, this.fmt(this.py(m.y)), C.ink, C.bg);
    const s = this.app.when(this.it(i), this.tf < 1440), tw = g.measureText(s).width + 14, tx = Math.max(tw / 2, Math.min(this.pw - tw / 2, x)); g.fillStyle = C.ink; this.rr(tx - tw / 2, this.H - 23, tw, 20, 5); g.fill(); g.fillStyle = C.bg; g.textAlign = 'center'; g.fillText(s, tx, this.H - 12.5);
  }
  legend() {
    const w = this.w, i = this.hover() ?? w.n - 1, f = p => this.fmt(p), d = i ? (w.c[i] / w.c[i - 1] - 1) * 100 : 0, C = this.app.colors, E = (tag, s, col) => { const e = document.createElement(tag); e.textContent = s; if (col) e.style.color = col; return e; };
    this.lg.style.color = C.ink; const key = [this.key, i, C.bg, JSON.stringify(this.app.prefs), C.ink, this.app.name].join(); if (key === this.lkey) return; this.lkey = key;
    this.lg.replaceChildren(E('b', `${this.app.name}, ${Core.TFS.find(x => x[0] === this.tf)?.[1] ?? this.tf}`),
      ...[['Відкр', w.o], ['Макс', w.h], ['Мін', w.l], ['Закр', w.c]].map(([n, a]) => E('span', `${n} ${f(a[i])}`)), E('span', `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}%`),
      ...this.series().map(([n, c, v]) => E('span', `${n} ${Number.isFinite(v[i]) ? f(v[i]) : '—'}`, c)));
  }

  // ── керування
  zoom(k, x) { const i = this.ix(x), n = Math.max(.6, Math.min(60, this.bw * k)); this.bw = n; this.right = i + (this.pw - x) / n; this.limit(); this.paint(); }
  limit() { const n = this.w.n; this.right = Math.max(5, Math.min(n + this.count() * .8, this.right)); }
  bind() {
    const c = this.cv, app = this.app, pos = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.addEventListener('wheel', e => { e.preventDefault(); if (!this.w) return; const m = pos(e); if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { this.right += e.deltaX / this.bw; this.limit(); this.paint(); } else this.zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .004), Math.min(m.x, this.pw)); }, { passive: false });
    c.addEventListener('dblclick', e => { const m = pos(e); if (m.x > this.pw) { this.auto = true; this.paint(); } else if (m.y > this.H - 26) this.reset(); else if (app.sel && this.hit(app.sel, m.x, m.y)) app.settings(app.sel); });
    c.addEventListener('pointerdown', e => {
      if (!this.w || e.button) return; const m = pos(e); this.touch = e.pointerType === 'touch'; app.shift = e.shiftKey; this.ptr.set(e.pointerId, m); try { c.setPointerCapture(e.pointerId); } catch { }
      app.focus(this);
      if (this.ptr.size === 2) { this.act = null; const [a, b] = [...this.ptr.values()]; this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; return; }
      this.hoverAt(m); this.start(m); this.paint();
    });
    c.addEventListener('pointermove', e => {
      if (!this.w) return; app.shift = e.shiftKey; const m = pos(e); if (this.ptr.has(e.pointerId)) this.ptr.set(e.pointerId, m);
      if (this.pinch && this.ptr.size === 2) { const [a, b] = [...this.ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); this.zoom(d / this.pinch.d, (a.x + b.x) / 2); this.pinch.d = d; return; }
      this.hoverAt(m); this.move(m); app.paint();
    });
    const up = e => { if (!this.ptr.delete(e.pointerId)) return; if (this.pinch) { if (!this.ptr.size) this.pinch = null; return; } this.end(pos(e)); app.paint(); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { if (this.act && !/place|path/.test(this.act.k)) return; this.mouse = null; app.hoverT = app.hov = null; app.paint(); });
  }
  hoverAt(m) { const inside = m.x <= this.pw && m.y <= this.H - 26; this.mouse = inside ? m : null; this.app.hoverT = inside ? this.it(this.ix(m.x)) : null; this.app.hov = inside && !this.act && !this.app.tool ? this.app.drawings().filter(o => this.shown(o) && this.hit(o, m.x, m.y)).pop() || null : null; this.cursor(m); }
  lineAt(m) { return m.x < this.pw ? this.tradeLines().filter(l => l.k && Math.abs(this.y(l.p) - m.y) < (this.touch ? 16 : 7)).pop() : null; }
  cursor(m) { this.cv.style.cursor = m.x > this.pw ? 'ns-resize' : m.y > this.H - 26 ? 'ew-resize' : this.app.tool ? 'crosshair' : this.act?.k === 'pan' ? 'grabbing' : this.lineAt(m) ? 'ns-resize' : this.app.hov || this.btnAt(m) || this.newsAt(m) ? 'pointer' : 'crosshair'; }
  start(m) {
    const app = this.app, T = app.tool, b = !T && this.btnAt(m), nw = !T && this.newsAt(m); if (b) { this.act = { k: 'hold' }; b.run(); return; } if (nw) { this.act = { k: 'hold' }; app.newsList(nw.L); return; }
    if (m.x > this.pw) return this.act = { k: 'py', y: m.y, lo: this.lo, hi: this.hi };
    if (m.y > this.H - 26) return this.act = { k: 'tx', x: m.x, bw: this.bw };
    if (T === 'cut') return this.act = { k: 'cut' };
    if (this.act?.k === 'path') { if (Math.hypot(m.x - this.act.m.x, m.y - this.act.m.y) < (this.touch ? 16 : 6)) return this.finish(); const e = this.snap(this.temp, this.temp.pts.length - 2, m); this.temp.pts[this.temp.pts.length - 1] = e; this.temp.pts.push({ ...e }); this.act.m = m; return; }
    if (this.act?.k === 'place') { this.act.second = true; return this.move(m); }
    if (T) {
      const p = this.pt(m.x, m.y);
      if (T === 'long' || T === 'short') { const h = Core.atr(this.w) * (T === 'long' ? 1.5 : -1.5), R = v => this.round(v), t1 = this.it(this.ti(p.t) + Math.max(8, Math.round(130 / this.bw))); return app.addDrawing({ type: T, pts: [p, { t: t1, p: R(p.p + 2 * h) }, { t: t1, p: R(p.p - h) }] }); }
      if (NEED[T] === 1) return app.addDrawing({ type: T, pts: [p] });
      if (T === 'path') { this.temp = { type: T, pts: [p, { ...p }] }; return this.act = { k: 'path', m }; }
      if (T === 'brush') { this.temp = { type: T, pts: [this.free(m)] }; return this.act = { k: 'brush', m }; }
      this.temp = { type: T, pts: [p, { ...p }] }; return this.act = { k: 'place', m };
    }
    const l = this.lineAt(m); if (l) return this.act = { k: 'line', l };
    const ds = app.drawings();
    for (let i = ds.length - 1; i >= 0; i--) { const h = this.shown(ds[i]) && this.hit(ds[i], m.x, m.y); if (h) { app.select(ds[i]); if (ds[i].lock) return this.act = { k: 'hold' }; return this.act = { k: 'draw', o: ds[i], h, m, from: JSON.stringify(ds), pts: ds[i].pts.map(p => ({ ...p })) }; } }
    this.act = { k: 'pan', m, right: this.right, lo: this.lo, hi: this.hi };
  }
  move(m) {
    const a = this.act; if (!a) return; const app = this.app;
    if (a.k === 'py') { const f = Math.exp((m.y - a.y) * .005), c = (a.lo + a.hi) / 2, h = (a.hi - a.lo) / 2 * f; this.auto = false; this.lo = c - h; this.hi = c + h; }
    if (a.k === 'tx') { this.bw = a.bw; this.zoom(Math.exp((m.x - a.x) * .005), this.pw); }
    if (a.k === 'pan') { if (!a.moved && Math.hypot(m.x - a.m.x, m.y - a.m.y) < 4) return; a.moved = 1; this.right = a.right - (m.x - a.m.x) / this.bw; this.limit(); if (!this.auto) { const d = (m.y - a.m.y) / (this.ph - 16) * (a.hi - a.lo); this.lo = a.lo + d; this.hi = a.hi + d; } }
    if (a.k === 'path') this.temp.pts[this.temp.pts.length - 1] = this.snap(this.temp, this.temp.pts.length - 2, m);
    if (a.k === 'brush' && Math.hypot(m.x - a.m.x, m.y - a.m.y) > 3) { a.m = m; this.temp.pts.push(this.free(m)); }
    if (a.k === 'place') this.temp.pts[1] = this.snap(this.temp, 0, m);
    if (a.k === 'line') { a.moved = 1; app.moveLine(a.l.o, a.l.k, this.round(this.py(m.y))); }
    if (a.k === 'draw') {
      if (!a.moved && Math.hypot(m.x - a.m.x, m.y - a.m.y) < 3) return; a.moved = 1; const o = a.o;
      if (a.h.h != null) { const j = a.h.h, p = /trend|ray|rect|curve|path|fib/.test(o.type) && o.pts.length > 1 && j < 2 + (o.type === 'path') * 99 ? this.snap(o, j ? j - 1 : 1, m) : this.pt(m.x, m.y); o.pts[j] = p; if (/pos|long|short/.test(o.type) && j) { o.pts[3 - j].t = p.t; const e = o.pts[0].p, q = o.pts[3 - j]; if ((p.p - e) * (q.p - e) > 0) q.p = this.round(2 * e - q.p); } }
      else { const di = Math.round((m.x - a.m.x) / this.bw), dp = this.py(m.y) - this.py(a.m.y), fr = o.type === 'brush'; o.pts = a.pts.map(p => ({ t: fr ? this.fit(this.tf_(p.t) + di) : this.it(this.ti(p.t) + di), p: this.round(p.p + dp) })); }
    }
  }
  end(m) {
    const a = this.act, app = this.app; if (!a) return;
    if (a.k === 'cut') { this.act = null; const i = Math.max(0, Math.min(this.w.n - 1, Math.round(this.ix(m.x)))); app.cutAt(this.a.s[i + 1] !== undefined ? this.a.s[i + 1] - 1 : this.d.n - 1); return; }
    if (a.k === 'path') return;
    if (a.k === 'brush') { const o = this.temp; this.temp = null; this.act = null; return o.pts.length > 1 ? app.addDrawing(o) : this.paint(); }
    if (a.k === 'place') { if (!a.second && Math.hypot(m.x - a.m.x, m.y - a.m.y) < 6) return; const o = this.temp; this.temp = null; this.act = null; if (o.type === 'curve') { const [q, w] = this.xy(o), c = this.ctrl([q, w]); o.pts.push({ t: this.it(this.ix((q[0] + w[0]) / 4 + c[0] / 2)), p: this.round(this.py((q[1] + w[1]) / 4 + c[1] / 2)) }); } return app.addDrawing(o); }
    if (a.k === 'pan' && !a.moved) app.select(null);
    if (a.k === 'draw' && a.moved) app.changed(a.from);
    if (a.k === 'line' && a.moved) app.lineDone(a.l);
    this.act = null; this.cursor(m);
  }
  // Shift: лінія рівно горизонтальна, вертикальна або під 45°; прямокутник стає квадратом
  snap(o, from, m) {
    if (!this.app.shift) return this.pt(m.x, m.y);
    const a = o.pts[from], x = this.x(this.ti(a.t)), y = this.y(a.p), dx = m.x - x, dy = m.y - y, k = Math.abs(dy) / (Math.abs(dx) || 1e-9), free = (X, Y) => ({ t: this.it(this.ix(X)), p: this.round(this.py(Y)) });
    if (o.type !== 'rect') { if (k < .414) return { t: this.it(this.ix(m.x)), p: a.p }; if (k > 2.414) return { t: a.t, p: this.round(this.py(m.y)) }; }
    const q = free(x + dx, y), w = Math.abs(this.x(this.ti(q.t)) - x); return { t: q.t, p: this.round(this.py(y + Math.sign(dy) * w)) };
  }
  free(m) { return { t: this.fit(this.ix(m.x)), p: this.py(m.y) }; }
  finish() { // ламана: подвійний клік, Enter або клік у ту саму точку
    if (this.act?.k !== 'path') return; const o = this.temp; o.pts.pop(); this.temp = null; this.act = null; o.pts.length > 1 ? this.app.addDrawing(o) : this.app.setTool('');
  }
  cancel() { this.temp = null; this.act = null; this.paint(); }
}
const NEWS = [['Вихідний', '#8c8c8c'], ['Низька', '#ffd84a'], ['Середня', '#ff9a3c'], ['Висока', '#f0443a']];
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'], p2 = n => String(n).padStart(2, '0');
