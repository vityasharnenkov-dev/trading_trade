// Несправжній Claude для tools/ui.sh: приймає один ключ і на повідомлення з GER40 записує угоду.
require('http').createServer((q, r) => {
  let b = ''; q.on('data', x => b += x).on('end', () => {
    const say = (c, v) => { r.writeHead(c, { 'content-type': 'application/json', 'x-should-retry': 'false' }); r.end(JSON.stringify(v)); }, bad = (c, t) => say(c, { type: 'error', error: { type: t, message: t } });
    if (!`${q.headers['x-api-key']} ${q.headers.authorization}`.includes('sk-ant-good-key-1234')) return bad(401, 'authentication_error');
    if (q.method === 'GET') return say(200, { type: 'model', id: 'x', display_name: 'x', created_at: '2026-01-01T00:00:00Z' });
    const m = JSON.parse(b).messages.at(-1).content, t = JSON.stringify(m), msg = (stop, content) => setTimeout(() => say(200, { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: stop, stop_sequence: null, usage: { input_tokens: 3000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, content }), 300);
    if (m[0].type === 'tool_result') return msg('end_turn', [{ type: 'text', text: 'Записав **шорт GER40**. Бракує:\n- ціни входу\n- ціни стопу' }]);
    if (t.includes('помилка')) return bad(400, 'invalid_request_error');
    msg('tool_use', [{ type: 'tool_use', id: 't1', name: 'save_trade', input: { d: new Date().toISOString().slice(0, 10), p: 'GER40', x: 'S', s: 'O', k: 1, tm: '09:40', se: 'London' } }]);
  });
}).listen(+process.argv[2], '127.0.0.1');
