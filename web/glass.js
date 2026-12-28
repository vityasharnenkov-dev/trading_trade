// Теми й «рідке скло». Заломлення краю працює в Chrome та Edge; в інших браузерах лишається звичайне розмиття.
const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI","Helvetica Neue",system-ui,sans-serif';
const THEMES = {
  onyx: { n: 'Онікс', wall: 'radial-gradient(40vmax 40vmax at 15% 10%,#0a2a5c 0,transparent 60%),radial-gradient(40vmax 40vmax at 88% 18%,#2c1658 0,transparent 62%),radial-gradient(42vmax 42vmax at 78% 90%,#0b3a24 0,transparent 60%),radial-gradient(34vmax 34vmax at 10% 92%,#4a1f0c 0,transparent 60%),#000', ink: '#ffffff', dim: '#a0a0a8', tint: '28,28,30', ta: .62, acc: '#0a84ff', accInk: '#ffffff', up: '#30d158', dn: '#ff453a', c: { bg: '#6d6d6d', up: '#178a6e', dn: '#1b1b1b', edge: '#101010', draw: '#0b0b0b' } },
  graphite: { n: 'Графіт', wall: 'radial-gradient(90% 120% at 12% -10%,#7d8284 0,transparent 60%),radial-gradient(70% 90% at 100% 110%,#50565a 0,transparent 65%),#232526', ink: '#f3f4f2', dim: '#b9bcba', tint: '20,21,22', ta: .62, acc: '#ffe600', up: '#3fc4a2', dn: '#ff8a6c', c: { bg: '#6d6d6d', up: '#178a6e', dn: '#1b1b1b', edge: '#101010', draw: '#0b0b0b' } },
  deep: { n: 'Глибина', wall: 'radial-gradient(80% 110% at 8% -10%,#1c8fa0 0,transparent 60%),radial-gradient(80% 100% at 105% 105%,#0f5f86 0,transparent 62%),#04212c', ink: '#eafaff', dim: '#a3c6d0', tint: '4,28,38', ta: .55, acc: '#6fe8ff', up: '#4fe0bd', dn: '#ff9a86', c: { bg: '#0b2a35', up: '#38c9a8', dn: '#ff7f66', edge: '#9fc3cc', draw: '#e6fbff' } },
  forest: { n: 'Хвоя', wall: 'radial-gradient(80% 110% at 90% -15%,#7fb069 0,transparent 58%),radial-gradient(90% 100% at -5% 110%,#1f6b4d 0,transparent 62%),#0b2419', ink: '#f0f8ec', dim: '#b2c8b4', tint: '10,32,22', ta: .56, acc: '#c8f26a', up: '#74dc9a', dn: '#ffab7a', c: { bg: '#12291f', up: '#6fd08c', dn: '#efe6d0', edge: '#93ab98', draw: '#f3ffd9' } },
  ember: { n: 'Захід', wall: 'radial-gradient(80% 110% at 85% -10%,#ff9a56 0,transparent 55%),radial-gradient(80% 110% at 0 105%,#a12f45 0,transparent 62%),#3a141c', ink: '#fff3ea', dim: '#e0bdb0', tint: '46,16,22', ta: .56, acc: '#ffb45e', up: '#7fd8b4', dn: '#ff9484', c: { bg: '#2e161b', up: '#59bf9b', dn: '#ff8466', edge: '#d3a79a', draw: '#ffe9cf' } },
  ice: { n: 'Лід', lite: 1, wall: 'radial-gradient(80% 110% at 10% -10%,#ffffff 0,transparent 55%),radial-gradient(80% 110% at 100% 110%,#79bfd8 0,transparent 62%),#bfe2ee', ink: '#06222e', dim: '#3f5d69', tint: '255,255,255', ta: .5, acc: '#007aff', up: '#08735a', dn: '#b4311a', c: { bg: '#f8fcfd', up: '#178a6e', dn: '#12262e', edge: '#0b1c23', draw: '#06222e' } }
};
const Glass = (() => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), ok = /Chrom(e|ium)\//.test(navigator.userAgent), seen = new Map(); svg.setAttribute('width', 0); svg.setAttribute('height', 0); svg.style.position = 'absolute'; svg.setAttribute('aria-hidden', 'true'); document.body.append(svg);
  let id = 0, full = true;
  // карта зміщення: край панелі поводиться як опукла лінза, середина рівна
  function map(w, h, r) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h), D = im.data, b = Math.min(16, h / 2.4, w / 2.4), hw = w / 2, hh = h / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + .5 - hw, py = y + .5 - hh, qx = Math.abs(px) - hw + r, qy = Math.abs(py) - hh + r, mx = Math.max(qx, 0), my = Math.max(qy, 0), l = Math.hypot(mx, my), d = -(l + Math.min(Math.max(qx, qy), 0) - r); let nx = 0, ny = 0;
      if (l > 0) { nx = mx / l; ny = my / l; } else if (qx > qy) nx = 1; else ny = 1; const t = Math.max(0, 1 - d / b), k = d < 0 ? 0 : t * t * 127, i = (y * w + x) * 4;
      D[i] = 128 - Math.sign(px) * nx * k; D[i + 1] = 128 - Math.sign(py) * ny * k; D[i + 2] = 128; D[i + 3] = 255;
    }
    g.putImageData(im, 0, 0); return c.toDataURL();
  }
  function lens(el) {
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight); if (!w || !h) return; let s = seen.get(el); if (!full) { el.style.backdropFilter = ''; if (s) s.k = ''; return; } const k = w + 'x' + h; if (s?.k === k) return;
    if (!s) seen.set(el, s = { f: document.createElementNS('http://www.w3.org/2000/svg', 'filter'), id: 'lens' + ++id }); s.k = k;
    s.f.setAttribute('id', s.id + '-' + k); for (const [a, v] of Object.entries({ x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) s.f.setAttribute(a, v);
    s.f.innerHTML = `<feImage href="${map(w, h, Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2))}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feGaussianBlur in="SourceGraphic" stdDeviation="3" result="b"/><feDisplacementMap in="b" in2="m" scale="46" xChannelSelector="R" yChannelSelector="G"/>`; svg.append(s.f);
    el.style.backdropFilter = `url(#${s.id}-${k}) saturate(1.7) brightness(1.05)`;
  }
  const ro = new ResizeObserver(L => L.forEach(e => lens(e.target)));
  return {
    add(el) { if (ok) ro.observe(el); }, set(v) { full = v; document.body.classList.toggle('plain', !v); if (ok) for (const e of document.querySelectorAll('.lens')) lens(e); },
    theme(k) { const t = THEMES[k] || THEMES.onyx, s = document.documentElement.style, ink = t.lite ? '6,34,46' : '255,255,255'; s.colorScheme = t.lite ? 'light' : 'dark'; for (const [a, v] of Object.entries({ wall: t.wall, ink: t.ink, dim: t.dim, tint: `rgba(${t.tint},${t.ta})`, thin: `rgba(${t.tint},${t.lite ? .42 : .46})`, thick: `rgba(${t.tint},${t.lite ? .82 : .84})`, line: `rgba(${ink},.16)`, plane: `rgba(${ink},${t.lite ? .08 : .1})`, hi: t.lite ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.34)', sheen: t.lite ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.13)', lo: t.lite ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.09)', acc: t.acc, accInk: t.accInk || (t.lite ? '#ffffff' : '#111111'), on: t.lite ? '#ffffff' : '#636366', bg: `rgb(${t.tint})`, up: t.up, dn: t.dn })) s.setProperty('--' + a, v); return t; }
  };
})();
