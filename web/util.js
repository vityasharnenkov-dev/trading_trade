// Часові пояси, сесії банків, модель тренувальних сесій і статистика угод.
const Zone = (() => {
  const f = {}, c = new Map();
  // зсув поясу в момент t, мс. «UTC+5:30» рахується напряму, решта — з бази поясів браузера
  function off(z, t) {
    if (!z || z === 'UTC' || !Number.isFinite(t)) return 0; const m = /^UTC([+-])(\d+)(?::(\d\d))?$/.exec(z); if (m) return (m[1] === '-' ? -1 : 1) * (m[2] * 60 + +(m[3] || 0)) * 6e4;
    const h = Math.floor(t / 9e5), k = z + h; let v = c.get(k); if (v != null) return v;
    const F = f[z] ??= new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }), q = Object.fromEntries(F.formatToParts(h * 9e5).map(x => [x.type, +x.value]));
    v = Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute) - h * 9e5; if (c.size > 2e5) c.clear(); c.set(k, v); return v;
  }
  const TOP = [['Europe/Kiev', 'Київ'], ['Europe/Warsaw', 'Варшава'], ['UTC', 'UTC / GMT'], ['Europe/London', 'Лондон'], ['Europe/Berlin', 'Франкфурт'], ['America/New_York', 'Нью-Йорк'], ['America/Chicago', 'Чикаго'], ['Asia/Dubai', 'Дубай'], ['Asia/Singapore', 'Сінгапур'], ['Asia/Tokyo', 'Токіо'], ['Australia/Sydney', 'Сідней']];
  const FIX = [...[-12, -11, -10, -9.5, -9, -8, -7, -6, -5, -4, -3.5, -3, -2, -1, 0, 1, 2, 3, 3.5, 4, 4.5, 5, 5.5, 5.75, 6, 6.5, 7, 8, 8.75, 9, 9.5, 10, 10.5, 11, 12, 12.75, 13, 14]].map(h => { const a = Math.abs(h), s = (h < 0 ? '-' : '+') + Math.floor(a) + (a % 1 ? ':' + String(a % 1 * 60).padStart(2, '0') : ''); return ['UTC' + s, `UTC${s} (GMT${s})`]; });
  let all; const list = () => all ??= (() => { let L = []; try { L = Intl.supportedValuesOf('timeZone'); } catch { } return [['Часті', TOP], ['За зсувом UTC / GMT', FIX], ['Усі міста', L.map(z => [z, z.replace(/_/g, ' ')])]]; })();
  const name = z => TOP.find(x => x[0] === z)?.[1] || FIX.find(x => x[0] === z)?.[1] || String(z).replace(/_/g, ' ');
  const options = cur => { let hit = false; return list().map(([g, L]) => `<optgroup label="${g}">${L.map(([z, n]) => { const s = !hit && z === cur; hit ||= s; return `<option value="${z}" ${s ? 'selected' : ''}>${n}</option>`; }).join('')}</optgroup>`).join(''); };
  return { off, name, options, valid: z => { try { off(z, 0); return true; } catch { return false; } } };
})();

// Банківські сесії за місцевим часом фінансового центру: літній час враховується сам
const BANKS = [['syd', 'Сідней', 'Australia/Sydney', 480, 1020, '#d9a7ff', 'Asia'], ['tok', 'Токіо', 'Asia/Tokyo', 540, 1080, '#8fd0ff', 'Asia'], ['fra', 'Франкфурт', 'Europe/Berlin', 480, 1020, '#ffb27a', 'Frankfurt'], ['lon', 'Лондон', 'Europe/London', 480, 1020, '#f2c14e', 'London'], ['ny', 'Нью-Йорк', 'America/New_York', 480, 1020, '#ff8fa3', 'New York']];
const inBand = (h, m) => h.a < h.b ? m >= h.a && m < h.b : m >= h.a || m < h.b;
const bandAt = (h, t) => inBand(h, Math.floor((t + Zone.off(h.z, t)) / 6e4) % 1440);

