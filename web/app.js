// Стан застосунку, реплей, угоди, журнал, джерела даних.
{
  const $ = id => document.getElementById(id), LS = 'training-trade:v1', esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
  const hosted = !!window.claude || /claude/.test(location.hostname); // на claude.ai сторінці закрито мережу
  const LIST = [['Валюти', { EURUSD: 'EUR/USD', GBPUSD: 'GBP/USD', AUDUSD: 'AUD/USD', NZDUSD: 'NZD/USD', USDCHF: 'USD/CHF' }], ['Індекси', { GER40: 'GER40', JP225: 'JP225', ES: 'ES (S&P 500)', NASDAQ: 'Nasdaq 100' }], ['Метали', { XAUUSD: 'Золото XAU/USD', XAGUSD: 'Срібло XAG/USD' }]];
  const ALL = Object.assign({}, ...LIST.map(x => x[1])), PACKS = window.PACKS || []; // PACKS: що вкладено в саму сторінку
  const ZONES = [['Europe/Kiev', 'Київ'], ['UTC', 'UTC'], ['Europe/London', 'Лондон'], ['Europe/Berlin', 'Франкфурт'], ['America/New_York', 'Нью-Йорк'], ['America/Chicago', 'Чикаго'], ['Asia/Dubai', 'Дубай'], ['Asia/Singapore', 'Сінгапур'], ['Asia/Tokyo', 'Токіо'], ['Australia/Sydney', 'Сідней']];
  const LOOK = { 'Сірий': THEMES.graphite.c, 'Темний': { bg: '#161616', up: '#1fa184', dn: '#d9d9d9', edge: '#8a8a8a', draw: '#ffffff' }, 'Світлий': { bg: '#ffffff', up: '#178a6e', dn: '#1b1b1b', edge: '#101010', draw: '#111111' } };
  const SPEED = [1, 2, 4, 8, 15, 30, 60];
  const IND = [['ema1', 'EMA', 20], ['ema2', 'EMA', 50], ['ema3', 'EMA', 200], ['sma', 'SMA', 100], ['bb', 'Смуги Боллінджера', 20], ['vwap', 'VWAP за день'], ['vol', 'Обсяг'], ['rsi', 'RSI', 14], ['macd', 'MACD 12 26 9']];
  const icon = d => `<svg class="i" viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;
  // іконки власні: сітка 20×20, одна товщина лінії, точка = куди клікати
  const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="1.4" fill="currentColor" stroke="none"/>`;
  const TOOLS = [['', 'Курсор (Esc)', '<path d="M5 3l10 7-4.500 1L9 16z"/>'], ['rect', 'Прямокутник (Z)', '<path d="M3.500 5.500h13v9h-13z"/>' + dot(3.5, 5.5) + dot(16.5, 14.5)], ['trend', 'Лінія (T), Shift — рівно', '<path d="M3.500 15L16.500 5"/>' + dot(3.5, 15) + dot(16.5, 5)], ['hray', 'Горизонтальний промінь (H)', '<path d="M4 10h14M15 7.500l3 2.500-3 2.500"/>' + dot(4, 10)],
    ['long', 'Лонг: ризик і ціль (L)', '<path d="M3 12.500h14M3 4h14v13H3z"/><path d="M10 10V6.500M8.300 8L10 6.300 11.700 8"/>'], ['short', 'Шорт: ризик і ціль (K)', '<path d="M3 7.500h14M3 3h14v13H3z"/><path d="M10 10v3.500M8.300 12l1.700 1.700 1.700-1.700"/>'], ['fib', 'Фібоначчі 0, 0.5, 1 (F)', '<path d="M3 4h14M3 16h14"/><path d="M3 10h14" stroke-dasharray="2.500 2"/>'],
    ['note', 'Коментар (N)', '<path d="M3 4h14v9H9l-4 4v-4H3z"/><path d="M6.500 8.500h7"/>'], ['path', 'Ламана зі стрілкою (G)', '<path d="M3 14l4-5 4 3 5-7M12.500 5H16v3.500"/>' + dot(3, 14)], ['brush', 'Пензель (E)', '<path d="M3 15c3 1 3-4 6-4s1 4 4 3 2-6 4-9"/>'], ['text', 'Текст (X)', '<path d="M5 6V4h10v2M10 4v12M8 16h4"/>'], ['curve', 'Крива (U)', '<path d="M3.500 15C5 7 10 5 16.500 5"/>' + dot(3.5, 15) + dot(16.5, 5) + dot(7.6, 7.8)],
    ['drange', 'Відстань у часі (D)', '<path d="M3.500 4v12M16.500 4v12M6 10h8M12 8l2 2-2 2"/>'], ['prange', 'Відстань у ціні (M)', '<path d="M4 3.500h12M4 16.500h12M10 14V6M8 8l2-2 2 2"/>'], ['pin', 'Підпис на ніжці (V)', '<path d="M3 3h14v8H3zM10 11v4M7 7h6"/>' + dot(10, 16.5)]];

  let S = {}; try { S = JSON.parse(localStorage.getItem(LS)) || {}; } catch { }
  if (!S.sessions) try { const o = JSON.parse(localStorage.getItem('vidmotka:v1')); S.sets = o.sets; S.sessions = Object.fromEntries(Object.entries(o.sessions).filter(([k]) => k === 'BTCUSDT' || k.startsWith('csv:'))); for (const x of Object.values(S.sessions)) for (const d of x.drawings) if (d.type === 'measure') d.type = 'prange'; } catch { } // дані попередньої версії
  S.sessions ??= {}; S.active ??= 'EURUSD';
  S.prefs = { theme: 'graphite', glass: true, hide: false, magnet: true, grid: false, two: false, tf2: 240, zone: 'Europe/Kiev', day: 'utc', years: 10, speed: 2, step: 'tf', col: LOOK['Сірий'], ...S.prefs };
  if (S.prefs.col.bg === '#6d6d6d' && S.prefs.col.draw === '#ffffff' && !S.v2) S.prefs.col = { ...S.prefs.col, draw: LOOK['Сірий'].draw }; S.v2 = 1; // лінії стали темними
  S.prefs.hours ??= [['Азія', 120, 540, '#8fd0ff'], ['Лондон', 600, 1110, '#ffe600'], ['Нью-Йорк', 930, 1380, '#ff9d7a'], ['Свої години', 960, 1080, '#ffffff']].map(([n, a, b, c]) => ({ n, a, b, c, on: false }));
  S.prefs.ind = { ...S.prefs.ind }; S.prefs.len = { ...Object.fromEntries(IND.filter(x => x[2]).map(x => [x[0], x[2]])), ...S.prefs.len };
  S.ticket = { type: 'market', mode: 'risk', risk: 1, qty: 1, ...S.ticket };
  const P = S.prefs, T = S.ticket; let sets = {}, D = null, cur = 0, ses = null, cache = {}, charts = [], active = null, playing = false, undoS = [], redoS = [], sel = null, tool = '', draft = null, seq = 1, tab = 'trade';
  let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 300); };
  const flush = () => { if (ses && D) ses.t = D.t[cur]; try { localStorage.setItem(LS, JSON.stringify(S)); } catch { } }; addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => document.hidden && flush());

  // ── формат
  const nf = {}, num = (x, d = 2) => (nf[d] ??= new Intl.NumberFormat('uk-UA', { minimumFractionDigits: d, maximumFractionDigits: d })).format(x);
  const money = x => (x < 0 ? '−' : '') + '$' + num(Math.abs(x)), smoney = x => (x > 0 ? '+' : '') + money(x), fmt = p => p.toFixed(D?.prec ?? 2);
  const zf = {}, zc = new Map(), tz = t => { // зсув обраного поясу; кеш по годинах
    if (P.zone === 'UTC' || !Number.isFinite(t)) return 0; const h = Math.floor(t / 36e5), k = P.zone + h; let v = zc.get(k); if (v != null) return v;
    const f = zf[P.zone] ??= new Intl.DateTimeFormat('en-US', { timeZone: P.zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }), q = Object.fromEntries(f.formatToParts(h * 36e5).map(x => [x.type, +x.value]));
    v = Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute) - h * 36e5; if (zc.size > 5e4) zc.clear(); zc.set(k, v); return v;
  }, zname = () => ZONES.find(z => z[0] === P.zone)?.[1] || P.zone, WD = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const when = (t, hm = true) => { const d = new Date(t + tz(t)); return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}${hm ? ` ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` : ''}`; };
  const parse = s => { const x = parseFloat(String(s).replace(',', '.').replace(/\s/g, '')); return Number.isFinite(x) ? x : null; };
  const cfg = () => ({ balance: ses.balance, fee: ses.fee, spread: ses.spread, usdBase: !D.fx && Core.usdBase(S.active.replace(/^.*:/, '')), rate: D.fx ? rate : null });
  // курс до долара — закриття попереднього дня
  const rate = t => { const f = D.fx; let a = 0, b = f.length; t = (t ?? D.t[cur]) - Core.DAY; while (a < b) { const m = (a + b) >> 1; if (f[m][0] <= t) a = m + 1; else b = m; } return f[Math.max(0, a - 1)][1]; };
  let tt; function toast(msg, act, fn) { const e = $('toast'); e.textContent = msg; if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = () => { e.hidden = true; fn(); }; e.append(b); } e.hidden = false; clearTimeout(tt); tt = setTimeout(() => e.hidden = true, act ? 9000 : 3500); }

  // ── кольори теми для canvas
  const colors = {};
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const contrast = h => /^#[0-9a-f]{6}$/i.test(h) && lum(h) > .179 ? '#111111' : '#ffffff', mix = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
  function theme() {
    const t = Glass.theme(P.theme); document.documentElement.toggleAttribute('data-lite', !!t.lite); Glass.set(P.glass);
    const c = P.col, ink = lum(c.bg) > .25 ? '#111111' : '#ffffff', lite = ink === '#ffffff';
    Object.assign(colors, c, { ink, dim: mix(c.bg, ink, .84), line: mix(c.bg, ink, .28), grid: mix(c.bg, ink, .13), plane: mix(c.bg, ink, .16), mark: '#ffe600', acc: t.acc === '#ffffff' || t.acc === '#ffe600' ? '#2f6bff' : t.acc, gain: '#0c6a54', loss: '#a02828', onUp: contrast(c.up), onDn: contrast(c.dn), s: lite ? ['#ffe08a', '#9fd8ff', '#ffb9dd', '#d3f29a', '#ffffff'] : ['#0b7f86', '#a85a10', '#a3327e', '#56661b', '#444444'] });
    for (const x of charts) x.lkey = ''; paint();
  }
  // ── намальована позиція: розмір від рахунку, ризику, лота й плеча
  const fx = () => /^(EUR|GBP|AUD|NZD|USD)[A-Z]{3}$/.test(S.active), LOT = () => fx() ? 1e5 : { XAUUSD: 100, XAGUSD: 5000 }[S.active] || 1;
  function pos(o) {
    const s = STY(o), [e, t, l] = o.pts, c = cfg(), side = t.p >= e.p ? 1 : -1, acct = s.acct ?? ses.balance, lot = s.lot ?? LOT(), per = Core.riskOf(e.p, l.p, 1, c), one = c.usdBase ? 1 : e.p * (c.rate ? c.rate() : 1);
    let u = per ? Math.min((s.rm === '$' ? s.risk : acct * s.risk / 100) / per, acct * s.lev / one) : 0; if (s.qp !== '') u = Math.floor(u / lot * 10 ** s.qp + 1e-9) / 10 ** s.qp * lot;
    const at = p => Core.pnl({ side, entry: e.p, qty: u }, p, c), n = u / lot, d = s.qp !== '' ? s.qp : n < 10 ? 2 : n < 1000 ? 1 : 0; return { side, units: u, lot, acct, rr: num(Math.abs(t.p - e.p) / (Math.abs(e.p - l.p) || 1)), qty: num(n, d) + (lot > 1 ? ' лота' : ''), win: money(acct + at(t.p)), lose: money(acct + at(l.p)), gain: money(at(t.p)), risk: money(-at(l.p)) };
  }
  // ── місток до графіків
  const app = {
    hov: null, settings: (o, t) => ed.settings(o, t), prec: () => D.prec, tick: () => 10 ** -D.prec, pos, sum: o => { const k = pos(o); return `Кількість ${k.qty}. Прибуток на цілі ${k.gain}, збиток на стопі ${k.risk}. Ризик до прибутку 1 : ${k.rr}.`; },
    pips: d => fx() ? num(Math.abs(d) / 10 ** (1 - D.prec), 1) + ' п.' : '', pnlAt(o, p) { const k = pos(o); return smoney(Core.pnl({ side: k.side, entry: o.pts[0].p, qty: k.units }, p, cfg())); },
    data: () => D, cur: () => cur, prefs: P, colors, fmt, tz, when, hoverT: null, contrast, shift: false, agg: tf => cache[tf] ??= Core.aggregate(D, tf, P.day === 'ny' && tf >= 240 ? Core.nyShift : null),
    get tool() { return tool; }, get sel() { return sel; }, get name() { return sets[S.active]?.name || ''; },
    drawings: () => ses.drawings, trades: () => ses.trades, draft: () => draft && { ...draft, price: T.type === 'market' ? D.c[cur] : draft.price, type: T.type, qty: size().qty },
    moneyAt(o, p) { const e = o.entry ?? o.price; return e == null || !o.qty ? '' : smoney(Core.pnl({ ...o, entry: e }, p, cfg())); },
    paint, focus(c) { if (active !== c) { active = c; ui(); } },
    addDrawing(o) { const from = JSON.stringify(ses.drawings); o.s = ed.fresh(o.type); ses.drawings.push(o); this.changed(from); setTool(''); this.select(o); if (TEXTY[o.type]) ed.settings(o, 'tx', 1); },
    changed(from) { undoS.push(from); redoS = []; save(); rail(); }, select(o) { sel = o; ed.show(o); paint(); },
    moveLine(o, k, p) {
      if (draft && !ses.trades.includes(o)) { draft[k] = p; ticket(); return; }
      const px = D.c[cur], e = o.tF != null ? px : o.price; if (k !== 'price' && (k === 'sl' ? (e - p) : (p - e)) * o.side <= 0) return; if (k === 'price' && ((o.type === 'limit') === (o.side > 0) ? p >= px : p <= px)) return; if (k === 'price' && ((o.sl != null && (p - o.sl) * o.side <= 0) || (o.tp != null && (o.tp - p) * o.side <= 0))) return;
      o[k] = p; if (k === 'sl' && o.tF == null) o.sl0 = p;
    },
    lineDone() { save(); panel(); }, cutAt(i) { setTool(''); jump(i); }
  };
  function paint() { for (const c of charts) c.paint(); }

  // ── малювання: панель, скасування
  function rail() {
    $('rail').innerHTML = TOOLS.map(([k, n, d]) => `<button class="ic" data-t="${k}" title="${n}" aria-label="${n}" aria-pressed="${tool === k}">${icon(d)}</button>`).join('') + '<hr>' +
      [['magnet', 'Слабкий магніт до цін свічки', '<path d="M4 3v7a6 6 0 0 0 12 0V3h-4v7a2 2 0 0 1-4 0V3zM4 6h4M12 6h4"/>', P.magnet], ['hide', 'Сховати малюнки', '<path d="M2.500 10c3.500-6 11.500-6 15 0-3.500 6-11.500 6-15 0z"/><circle cx="10" cy="10" r="2.300"/>', P.hide], ['undo', 'Скасувати (Ctrl+Z)', '<path d="M7 4L3 8l4 4M3 8h9a5 5 0 0 1 0 9H8"/>'], ['redo', 'Повернути', '<path d="M13 4l4 4-4 4M17 8H8a5 5 0 0 0 0 9h4"/>'], ['clear', 'Стерти всі малюнки', '<path d="M4 6h12M8 6V3h4v3M6 6l1 11h6l1-11"/>']].map(([k, n, d, on]) => `<button class="ic" data-a="${k}" title="${n}" aria-label="${n}" ${on == null ? '' : `aria-pressed="${on}"`} ${k === 'undo' && !undoS.length || k === 'redo' && !redoS.length || k === 'clear' && !ses?.drawings.length ? 'disabled' : ''}>${icon(d)}</button>`).join('');
  }
  const reorder = (o, up) => { const f = JSON.stringify(ses.drawings); ses.drawings = ses.drawings.filter(x => x !== o); up ? ses.drawings.push(o) : ses.drawings.unshift(o); app.changed(f); paint(); };
  const clone = o => { const f = JSON.stringify(ses.drawings), n = JSON.parse(JSON.stringify(o)), a = active, dy = a.py(0) - a.py(24); delete n.lock; delete n.al; n.pts = n.pts.map(p => ({ t: o.type === 'brush' ? a.fit(a.tf_(p.t) + 4) : a.it(a.ti(p.t) + 4), p: +(p.p - dy).toFixed(D.prec) })); ses.drawings.push(n); app.changed(f); app.select(n); };
  const ed = Editor({ $, app, P, icon, esc, parse, toast, save, tz, zone: zname, dialog: (...a) => dialog(...a), snap: () => JSON.stringify(ses.drawings), remove: () => delSel(), order: reorder, clone, ticket: () => toTicket(), drop(o) { ses.drawings = ses.drawings.filter(x => x !== o); undoS.pop(); app.select(null); rail(); save(); } });
  function setTool(t) { tool = t; if (t && t !== 'cut' && P.hide) { P.hide = false; save(); } for (const c of charts) c.cancel(); if (t) app.select(null); rail(); $('cut').setAttribute('aria-pressed', t === 'cut'); if (t === 'cut') { pause(); toast('Натисніть на свічку, з якої почати.'); } }
  function history(from, to) { if (!from.length) return; to.push(JSON.stringify(ses.drawings)); ses.drawings = JSON.parse(from.pop()); app.select(null); rail(); save(); }
  $('rail').onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('t' in b.dataset) return setTool(b.dataset.t); const a = b.dataset.a; if (a === 'magnet') { P.magnet = !P.magnet; rail(); save(); } if (a === 'hide') { P.hide = !P.hide; app.select(null); rail(); save(); } if (a === 'undo') history(undoS, redoS); if (a === 'redo') history(redoS, undoS); if (a === 'clear') { const f = JSON.stringify(ses.drawings); ses.drawings = []; app.select(null); app.changed(f); } };
  const delSel = () => { if (!sel) return; const f = JSON.stringify(ses.drawings); ses.drawings = ses.drawings.filter(o => o !== sel); app.select(null); app.changed(f); };
  const toTicket = () => { const [e, t, s] = sel.pts; draft = { side: t.p >= e.p ? 1 : -1, price: e.p, sl: s.p, tp: t.p }; const above = e.p > D.c[cur]; T.type = Math.abs(e.p - D.c[cur]) < Core.atr(active.w) * .05 ? 'market' : (draft.side > 0) === above ? 'stop' : 'limit'; showTab('trade'); document.body.classList.add('side'); ticket(); };

  // ── реплей
  const nextSeq = () => seq++;
  function advance(to) {
    to = Math.min(to, D.n - 1); const ev = []; while (cur < to) { cur++; ev.push(...Core.step(ses.trades, D.t[cur], D.o[cur], D.h[cur], D.l[cur], nextSeq)); }
    if (ev.length) { const [k, o] = ev[ev.length - 1]; toast(k === 'fill' ? `Ордер виконано за ${fmt(o.entry)}` : `${o.why === 'TP' ? 'Ціль' : 'Стоп'}: ${smoney(Core.pnl(o, o.exit, cfg()))}`); save(); }
    return ev.length;
  }
  // сигнал на лінії: ціна торкнулась — пауза, сигнал знімається
  function alerts(from, to) {
    for (const o of ses.drawings) if (o.al) { const [a, b] = o.pts; for (let i = from + 1; i <= to; i++) { const t = D.t[i]; let p = a.p; if (o.type === 'hray' && t < a.t) continue; if (o.type === 'trend') { const [m, n] = a.t <= b.t ? [a, b] : [b, a]; if (t < m.t || t > n.t || m.t === n.t) continue; p = m.p + (n.p - m.p) * (t - m.t) / (n.t - m.t); } if (Math.min(D.l[i], D.c[i - 1]) <= p && Math.max(D.h[i], D.c[i - 1]) >= p) { delete o.al; pause(); toast(`Ціна торкнулась лінії ${fmt(p)}.`); ed.show(sel); save(); break; } } }
  }
  const stepTf = () => P.step === 'tf' ? active.tf : D.base;
  function fwd() { if (cur >= D.n - 1) { pause(); toast('Це кінець завантаженої історії.'); return; } const a = app.agg(stepTf()), k = Core.lastLE(a.s, cur), end = j => (a.s[j + 1] ?? D.n) - 1; const was = cur, hit = advance(cur < end(k) ? end(k) : end(k + 1)); alerts(was, cur); tick(hit); }
  function back() {
    pause(); const a = app.agg(stepTf()), k = Core.lastLE(a.s, cur); if (k < 1) return; const to = a.s[k] - 1, old = ses.trades, oc = cur, n = Core.rewind(old, D.t[to]);
    if (JSON.stringify(n) !== JSON.stringify(old)) toast('Угоди відмотано разом із часом.', 'Повернути', () => { ses.trades = old; cur = oc; tick(1); });
    ses.trades = n; cur = to; tick(1);
  }
  function jump(i) { // стрибок назад зберігає закриті угоди в журналі
    pause(); i = Math.max(Math.min(50, D.n - 1), Math.min(D.n - 1, i));
    if (i >= cur) advance(i); else {
      const old = ses.trades, oc = cur, live = old.filter(o => !Core.isClosed(o)).length; ses.trades = old.filter(Core.isClosed).map(o => ({ ...o, frozen: true })); cur = i;
      if (live) toast('Відкриті угоди знято через стрибок назад.', 'Повернути', () => { ses.trades = old; cur = oc; tick(1); });
    }
    for (const c of charts) { c.right = null; } tick(1);
  }
  let last = 0; function loop(ts) { if (!playing) return; const dt = 1000 / SPEED[P.speed]; if (ts - last >= dt) { let n = Math.min(4, Math.max(1, Math.floor((ts - last) / dt))); last = ts; while (n-- && playing) fwd(); } requestAnimationFrame(loop); }
  const PLAY = icon('<path d="M6 3.500v13l11-6.500z" fill="currentColor"/>'), PAUSE = icon('<path d="M6 4v12M14 4v12" stroke-width="3.500"/>');
  function pause() { playing = false; $('play').innerHTML = PLAY; } const toggle = () => { if (playing) return pause(); if (!D) return; playing = true; last = 0; $('play').innerHTML = PAUSE; requestAnimationFrame(loop); };
  function tick(full) { $('scrub').value = cur; $('date').textContent = when(D.t[cur] + D.base * Core.MIN); paint(); if (full) panel(); else live(); save(); }
  $('bSet').innerHTML = icon('<path d="M3 6.500h13.500v10H3zM3 6.500l10-3v3M12.500 11.500h4"/>'); $('bUpd').innerHTML = icon('<path d="M16 8a6.300 6.300 0 0 0-11.700-1M4 12a6.300 6.300 0 0 0 11.700 1M4 3.500V7h3.500M16 16.500V13h-3.500"/>'); $('bKeys').innerHTML = icon('<rect x="2.500" y="5" width="15" height="10" rx="2"/><path d="M5.500 8h.01M8.500 8h.01M11.500 8h.01M14.500 8h.01M7 12h6"/>');
  $('cut').innerHTML = icon('<circle cx="5" cy="5" r="2.200"/><circle cx="5" cy="15" r="2.200"/><path d="M7 6.300L17 14M7 13.700L17 6"/>'); $('rand').innerHTML = icon('<rect x="3" y="3" width="14" height="14" rx="2"/><path d="M7 7h.01M13 13h.01M13 7h.01M7 13h.01M10 10h.01" stroke-width="2.400"/>'); $('back').innerHTML = icon('<path d="M14 4v12L6 10zM4 4v12"/>'); $('fwd').innerHTML = icon('<path d="M6 4v12l8-6zM16 4v12"/>');
  $('play').onclick = toggle; $('fwd').onclick = () => { pause(); fwd(); }; $('back').onclick = back; $('cut').onclick = () => setTool(tool === 'cut' ? '' : 'cut');
  const random = () => { const a = app.agg(active.tf); jump(a.s[Math.max(1, Math.floor(a.n * (.1 + Math.random() * .8)))] - 1); }; $('rand').onclick = random;
  $('scrub').onchange = e => jump(+e.target.value); $('scrub').oninput = e => { pause(); $('date').textContent = when(D.t[+e.target.value]); };
  $('speed').value = P.speed; const spv = () => $('spv').textContent = SPEED[P.speed] + '/с'; spv(); $('speed').oninput = e => { P.speed = +e.target.value; spv(); save(); };
  $('stepsz').onchange = e => { P.step = e.target.value; save(); };
  $('date').onclick = () => { const iso = t => new Date(t + tz(t)).toISOString().slice(0, 16); dialog('Перейти до дати', `<label class="f">Дата й час (${esc(zname())})<input id="jd" type="datetime-local" value="${iso(D.t[cur])}" min="${iso(D.t[0])}" max="${iso(D.t[D.n - 1])}"></label><p>Історія: ${when(D.t[0], false)} — ${when(D.t[D.n - 1], false)}.</p><button class="go" id="jg">Перейти</button>`); $('jg').onclick = () => { const v = $('jd').value; if (!v) return; const u = Date.parse(v + 'Z'); $('dlg').close(); jump(Core.lastLE(D.t, u - tz(u - tz(u)))); }; };

  // ── квиток
  function start(side) { if (draft?.side === side) { draft = null; return ticket(); } const h = Core.atr(active.w) * 1.5 || D.c[cur] * .002, p = D.c[cur]; draft = { side, price: +(T.type === 'limit' ? p - side * h : T.type === 'stop' ? p + side * h : p).toFixed(D.prec) }; const e = draft.price; draft.sl = +(e - side * h).toFixed(D.prec); draft.tp = +(e + side * 2 * h).toFixed(D.prec); ticket(); }
  const entry = () => T.type === 'market' ? D.c[cur] : draft.price;
  function size() { const c = cfg(), e = entry(); if (T.mode === 'qty') return { qty: T.qty }; if (draft.sl == null || draft.sl === e || e == null) return { qty: 0 }; return { qty: Core.stats(ses.trades, c).balance * T.risk / 100 / Core.riskOf(e, draft.sl, 1, c) }; }
  function check() {
    const e = entry(), { side, sl, tp } = draft, px = D.c[cur]; if (!(e > 0)) return 'Вкажіть ціну входу.';
    if (T.type === 'limit' && (px - e) * side <= 0) return `Ліміт має бути ${side > 0 ? 'нижче' : 'вище'} поточної ціни ${fmt(px)}.`; if (T.type === 'stop' && (e - px) * side <= 0) return `Стоп-ордер має бути ${side > 0 ? 'вище' : 'нижче'} поточної ціни ${fmt(px)}.`;
    if (sl != null && (e - sl) * side <= 0) return `Стоп-лос має бути ${side > 0 ? 'нижче' : 'вище'} входу.`; if (tp != null && (tp - e) * side <= 0) return `Тейк-профіт має бути ${side > 0 ? 'вище' : 'нижче'} входу.`;
    if (T.mode === 'risk' && sl == null) return 'Для розміру за ризиком потрібен стоп-лос.'; if (!(size().qty > 0)) return 'Розмір позиції має бути більшим за нуль.';
  }
  function ticket() {
    $('ticket').hidden = !draft; for (const [id, s] of [['buy', 1], ['sell', -1]]) $(id).setAttribute('aria-pressed', draft?.side === s); paint(); if (!draft) return;
    for (const b of $('otype').children) b.setAttribute('aria-pressed', b.dataset.v === T.type); $('priceF').hidden = T.type === 'market'; const set = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v ?? ''; };
    set('oPrice', draft.price); set('oSL', draft.sl); set('oTP', draft.tp); $('oMode').value = T.mode; set('oVal', T.mode === 'risk' ? T.risk : T.qty); summary(); save();
  }
  function summary() {
    const e = entry(), q = size().qty, c = cfg(), er = check(), o = { side: draft.side, entry: e, qty: q }, row = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`;
    $('osum').innerHTML = row('Кількість', num(q, q < 10 ? 4 : 2)) + row('Вхід', fmt(e || 0)) + (draft.sl != null ? row('Збиток на стопі', money(Core.pnl(o, draft.sl, c))) : '') + (draft.tp != null ? row('Прибуток на цілі', money(Core.pnl(o, draft.tp, c))) : '') + (draft.sl != null && draft.tp != null && e !== draft.sl ? row('Ризик до прибутку', '1 : ' + num(Math.abs(draft.tp - e) / Math.abs(e - draft.sl))) : '');
    $('oerr').hidden = !er; $('oerr').textContent = er || ''; $('submit').disabled = !!er; $('submit').textContent = T.type === 'market' ? (draft.side > 0 ? 'Відкрити лонг' : 'Відкрити шорт') : 'Поставити ордер';
  }
  $('buy').onclick = () => start(1); $('sell').onclick = () => start(-1);
  $('otype').onclick = e => { const v = e.target.dataset.v; if (!v) return; T.type = v; const s = draft.side; draft = null; start(s); };
  for (const [id, k] of [['oPrice', 'price'], ['oSL', 'sl'], ['oTP', 'tp']]) $(id).oninput = e => { draft[k] = parse(e.target.value); summary(); paint(); };
  $('oVal').oninput = e => { T[T.mode] = parse(e.target.value) || 0; summary(); paint(); save(); }; $('oMode').onchange = e => { T.mode = e.target.value; ticket(); };
  $('submit').onclick = () => {
    if (check()) return; const t = D.t[cur], o = { id: Date.now().toString(36) + seq, side: draft.side, type: T.type, sl: draft.sl, tp: draft.tp, sl0: draft.sl, qty: size().qty, tC: t }; if (T.type === 'market') { o.tF = t; o.entry = D.c[cur]; } else o.price = draft.price;
    for (const k of ['sl', 'tp', 'sl0']) if (o[k] == null) delete o[k]; ses.trades.push(o); draft = null; ticket(); panel(); save(); toast(o.tF != null ? `Відкрито за ${fmt(o.entry)}. Гортайте далі.` : 'Ордер чекає на ціну.');
  };

  // ── праворуч: позиції та журнал
  function live() {
    const c = cfg(), px = D.c[cur], fl = ses.trades.filter(Core.isOpen).reduce((s, o) => s + Core.pnl(o, px, c), 0); $('equity').textContent = money(ses.net + ses.balance + fl); $('float').textContent = fl ? `Відкрито ${smoney(fl)}` : '';
    for (const e of $('pos').querySelectorAll('[data-p]')) { const o = ses.trades.find(x => x.id === e.dataset.p); if (o) { const v = Core.pnl(o, px, c); e.textContent = smoney(v); e.className = v >= 0 ? 'up' : 'dn'; } } if (draft) summary();
  }
  function panel() {
    ses.net = Core.stats(ses.trades, cfg()).net; const L = ses.trades.filter(o => !Core.isClosed(o));
    $('pos').innerHTML = L.length ? L.map(o => `<div class="row" data-id="${o.id}"><div><b>${o.side > 0 ? 'Лонг' : 'Шорт'} ${num(o.qty, o.qty < 10 ? 4 : 2)}</b>${o.tF != null ? `<b data-p="${o.id}"></b>` : `<span>${o.type === 'limit' ? 'ліміт' : 'стоп'} ${fmt(o.price)}</span>`}</div><small>${o.tF != null ? 'вхід ' + fmt(o.entry) : ''}${o.sl != null ? ' SL ' + fmt(o.sl) : ''}${o.tp != null ? ' TP ' + fmt(o.tp) : ''}</small><div style="justify-content:start;margin-top:6px">${o.tF != null ? '<button data-c="close">Закрити</button><button data-c="half">Половину</button><button data-c="be">Стоп у нуль</button>' : '<button data-c="drop">Зняти</button>'}</div></div>`).join('') : '<small>Немає. Натисніть «Купити» або «Продати», потім посуньте SL і TP прямо на графіку.</small>';
    live(); if (tab === 'stats') journal();
  }
  $('pos').onclick = e => {
    const a = e.target.dataset.c; if (!a) return; const o = ses.trades.find(x => x.id === e.target.closest('.row').dataset.id), t = D.t[cur], px = D.c[cur];
    if (a === 'drop') ses.trades = ses.trades.filter(x => x !== o); if (a === 'close') { Core.close(o, t, px, 'Вручну', nextSeq()); toast(`Закрито: ${smoney(Core.pnl(o, px, cfg()))}`); }
    if (a === 'half') { const h = { ...o, id: o.id + 'h' + seq, qty: o.qty / 2 }; o.qty /= 2; Core.close(h, t, px, 'Частково', nextSeq()); ses.trades.push(h); }
    if (a === 'be') { if ((px - o.entry) * o.side <= 0) return toast('Ціна ще не вийшла в прибуток.'); o.sl = o.entry; } panel(); paint(); save();
  };
  function journal() {
    const c = cfg(), s = Core.stats(ses.trades, c), k = (n, v, cl = '') => `<div><small>${n}</small><b class="${cl}">${v}</b></div>`;
    const lo = Math.min(...s.curve), hi = Math.max(...s.curve), X = i => i / Math.max(1, s.curve.length - 1) * 300, Y = v => 110 - (v - lo) / (hi - lo || 1) * 100;
    $('stats').innerHTML = !s.n ? '<b>Закритих угод ще немає</b><p>Відкрийте угоду, прогорніть історію до стопа чи цілі, і тут зʼявляться крива капіталу та статистика.</p>' :
      `<svg id="eq" viewBox="0 0 300 120" preserveAspectRatio="none" role="img" aria-label="Крива капіталу"><path d="M0 ${Y(ses.balance)}H300" stroke="var(--dim)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><polyline points="${s.curve.map((v, i) => X(i) + ',' + Y(v)).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
      <div class="kpi">${k('Результат', smoney(s.net), s.net >= 0 ? 'up' : 'dn')}${k('Угод', s.n)}${k('Прибуткових', num(s.win * 100, 0) + '%')}${k('Профіт-фактор', s.pf === Infinity ? '∞' : num(s.pf))}${k('Середній R', s.rn ? num(s.avgR) + 'R' : '—')}${k('Просадка', num(s.dd * 100, 1) + '%')}${k('Збитків поспіль', s.worst)}${k('Баланс', money(s.balance))}</div>
      <button id="csv" style="border:1px solid var(--line)">Зберегти CSV</button><h2>Угоди</h2>` + s.list.slice().reverse().slice(0, 200).map(o => { const v = Core.pnl(o, o.exit, c), r = o.sl0 != null && o.sl0 !== o.entry ? v / Core.riskOf(o.entry, o.sl0, o.qty, c, o.tX) : null; return `<div class="row" data-id="${o.id}"><div><b>${o.side > 0 ? 'Лонг' : 'Шорт'}, ${esc(o.why)}</b><b class="${v >= 0 ? 'up' : 'dn'}">${smoney(v)}${r == null ? '' : `, ${num(r, 1)}R`}</b></div><div><small>${when(o.tF)}<br>${fmt(o.entry)} → ${fmt(o.exit)}</small><button data-go>Показати</button></div><input data-note maxlength="300" placeholder="Нотатка: сетап, помилка, емоції" aria-label="Нотатка" value="${esc(o.note || '')}" style="margin-top:6px"></div>`; }).join('');
  }
  $('stats').onclick = async e => {
    if (e.target.id === 'csv') return exportCSV(); if (!('go' in e.target.dataset)) return; const o = ses.trades.find(x => x.id === e.target.closest('.row').dataset.id);
    if (o.tF > D.t[cur]) return toast('Ця угода попереду в часі. Перейдіть до її дати, щоб побачити.'); active.goto(o.tF); document.body.classList.remove('side');
  };
  $('stats').onchange = e => { if ('note' in e.target.dataset) { ses.trades.find(x => x.id === e.target.closest('.row').dataset.id).note = e.target.value; save(); } };
  async function exportCSV() {
    const c = cfg(), iso = t => new Date(t).toISOString(), q = s => { s = String(s ?? ''); if (/^[=+@-]/.test(s) && isNaN(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const data = '\uFEFF' + [['entry_bar_utc', 'exit_bar_utc', 'side', 'qty', 'entry', 'exit', 'initial_sl', 'reason', 'pnl', 'note'], ...Core.stats(ses.trades, c).list.map(o => [iso(o.tF), iso(o.tX), o.side > 0 ? 'long' : 'short', o.qty, o.entry, o.exit, o.sl0, o.why, Core.pnl(o, o.exit, c).toFixed(2), o.note])].map(r => r.map(q).join(',')).join('\r\n'), filename = 'training-trade-journal.csv';
    if (!hosted) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return; }
    try { if (!downloads) throw 0; await downloads.save({ filename, data }); } catch { try { await navigator.clipboard.writeText(data); toast('Файл не збережено, журнал скопійовано в буфер.'); } catch { toast('Не вдалося зберегти журнал.'); } }
  }
  let downloads = null; if (window.claude?.use) { claude.use('downloads').then(d => downloads = d).catch(() => { }); claude.use('desktop').then(async d => { if (await d?.install?.state() === 'available') { $('install').hidden = false; $('install').onclick = () => d.install.request().catch(() => toast('Встановлення скасовано.')); } }).catch(() => { }); }
  
  function showTab(t) { tab = t; $('trade').hidden = t !== 'trade'; $('stats').hidden = t !== 'stats'; document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === t)); if (t === 'stats') journal(); }
  document.querySelector('.tabs').onclick = e => e.target.dataset.tab && showTab(e.target.dataset.tab); $('panel').onclick = () => document.body.classList.toggle('side');

  // ── верхня панель
  function ui() {
    $('tfs').innerHTML = Core.TFS.map(([m, n]) => `<button data-m="${m}" ${m >= D.base && m % D.base === 0 ? '' : `disabled title="Потрібна хвилинна історія: завантажте її в програмі"`} aria-pressed="${active.tf === m}">${n}</button>`).join('');
    const own = Object.entries(S.sets || {}), opt = ([k, n]) => `<option value="${esc(k)}" ${k === S.active ? 'selected' : ''}>${esc(n)}${sets[k] && !ready(k) ? ' ↓' : ''}</option>`; $('sym').innerHTML = LIST.map(([g, l]) => `<optgroup label="${g}">${Object.entries(l).map(opt).join('')}</optgroup>`).join('') + (own.length ? `<optgroup label="Ваші файли">${own.map(opt).join('')}</optgroup>` : ''); $('zone').value = P.zone;
    $('stepsz').innerHTML = `<option value="tf">Свічка</option><option value="base">По ${D.base < 60 ? D.base + ' хв' : D.base / 60 + ' год'}</option>`; $('stepsz').value = P.step;
    $('bTwo').setAttribute('aria-pressed', P.two); $('main').classList.toggle('two', P.two); for (const c of charts) c.el.classList.toggle('on', c === active);
  }
  $('tfs').onclick = e => { const m = +e.target.dataset.m; if (!m) return; const mid = active.hoverT; active.tf = m; active.right = null; if (active === charts[0]) ses.tf = m; else P.tf2 = m; ui(); paint(); save(); };
  $('bTwo').onclick = () => { P.two = !P.two; layout(); ui(); paint(); save(); }; $('sym').onchange = e => open(e.target.value);
  function layout() { const ok = m => m >= D.base && m % D.base === 0; if (!charts[0]) charts[0] = new Chart($('main'), app, ses.tf); if (P.two && !charts[1]) charts[1] = new Chart($('main'), app, P.tf2); if (!P.two && charts[1]) charts.pop().destroy(); if (charts[1] && !ok(charts[1].tf)) charts[1].tf = 1440; if (!charts.includes(active)) active = charts[0]; }
  function dialog(title, html) { const d = $('dlg'); d.onchange = null; d.innerHTML = `<button class="x" aria-label="Закрити">Закрити</button><h3>${title}</h3>${html}`; d.querySelector('.x').onclick = () => d.close(); if (!d.open) d.showModal(); }
  $('dlg').onclick = e => { if (e.target === $('dlg')) { const r = $('dlg').getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) $('dlg').close(); } };
  $('bInd').onclick = () => { dialog('Індикатори', IND.map(([k, n, l]) => `<label class="chk"><input type="checkbox" data-i="${k}" ${P.ind[k] ? 'checked' : ''}><span>${n}</span>${l ? `<input type="number" min="2" max="500" data-l="${k}" value="${P.len[k]}" aria-label="Період ${n}">` : ''}</label>`).join('')); $('dlg').onchange = e => { const { i, l } = e.target.dataset; if (i) P.ind[i] = e.target.checked; if (l) P.len[l] = Math.max(2, Math.min(500, Math.round(+e.target.value) || 20)); tick(1); }; };
  // ── години й вигляд
  $('zone').innerHTML = ZONES.map(([z, n]) => `<option value="${z}">${n}</option>`).join(''); $('zone').onchange = e => { P.zone = e.target.value; tick(1); };
  const hm = m => p2(Math.floor(m / 60) % 24) + ':' + p2(m % 60), mh = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  $('bHours').onclick = () => {
    dialog('Години', `<p>Підсвічуються на таймфреймах до H1. Час за поясом графіка: ${esc(zname())}. Пояс змінюється внизу праворуч.</p>` + P.hours.map((h, i) => `<div class="hr"><input type="checkbox" data-h="${i}" data-k="on" ${h.on ? 'checked' : ''} aria-label="Показувати ${esc(h.n)}"><input data-h="${i}" data-k="n" value="${esc(h.n)}" maxlength="20" aria-label="Назва"><input type="time" data-h="${i}" data-k="a" value="${hm(h.a)}" aria-label="Початок"><input type="time" data-h="${i}" data-k="b" value="${hm(h.b)}" aria-label="Кінець"><input type="color" data-h="${i}" data-k="c" value="${h.c}" aria-label="Колір"></div>`).join('') + `<label class="f" style="margin-top:14px">Початок дня для H4, Daily, Weekly<select id="hDay"><option value="utc">00:00 UTC</option><option value="ny">17:00 Нью-Йорк (як у форекс-брокерів)</option></select></label>`);
    $('hDay').value = P.day; $('dlg').onchange = e => { const { h, k } = e.target.dataset, v = e.target.value; if (k) { if (!v && k !== 'on') return; P.hours[h][k] = k === 'on' ? e.target.checked : k === 'a' || k === 'b' ? mh(v) : v; } if (e.target.id === 'hDay') { P.day = v; cache = {}; for (const c of charts) { c.key = ''; c.right = null; } } tick(1); };
  };
  $('bLook').onclick = () => {
    const F = [['bg', 'Фон'], ['up', 'Свічка вгору'], ['dn', 'Свічка вниз'], ['edge', 'Контур і тінь'], ['draw', 'Малюнки']], cs = [[12, 30, 14, 34], [26, 22, 18, 8], [40, 14, 10, 30], [54, 20, 16, 12], [68, 26, 12, 26], [82, 12, 22, 8], [96, 10, 18, 22]];
    const card = ([k, t]) => { const c = t.c; return `<button data-th="${k}" aria-pressed="${P.theme === k}" style="--w:${t.wall};--i:${t.ink}"><svg viewBox="0 0 110 58" preserveAspectRatio="none" aria-hidden="true"><rect width="110" height="58" fill="${c.bg}"/>${cs.map(([x, y, h], i) => `<path d="M${x} ${y - 5}v${h + 11}" stroke="${c.edge}"/><rect x="${x - 4}" y="${y}" width="8" height="${h}" fill="${i % 3 === 1 ? c.dn : c.up}" stroke="${c.edge}" stroke-width=".8"/>`).join('')}</svg><span>${t.n}</span></button>`; };
    dialog('Вигляд', `<div class="themes">${Object.entries(THEMES).map(card).join('')}</div><h4>Графік</h4><div class="seg">${['З теми', ...Object.keys(LOOK)].map(k => `<button data-look="${k}">${k}</button>`).join('')}</div>` + F.map(([k, n]) => `<label class="chk"><span>${n}</span><input type="color" data-c="${k}" value="${P.col[k]}"></label>`).join('') + `<label class="chk"><span>Сітка</span><input type="checkbox" id="lG" ${P.grid ? 'checked' : ''}></label><label class="chk"><span>Прозоре скло (вимкніть, якщо компʼютер гальмує)</span><input type="checkbox" id="lGl" ${P.glass ? 'checked' : ''}></label>`);
    const put = c => { P.col = { ...c }; for (const i of $('dlg').querySelectorAll('[data-c]')) i.value = P.col[i.dataset.c]; theme(); ed.show(sel); save(); };
    $('dlg').querySelectorAll('[data-th]').forEach(b => b.onclick = () => { P.theme = b.dataset.th; $('dlg').querySelectorAll('[data-th]').forEach(x => x.setAttribute('aria-pressed', x === b)); put(THEMES[P.theme].c); });
    $('dlg').querySelectorAll('[data-look]').forEach(b => b.onclick = () => put(LOOK[b.dataset.look] || THEMES[P.theme].c));
    $('dlg').querySelectorAll('[data-c]').forEach(i => i.oninput = () => { P.col = { ...P.col, [i.dataset.c]: i.value }; theme(); save(); }); $('lG').onchange = e => { P.grid = e.target.checked; paint(); save(); }; $('lGl').onchange = e => { P.glass = e.target.checked; theme(); save(); };
  };
  $('bSet').onclick = () => {
    dialog('Рахунок', `<div class="two2"><label class="f">Стартовий баланс, $<input id="sB" inputmode="decimal" value="${ses.balance}"></label><label class="f">Комісія за сторону, %<input id="sF" inputmode="decimal" value="${ses.fee}"></label></div><label class="f">Спред, у пунктах ціни<input id="sS" inputmode="decimal" value="${ses.spread}"></label><p>Якщо одна свічка зачепила і стоп, і ціль, зараховується стоп. Зміни перераховують усі угоди цього інструмента.</p><button class="go" id="sOk">Зберегти</button><p><button id="sR" class="err" style="border:1px solid currentColor">Очистити угоди інструмента</button></p>`);
    $('sOk').onclick = () => { const b = parse($('sB').value); if (!(b > 0)) return toast('Баланс має бути більшим за нуль.'); ses.balance = b; ses.fee = Math.max(0, parse($('sF').value) || 0); ses.spread = Math.max(0, parse($('sS').value) || 0); $('dlg').close(); tick(1); };
    $('sR').onclick = () => { const old = ses.trades; ses.trades = []; $('dlg').close(); tick(1); toast('Угоди очищено.', 'Повернути', () => { ses.trades = old; tick(1); }); };
  };
  $('bKeys').onclick = () => dialog('Клавіші', `<div class="keys">${[['Пробіл', 'грати або пауза'], ['→ ←', 'крок уперед, крок назад'], ['↑ ↓', 'швидше, повільніше'], ['C', 'обрати старт на графіку'], ['R', 'випадкове місце'], ['B / S', 'купити / продати'], ['Shift', 'тримайте, щоб лінія йшла рівно'], ['T H Z F', 'лінія, промінь, прямокутник, Фібоначчі'], ['L K', 'лонг, шорт: ризик і ціль'], ['G E U', 'ламана, пензель, крива'], ['N X V', 'коментар, текст, підпис'], ['D M', 'відстань у часі, у ціні'], ['Подвійний клік', 'налаштування фігури'], ['Delete', 'видалити виділене'], ['Ctrl Z', 'скасувати малюнок'], ['Esc', 'курсор']].map(([a, b]) => `<kbd>${a}</kbd><span>${b}</span>`).join('')}</div><p>Колесо масштабує, перетягування гортає. Цінову й часову осі теж можна тягнути; подвійний клік по осі повертає автомасштаб.</p>`);
  addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range' || $('dlg').open || !D || document.querySelector('.pop')) return; const k = e.code;
    if ((e.ctrlKey || e.metaKey) && k === 'KeyZ') { e.preventDefault(); return e.shiftKey ? history(redoS, undoS) : history(undoS, redoS); } if (e.ctrlKey || e.metaKey || e.altKey) return;
    const m = { Space: toggle, ArrowRight: () => { pause(); fwd(); }, ArrowLeft: back, ArrowUp: () => sp(1), ArrowDown: () => sp(-1), KeyC: () => setTool('cut'), KeyR: random, KeyB: () => start(1), KeyS: () => start(-1), ...Object.fromEntries(Object.entries({ T: 'trend', H: 'hray', Z: 'rect', F: 'fib', L: 'long', K: 'short', G: 'path', E: 'brush', U: 'curve', N: 'note', X: 'text', V: 'pin', D: 'drange', M: 'prange' }).map(([a, b]) => ['Key' + a, () => setTool(b)])), Enter: () => active.finish(), Delete: delSel, Backspace: delSel, Escape: () => { setTool(''); app.select(null); if (draft) { draft = null; ticket(); } } }[k];
    if (m) { e.preventDefault(); m(); }
  }); const sp = d => { P.speed = Math.max(0, Math.min(6, P.speed + d)); $('speed').value = P.speed; spv(); save(); };

  // ── дані
  let dbp; const idb = () => dbp ??= new Promise((ok, no) => { const r = indexedDB.open('vidmotka', 1); r.onupgradeneeded = () => r.result.createObjectStore('sets'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const db = async (mode, f) => { const s = (await idb()).transaction('sets', mode).objectStore('sets'); return new Promise((ok, no) => { const r = f(s); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(Error('Не вдалося завантажити файл даних.')); document.head.append(s); });
  let prog = null; // стан локальної програми: { jobs, have } або null на звичайній сторінці
  const api = (p, body) => fetch('/api/' + p, body ? { method: 'POST', headers: { 'X-Training-Trade': '1' }, body: JSON.stringify(body) } : undefined).then(r => { if (!r.ok) throw Error('Програма не відповідає.'); return r; });
  const ready = id => !ALL[id] || PACKS.includes(id) || prog?.have[id] > 0;
  async function inflate(p) { const b = Uint8Array.from(atob(p.z), c => c.charCodeAt()); return { ...p, rows: await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).text() }; }
  async function get(id) {
    if (!ALL[id]) return sets[id].d || db('readonly', s => s.get(id));
    if (prog?.have[id]) { const r = await api(`bars?sym=${id}&years=${P.years}`), div = +r.headers.get('X-Div'), d = Core.fromBin(await r.arrayBuffer(), div, Math.round(Math.log10(div)), 1); if (d.n > 100) { const fx = await (await api('fx?sym=' + id)).json(); if (fx.length) d.fx = fx; return d; } }
    if (!PACKS.includes(id)) return null; if (!window.PACK?.[id]) await script(`data/${id}.js`); const d = Core.unpack(await inflate(window.PACK[id])); delete window.PACK[id]; return d;
  }
  const ui0 = () => { if (D) ui(); };
  let opening = 0; async function open(id) {
    pause(); flush(); const my = ++opening; if (!sets[id]) id = 'EURUSD'; if (!ready(id)) { ui0(); return prog ? (D && (prog.jobs.some(j => j.sym === id && j.state !== 'error') ? toast(`${ALL[id]} ще завантажується.`) : dataDlg(id))) : toast(`${ALL[id]}: історію завантажує програма на комп’ютері.`, 'Скачати', getApp); } $('date').textContent = 'Завантажую…'; let d; try { d = await get(id); if (!d?.n) throw Error('Для цього інструмента ще немає даних.'); } catch (e) { toast(e.message); if (D) { ui(); tick(1); } else $('date').textContent = ''; return; } if (my !== opening) return;
    D = d; cache = {}; S.active = id; sel = null; draft = null; undoS = []; redoS = []; ed.show(null); app.hoverT = app.hov = null;
    ses = S.sessions[id] ??= { t: Core.bucket(d.t[Math.floor(d.n * .55)], Math.max(60, d.base)) - d.base * Core.MIN, tf: Math.max(60, d.base), trades: [], drawings: [], balance: 10000, fee: 0, spread: 0 };
    if (ses.tf < d.base || ses.tf % d.base) ses.tf = d.base; cur = Math.max(0, Core.lastLE(d.t, ses.t)); seq = Math.max(0, ...ses.trades.map(o => o.seq || 0)) + 1;
    layout(); charts[0].tf = ses.tf; for (const c of charts) c.right = null; $('scrub').max = d.n - 1; ui(); rail(); ticket(); tick(1);
  }
  async function add(id, name, d) { if (sets[id] && D && S.active === id) { pause(); } sets[id] = { name, d }; let kept = true; try { await db('readwrite', s => s.put(d, id)); const m = (S.sets ??= {}); m[id] = name; } catch { kept = false; } save(); $('dlg').close(); await open(id); toast(kept ? `Додано ${d.n.toLocaleString('uk-UA')} свічок.` : 'Дані відкрито, але браузер не дав їх зберегти.'); }
  // Завантажувач історії в програмі та імпорт CSV
  const STATE = { wait: 'у черзі', run: 'завантажується', done: 'готово', error: '' };
  function jobs() {
    const e = $('jobs'); if (!e || !prog) return; const busy = prog.jobs.some(j => j.state === 'run' || j.state === 'wait'); $('jStop').hidden = !busy;
    e.innerHTML = prog.jobs.map(j => `<div class="row"><div><b>${esc(ALL[j.sym])}</b><span>${j.live && j.state !== 'error' ? 'оновлюється' : j.state === 'run' ? Math.floor(j.done / j.total * 100) + '%' : STATE[j.state]}</span></div><progress max="${+j.total}" value="${+j.done}"></progress><div><small>${esc(j.note || (j.done ? `є ${+j.done} міс. із ${+j.total}${j.phase && j.state !== 'done' ? ', лишилося докачати дрібне' : ''}` : ''))}</small>${j.done ? `<button data-open="${esc(j.sym)}">Відкрити</button>` : ''}</div></div>`).join('');
    e.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { $('dlg').close(); open(b.dataset.open); });
  }
  let shown = {}, stale = false;
  // нові свічки доповнюють відкритий графік: позиція в часі, вигляд, малюнки й угоди лишаються на місці
  async function grow(id, full) {
    const my = opening; let d; try { if (full) d = await get(id); else { const r = await api(`bars?sym=${id}&years=${P.years}&after=${D.t[D.n - 1] / 1000}`), v = +r.headers.get('X-Div'), x = Core.fromBin(await r.arrayBuffer(), v, D.prec, 1); if (x.n) d = Core.append(D, x); } } catch { return; }
    if (!d?.n || my !== opening || !ses) return; const edge = cur === D.n - 1, t = D.t[cur]; for (const c of charts) c.keep(); D = d; cache = {}; cur = Math.max(0, Core.lastLE(D.t, t)); $('scrub').max = D.n - 1;
    if (edge && cur < D.n - 1) { for (const c of charts) c.hold = null; advance(D.n - 1); toast(`Нові свічки, до ${when(D.t[D.n - 1])}.`); } ui(); tick(1);
  }
  async function sync() {
    let p; try { p = await (await api('state')).json(); } catch { return; }
    const had = prog.have, old0 = prog.old || {}, was = prog.rev || {}, now = p.rev || p.have, grew = Object.keys(p.have).filter(k => now[k] !== was[k] || p.have[k] !== had[k]); prog = p; jobs(); if (grew.length) ui0();
    upd = p.update || {}; if (upd.build && upd.build !== BUILD) refresh(); if ($('uSt')) $('uSt').textContent = updText();
    const act = p.jobs.filter(j => (j.state === 'run' || j.state === 'wait') && !j.live), busy = act.length > 0, sum = k => p.jobs.reduce((a, j) => a + j[k], 0);
    $('bData').textContent = busy ? `Дані ↓ ${Math.floor(sum('done') / sum('total') * 100)}%` : 'Дані'; const k = S.active;
    if (!D && grew.length) return open(p.have[k] ? k : grew[0]); if (grew.includes(k)) stale = stale === 'full' || !p.old || !D || p.old[k] !== old0[k] ? 'full' : 'tail';
    if (stale && !p.jobs.some(j => j.sym === k && !j.live && (j.state === 'run' || j.state === 'wait')) && !charts.some(c => c.act)) { const full = stale === 'full'; stale = false; await grow(k, full); }
    const fresh = grew.find(k => !had[k] && k !== S.active && !shown[k]); if (fresh) { shown[fresh] = 1; toast(`${ALL[fresh]}: історія вже є.`, 'Відкрити', () => open(fresh)); }
  }
  // ── оновлення з GitHub: програма сама бере нову версію, сторінка перезавантажується, коли нічого не перерве
  const BUILD = +document.querySelector('meta[name=build]').content; let upd = {}, lastInput = 0, told = false; for (const n of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(n, () => lastInput = Date.now(), { passive: true, capture: true });
  const reload = () => { flush(); sessionStorage.updated = 1; location.reload(); };
  function refresh() { if (!playing && !draft && !tool && !$('dlg').open && !charts.some(c => c.act) && Date.now() - lastInput > 6000) return reload(); if (!told) { told = true; toast('Є нова версія.', 'Оновити зараз', reload); } }
  const updText = () => `Версія ${upd.app || ''}, збірка ${BUILD}. ${upd.note || ''}`;
  $('bUpd').onclick = () => { dialog('Оновлення', `<p>Програма сама перевіряє GitHub кожні дві хвилини, поки відкрита. Угоди, малюнки й історія зберігаються окремо, оновлення їх не чіпає.</p><p id="uSt"></p><button class="go" id="uGo">Перевірити зараз</button>`); $('uSt').textContent = updText(); $('uGo').onclick = () => { $('uSt').textContent = 'Перевіряю…'; api('update', {}).then(sync).catch(e => $('uSt').textContent = e.message); }; };
  function dataDlg(id) {
    const own = Object.entries(S.sets || {});
    dialog('Дані', (prog ? `<b>Хвилинна історія</b><p>Усе качається саме, поки програма відкрита: спершу 10 років історії, далі свіжі свічки щогодини. Тут можна завантажити щось повторно або за інший термін. Джерела: HistData і Dukascopy.</p><div class="two2"><label class="f">Інструмент<select id="lS"><option value="*">Усі 11</option>${Object.entries(ALL).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label class="f">Років<select id="lY">${[1, 2, 3, 5, 7, 10].map(y => `<option ${y === P.years ? 'selected' : ''}>${y}</option>`).join('')}</select></label></div><button class="go" id="lGo">Завантажити</button><div id="jobs" style="margin-top:12px"></div><button id="jStop" class="err" hidden>Зупинити</button>` : `<p>Тут вбудовано EUR/USD, свічки від 5 хвилин. Решту інструментів, хвилинні свічки й історію до 10 років завантажує програма на комп’ютері.</p><button class="go" id="lApp">Скачати програму</button>`) +
      `<h2>Свій файл CSV</h2><p>Експорт із MT4, MT5, HistData, Dukascopy, TradingView. Можна обрати кілька файлів одного інструмента.</p><div class="two2"><label class="f">Назва<input id="cN" placeholder="GBPJPY" maxlength="24"></label><label class="f">Зсув до UTC, год<input id="cZ" inputmode="decimal" value="0"></label></div><button id="cGo" style="border:1px solid var(--line)">Обрати файли</button>` +
      (own.length ? '<h2>Ваші файли</h2>' + own.map(([k, n]) => `<div class="row"><div><span>${esc(n)}</span><button data-del="${esc(k)}">Видалити</button></div></div>`).join('') : ''));
    $('cGo').onclick = () => $('file').click(); $('dlg').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const k = b.dataset.del; try { await db('readwrite', s => s.delete(k)); } catch { } delete S.sets[k]; delete sets[k]; $('dlg').close(); if (S.active === k) await open('EURUSD'); delete S.sessions[k]; ui(); save(); toast('Набір видалено.'); });
    if (!prog) return $('lApp').onclick = getApp; $('lS').value = id || (ready(S.active) && ALL[S.active] ? S.active : '*'); jobs();
    $('lGo').onclick = async () => { P.years = +$('lY').value; save(); const s = $('lS').value; try { prog = await (await api('load', { syms: s === '*' ? Object.keys(ALL) : [s], years: P.years })).json(); jobs(); } catch (e) { toast(e.message); } }; $('jStop').onclick = () => api('stop', {}).then(sync);
  }
  $('bData').onclick = () => dataDlg();
  const APPS = { mac: ['Training-Trade-Mac.pkg', 'Для Mac', 'Відкрийте файл і пройдіть установник. macOS попередить, що розробник невідомий: зайдіть у «Системні параметри» → «Приватність і безпека» → «Усе одно відкрити».'], win: ['Training-Trade-Setup.exe', 'Для Windows', 'Запустіть файл і натисніть «Встановити». Якщо зʼявиться синє вікно Windows: «Подробнее» → «Выполнить в любом случае».'] };
  function getApp() {
    dialog('Скачати програму', '<p>Відкривається окремим вікном Chrome, завантажує хвилинну історію всіх 11 інструментів і працює без інтернету.</p>' + Object.entries(APPS).map(([k, [, n, t]]) => `<button class="go" data-app="${k}" style="margin-top:10px">${n}</button><p>${t}</p>`).join('') + '<p>Програма без платного сертифіката розробника, тому система показує попередження під час першого запуску.</p>');
    $('dlg').querySelectorAll('[data-app]').forEach(b => b.onclick = async () => { const [filename] = APPS[b.dataset.app], n = b.textContent; b.disabled = true; b.textContent = 'Готую файл…'; try { const r = await fetch('apps/' + filename); if (!r.ok) throw Error(); const data = await r.blob(); if (hosted) { if (!downloads) throw Error(); await downloads.save({ filename, data }); } else saveBlob(data, filename); } catch (e) { toast(e?.code === 'declined' ? 'Збереження скасовано.' : 'Не вдалося зберегти файл тут. Відкрийте сторінку в браузері на комп’ютері.'); } b.disabled = false; b.textContent = n; });
  }
  $('bApp').onclick = getApp;
  const saveBlob = (b, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  async function readFiles(fs) { fs = [...fs]; if (!fs.length) return; const z = parse($('cZ')?.value || 0) || 0, n = ($('cN')?.value.trim() || fs[0].name.replace(/\.\w+$/, '')).slice(0, 24); try { let d; const L = []; for (const f of fs) L.push(Core.parseCSV(await f.text(), z)); d = L.length > 1 ? Core.merge(L) : L[0]; await add('csv:' + n, n, d); } catch (e) { toast(e.message); $('dlg').close(); } }
  $('file').onchange = e => { readFiles(e.target.files).then(() => e.target.value = ''); }; addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); readFiles(e.dataTransfer.files); });

  sets = Object.fromEntries([...Object.entries(ALL), ...Object.entries(S.sets || {})].map(([k, name]) => [k, { name }])); for (const e of document.querySelectorAll('.lens')) Glass.add(e); pause(); rail(); theme(); document.fonts?.ready.then(paint);
  (async () => {
    if (!hosted && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { try { const r = await fetch('/api/state'); if (r.ok) prog = await r.json(); } catch { } }
    $('bApp').hidden = !!prog; $('bUpd').hidden = !prog; if (prog) { if (sessionStorage.updated) { delete sessionStorage.updated; setTimeout(() => toast('Програму оновлено.'), 900); } let on = false; const tickSync = async () => { if (on) return; on = true; try { await sync(); } finally { on = false; } }; setInterval(tickSync, 1500); tickSync(); } // тримає програму активною, поки вікно відкрите
    if (!sets[S.active] || !ready(S.active)) S.active = ['EURUSD', ...Object.keys(ALL)].find(k => prog?.have[k]) || 'EURUSD'; await open(S.active); if (prog) api('healthy', {}).catch(() => { }); if (prog && !Object.keys(prog.have).length) toast('Історія завантажується сама. Перший графік зʼявиться за кілька секунд.');
  })();
}
