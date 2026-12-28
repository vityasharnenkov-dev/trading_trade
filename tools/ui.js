// Проходить програмою як людина: вхід, сесія, реплей, ордер, малювання, аналітика, журнал, налаштування.
// node tools/ui.js <chromium|webkit> <тека з TestUIFixture> <адреса>. WebKit — це вікно програми на Mac.
const pw = require('playwright'), A = require('assert'), path = require('path');
(async () => {
  const [kind, dir, url] = process.argv.slice(2), b = await pw[kind].launch(), p = await b.newPage({ viewport: { width: 1440, height: 860 } }), er = []; p.setDefaultTimeout(15000); p.on('pageerror', e => er.push(e.message)); let step = 'вхід';
  const w = t => p.waitForTimeout(t), shot = n => p.screenshot({ path: path.join(dir, `${kind}-${n}.png`) }), date = () => p.textContent('#date');
  try {
    await p.goto(url); await p.click('[data-m=admin]'); await p.setInputFiles('#aF', path.join(dir, 't.ttadmin')); await p.fill('#aK', 'aaaaa bbbbb'); await p.fill('#aL', 'tester'); await p.fill('#aP', 'test-pass-1'); await p.click('.hello .go'); await p.click('#rN'); await p.waitForSelector('#pg h2'); await shot('home');
    step = 'сесія'; const t = new Date(Date.now() - 60 * 864e5); while ([0, 1, 6].includes(t.getUTCDay())) t.setUTCDate(t.getUTCDate() + 1); await p.click('[data-new]'); await p.fill('#nN', 'Проба'); await p.fill('#nA', t.toISOString().slice(0, 10) + 'T09:00'); await p.click('#nG'); await p.waitForFunction(() => document.getElementById('shell').hidden && /20\d\d/.test(document.getElementById('date').textContent)); await w(400);
    step = 'реплей'; let d = await date(); await p.click('#fwd'); A.notEqual(await date(), d); d = await date(); await p.click('#jDay'); A.notEqual(await date(), d); await p.click('#jSes'); await p.click('#smooth'); await p.click('#play'); await w(1500); await p.click('#play'); await p.click('#smooth');
    step = 'ордер'; for (let k = 0; k < 4; k++) { await p.keyboard.press(k % 2 ? 'b' : 's'); await p.click('#submit'); for (let i = 0; i < 40 && await p.locator('[data-c=close]').count(); i++) await p.keyboard.press('ArrowRight'); if (await p.locator('[data-c=close]').count()) await p.click('[data-c=close]'); }
    step = 'малювання'; await p.click('[data-t=fib]'); await p.mouse.move(300, 300); await p.mouse.down(); await p.mouse.move(400, 380); await p.mouse.move(480, 460); await p.mouse.up(); await p.click('#sel [data-k=col]'); await p.click('.pal [data-c="#ffffff"]'); await p.keyboard.press('Escape'); await w(150); await p.click('#sel [data-k=set]'); await p.click('[data-f=ok]'); await shot('chart');
    step = 'аналітика'; await p.click('#home'); await p.click('[data-p=trades]'); A(await p.locator('.t tbody tr').count() >= 4); await p.click('[data-p=stats]'); await w(400); await shot('stats');
    step = 'журнал'; await p.click('[data-p=journal]'); await w(2500); const f = p.frames().find(f => /journal/.test(f.url())); A(/Огляд/.test(await f.innerText('body'))); await shot('journal');
    step = 'налаштування'; await p.click('[data-p=settings]'); for (const k of ['chart', 'replay', 'hours', 'news', 'journal', 'data', 'account', 'admin', 'about']) { await p.click(`[data-t=${k}]`); await w(80); } await p.click('nav .pri'); await p.click('#bLook'); await p.click('[data-th=ice]'); await p.click('#dlg .x'); await w(200); await shot('ice');
    A.deepEqual(er, []); console.log(kind, 'усе працює');
  } catch (e) { await shot('fail'); console.log(kind, 'зупинилось на:', step, e.message.slice(0, 500), er); process.exitCode = 1; }
  await b.close();
})();