const TT = (() => {
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7), LOT = s => /^(EUR|GBP|AUD|NZD|USD)[A-Z]{3}$/.test(s) ? 1e5 : { XAUUSD: 100, XAGUSD: 5000 }[s] || 1;
  const fresh = (sym, x = {}) => ({ id: uid(), name: '', sym, from: null, to: null, balance: 10000, fee: 0, spread: 0, comm: 0, lev: 100, tf: 60, t: null, trades: [], drawings: [], made: Date.now(), used: Date.now(), time: {}, played: 0, desc: '', ...x });
  // версії 1–2 мали по одній сесії на інструмент; тепер сесій скільки завгодно
  function migrate(S) {
    S.list ??= {}; if (S.sessions) { for (const [sym, o] of Object.entries(S.sessions)) { const s = fresh(sym, { ...o, free: 1, lev: o.lev ?? null, comm: o.comm ?? 0 }); if (o.trades?.length || o.drawings?.length || sym === S.active) { for (const q of s.trades) if (Core.isClosed(q) && q.u == null) { const c = { balance: s.balance, fee: s.fee, spread: s.spread, usdBase: Core.usdBase(sym) }; q.u = Core.pnl(q, q.exit, c); q.rk = q.sl0 != null && q.sl0 !== q.entry ? Core.riskOf(q.entry, q.sl0, q.qty, c) : null; } S.list[s.id] = s; if (sym === S.active) S.cur = s.id; } } delete S.sessions; }
    return S;
  }
  const title = (s, names) => s.name || (names[s.sym] || s.sym) + (s.free ? ', вільний режим' : '');

  // ── угоди всіх сесій одним списком
  const rows = (S, names) => Object.values(S.list).flatMap(s => s.trades.filter(Core.isClosed).map(o => ({ o, s, sym: s.sym, u: o.u ?? 0, R: o.rk ? (o.u ?? 0) / o.rk : null, pc: (o.u ?? 0) / s.balance * 100, dur: o.tX - o.tF, name: title(s, names) }))).sort((a, b) => (a.o.at ?? a.o.tX) - (b.o.at ?? b.o.tX));
  function metrics(L, bal) {
    let c = 0, pk = 0, dd = 0, st = 0, sw = 0, sl = 0; const W = L.filter(x => x.u > 0), X = L.filter(x => x.u < 0), sum = (a, k = 'u') => a.reduce((s, x) => s + (x[k] ?? 0), 0), curve = [0], draw = [0], runs = { w: [], l: [] };
    for (const x of L) { c += x.u; pk = Math.max(pk, c); dd = Math.max(dd, pk - c); curve.push(c); draw.push(c - pk); const s = Math.sign(x.u); if (s && s === Math.sign(st)) st += s; else { if (st) runs[st > 0 ? 'w' : 'l'].push(Math.abs(st)); st = s; } sw = Math.max(sw, st); sl = Math.max(sl, -st); } if (st) runs[st > 0 ? 'w' : 'l'].push(Math.abs(st));
    const r = L.filter(x => x.R != null), gw = sum(W), gl = -sum(X), avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
    return { n: L.length, w: W.length, l: X.length, be: L.length - W.length - X.length, net: c, win: L.length ? W.length / L.length : 0, pf: gl ? gw / gl : gw ? Infinity : 0, exp: L.length ? c / L.length : 0, avgW: avg(W.map(x => x.u)), avgL: avg(X.map(x => x.u)), best: Math.max(0, ...W.map(x => x.u)), worst: Math.min(0, ...X.map(x => x.u)), R: avg(r.map(x => x.R)), Rn: r.length, maxR: Math.max(0, ...r.map(x => x.R)), dd, ddp: bal ? dd / bal * 100 : 0, sw, sl, avgSw: avg(runs.w), avgSl: avg(runs.l), durW: avg(W.map(x => x.dur)), durL: avg(X.map(x => x.dur)), curve, draw };
  }
  const group = (L, key) => { const m = new Map(); for (const x of L) for (const k of [].concat(key(x) ?? [])) { if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
  // можливі результати наступних n угод: випадкові серії з ваших власних R
  function simulate(R, n = 100, risk = 1, runs = 500) {
    let s = 7; const rnd = () => (s = Math.imul(s ^ s >>> 15, 1 | s) + 0x6D2B79F5 | 0, ((s ^ s >>> 14) >>> 0) / 4294967296), P = []; let bad = 0;
    for (let k = 0; k < runs; k++) { let e = 100, pk = 100, w = 0; const p = [0]; for (let i = 0; i < n; i++) { e *= 1 + R[Math.floor(rnd() * R.length)] * risk / 100; pk = Math.max(pk, e); w = Math.max(w, (pk - e) / pk * 100); p.push(e - 100); } if (w >= 10) bad++; P.push(p); }
    const q = (i, f) => { const a = P.map(p => p[i]).sort((x, y) => x - y); return a[Math.floor((a.length - 1) * f)]; }, at = f => Array.from({ length: n + 1 }, (_, i) => q(i, f)); return { lo: at(.1), mid: at(.5), hi: at(.9), bad: bad / runs, win: P.filter(p => p[n] > 0).length / runs };
  }
  return { uid, LOT, fresh, migrate, title, rows, metrics, group, simulate };
})();
