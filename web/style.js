// Стиль фігур: значення за замовчуванням і спільні дрібниці. Стиль фігури — o.s, решта береться звідси.
const HAS = { // що вміє кожна фігура: l лінія, f заливка, t текст, c координати, v вирівнювання тексту
  trend: 'ltcv', hray: 'ltcv', hline: 'ltcv', vline: 'lc', ray: 'lc', rect: 'lftcv', path: 'l', brush: 'l', curve: 'lc', fib: 'lfc', drange: 'lftc', prange: 'lftc', note: 'tcb', text: 'tc', pin: 'tcb', long: 'p', short: 'p', pos: 'p'
};
const NAMES = { trend: 'Лінія', hray: 'Горизонтальний промінь', hline: 'Горизонталь', vline: 'Вертикаль', ray: 'Промінь', rect: 'Прямокутник', path: 'Ламана', brush: 'Пензель', curve: 'Крива', fib: 'Фібоначчі', drange: 'Відстань у часі', prange: 'Відстань у ціні', note: 'Коментар', text: 'Текст', pin: 'Підпис', long: 'Лонг', short: 'Шорт', pos: 'Позиція' };
const LEVELS = [0, .236, .382, .5, .618, .786, 1, 1.272, 1.414, 1.618, 2, 2.272, 2.414, 2.618, 3, 3.618, 4, 4.236, -.272, -.618].map(v => ({ v, on: v === 0 || v === .5 || v === 1, c: v === .5 ? '#0f8f73' : null, a: 1 }));
const ALPHA = { col: 'a', fill: 'fa', tc: 'ta', bg: 'ba', bd: 'bda', gain: 'ga', loss: 'la', tl: 'tla' }; // колір → його прозорість
// lab: чи показувати рівні й підписи. 1 — завжди, 0 — ніколи
const STY0 = { lab: 1, col: null, a: 1, w: 1, d: 0, fill: null, fa: .16, tc: null, ta: 1, ts: 13, tb: 0, ti: 0, tv: 'top', th: 'right', tag: 1, tfs: null, bg: null, ba: .85, bd: null, bda: 1, wrap: 1 };
const STYK = {
  hray: { ts: 14 }, hline: { ts: 14 }, rect: { ts: 14, tv: 'middle', tag: 0 }, path: { e1: 0, e2: 1 }, text: { ts: 15 }, trend: { ts: 12, tag: 0, e1: 0, e2: 0 },
  fib: { fa: .14, tl: null, tla: .6, tlon: 0, ext: '', bands: 1, lv: LEVELS }, drange: { fa: .1 }, prange: { fa: .1 },
  long: { gain: '#3f9e46', ga: .26, loss: null, la: .24, acct: null, lot: null, risk: 1, rm: '%', lev: 10000, qp: '', lab: 'hover' }
};
STYK.short = STYK.pos = STYK.long;
const STY = o => ({ ...STY0, ...STYK[o.type], ...(o.col ? { col: o.col } : null), ...o.s });
const rgba = (h, a = 1) => a >= 1 ? h : `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
const DASH = (d, w) => d === 1 ? [6 + w, 4 + w] : d === 2 ? [w, 2 + w * 2] : d === 3 ? [10 + w, 4 + w, w, 4 + w] : [];
// колір поля з урахуванням теми: порожнє значення означає «як у теми»
const TINT = (s, k, C) => s[k] ?? { fill: s.col ?? C.draw, tc: s.col ?? C.draw, tl: s.col ?? C.draw, bg: C.plane, loss: C.dn, bd: s.col ?? C.draw }[k] ?? C.draw;
