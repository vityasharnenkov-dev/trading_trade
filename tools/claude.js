#!/usr/bin/env node
// Несправжній Claude Code для tools/ui.sh: увійшов, коли є файл TT_SIGNED; на повідомлення з GER40 записує угоду через сервер журналу.
const fs = require('fs'), a = process.argv.slice(2), say = v => console.log(JSON.stringify(v));
if (a[0] === 'auth') { const on = fs.existsSync(process.env.TT_SIGNED); say({ loggedIn: on, authMethod: on ? 'claude.ai' : 'none', apiProvider: 'firstParty', subscriptionType: on ? 'max' : undefined }); process.exitCode = on ? 0 : 1; }
else (async () => {
  const t = JSON.parse(fs.readFileSync(0, 'utf8')).message.content.at(-1).text.split('</програма>').pop(), j = JSON.parse(fs.readFileSync(a[a.indexOf('--mcp-config') + 1], 'utf8')).mcpServers.journal, text = x => { say({ type: 'assistant', message: { content: [{ type: 'text', text: x }] } }); say({ type: 'result', is_error: false, result: x }); };
  await new Promise(r => setTimeout(r, t.includes('довго') ? 3000 : 300)); if (t.includes('помилка')) { say({ type: 'assistant', error: 'overloaded', message: { content: [] } }); return say({ type: 'result', is_error: true, result: 'overloaded' }); }
  await fetch(j.url, { method: 'POST', headers: j.headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'save_trade', arguments: { d: new Date().toISOString().slice(0, 10), p: 'GER40', x: 'S', s: 'O', k: 1, tm: '09:40', se: 'London' } } }) });
  text('Записав **шорт GER40**. Бракує:\n- ціни входу\n- ціни стопу');
})();
