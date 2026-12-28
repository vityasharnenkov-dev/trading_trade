// Ядро без інтерфейсу: дані, таймфрейми, індикатори, симуляція угод.
const Core = (() => {
  const MIN = 60000, DAY = 1440 * MIN, WEEK = 7 * DAY;
  const MONTH = 43200;
  const TFS = [[1, 'M1'], [2, 'M2'], [5, 'M5'], [15, 'M15'], [60, 'H1'], [240, 'H4'], [1440, 'Daily'], [10080, 'Weekly'], [MONTH, 'Monthly']];

  // rows: [[t,o,h,l,c,v], …] → колонки, відсортовані за часом, без дублів
  function fromRows(rows, prec) {
    rows = rows.filter(r => r.slice(0, 5).every(Number.isFinite)).sort((a, b) => a[0] - b[0]);
    rows = rows.filter((r, i) => !i || r[0] !== rows[i - 1][0]);
    const n = rows.length, d = { n };
    'tohlcv'.split('').forEach((k, j) => { d[k] = new Float64Array(n); for (let i = 0; i < n; i++) d[k][i] = rows[i][j] || 0; });
    const gaps = {};
    for (let i = 1; i < Math.min(n, 3000); i++) { const g = d.t[i] - d.t[i - 1]; gaps[g] = (gaps[g] || 0) + 1; }
    const top = Object.entries(gaps).sort((a, b) => b[1] - a[1])[0];
    d.base = top ? Math.max(1, Math.round(top[0] / MIN)) : 1;
    if (prec == null) {
      prec = 0;
      for (let i = 0; i < Math.min(n, 400); i++) for (const x of rows[i].slice(1, 5)) prec = Math.max(prec, (String(+x.toFixed(6)).split('.')[1] || '').length);
    }
    d.prec = prec;
    return d;
  }

  function unpack(p) {
    const st = (p.base || 5) * MIN, m = 10 ** p.prec, rows = []; let t = p.t0 - st, pc = 0, skip = 1;
    for (const line of p.rows.split('\n')) {
      if (line[0] === '@') { skip = +line.slice(1); continue; }
      const [a, b, c, e, v] = line.split(',').map(Number);
      t += skip * st; skip = 1;
      const o = pc + a, cl = o + e;
      rows.push([t, o / m, (Math.max(o, cl) + b) / m, (Math.min(o, cl) - c) / m, cl / m, v]); pc = cl;
    }
    const d = fromRows(rows, p.prec); d.base = p.base || 5; if (p.fx?.length) d.fx = p.fx; return d;
  }
  // двійкова відповідь локального сервера: час, o, h, l, c, обсяг
  function fromBin(buf, div, prec, base) {
    const v = new DataView(buf), n = Math.floor(buf.byteLength / 24), d = { n, base, prec };
    for (const k of 'tohlcv') d[k] = new Float64Array(n);
    for (let i = 0; i < n; i++) { const p = i * 24; d.t[i] = v.getUint32(p, true) * 1000; d.o[i] = v.getInt32(p + 4, true) / div; d.h[i] = v.getInt32(p + 8, true) / div; d.l[i] = v.getInt32(p + 12, true) / div; d.c[i] = v.getInt32(p + 16, true) / div; d.v[i] = v.getFloat32(p + 20, true); }
    return d;
  }

  // дописати нові свічки в кінець
  function append(d, x) { const r = { ...d, n: d.n + x.n }; for (const k of 'tohlcv') { r[k] = new Float64Array(r.n); r[k].set(d[k]); r[k].set(x[k], d.n); } return r; }

  // Зсув, з яким день починається о 17:00 за Нью-Йорком (як у форекс-брокерів), з урахуванням літнього часу США
  const dst = {};
  function nyShift(t) {
    const y = new Date(t).getUTCFullYear(), r = dst[y] ??= [[2, 2, 7], [10, 1, 6]].map(([mo, nth, h]) => { const w = new Date(Date.UTC(y, mo, 1)).getUTCDay(); return Date.UTC(y, mo, 1 + (7 - w) % 7 + (nth - 1) * 7, h); });
    return (t >= r[0] && t < r[1] ? 3 : 2) * 60 * MIN;
  }

  const bucket = (t, tf) => tf === MONTH ? (t = new Date(t), Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1)) : tf === 10080 ? Math.floor((t - 4 * DAY) / WEEK) * WEEK + 4 * DAY : Math.floor(t / (tf * MIN)) * tf * MIN;

  function aggregate(d, tf, shift) {
    if (tf === d.base) { const s = new Uint32Array(d.n); for (let i = 0; i < d.n; i++) s[i] = i; return { t: d.t, o: d.o, h: d.h, l: d.l, c: d.c, v: d.v, s, n: d.n }; }
    const F = () => new Float64Array(d.n), t = F(), o = F(), h = F(), l = F(), c = F(), v = F(), s = new Uint32Array(d.n); let k = -1, last;
    for (let i = 0; i < d.n; i++) {
      const b = bucket(shift ? d.t[i] + shift(d.t[i]) : d.t[i], tf);
      if (k < 0 || last !== b) { k++; last = b; t[k] = shift ? d.t[i] : b; o[k] = d.o[i]; h[k] = d.h[i]; l[k] = d.l[i]; c[k] = d.c[i]; v[k] = d.v[i]; s[k] = i; }
      else { if (d.h[i] > h[k]) h[k] = d.h[i]; if (d.l[i] < l[k]) l[k] = d.l[i]; c[k] = d.c[i]; v[k] += d.v[i]; }
    }
    const a = { s: s.slice(0, k + 1), n: k + 1 }; for (const [key, x] of Object.entries({ t, o, h, l, c, v })) a[key] = x.slice(0, k + 1); return a;
  }

  // останній індекс, де arr[i] <= x (або -1)
  function lastLE(arr, x, n = arr.length) { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (arr[m] <= x) a = m + 1; else b = m; } return a - 1; }

  // Те, що видно на момент cur: закриті бари + недобудований останній.
  // Масиви спільні з a й довші за n: усе, що далі за n − 1, — майбутнє, читати його не можна.
  // f від 0 до 1 — частка наступної базової свічки, яка саме малюється в плавному режимі
  function view(d, a, cur, f = 0) {
    if (a.w && a.cur === cur && a.f === f) return a.w;
    unpatch(a); if (cur + 1 >= d.n) f = 0;
    let k = lastLE(a.s, cur), i0 = a.s[k]; const q = f ? forming(d, cur + 1, f) : null, next = q && a.s[k + 1] === cur + 1; if (next) { k++; i0 = cur + 1; }
    let h = -Infinity, l = Infinity, v = 0;
    for (let i = i0; i <= cur; i++) { if (d.h[i] > h) h = d.h[i]; if (d.l[i] < l) l = d.l[i]; v += d.v[i]; }
    if (q) { h = Math.max(h, q.h); l = Math.min(l, q.l); v += d.v[cur + 1] * f; }
    a.k = k; a.cur = cur; a.f = f; a.live = { h, l, c: q ? q.c : d.c[cur], v };
    patch(a);
    return a.w = { n: k + 1, k, a, t: a.t, o: a.o, h: a.h, l: a.l, c: a.c, v: a.v };
  }
  // шлях ціни всередині свічки: до ближчого краю, до дальшого, до закриття
  function forming(d, i, f) {
    const o = d.o[i], c = d.c[i], P = c >= o ? [o, d.l[i], d.h[i], c] : [o, d.h[i], d.l[i], c], L = [0, 1, 2].map(j => Math.abs(P[j + 1] - P[j])), T = L[0] + L[1] + L[2] || 1; let x = f * T, j = 0; while (j < 2 && x > L[j]) x -= L[j++];
    const p = L[j] ? P[j] + (P[j + 1] - P[j]) * Math.min(1, x / L[j]) : P[j + 1], S = [...P.slice(0, j + 1), p]; return { c: p, h: Math.max(...S), l: Math.min(...S) };
  }
  function patch(a) { a.keep = {}; for (const f in a.live) { a.keep[f] = a[f][a.k]; a[f][a.k] = a.live[f]; } }
  function unpatch(a) { if (a.keep) for (const f in a.keep) a[f][a.k] = a.keep[f]; a.keep = null; for (const [arr, i, x] of a.fix || []) arr[i] = x; a.fix = []; a.done = {}; }
  // Індикатор рахується раз на весь ряд (кожне значення залежить лише від минулого),
  // а значення недобудованого бару — окремо, з короткого хвоста.
  function indicator(w, name, warm, f) {
    const a = w.a, all = a.ind ??= {};
    if (!all[name]) { for (const x in a.keep) a[x][a.k] = a.keep[x]; all[name] = f({ n: a.n, t: a.t, h: a.h, l: a.l, c: a.c, v: a.v }); for (const x in a.live) a[x][a.k] = a.live[x]; }
    const full = all[name];
    if (!a.done[name]) {
      a.done[name] = 1; const s = Math.max(0, a.k + 1 - warm), cut = {}; for (const x of ['t', 'h', 'l', 'c', 'v']) cut[x] = a[x].slice(s, a.k + 1); cut.n = cut.c.length;
      const q = f(cut), put = (F, Q) => { a.fix.push([F, a.k, F[a.k]]); F[a.k] = Q[cut.n - 1]; };
      if (Array.isArray(full)) put(full, q); else for (const key in full) put(full[key], q[key]);
    }
    return full;
  }

  const sma = (x, p) => { const r = new Array(x.length).fill(NaN); let s = 0; for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= p) s -= x[i - p]; if (i >= p - 1) r[i] = s / p; } return r; };
  const ema = (x, p) => { const r = new Array(x.length).fill(NaN), k = 2 / (p + 1); let e = 0; for (let i = 0; i < x.length; i++) { if (i < p) { e += x[i] / p; if (i === p - 1) r[i] = e; } else r[i] = e = e + k * (x[i] - e); } return r; };
  function bb(x, p, m) {
    const mid = sma(x, p), up = [], dn = [];
    for (let i = 0; i < x.length; i++) { let q = 0; for (let j = Math.max(0, i - p + 1); j <= i; j++) q += (x[j] - mid[i]) ** 2; const s = Math.sqrt(q / p); up[i] = mid[i] + m * s; dn[i] = mid[i] - m * s; }
    return { mid, up, dn };
  }
  function rsi(x, p) {
    const r = new Array(x.length).fill(NaN); let g = 0, l = 0;
    for (let i = 1; i < x.length; i++) {
      const d = x[i] - x[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
      if (i <= p) { g += u / p; l += w / p; } else { g = (g * (p - 1) + u) / p; l = (l * (p - 1) + w) / p; }
      if (i >= p) r[i] = g + l === 0 ? 50 : 100 * g / (g + l);
    }
    return r;
  }
  function macd(x) {
    const a = ema(x, 12), b = ema(x, 26), m = a.map((_, i) => a[i] - b[i]), s = new Array(x.length).fill(NaN);
    ema(m.slice(25), 9).forEach((v, i) => s[i + 25] = v);
    return { m, s, h: m.map((v, i) => v - s[i]) };
  }
  function vwap(w) { const r = []; let day = -1, pv = 0, vv = 0; for (let i = 0; i < w.n; i++) { const d = Math.floor(w.t[i] / DAY); if (d !== day) { day = d; pv = vv = 0; } pv += (w.h[i] + w.l[i] + w.c[i]) / 3 * w.v[i]; vv += w.v[i]; r[i] = vv ? pv / vv : NaN; } return r; }
  function atr(w, p = 14) { let s = 0, m = 0; for (let i = Math.max(1, w.n - p); i < w.n; i++) { s += Math.max(w.h[i], w.c[i - 1]) - Math.min(w.l[i], w.c[i - 1]); m++; } return m ? s / m : 0; }

  // ── Угоди. Стан визначають мітки часу: tC створено, tF виконано, tX закрито.
  const isOpen = o => o.tF != null && o.tX == null, isPending = o => o.tF == null;
  const isClosed = o => o.tX != null;
  function close(o, t, price, why, seq) { o.tX = t; o.exit = price; o.why = why; o.seq = seq; }
  // Один базовий бар. Якщо в барі зачеплено і SL, і TP, рахуємо SL.
  function step(orders, t, op, hi, lo, seq = () => 0) {
    const ev = [];
    for (const o of orders) {
      if (o.tX != null) continue;
      let fresh = false;
      if (o.tF == null) {
        const below = (o.type === 'limit') === (o.side > 0);
        if (below ? lo <= o.price : hi >= o.price) { o.tF = t; o.entry = below ? Math.min(op, o.price) : Math.max(op, o.price); fresh = true; ev.push(['fill', o]); } else continue;
      }
      const L = o.side > 0;
      if (o.sl != null && (L ? lo <= o.sl : hi >= o.sl)) { close(o, t, fresh ? o.sl : L ? Math.min(op, o.sl) : Math.max(op, o.sl), 'SL', seq()); ev.push(['close', o]); }
      else if (!fresh && o.tp != null && (L ? hi >= o.tp : lo <= o.tp)) { close(o, t, L ? Math.max(op, o.tp) : Math.min(op, o.tp), 'TP', seq()); ev.push(['close', o]); }
    }
    return ev;
  }
  // Крок назад: стан угод повертається до моменту t. frozen — угоди з попередніх проходів.
  function rewind(orders, t) {
    return orders.filter(o => o.frozen || o.tC <= t).map(o => {
      if (o.frozen) return o;
      o = { ...o };
      if (o.tX > t) { delete o.tX; delete o.exit; delete o.why; delete o.seq; }
      if (o.tF > t) { delete o.tF; delete o.entry; }
      return o;
    });
  }
  // USDJPY, USDCHF…: результат у другій валюті, переводимо в долар
  const usdBase = s => /^USD[A-Z]{3}$/.test(s.replace(/[^A-Z]/gi, '').toUpperCase());
  function pnl(o, price, cfg) {
    const raw = (((price - o.entry) * o.side - (cfg.spread || 0)) * o.qty - (price + o.entry) * o.qty * (cfg.fee || 0) / 100) * (cfg.rate ? cfg.rate(o.tX) : 1);
    return (cfg.usdBase ? raw / price : raw) - (cfg.comm || 0) * o.qty * 2;
  }
  const riskOf = (entry, sl, qty, cfg, t) => Math.abs(entry - sl) * qty * (cfg.rate ? cfg.rate(t) : 1) / (cfg.usdBase ? sl : 1);
  function stats(orders, cfg) {
    const c = orders.filter(isClosed).sort((a, b) => a.seq - b.seq);
    let bal = cfg.balance, peak = bal, dd = 0, gw = 0, gl = 0, wins = 0, rs = 0, rn = 0, st = 0, worst = 0; const curve = [bal];
    for (const o of c) {
      const p = pnl(o, o.exit, cfg); bal += p; curve.push(bal); peak = Math.max(peak, bal); dd = Math.max(dd, peak > 0 ? (peak - bal) / peak : 0);
      if (p > 0) { wins++; gw += p; st = 0; } else { gl -= p; worst = Math.max(worst, ++st); }
      if (o.sl0 != null && o.sl0 !== o.entry) { rs += p / riskOf(o.entry, o.sl0, o.qty, cfg, o.tX); rn++; }
    }
    return { n: c.length, balance: bal, net: bal - cfg.balance, win: c.length ? wins / c.length : 0, pf: gl ? gw / gl : gw ? Infinity : 0, avgR: rn ? rs / rn : 0, rn, dd, worst, curve, list: c };
  }

  // CSV: TradingView, MT4/MT5, HistData, Binance та схожі
  function parseTime(a, b) {
    a = a.trim();
    if (/^\d{9,17}(\.\d+)?$/.test(a)) { const x = +a; return x > 1e14 ? x / 1000 : x > 1e11 ? x : x * 1000; }
    let m = a.match(/^(\d{4})(\d\d)(\d\d)(?:[ T]?(\d\d):?(\d\d):?(\d\d)?)?$/) || a.match(/^(\d{4})[.\-/](\d\d?)[.\-/](\d\d?)(?:[ T](\d\d?):(\d\d)(?::(\d\d))?)?/);
    let y, mo, d, h, mi, s;
    if (m) [, y, mo, d, h, mi, s] = m;
    else if ((m = a.match(/^(\d\d?)[./](\d\d?)[./](\d{4})(?:[ T](\d\d?):(\d\d)(?::(\d\d))?)?/))) [, d, mo, y, h, mi, s] = m;
    else return NaN;
    if (h == null && b) { const q = b.trim().match(/^(\d\d?):?(\d\d):?(\d\d)?$/); if (q) [, h, mi, s] = q; }
    let t = Date.UTC(+y, mo - 1, +d, +(h || 0), +(mi || 0), +(s || 0));
    const z = a.match(/([+-])(\d\d):?(\d\d)$/); if (z && /T/.test(a)) t -= (z[1] === '+' ? 1 : -1) * (z[2] * 60 + +z[3]) * MIN;
    return t;
  }
  function parseCSV(text, shiftH = 0) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(x => x.trim());
    if (!lines.length) throw Error('Файл порожній.');
    const sep = [';', '\t', ','].find(s => lines[lines.length >> 1].split(s).length >= 5);
    if (!sep) throw Error('Не бачу колонок: потрібні час, open, high, low, close.');
    const clean = x => x.replace(/["<>]/g, '').trim(), num = x => parseFloat(x == null ? '' : sep === ';' ? x.replace(',', '.') : x);
    const head = lines[0].split(sep).map(x => clean(x).toLowerCase()), named = head.includes('open') && head.includes('close');
    const at = (...n) => head.findIndex(x => n.includes(x));
    let ix, two;
    if (named) {
      const date = at('date', 'datetime', 'timestamp', 'open time', 'open_time', 'gmt time', 'time (utc)', 'local time'), time = at('time');
      two = date >= 0 && time >= 0 ? time : -1;
      ix = [date >= 0 ? date : time, at('open'), at('high'), at('low'), at('close'), at('volume', 'vol', 'tickvol')];
      if (ix[5] < 0) ix[5] = at('tickvol');
    } else {
      const r = lines[Math.min(1, lines.length - 1)].split(sep).map(clean);
      two = /^\d\d?:?\d\d(:?\d\d)?$/.test(r[1]) && /[:]/.test(r[1]) ? 1 : -1;
      const b = two < 0 ? 1 : 2; ix = [0, b, b + 1, b + 2, b + 3, b + 4];
    }
    if (ix.slice(0, 5).some(i => i < 0)) throw Error('У заголовку немає всіх колонок: час, open, high, low, close.');
    const rows = [];
    for (let i = named ? 1 : 0; i < lines.length; i++) {
      const r = lines[i].split(sep).map(clean);
      const t = parseTime(r[ix[0]] || '', two < 0 ? null : r[two]) + shiftH * 60 * MIN;
      rows.push([t, num(r[ix[1]]), num(r[ix[2]]), num(r[ix[3]]), num(r[ix[4]]), num(r[ix[5]]) || 0]);
    }
    const d = fromRows(rows);
    if (d.n < 30) throw Error(`Розпізнано лише ${d.n} барів. Перевірте формат дати й колонки.`);
    return d;
  }
  function merge(list) { // кілька файлів одного інструмента
    const rows = []; for (const d of list) for (let i = 0; i < d.n; i++) rows.push([d.t[i], d.o[i], d.h[i], d.l[i], d.c[i], d.v[i]]); return fromRows(rows, Math.max(...list.map(d => d.prec)));
  }
  return { merge, append, forming, MIN, DAY, MONTH, TFS, fromRows, fromBin, nyShift, indicator, unpack, bucket, aggregate, lastLE, view, sma, ema, bb, rsi, macd, vwap, atr, step, rewind, close, pnl, riskOf, stats, isOpen, isPending, isClosed, usdBase, parseCSV, parseTime };
})();
if (typeof module !== 'undefined') module.exports = Core;
