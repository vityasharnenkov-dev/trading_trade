// Панель і вікно налаштувань фігур, вибір кольору, шаблони.
function Editor(K) { // K: { $, app, P, icon, esc, parse, dialog, toast, save, ses, when, zone, tz, order, remove, snap }
  const { $, app, P, icon, esc, parse } = K, bar = $('sel'), cp = x => JSON.parse(JSON.stringify(x));
  P.def ??= {}; P.tpl ??= {}; P.recent ??= [];
  const I = {
    grip: '<path d="M7.500 5h.01M7.500 10h.01M7.500 15h.01M12.500 5h.01M12.500 10h.01M12.500 15h.01" stroke-width="2.200"/>', tpl: '<path d="M4 4h5v5H4zM11 4h5v5h-5zM4 11h5v5H4zM13.500 11v5M11 13.500h5"/>', pen: '<path d="M5 13.500L13.500 5l2 2L7 15.500l-2.800.8z"/>', txt: '<path d="M5 6V4h10v2M10 4v11"/>', fill: '<path d="M9 3.500l6 6-5.500 5.500-6-6zM3.500 9H14M16.500 12.500c1 1.500 1 3 0 3s-1-1.500 0-3z"/>',
    gear: '<path d="M7 3.500h6l3.500 6.500L13 16.500H7L3.500 10z"/><circle cx="10" cy="10" r="2.500"/>', bell: '<path d="M5 14V9a5 5 0 0 1 10 0v5l1 1H4zM8.500 17.500h3"/>', open: '<path d="M5 9h10v8H5zM7 9V6.500a3 3 0 0 1 5.800-1"/>', lock: '<path d="M5 9h10v8H5zM7 9V6.500a3 3 0 0 1 6 0V9"/>', bin: '<path d="M4 6h12M8 6V3.500h4V6M6 6l.8 11h6.400L14 6"/>', more: '<path d="M4.500 10h.01M10 10h.01M15.500 10h.01" stroke-width="2.600"/>'
  };
  const dashSvg = (d, w = 1.6, n = 30) => `<svg width="${n}" height="12" viewBox="0 0 ${n} 12" aria-hidden="true"><path d="M1 6h${n - 2}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-dasharray="${DASH(d, w).join(' ')}"/></svg>`;
  const DN = ['Суцільна', 'Пунктир', 'Крапки', 'Штрих і крапка'];

  // ── зміна стилю
  let base = null; // знімок для «Скасувати», поки відкрите вікно
  const sel = () => app.sel, s = () => STY(sel());
  function set(k, v) { const o = sel(); o.s = { ...(o.col ? { col: o.col } : null), ...o.s, [k]: v }; delete o.col; app.paint(); }
  const remember = o => { const { tfs, ...r } = cp(o.s || {}); P.def[o.type] = r; };
  function edit(f) { const from = K.snap(); f(); if (!base) { app.changed(from); remember(sel()); } show(sel()); K.save(); }

  // ── спливне віконце: у верхньому шарі, поруч із кнопкою
  let popEl; function pop(btn, html, cls = '') {
    popEl?.remove(); const e = popEl = document.createElement('div'); e.className = 'pop ' + cls; e.popover = 'auto'; e.innerHTML = html; ($('dlg').open ? $('dlg') : document.body).append(e); e.showPopover();
    const r = btn.getBoundingClientRect(), w = e.offsetWidth, h = e.offsetHeight; e.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; e.style.top = (r.bottom + 8 + h < innerHeight ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + 'px';
    e.addEventListener('toggle', x => { if (x.newState === 'closed') e.remove(); }); return e;
  }
  const menu = (btn, items) => { const e = pop(btn, items.map((it, i) => `<button data-n="${i}" ${it.on ? 'aria-pressed="true"' : ''}>${it.h || esc(it.t)}</button>`).join(''), 'menu'); e.onclick = x => { const b = x.target.closest('[data-n]'); if (!b) return; e.hidePopover(); items[b.dataset.n].f(); }; return e; };

  // ── вибір кольору: відтінки рядами, свій колір, прозорість
  const HUES = [[0, 72, 52], [18, 85, 55], [38, 92, 55], [52, 95, 52], [90, 50, 45], [155, 62, 34], [175, 70, 38], [200, 80, 45], [222, 85, 56], [280, 50, 50]];
  const hex = (h, S, l) => { S /= 100; l /= 100; const f = n => { const k = (n + h / 30) % 12, a = S * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
  const PAL = [...['#ffffff', '#dedede', '#bdbdbd', '#9c9c9c', '#7b7b7b', '#5c5c5c', '#434343', '#2b2b2b', '#161616', '#000000'], ...HUES.map(h => hex(...h)), ...[84, 70, 32, 20].flatMap(l => HUES.map(([h, S]) => hex(h, S * .8, l)))];
  function colour(btn, c, a, on) { // on(колір, прозорість, остаточно)
    let from = K.snap(), dirty = false; const e = pop(btn, `<div class="pal">${PAL.map(x => `<button style="--c:${x}" data-c="${x}" aria-label="${x}" ${x === c ? 'aria-pressed="true"' : ''}></button>`).join('')}</div><div class="own">${P.recent.map(x => `<button style="--c:${x}" data-c="${x}" aria-label="${x}"></button>`).join('')}<label title="Свій колір"><input type="color" value="${c}" aria-label="Свій колір"><span>Свій</span></label></div>${a == null ? '' : `<label class="op">Непрозорість<input type="range" min="0" max="100" value="${Math.round(a * 100)}" style="--c:${c}"><output>${Math.round(a * 100)}%</output></label>`}`, 'col');
    const put = (x, y) => { c = x; a = y; dirty = true; on(c, a); }; e.onclick = x => { const b = x.target.closest('[data-c]'); if (b) { e.querySelectorAll('[aria-pressed]').forEach(z => z.removeAttribute('aria-pressed')); b.setAttribute('aria-pressed', true); put(b.dataset.c, a); e.querySelector('.op input')?.style.setProperty('--c', c); } };
    e.querySelector('[type=color]').oninput = x => put(x.target.value, a); e.querySelector('[type=color]').onchange = x => { P.recent = [x.target.value, ...P.recent.filter(z => z !== x.target.value)].slice(0, 7); K.save(); };
    if (a != null) e.querySelector('[type=range]').oninput = x => { put(c, x.target.value / 100); e.querySelector('output').textContent = x.target.value + '%'; };
    e.addEventListener('toggle', x => { if (x.newState === 'closed' && dirty) on(c, a, from); });
  }
  const pick = (btn, k, after) => { const o = sel(), st = s(); colour(btn, TINT(st, k, app.colors), st[ALPHA[k]], (c, a, from) => { if (sel() !== o) return; if (from) { if (!base) { app.changed(from); remember(o); } show(o); after?.(); return; } set(k, c); set(ALPHA[k], a); }); };

  // ── плаваюча панель
  const B = (k, i, n, on, c) => `<button class="ic" data-k="${k}" title="${n}" aria-label="${n}" ${on == null ? '' : `aria-pressed="${!!on}"`}>${icon(I[i])}${c ? `<i style="background:${c}"></i>` : ''}</button>`;
  function show(o) {
    bar.hidden = !o; if (!o) return; const h = HAS[o.type] || '', st = STY(o), C = app.colors, col = k => rgba(TINT(st, k, C), Math.max(.25, st[ALPHA[k]]));
    bar.innerHTML = `<span class="grip" title="Перетягнути">${icon(I.grip)}</span>` + B('tpl', 'tpl', 'Шаблони') + (/[lp]/.test(h) || h.includes('b') ? B('col', 'pen', 'Колір лінії', null, h.includes('b') ? col('bd') : col('col')) : '') + (h.includes('p') ? B('gain', 'fill', 'Колір цілі', null, st.gain) + B('loss', 'fill', 'Колір стопа', null, st.loss ?? C.dn) : '') + (/f/.test(h) && o.type !== 'fib' ? B('fill', 'fill', 'Заливка', null, col('fill')) : '') + (h.includes('b') ? B('bg', 'fill', 'Фон', null, col('bg')) : '') + (h.includes('t') ? B('tc', 'txt', 'Колір тексту', null, h.includes('b') ? st.tc ?? app.contrast(TINT(st, 'bg', C)) : col('tc')) : '') +
      (h === 'tc' ? '' : `<button data-k="w" title="Товщина" aria-label="Товщина">${dashSvg(0, st.w, 18)}<span>${st.w}px</span></button><button data-k="d" title="Стиль лінії" aria-label="Стиль лінії">${dashSvg(st.d, 1.6, 26)}</button>`) + B('set', 'gear', 'Налаштування') + (/^(hray|hline|trend)$/.test(o.type) ? B('al', 'bell', 'Сигнал: пауза, коли ціна торкнеться лінії', !!o.al) : '') + B('lock', o.lock ? 'lock' : 'open', o.lock ? 'Відкріпити' : 'Закріпити', !!o.lock) + B('del', 'bin', 'Видалити (Delete)') + B('more', 'more', 'Ще'); place();
  }
  function place() { const m = $('main'); if (!P.bar) { bar.style.left = bar.style.top = ''; bar.classList.remove('moved'); return; } bar.classList.add('moved'); bar.style.left = Math.max(4, Math.min(m.clientWidth - bar.offsetWidth - 4, P.bar.x * m.clientWidth)) + 'px'; bar.style.top = Math.max(4, Math.min(m.clientHeight - bar.offsetHeight - 4, P.bar.y * m.clientHeight)) + 'px'; }
  function drag(handle, el, done) { handle.addEventListener('pointerdown', e => { if (e.button || e.target.closest('button,input,select') || !e.target.closest(handle === bar ? '.grip' : '*')) return; e.preventDefault(); const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; handle.setPointerCapture(e.pointerId); const mv = x => done(x.clientX - dx, x.clientY - dy), up = () => { handle.removeEventListener('pointermove', mv); K.save(); }; handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up, { once: true }); handle.addEventListener('pointercancel', up, { once: true }); }); }
  drag(bar, bar, (x, y) => { const m = $('main').getBoundingClientRect(); P.bar = { x: (x - m.left) / m.width, y: (y - m.top) / m.height }; place(); }); bar.addEventListener('dblclick', e => { if (e.target.closest('.grip')) { P.bar = null; place(); K.save(); } }); addEventListener('resize', () => sel() && place());
  bar.onclick = e => {
    const b = e.target.closest('[data-k]'), o = sel(); if (!b || !o) return; const k = b.dataset.k, st = s();
    if (/^(col|fill|tc|bg|gain|loss)$/.test(k)) return pick(b, k === 'col' && HAS[o.type].includes('b') ? 'bd' : k);
    if (k === 'w') return menu(b, [1, 2, 3, 4].map(w => ({ on: st.w === w, h: `${dashSvg(0, w, 44)}<span>${w}px</span>`, f: () => edit(() => set('w', w)) }))); if (k === 'd') return menu(b, DN.map((n, d) => ({ on: st.d === d, h: `${dashSvg(d, 1.6, 44)}<span>${n}</span>`, f: () => edit(() => set('d', d)) })));
    if (k === 'set') return settings(o); if (k === 'del') return K.remove(); if (k === 'lock') return flag('lock', !o.lock); if (k === 'al') { flag('al', !o.al); if (o.al) K.toast('Реплей стане на паузу, коли ціна торкнеться лінії.'); return; } if (k === 'tpl') return templates(b);
    if (k === 'more') menu(b, [{ t: 'Дублювати', f: () => K.clone(o) }, { t: 'На передній план', f: () => K.order(o, 1) }, { t: 'На задній план', f: () => K.order(o, 0) }, ...(/long|short|pos/.test(o.type) ? [{ t: 'Відкрити як угоду', f: K.ticket }] : [])]);
  };
  const flag = (k, v) => { const o = sel(), from = K.snap(); if (v) o[k] = 1; else delete o[k]; app.changed(from); show(o); app.paint(); };

  // ── шаблони
  function templates(b) {
    const o = sel(), T = P.tpl[o.type] ??= {}, use = v => { edit(() => { const t = o.s?.tfs; o.s = { ...cp(v), ...(t ? { tfs: t } : null) }; delete o.col; app.paint(); }); if (base) render(); };
    const e = pop(b, Object.keys(T).map((n, i) => `<div><button data-u="${i}">${esc(n)}</button><button class="ic" data-x="${i}" aria-label="Видалити шаблон ${esc(n)}">${icon(I.bin)}</button></div>`).join('') + `<button data-r>Початковий стиль</button><form><input maxlength="24" placeholder="Назва шаблону" aria-label="Назва шаблону" required><button class="go">Зберегти</button></form>`, 'menu tpl');
    e.onclick = x => { const t = x.target.closest('button'); if (!t) return; const N = Object.keys(T); if (t.dataset.u) { e.hidePopover(); use(T[N[t.dataset.u]]); } if (t.dataset.x) { delete T[N[t.dataset.x]]; K.save(); t.parentNode.remove(); } if ('r' in t.dataset) { e.hidePopover(); use({}); } };
    e.querySelector('form').onsubmit = x => { x.preventDefault(); const n = x.target[0].value.trim(); if (!n) return; const { tfs, ...r } = cp(o.s || {}); T[n] = r; K.save(); e.hidePopover(); K.toast(`Шаблон «${n}» збережено.`); };
  }

  // ── вікно налаштувань
  let tab, render = () => { };
  function settings(o, first, fresh) {
    if (sel() !== o) app.select(o); const from = K.snap(), was = cp(o), h = HAS[o.type], p = /long|short|pos/.test(o.type), d = $('dlg'); base = was; let ok = false;
    const TABS = [p && ['in', 'Параметри'], h !== 'tc' && ['st', 'Стиль'], h.includes('t') && ['tx', 'Текст'], h.includes('c') && ['co', 'Координати'], ['vi', 'Видимість']].filter(Boolean); tab = first || TABS[0][0]; if (/note|text|pin/.test(o.type) && !first) tab = 'tx';
    K.dialog(NAMES[o.type], `<div class="stabs" role="tablist">${TABS.map(([k, n]) => `<button role="tab" data-tab="${k}">${n}</button>`).join('')}</div><div id="sBody"></div><div class="sfoot"><button data-f="tpl">Шаблон</button><span class="sp"></span><button data-f="no">Скасувати</button><button data-f="ok" class="go">Готово</button></div>`); d.className = 'sett';
    const sw = (k, n) => `<button class="sw" data-p="${k}" aria-label="${n}" style="--c:${rgba(TINT(s(), k, app.colors), s()[ALPHA[k]])}"></button>`, opt = (k, L, n) => `<select data-s="${k}" aria-label="${n}">${L.map(([v, t]) => `<option value="${v}" ${String(s()[k]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`, chk = (k, n) => `<label class="chk"><input type="checkbox" data-b="${k}" ${s()[k] ? 'checked' : ''}><span>${n}</span></label>`, R = (n, x) => `<div class="sr"><span>${n}</span><div>${x}</div></div>`, W = [1, 2, 3, 4].map(w => [w, w + ' px']), D = DN.map((n, i) => [i, n]), num = (k, v, n) => `<input data-v="${k}" inputmode="decimal" value="${v}" aria-label="${n}">`;
    const iso = t => new Date(t + K.tz(t)).toISOString().slice(0, 16);
    render = only => {
      d.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab)); const v = s(); let H = '';
      if (tab === 'st') {
        H = (h.includes('b') ? R('Фон', sw('bg', 'Фон')) + R('Межа', sw('bd', 'Межа') + opt('w', W, 'Товщина') + opt('d', D, 'Стиль')) : R(p ? 'Лінія входу' : 'Лінія', sw('col', 'Колір лінії') + opt('w', W, 'Товщина') + opt('d', D, 'Стиль'))) + (h.includes('f') && o.type !== 'fib' ? R('Заливка', sw('fill', 'Заливка')) : '');
        if (p) H += R('Ціль', sw('gain', 'Ціль')) + R('Стоп', sw('loss', 'Стоп')) + R('Підписи', opt('lab', [['hover', 'при наведенні'], ['on', 'завжди']], 'Підписи')); if (/path|trend/.test(o.type)) H += R('Кінці лінії', opt('e1', [[0, 'без нічого'], [1, 'стрілка'], [2, 'кружок']], 'Початок') + opt('e2', [[0, 'без нічого'], [1, 'стрілка'], [2, 'кружок']], 'Кінець'));
        if (/hray|hline|long|short|pos/.test(o.type)) H += chk('tag', 'Позначка ціни на шкалі');
        if (o.type === 'fib') H += R('Продовжити', opt('ext', [['', 'ні'], ['right', 'праворуч'], ['both', 'в обидва боки']], 'Продовжити')) + R('Лінія тренду', `<input type="checkbox" data-b="tlon" ${v.tlon ? 'checked' : ''} aria-label="Лінія тренду">` + sw('tl', 'Колір лінії тренду')) + `<div class="lv">${v.lv.map((l, i) => `<div><input type="checkbox" data-l="${i}" ${l.on ? 'checked' : ''} aria-label="Рівень ${l.v}"><input data-lv="${i}" inputmode="decimal" value="${l.v}" aria-label="Значення рівня"><button class="sw" data-lc="${i}" aria-label="Колір рівня ${l.v}" style="--c:${rgba(l.c ?? v.col ?? app.colors.draw, l.a)}"></button></div>`).join('')}</div>` + chk('bands', 'Заливка між рівнями') + R('Непрозорість заливки', `<input type="range" min="0" max="60" data-g="fa" value="${v.fa * 100}" aria-label="Непрозорість заливки">`) + chk('lab', 'Завжди показувати значення рівнів');
      }
      if (tab === 'tx') H = `<div class="tline">${sw('tc', 'Колір тексту')}${opt('ts', [10, 11, 12, 13, 14, 15, 16, 18, 20, 24, 28, 32, 40].map(x => [x, x]), 'Розмір')}<button class="ic" data-t="tb" aria-pressed="${!!v.tb}" aria-label="Жирний"><b>Ж</b></button><button class="ic" data-t="ti" aria-pressed="${!!v.ti}" aria-label="Курсив"><i>К</i></button></div><textarea id="dT" rows="4" maxlength="400" placeholder="Ваш текст" aria-label="Текст на графіку"></textarea>` + (h.includes('v') ? R('Розташування', opt('tv', o.type === 'rect' ? [['top', 'угорі'], ['middle', 'по центру'], ['bottom', 'унизу'], ['above', 'над фігурою']] : [['top', 'над лінією'], ['middle', 'на лінії'], ['bottom', 'під лінією']], 'По вертикалі') + opt('th', [['left', 'ліворуч'], ['center', 'посередині'], ['right', 'праворуч']], 'По горизонталі')) : '') + (h.includes('b') ? R('Фон', sw('bg', 'Фон')) + R('Межа', sw('bd', 'Межа') + opt('w', W, 'Товщина') + opt('d', D, 'Стиль')) : '') + (/note|text|pin/.test(o.type) ? chk('wrap', 'Переносити довгий текст') : '');
      if (tab === 'co') H = o.pts.map((q, i) => R(o.pts.length > 1 ? `Точка ${i + 1}` : 'Точка', `<input data-pp="${i}" inputmode="decimal" value="${app.fmt(q.p)}" aria-label="Ціна"><input type="datetime-local" data-pt="${i}" value="${iso(q.t)}" aria-label="Час">`)).join('') + `<p>Час за поясом графіка: ${esc(K.zone())}.</p>`;
      if (tab === 'vi') H = `<p>На яких таймфреймах показувати фігуру.</p><div class="tfv">${Core.TFS.map(([m, n]) => `<label class="chk"><input type="checkbox" data-tf="${m}" ${!v.tfs || v.tfs.includes(m) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>`;
      if (tab === 'in') { const q = app.pos(o), [e, t, l] = o.pts, tk = x => Math.round(Math.abs(x.p - e.p) / app.tick()); H = R('Розмір рахунку, $', num('acct', v.acct ?? q.acct, 'Розмір рахунку')) + R('Розмір лота', num('lot', q.lot, 'Розмір лота')) + R('Ризик', num('risk', v.risk, 'Ризик') + opt('rm', [['%', '%'], ['$', '$']], 'Одиниця')) + R('Ціна входу', num('e', app.fmt(e.p), 'Ціна входу')) + R('Плече', num('lev', v.lev, 'Плече')) + `<h4>Ціль</h4>` + R('Тіки', num('tk1', tk(t), 'Тіки цілі')) + R('Ціна', num('p1', app.fmt(t.p), 'Ціна цілі')) + `<h4>Стоп</h4>` + R('Тіки', num('tk2', tk(l), 'Тіки стопа')) + R('Ціна', num('p2', app.fmt(l.p), 'Ціна стопа')) + R('Точність кількості', opt('qp', [['', 'авто'], [0, '0'], [1, '0.1'], [2, '0.01'], [3, '0.001'], [4, '0.0001']], 'Точність')) + `<p id="sSum">${app.sum(o)}</p>`; }
      if (only) { const t = document.createElement('div'); t.innerHTML = H; for (const x of t.querySelectorAll('[data-v]')) { const y = $('sBody').querySelector(`[data-v="${x.dataset.v}"]`); if (y && y !== document.activeElement) y.value = x.value; } return; } // решта полів оновлюється, фокус не губиться
      $('sBody').innerHTML = H; if (tab === 'tx') { const t = $('dT'); t.value = o.text || ''; if (o.text !== undefined || fresh) t.focus(); }
    };
    const B = $('sBody'); B.oninput = e => {
      const x = e.target.dataset, v = e.target.value;
      if (e.target.id === 'dT') { v.trim() ? o.text = v : delete o.text; app.paint(); } if (x.g) set(x.g, v / 100); if (x.lv) { const n = parse(v); if (n != null) { const L = cp(s().lv); L[x.lv].v = n; set('lv', L); } } if (x.pp) { const n = parse(v); if (n > 0) { o.pts[x.pp].p = n; app.paint(); } }
      if (x.v) { const n = parse(v); if (n == null) return; const [E, t, l] = o.pts, sd = o.type === 'short' ? -1 : o.type === 'long' ? 1 : t.p >= E.p ? 1 : -1, r = z => +z.toFixed(app.prec()), u = app.tick(); if (/acct|lot|risk|lev/.test(x.v)) { if (n > 0) set(x.v, n); } else if (n > 0) { if (x.v === 'e' && (t.p - n) * sd > 0 && (n - l.p) * sd > 0) E.p = r(n); if (x.v === 'tk1') t.p = r(E.p + sd * n * u); if (x.v === 'tk2') l.p = r(E.p - sd * n * u); if (x.v === 'p1' && (n - E.p) * sd > 0) t.p = r(n); if (x.v === 'p2' && (E.p - n) * sd > 0) l.p = r(n); app.paint(); } $('sSum').innerHTML = app.sum(o); }
    };
    B.onchange = e => {
      const x = e.target.dataset, v = e.target.value; if (x.s) { set(x.s, v !== '' && !isNaN(v) ? +v : v); if ($('sSum')) $('sSum').innerHTML = app.sum(o); } if (x.b) set(x.b, e.target.checked ? 1 : 0); if (x.l) { const L = cp(s().lv); L[x.l].on = e.target.checked; set('lv', L); }
      if (x.pt && v) { const u = Date.parse(v + 'Z'), z = u - K.tz(u - K.tz(u)); if (Number.isFinite(z)) o.pts[x.pt].t = z; app.paint(); } if (x.tf) { const L = [...B.querySelectorAll('[data-tf]')].filter(q => q.checked).map(q => +q.dataset.tf); set('tfs', L.length === Core.TFS.length ? null : L); } if (x.v) { setTimeout(() => tab === 'in' && $('sBody') && render(1)); }
    };
    B.onclick = e => { const b = e.target.closest('button'); if (!b) return; const x = b.dataset; if (x.p) pick(b, x.p, () => render()); if (x.t) { set(x.t, s()[x.t] ? 0 : 1); b.setAttribute('aria-pressed', !!s()[x.t]); } if (x.lc) { const l = s().lv[x.lc]; colour(b, l.c ?? s().col ?? app.colors.draw, l.a, (c, a, end) => { if (end) return render(); const L = cp(s().lv); Object.assign(L[x.lc], { c, a }); set('lv', L); }); } };
    B.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.target.closest('button')) { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); ok = true; d.close(); } };
    d.querySelector('.stabs').onclick = e => { const t = e.target.dataset.tab; if (t) { tab = t; render(); } };
    d.querySelector('.sfoot').onclick = e => { const f = e.target.dataset.f; if (f === 'tpl') templates(e.target); if (f === 'no') d.close(); if (f === 'ok') { ok = true; d.close(); } };
    const outside = e => { if (e.target === d) ok = true; }; d.addEventListener('pointerdown', outside, true); drag(d.querySelector('h3'), d, (x, y) => { d.style.margin = 0; d.style.left = Math.max(0, Math.min(innerWidth - 80, x)) + 'px'; d.style.top = Math.max(0, Math.min(innerHeight - 60, y)) + 'px'; });
    d.addEventListener('close', () => {
      d.removeEventListener('pointerdown', outside, true); d.className = ''; d.style.cssText = ''; base = null; popEl?.remove(); if (o.text) o.text = o.text.trim();
      if (!ok) { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, was); } else if (JSON.stringify(o) !== JSON.stringify(was)) { if (JSON.stringify(o.s) !== JSON.stringify(was.s)) remember(o); fresh ? K.save() : app.changed(from); }
      if (fresh && !o.text) return K.drop(o); show(sel()); app.paint();
    }, { once: true }); render();
  }
  return { show, settings, fresh: t => P.def[t] ? cp(P.def[t]) : {}, colour };
}
