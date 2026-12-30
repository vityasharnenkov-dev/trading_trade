// Чат із ботом, який веде журнал. Панель відкривається поверх будь-якої сторінки; відповідає Claude Code з підписки власника.
function startChat({ call, toast }) {
  const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`), I = d => `<svg class="i" viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
  const el = document.createElement('div'); el.id = 'chat'; el.className = 'glass'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Чат для журналу'); document.body.append(el);
  let st = null, shots = [], wait = null, conf = false, draft = '', look = 0, beat = 0; const ok = () => st.link?.state === 'ok', win = /Win/.test(navigator.userAgent);
  // **жирний** і списки з дефісом, решта — звичайний текст
  const rich = t => { let ul = false, h = ''; for (const l of String(t).split('\n')) { const m = /^\s*[-•]\s+(.*)/.exec(l), x = esc(m ? m[1] : l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); if (m) { h += (ul ? '' : '<ul>') + `<li>${x}</li>`; ul = true; } else { if (ul) h += '</ul>'; ul = false; h += x ? `<p>${x}</p>` : ''; } } return h + (ul ? '</ul>' : ''); };
  const pics = L => L?.length ? `<div class="cp">${L.map(i => `<img src="/_blob/${esc(i)}" alt="Скрін">`).join('')}</div>` : '';
  const item = m => `<div class="cm ${m.who === 'me' ? 'me' : ''}">${pics(m.imgs)}${rich(m.text)}</div>${(m.acts || []).map((a, i) => `<div class="ca ${a.undone ? 'un' : ''}"><span>${esc(a.text)}</span>${a.undone ? '<small>скасовано</small>' : `<button data-un="${i}" data-at="${m.t}">Скасувати</button>`}</div>`).join('')}`;
  const setup = () => { const l = st.link || {}, on = ok(), first = l.state === 'missing'; return `<div class="cs"><h3>${on ? 'Claude підключено' : 'Підключити Claude'}</h3>
    <p>${on ? `Бот працює з вашої підписки Claude${l.plan ? ` (${esc(l.plan[0].toUpperCase() + l.plan.slice(1))})` : ''}. Окремої оплати немає: коли ліміт підписки вичерпано, бот зупиняється й чекає на оновлення.` : l.state === 'paid' ? 'Claude на цьому комп’ютері увійшов не через підписку, і за нього брали б окрему плату. Увійдіть у свою підписку, це робиться один раз.' : 'Бот відповідає з лімітів вашої підписки Claude, без ключів і окремої оплати. Увійти треба один раз.'}</p>
    ${on ? '<p>Щоб увійти в інший акаунт, виконайте команду:</p>' : `<ol><li>Відкрийте програму <b>${win ? 'PowerShell' : 'Термінал'}</b>.</li><li>Вставте туди рядок нижче і натисніть Enter.${first ? ' Він встановить Claude Code, програму від розробника Claude.' : ''}</li><li>У браузері відкриється сайт Claude: увійдіть і дозвольте доступ.</li></ol>`}
    <div class="cc"><input id="cC" readonly value="${esc(l.cmd || '')}" aria-label="Команда для входу"><button class="pri" id="cY">Скопіювати</button></div><p class="err" id="cE" role="status"></p>
    ${on ? '' : '<p>Після входу чат відкриється сам.</p>'}<p>Пароль від Claude ця програма не бачить. Ваші повідомлення, скріни й потрібні записи журналу надсилаються до Claude, щоб він міг відповісти.</p></div>`; };
  function draw() {
    if (!st) return; const set = conf || !ok(), busy = wait || st.busy, was = $('cT'); if (was) draft = was.value; const foc = was && document.activeElement === was;
    el.innerHTML = `<header class="ch"><b>Бот журналу</b><span class="sp"></span>${ok() ? `<button class="ic" data-x="new" title="Почати розмову наново" aria-label="Почати розмову наново">${I('M10 4v12M4 10h12')}</button><button class="ic" data-x="set" title="Вхід у Claude" aria-label="Вхід у Claude" aria-pressed="${set}">${I('M12.500 11a4 4 0 1 0-3.500-3.500L3 13.500V17h3.500v-2H9v-2.500zM13.200 6.800h.1')}</button>` : ''}<button class="ic" data-x="hide" title="Сховати" aria-label="Сховати">${I('M5 5l10 10M15 5L5 15')}</button></header>
      <div class="cl" id="cL">${set ? setup() : (st.log.length || wait ? '' : `<div class="cs"><h3>Пишіть, як другу</h3><p>Наприклад: «GER40 шорт о 9:40, ризик 1%, стоп за максимумом» або «EURUSD закрив по тейку, +150». Скрін можна вставити або перетягнути сюди.</p><p>Кожен запис видно під відповіддю, і його можна скасувати.</p></div>`) + st.log.map(item).join('') + (wait ? item({ who: 'me', ...wait }) : '') + (busy ? '<div class="cm wt" role="status"><i></i><i></i><i></i><span>Думаю</span></div>' : '')}</div>
      ${set ? '' : `<form id="cF"><div class="cp" id="cP">${shots.map((i, n) => `<button type="button" data-sh="${n}" title="Прибрати скрін" aria-label="Прибрати скрін"><img src="/_blob/${esc(i)}" alt=""></button>`).join('')}</div><textarea id="cT" rows="2" placeholder="План, вхід, результат або запитання" aria-label="Повідомлення"></textarea><div class="cb"><label class="ic" title="Додати скрін" aria-label="Додати скрін">${I('M3 5h14v10H3zM3 13l4-4 3 3 2.500-2.500L17 13')}<input type="file" id="cI" accept="image/*" multiple></label><span class="sp"></span><button class="pri" ${busy ? 'disabled' : ''}>Надіслати</button></div></form>`}`;
    if ($('cT')) { $('cT').value = draft; if (foc) $('cT').focus(); } if (!set) $('cL').scrollTop = 1e9;
  }
  const load = async check => { st = await call('/api/chat' + (check ? '?check=1' : '')); if (!st?.ok) throw Error(); };
  // бот ще відповідає на повідомлення, надіслане раніше: коли закінчить, показуємо відповідь і вмикаємо кнопку
  const poll = () => { clearTimeout(beat); beat = setTimeout(async () => { if (wait || !st.busy) return; try { await load(); } catch { } if (wait) return; if (st.busy) return poll(); draw(); changed(); if (st.err) note(st.err); }, 2000); };
  // довга відповідь: вікно на Mac може обірвати запит, а бот тим часом пише далі. Чекаємо, доки закінчить; true, якщо відповів
  async function settle(last) {
    for (let miss = 0; miss < 5;) { try { await load(); miss = 0; if (!st.busy) { await load(); return st.log.some(m => m.t > last); } } catch { miss++; } await new Promise(r => setTimeout(r, 2000)); }
    st.err = 'Програма не відповідає.'; return false;
  }
  const changed = () => document.querySelector('#pg iframe')?.contentWindow.dispatchEvent(new Event('tt-journal'));
  async function open(on = el.hidden) { el.hidden = !on; sessionStorage.chat = on ? 1 : ''; mark(); if (!on) return; try { await load(1); } catch (e) { return toast(e.message || 'Чат недоступний.'); } draw(); if (st.busy) poll(); $('cT')?.focus(); watch(); }
  // поки людина входить у терміналі, чекаємо й відкриваємо чат самі
  const watch = () => { clearTimeout(look); if (el.hidden || ok()) return; look = setTimeout(async () => { const was = st.link.state; try { await load(1); } catch { } if (el.hidden) return; if (st.link.state !== was) { if (ok()) conf = false; draw(); $('cT')?.focus(); } watch(); }, 3000); };
  const mark = () => document.querySelectorAll('[data-chat]').forEach(b => b.setAttribute('aria-pressed', !el.hidden));
  async function send() {
    const text = $('cT').value.trim(), imgs = shots; if (wait || st.busy) return; if (!text && !imgs.length) return $('cT').focus(); const last = st.log.at(-1)?.t || 0; $('cT').value = draft = ''; shots = []; wait = { text, imgs }; draw();
    try {
      try { const r = await call('/api/chat/send', { Text: text, Imgs: imgs }); if (!r?.ok) throw Error(); st = r; } catch (e) { if (e.status) throw e; if (!await settle(last)) throw Error(st.err || 'Повідомлення не надіслалося, спробуйте ще раз.'); }
      wait = null; changed(); draw();
    } catch (e) { wait = null; const typed = $('cT')?.value; if ($('cT')) $('cT').value = draft = [text, typed].filter(Boolean).join('\n'); shots = [...imgs, ...shots]; try { await load(1); } catch { } draw(); note(e.message); if (st.busy) poll(); watch(); }
  }
  const note = t => { const L = $('cL'); if (!L) return; const d = document.createElement('p'); d.className = 'err'; d.setAttribute('role', 'alert'); d.textContent = t; L.append(d); L.scrollTop = 1e9; };
  // великі знімки екрана зменшуємо, інші формати перетворюємо на PNG
  async function shrink(f) {
    const ok = /^image\/(png|jpeg|webp|gif)$/.test(f.type), b = await createImageBitmap(f), k = Math.min(1, 2400 / Math.max(b.width, b.height)); if (ok && k === 1 && f.size < 4e6) return f;
    const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); const out = (t, q) => new Promise(r => c.toBlob(r, t, q)), p = await out('image/png'); return p.size < 4e6 ? p : out('image/jpeg', .9);
  }
  async function add(files) { for (const f of files) { if (shots.length >= 6) { note('До одного повідомлення можна додати 6 скрінів.'); break; } try { const d = new FormData(); d.append('file', await shrink(f), 'screen.png'); shots.push((await call('/journal/api/upload', d)).id); draw(); } catch { note('Скрін не завантажився.'); } } }
  const images = d => [...d?.files || []].filter(f => f.type.startsWith('image/'));
  el.addEventListener('submit', e => {
    e.preventDefault(); if (e.target.id === 'cF') send();
  });
  el.addEventListener('click', async e => {
    const b = e.target.closest('button'), img = e.target.closest('.cm img'); if (img) { const d = $('dlg'); d.innerHTML = `<img src="${esc(img.src)}" alt="Скрін" style="width:100%;display:block;border-radius:12px">`; d.className = 'wide'; d.addEventListener('close', () => d.className = '', { once: true }); d.firstChild.onclick = () => d.close(); return d.showModal(); } if (!b) return; const d = b.dataset;
    try {
      if (d.x === 'hide') open(false); else if (d.x === 'set') { conf = !conf; draw(); } else if (d.x === 'new') { if (!st.log.length || wait) return; if (b.dataset.sure) { st = await call('/api/chat/clear', {}); draw(); } else { b.dataset.sure = 1; toast('Натисніть ще раз, щоб очистити розмову. Журнал не зміниться.'); } }
      else if (d.sh) { shots.splice(+d.sh, 1); draw(); } else if (b.id === 'cY') { const i = $('cC'); try { await navigator.clipboard.writeText(i.value); } catch { i.select(); document.execCommand('copy'); } $('cE').textContent = 'Скопійовано.'; } else if (d.un) { b.disabled = true; st = await call('/api/chat/undo', { T: +d.at, Act: +d.un }); changed(); draw(); }
    } catch (x) { b.disabled = false; conf ? $('cE').textContent = x.message : note(x.message); }
  });
  el.addEventListener('change', e => { if (e.target.id === 'cI') add([...e.target.files]); });
  el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') open(false); if (e.target.id === 'cT' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  el.addEventListener('paste', e => { const f = images(e.clipboardData); if (f.length && e.target.id === 'cT') { e.preventDefault(); add(f); } });
  el.addEventListener('dragover', e => e.preventDefault()); el.addEventListener('drop', e => { e.preventDefault(); if ($('cT')) add(images(e.dataTransfer)); });
  document.addEventListener('click', e => { if (e.target.closest('[data-chat]')) open(); });
  // стара програма ще не має чату: тоді кнопок немає
  return load().then(() => { $('bChat').hidden = false; if (sessionStorage.chat) open(true); return { mark }; }).catch(() => { el.remove(); return null; });
}
