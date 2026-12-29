// Чат із ботом, який веде журнал. Панель відкривається поверх будь-якої сторінки; ключ Claude зберігає програма, а не сторінка.
function startChat({ call, toast }) {
  const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`), I = d => `<svg class="i" viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
  const el = document.createElement('div'); el.id = 'chat'; el.className = 'glass'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Чат для журналу'); document.body.append(el);
  let st = null, shots = [], wait = null, conf = false, draft = ''; const KEYS = 'https://platform.claude.com/settings/keys';
  // **жирний** і списки з дефісом, решта — звичайний текст
  const rich = t => { let ul = false, h = ''; for (const l of String(t).split('\n')) { const m = /^\s*[-•]\s+(.*)/.exec(l), x = esc(m ? m[1] : l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); if (m) { h += (ul ? '' : '<ul>') + `<li>${x}</li>`; ul = true; } else { if (ul) h += '</ul>'; ul = false; h += x ? `<p>${x}</p>` : ''; } } return h + (ul ? '</ul>' : ''); };
  const pics = L => L?.length ? `<div class="cp">${L.map(i => `<img src="/_blob/${esc(i)}" alt="Скрін">`).join('')}</div>` : '';
  const item = m => `<div class="cm ${m.who === 'me' ? 'me' : ''}">${pics(m.imgs)}${rich(m.text)}</div>${(m.acts || []).map((a, i) => `<div class="ca ${a.undone ? 'un' : ''}"><span>${esc(a.text)}</span>${a.undone ? '<small>скасовано</small>' : `<button data-un="${i}" data-at="${m.t}">Скасувати</button>`}</div>`).join('')}`;
  const setup = () => `<div class="cs"><h3>${st.key ? 'Ключ Claude' : 'Підключити бота'}</h3>
    <p>Бот — це Claude. Він працює з вашим особистим ключем, і оплата за нього йде з вашого рахунку Claude, окремо від підписки.</p>
    <ol><li>Відкрийте <a href="${KEYS}" target="_blank" rel="noopener">platform.claude.com</a> і увійдіть.</li><li>Поповніть рахунок. Якщо маєте план Max, увімкніть щомісячні кошти: claude.ai, Settings, Billing, API credits.</li><li>Створіть ключ і вставте його сюди.</li></ol>
    <form id="cK"><label class="f">Ключ<input id="cKi" type="password" autocomplete="off" spellcheck="false" placeholder="${st.key ? 'Збережено, закінчується на ' + esc(st.key) : 'sk-ant-…'}"></label><p class="err" id="cE" role="status"></p><button class="pri">${st.key ? 'Замінити' : 'Підключити'}</button>${st.key ? ' <button type="button" class="bad" id="cD">Видалити ключ</button>' : ''}</form>
    <p>Ключ зашифровано на цьому комп’ютері, у резервну копію він не потрапляє. Ваші повідомлення, скріни й потрібні записи журналу надсилаються до Claude, щоб він міг відповісти.</p></div>`;
  function draw() {
    if (!st) return; const set = conf || !st.key, busy = wait || st.busy, was = $('cT'); if (was) draft = was.value; const foc = was && document.activeElement === was;
    el.innerHTML = `<header class="ch"><b>Бот журналу</b><span class="sp"></span>${st.key ? `<button class="ic" data-x="new" title="Почати розмову наново" aria-label="Почати розмову наново">${I('M10 4v12M4 10h12')}</button><button class="ic" data-x="set" title="Ключ Claude" aria-label="Ключ Claude" aria-pressed="${set}">${I('M12.500 11a4 4 0 1 0-3.500-3.500L3 13.500V17h3.500v-2H9v-2.500zM13.200 6.800h.1')}</button>` : ''}<button class="ic" data-x="hide" title="Сховати" aria-label="Сховати">${I('M5 5l10 10M15 5L5 15')}</button></header>
      <div class="cl" id="cL">${set ? setup() : (st.log.length || wait ? '' : `<div class="cs"><h3>Пишіть, як другу</h3><p>Наприклад: «GER40 шорт о 9:40, ризик 1%, стоп за максимумом» або «EURUSD закрив по тейку, +150». Скрін можна вставити або перетягнути сюди.</p><p>Кожен запис видно під відповіддю, і його можна скасувати.</p></div>`) + st.log.map(item).join('') + (wait ? item({ who: 'me', ...wait }) : '') + (busy ? '<div class="cm wt" role="status"><i></i><i></i><i></i><span>Думаю</span></div>' : '')}</div>
      ${set ? '' : `<form id="cF"><div class="cp" id="cP">${shots.map((i, n) => `<button type="button" data-sh="${n}" title="Прибрати скрін" aria-label="Прибрати скрін"><img src="/_blob/${esc(i)}" alt=""></button>`).join('')}</div><textarea id="cT" rows="2" placeholder="План, вхід, результат або запитання" aria-label="Повідомлення"></textarea><div class="cb"><label class="ic" title="Додати скрін" aria-label="Додати скрін">${I('M3 5h14v10H3zM3 13l4-4 3 3 2.500-2.500L17 13')}<input type="file" id="cI" accept="image/*" multiple></label><small>${st.cost ? `Цього місяця ≈ $${st.cost.toFixed(2)}` : ''}</small><span class="sp"></span><button class="pri" ${busy ? 'disabled' : ''}>Надіслати</button></div></form>`}`;
    if ($('cT')) { $('cT').value = draft; if (foc) $('cT').focus(); } if (!set) $('cL').scrollTop = 1e9;
  }
  const load = async () => { st = await call('/api/chat'); if (!st?.ok) throw Error(); };
  const poll = () => setTimeout(async () => { if (wait || !st.busy) return; try { await load(); draw(); changed(); } catch { } if (st.busy) poll(); }, 2000);
  const changed = () => document.querySelector('#pg iframe')?.contentWindow.dispatchEvent(new Event('tt-journal'));
  async function open(on = el.hidden) { el.hidden = !on; sessionStorage.chat = on ? 1 : ''; mark(); if (!on) return; try { await load(); } catch (e) { return toast(e.message || 'Чат недоступний.'); } draw(); if (st.busy) poll(); ($('cT') || $('cKi'))?.focus(); }
  const mark = () => document.querySelectorAll('[data-chat]').forEach(b => b.setAttribute('aria-pressed', !el.hidden));
  async function send() {
    const text = $('cT').value.trim(), imgs = shots; if (!text && !imgs.length || wait || st.busy) return; $('cT').value = draft = ''; shots = []; wait = { text, imgs }; draw();
    try { const r = await call('/api/chat/send', { Text: text, Imgs: imgs }); wait = null; st = r; changed(); draw(); } catch (e) { wait = null; const typed = $('cT')?.value; if ($('cT')) $('cT').value = draft = [text, typed].filter(Boolean).join('\n'); shots = [...imgs, ...shots]; draw(); note(e.message); }
  }
  const note = t => { const L = $('cL'); if (!L) return; const d = document.createElement('p'); d.className = 'err'; d.setAttribute('role', 'alert'); d.textContent = t; L.append(d); L.scrollTop = 1e9; };
  // великі знімки екрана зменшуємо, інші формати перетворюємо на PNG
  async function shrink(f) {
    const ok = /^image\/(png|jpeg|webp|gif)$/.test(f.type), b = await createImageBitmap(f), k = Math.min(1, 2400 / Math.max(b.width, b.height)); if (ok && k === 1 && f.size < 4e6) return f;
    const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); const out = (t, q) => new Promise(r => c.toBlob(r, t, q)), p = await out('image/png'); return p.size < 4e6 ? p : out('image/jpeg', .9);
  }
  async function add(files) { for (const f of files) { if (shots.length >= 6) { note('До одного повідомлення можна додати 6 скрінів.'); break; } try { const d = new FormData(); d.append('file', await shrink(f), 'screen.png'); shots.push((await call('/journal/api/upload', d)).id); draw(); } catch { note('Скрін не завантажився.'); } } }
  const images = d => [...d?.files || []].filter(f => f.type.startsWith('image/'));
  el.addEventListener('submit', async e => {
    e.preventDefault(); if (e.target.id === 'cF') return send();
    const k = $('cKi').value.trim(), b = e.submitter; if (!k) return $('cKi').focus(); if (b) b.disabled = true; $('cE').textContent = 'Перевіряю ключ…'; try { st = await call('/api/chat/key', { Key: k }); conf = false; draw(); $('cT').focus(); } catch (x) { if ($('cE')) $('cE').textContent = x.message; if (b) b.disabled = false; }
  });
  el.addEventListener('click', async e => {
    const b = e.target.closest('button'), img = e.target.closest('.cm img'); if (img) { const d = $('dlg'); d.innerHTML = `<img src="${esc(img.src)}" alt="Скрін" style="width:100%;display:block;border-radius:12px">`; d.className = 'wide'; d.addEventListener('close', () => d.className = '', { once: true }); d.firstChild.onclick = () => d.close(); return d.showModal(); } if (!b) return; const d = b.dataset;
    try {
      if (d.x === 'hide') open(false); else if (d.x === 'set') { conf = !conf; draw(); } else if (d.x === 'new') { if (!st.log.length || wait) return; if (b.dataset.sure) { st = await call('/api/chat/clear', {}); draw(); } else { b.dataset.sure = 1; toast('Натисніть ще раз, щоб очистити розмову. Журнал не зміниться.'); } }
      else if (d.sh) { shots.splice(+d.sh, 1); draw(); } else if (b.id === 'cD') { st = await call('/api/chat/key', { Key: '' }); draw(); } else if (d.un) { b.disabled = true; st = await call('/api/chat/undo', { T: +d.at, Act: +d.un }); changed(); draw(); }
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
