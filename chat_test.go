package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// Сама перевірочна програма вміє прикинутися Claude Code: чат запускає її так само, як справжній.
func TestMain(m *testing.M) {
	switch os.Getenv("TT_FAKE") {
	case "":
		os.Exit(m.Run())
	case "real":
		os.Exit(viaReal())
	}
	os.Exit(fakeMain(os.Getenv("TT_FAKE")))
}

// fakeClaude: тека, через яку перевірка каже, що відповідати, і бачить, що прийшло.
type fakeClaude struct {
	t   *testing.T
	dir string
}
type fakeStep struct {
	Call string          `json:"call,omitempty"`
	In   json.RawMessage `json:"in,omitempty"`
	Say  string          `json:"say,omitempty"`
	Raw  json.RawMessage `json:"raw,omitempty"`
	Die  bool            `json:"die,omitempty"`
}
type fakeGot struct {
	Args, Env []string
	Msg       json.RawMessage
	Tools     json.RawMessage
	Out       []string
	Stranger  int
}

func (f *fakeClaude) put(name string, v any) {
	j, _ := json.Marshal(v)
	if err := os.WriteFile(filepath.Join(f.dir, name), j, 0o600); err != nil {
		f.t.Fatal(err)
	}
}
func (f *fakeClaude) steps(l ...fakeStep) { f.put("steps", l) }
func (f *fakeClaude) signed(in bool, method string) {
	f.put("status", map[string]any{"loggedIn": in, "authMethod": method, "apiProvider": "firstParty", "subscriptionType": "max"})
}
func (f *fakeClaude) got() (g fakeGot) {
	b, err := os.ReadFile(filepath.Join(f.dir, "got"))
	if err != nil {
		f.t.Fatal(err)
	}
	_ = json.Unmarshal(b, &g)
	return
}

func mcpCall(url, auth, method string, params any) (int, map[string]any) {
	j, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
	q, _ := http.NewRequest("POST", url, bytes.NewReader(j))
	q.Header.Set("Authorization", auth)
	r, err := (&http.Client{Transport: &http.Transport{}}).Do(q)
	if err != nil {
		return 0, nil
	}
	defer r.Body.Close()
	m := map[string]any{}
	_ = json.NewDecoder(r.Body).Decode(&m)
	return r.StatusCode, m
}

func fakeMain(dir string) int {
	if len(os.Args) > 2 && os.Args[1] == "auth" {
		b, _ := os.ReadFile(filepath.Join(dir, "status"))
		fmt.Println(string(b))
		if strings.Contains(string(b), `"loggedIn":false`) {
			return 1
		}
		return 0
	}
	g := fakeGot{Args: os.Args[1:], Env: os.Environ()}
	g.Msg, _ = bufio.NewReader(os.Stdin).ReadBytes('\n')
	var conf struct {
		MCP map[string]struct {
			URL     string
			Headers map[string]string
		} `json:"mcpServers"`
	}
	for i, a := range os.Args {
		if a == "--mcp-config" {
			b, _ := os.ReadFile(os.Args[i+1])
			_ = json.Unmarshal(b, &conf)
		}
	}
	srv := conf.MCP["journal"]
	auth := srv.Headers["Authorization"]
	g.Stranger, _ = mcpCall(srv.URL, "Bearer x", "tools/list", nil)
	_, l := mcpCall(srv.URL, auth, "tools/list", nil)
	g.Tools, _ = json.Marshal(l["result"])
	var steps []fakeStep
	b, _ := os.ReadFile(filepath.Join(dir, "steps"))
	_ = json.Unmarshal(b, &steps)
	say := func(v any) { j, _ := json.Marshal(v); fmt.Println(string(j)) }
	say(map[string]any{"type": "system", "subtype": "init"})
	die, last := false, ""
	for _, s := range steps {
		switch {
		case s.Call != "":
			_, m := mcpCall(srv.URL, auth, "tools/call", map[string]any{"name": s.Call, "arguments": s.In})
			j, _ := json.Marshal(m["result"])
			g.Out = append(g.Out, string(j))
		case s.Say != "":
			last = s.Say
			say(map[string]any{"type": "assistant", "message": map[string]any{"content": []any{map[string]string{"type": "text", "text": s.Say}}}})
		case s.Raw != nil:
			fmt.Println(string(s.Raw))
		}
		die = die || s.Die
	}
	j, _ := json.Marshal(g)
	_ = os.WriteFile(filepath.Join(dir, "got"), j, 0o600)
	if die {
		fmt.Fprintln(os.Stderr, "зламалось")
		return 1
	}
	say(map[string]any{"type": "result", "is_error": false, "result": last})
	return 0
}

func chatRig(t *testing.T) (client, *fakeClaude, *Accounts, ed25519.PrivateKey) {
	pub, key, _ := ed25519.GenerateKey(nil)
	t.Setenv("TT_ADMIN_PUBLIC", base64.StdEncoding.EncodeToString(pub))
	me, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeClaude{t, t.TempDir()}
	f.signed(true, "claude.ai")
	t.Setenv("TT_CLAUDE", me)
	t.Setenv("TT_FAKE", f.dir)
	dir := t.TempDir()
	acc := NewAccounts(dir)
	var seen atomic.Int64
	srv := httptest.NewServer(handler(NewQueue(NewStore(dir)), &seen, NewUpdater(dir, nil), acc, NewNews(dir)))
	t.Cleanup(srv.Close)
	jar, _ := cookiejar.New(nil)
	c := client{t, &http.Client{Jar: jar}, strings.Replace(srv.URL, "127.0.0.1", "localhost", 1)}
	file := sealBundle(adminBundle{Key: key, Docs: map[string]json.RawMessage{
		"j_journal":  json.RawMessage(`{"rows":[{"id":7,"d":"2026-12-01","p":"EURUSD","x":"L","s":"O","r":0,"k":1,"a":"10k","m":"старе<br><img src='/_blob/0123456789abcdef0123456789abcdef'>"},{"id":8,"rp":"q:1","g":"Тест","d":"2026-12-02","p":"GER40","x":"S","s":"W","r":2,"k":1}]}`),
		"j_accounts": json.RawMessage(`{"rows":[{"id":1,"n":"10k","s":10000,"ms":"Active"}]}`)}}, "AAAAA-BBBBB")
	if code, m := c.form("/api/adminfile", file, map[string]string{"code": "AAAAA-BBBBB", "login": "boss", "pass": "test-pass-1"}); code != 200 {
		t.Fatal(code, m)
	}
	return c, f, acc, key
}
func journalRows(t *testing.T, c client) []any {
	_, m := c.do("GET", "/journal/api/doc/journal", nil)
	r, _ := m["rows"].([]any)
	return r
}
func chatLog(m map[string]any) []any { l, _ := m["log"].([]any); return l }

const onePNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="

func TestChatLink(t *testing.T) {
	c, f, acc, key := chatRig(t)
	link := func() map[string]any {
		_, m := c.do("GET", "/api/chat?check=1", nil)
		l, _ := m["link"].(map[string]any)
		return l
	}
	if l := link(); l["state"] != "ok" || l["plan"] != "max" {
		t.Fatal(l)
	}
	f.steps(fakeStep{Say: "Привіт."})
	for _, x := range []struct {
		in           bool
		method, want string
	}{{false, "none", "login"}, {true, "api_key", "paid"}, {true, "profile", "paid"}} {
		f.signed(x.in, x.method)
		if l := link(); l["state"] != x.want || !strings.Contains(l["cmd"].(string), "auth login --claudeai") {
			t.Fatal(x, l)
		}
		if code, _ := c.do("POST", "/api/chat/send", map[string]any{"Text": "привіт"}); code != 502 {
			t.Fatal("відповів без підписки", x, code)
		}
	}
	if _, err := os.Stat(filepath.Join(f.dir, "got")); err == nil {
		t.Fatal("Claude запущено без підписки")
	}
	// ключі й чужі сервери з середовища до Claude Code не доходять
	f.signed(true, "claude.ai")
	t.Setenv("ANTHROPIC_API_KEY", "x")
	t.Setenv("ANTHROPIC_BASE_URL", "x")
	t.Setenv("CLAUDE_CODE_USE_BEDROCK", "1")
	if code, m := c.do("POST", "/api/chat/send", map[string]any{"Text": "привіт"}); code != 200 {
		t.Fatal(code, m)
	}
	if e := strings.Join(f.got().Env, "\n"); strings.Contains(e, "ANTHROPIC_") || strings.Contains(e, "BEDROCK") {
		t.Fatal(e)
	}
	if code, _ := c.do("GET", "/api/doc/chat", nil); code != 404 {
		t.Fatal(code)
	}
	// звичайний користувач чату не має
	s, _, err := acc.create(Licence{ID: "2", Login: "ivan", Role: "user"}, sign(Licence{ID: "2", Login: "ivan", Role: "user"}, key), "test-pass-2")
	if err != nil {
		t.Fatal(err)
	}
	acc.mu.Lock()
	acc.in["ivan"] = s
	acc.mu.Unlock()
	q, _ := http.NewRequest("GET", c.u+"/api/chat", nil)
	q.AddCookie(&http.Cookie{Name: cookieName, Value: "ivan"})
	if res, err := http.DefaultClient.Do(q); err != nil || res.StatusCode != 403 {
		t.Fatal(res, err)
	}
}

func TestChatWritesJournal(t *testing.T) {
	c, f, _, _ := chatRig(t)
	png, _ := base64.StdEncoding.DecodeString(onePNG)
	_, up := c.form("/journal/api/upload", png, nil)
	img := up["id"].(string)
	call := func(name, in string) fakeStep { return fakeStep{Call: name, In: json.RawMessage(in)} }
	f.steps(call("read_journal", `{"what":"journal","s":"O"}`), fakeStep{Say: "Записую."},
		call("save_trade", `{"id":7,"s":"W","u":150,"k":1,"r":2}`), // не сходиться
		call("save_trade", `{"d":"2026-12-29","p":"GER40","x":"S","s":"O","tm":"09:40","a":"10k","m":"рядок\nдва","shots":["`+img+`"]}`),
		call("save_trade", `{"id":8,"r":1}`), call("save_trade", `{"d":"29.12","p":"GER40","x":"S","s":"O"}`), call("save_trade", `{"d":"2026-12-29","p":"X","x":"S","s":"O","a":"немає"}`),
		call("save_trade", `{"id":7,"s":"W","u":150,"k":1,"r":1.5,"m":"взяв тейк"}`), fakeStep{Say: "Готово."})
	code, m := c.do("POST", "/api/chat/send", map[string]any{"Text": "EURUSD закрив +150", "Imgs": []string{img}})
	if code != 200 {
		t.Fatal(code, m)
	}
	bot := chatLog(m)[1].(map[string]any)
	if acts := bot["acts"].([]any); len(acts) != 2 || bot["text"] != "Записую.\n\nГотово." {
		t.Fatal(bot)
	}
	g := f.got()
	out := strings.Join(g.Out, "\n")
	if n := strings.Count(out, `"isError":true`); n != 4 || !strings.Contains(out, "має бути r = 1.5") {
		t.Fatal(n, out)
	}
	if g.Stranger != 403 {
		t.Fatal("журнал відкрито без пароля", g.Stranger)
	}
	if n := strings.Count(string(g.Tools), `"inputSchema"`); n != 6 {
		t.Fatal(n, string(g.Tools))
	}
	if t1 := string(g.Msg); !strings.Contains(t1, onePNG) || !strings.Contains(t1, "EURUSD закрив +150") || !strings.Contains(t1, "10000") {
		t.Fatal(t1)
	}
	if l, _ := filepath.Glob(filepath.Join(f.dir, "..", "*", "claude", "journal-*")); len(l) != 0 {
		t.Fatal("лишився файл із паролем", l)
	}
	rows := journalRows(t, c)
	if len(rows) != 3 {
		t.Fatal(rows)
	}
	a, b := rows[0].(map[string]any), rows[2].(map[string]any)
	if a["r"] != 1.5 || a["m"] != "взяв тейк<br><img src='/_blob/0123456789abcdef0123456789abcdef'>" || b["id"] != 9. || b["m"] != "рядок<br>два<br><img src='/_blob/"+img+"'>" || b["r"] != 0. {
		t.Fatal(a, b)
	}

	// скасування, і наступного разу бот знає, що було
	if code, m = c.do("POST", "/api/chat/undo", map[string]any{"T": bot["t"], "Act": 0}); code != 200 {
		t.Fatal(code, m)
	}
	if rows = journalRows(t, c); len(rows) != 2 {
		t.Fatal("скасування не прибрало нову угоду", rows)
	}
	if code, _ = c.do("POST", "/api/chat/undo", map[string]any{"T": bot["t"], "Act": 0}); code == 200 {
		t.Fatal("скасовано двічі")
	}
	f.steps(fakeStep{Say: "Так."})
	c.do("POST", "/api/chat/send", map[string]any{"Text": "ок"})
	if t1 := string(f.got().Msg); !strings.Contains(t1, "потім скасовано") || !strings.Contains(t1, "EURUSD закрив +150") || !strings.Contains(t1, onePNG) {
		t.Fatal(t1)
	}

	// змінений руками запис скасувати не можна
	_, d := c.do("GET", "/journal/api/doc/journal", nil)
	d["rows"].([]any)[0].(map[string]any)["f"] = "Trend"
	c.do("PUT", "/journal/api/doc/journal", d)
	if code, _ = c.do("POST", "/api/chat/undo", map[string]any{"T": bot["t"], "Act": 1}); code != 409 {
		t.Fatal(code)
	}
}

// Помилки пояснено словами, розмову вони не псують, а зроблене до обриву видно.
func TestChatErrors(t *testing.T) {
	c, f, _, _ := chatRig(t)
	raw := func(s string) fakeStep { return fakeStep{Raw: json.RawMessage(s)} }
	for want, l := range map[string][]fakeStep{
		"вхід у Claude закінчився":                             {raw(`{"type":"assistant","error":"authentication_failed","message":{"content":[{"type":"text","text":"Login expired"}]}}`), raw(`{"type":"result","is_error":true,"result":"Login expired"}`)},
		"ліміт вашої підписки Claude вичерпано, він оновиться": {raw(`{"type":"rate_limit_event","rate_limit_info":{"status":"rejected","resetsAt":1798600000}}`), raw(`{"type":"assistant","error":"rate_limit","message":{"content":[]}}`), raw(`{"type":"result","is_error":true,"result":"limit"}`)},
		"ліміт вашої підписки":                                 {raw(`{"type":"rate_limit_event","rate_limit_info":{"status":"allowed","isUsingOverage":true}}`), {Say: "за гроші"}},
		"Claude Code зупинився":                                {{Die: true}},
	} {
		f.steps(l...)
		code, m := c.do("POST", "/api/chat/send", map[string]any{"Text": "привіт"})
		if j, _ := json.Marshal(m); code != 502 || !strings.Contains(string(j), want) {
			t.Fatal(want, code, m)
		}
	}
	if _, m := c.do("GET", "/api/chat", nil); len(chatLog(m)) != 0 {
		t.Fatal(m)
	}
	// вікно, яке не дочекалося відповіді, дізнається про помилку пізніше; наступне вдале повідомлення її стирає
	if _, m := c.do("GET", "/api/chat", nil); m["err"] == nil || m["err"] == "" {
		t.Fatal("помилка загубилась", m)
	}
	f.steps(fakeStep{Call: "save_note", In: json.RawMessage(`{"n":"Перша"}`)}, fakeStep{Die: true})
	code, m := c.do("POST", "/api/chat/send", map[string]any{"Text": "дві нотатки"})
	if _, m := c.do("GET", "/api/chat", nil); m["err"] != "" {
		t.Fatal("стара помилка лишилась", m["err"])
	}
	if code != 200 || !strings.Contains(chatLog(m)[1].(map[string]any)["text"].(string), "обірвалась") || len(chatLog(m)[1].(map[string]any)["acts"].([]any)) != 1 {
		t.Fatal(code, m)
	}
}

// viaReal запускає справжній Claude Code, але в порожній домашній теці й проти несправжнього сервера: підписки в перевірці немає.
func viaReal() int {
	if len(os.Args) > 2 && os.Args[1] == "auth" {
		fmt.Println(`{"loggedIn":true,"authMethod":"claude.ai","apiProvider":"firstParty","subscriptionType":"max"}`)
		return 0
	}
	x := exec.Command(os.Getenv("TT_REAL"), os.Args[1:]...)
	x.Env = append(os.Environ(), "ANTHROPIC_BASE_URL="+os.Getenv("TT_API"), "ANTHROPIC_API_KEY=sk-ant-fake", "CLAUDE_CONFIG_DIR="+os.Getenv("TT_HOME"), "HOME="+os.Getenv("TT_HOME"), "USERPROFILE="+os.Getenv("TT_HOME"), "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1")
	x.Stdin, x.Stdout, x.Stderr = os.Stdin, os.Stdout, os.Stderr
	if err := x.Run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	return 0
}

// TestRealClaude: чи порозумівся чат зі справжньою програмою Claude Code. Шлях до неї — TT_REAL.
func TestRealClaude(t *testing.T) {
	if os.Getenv("TT_REAL") == "" {
		t.Skip()
	}
	var asked atomic.Int64
	var bodies [2]string
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		if r.Method != "POST" || r.URL.Path != "/v1/messages" {
			http.Error(w, "{}", 404)
			return
		}
		n := asked.Add(1)
		if n <= 2 {
			bodies[n-1] = string(b)
		}
		w.Header().Set("Content-Type", "text/event-stream")
		ev := func(kind, rest string) {
			fmt.Fprintf(w, "event: %s\ndata: {\"type\":%q%s}\n\n", kind, kind, rest)
		}
		ev("message_start", `,"message":{"id":"m","type":"message","role":"assistant","model":"claude-opus-5-6","content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":1,"output_tokens":1}}`)
		stop := "end_turn"
		if n == 1 {
			stop = "tool_use"
			ev("content_block_start", `,"index":0,"content_block":{"type":"tool_use","id":"t1","name":"mcp__journal__save_trade","input":{}}`)
			in, _ := json.Marshal(`{"d":"2026-12-29","p":"GER40","x":"S","s":"O","m":"потаємне"}`)
			ev("content_block_delta", `,"index":0,"delta":{"type":"input_json_delta","partial_json":`+string(in)+`}`)
		} else {
			ev("content_block_start", `,"index":0,"content_block":{"type":"text","text":""}`)
			ev("content_block_delta", `,"index":0,"delta":{"type":"text_delta","text":"Записав потаємне."}`)
		}
		ev("content_block_stop", `,"index":0`)
		ev("message_delta", `,"delta":{"stop_reason":"`+stop+`","stop_sequence":null},"usage":{"output_tokens":5}`)
		ev("message_stop", "")
	}))
	defer api.Close()
	c, _, _, _ := chatRig(t)
	home := t.TempDir()
	t.Setenv("TT_FAKE", "real")
	t.Setenv("TT_API", api.URL)
	t.Setenv("TT_HOME", home)
	png, _ := base64.StdEncoding.DecodeString(onePNG)
	_, up := c.form("/journal/api/upload", png, nil)
	code, m := c.do("POST", "/api/chat/send", map[string]any{"Text": "потаємне", "Imgs": []any{up["id"]}})
	if code != 200 || len(chatLog(m)) != 2 {
		t.Fatal(code, m)
	}
	bot := chatLog(m)[1].(map[string]any)
	if bot["text"] != "Записав потаємне." || len(bot["acts"].([]any)) != 1 || len(journalRows(t, c)) != 3 {
		t.Fatal(bot, bodies)
	}
	if !strings.Contains(bodies[0], `"image"`) || !strings.Contains(bodies[0], "Ти ведеш торговий журнал") || !strings.Contains(bodies[1], "Записано") {
		t.Fatal(bodies)
	}
	// Claude Code не лишає журналу на диску відкритим текстом
	_ = filepath.Walk(home, func(p string, i os.FileInfo, err error) error {
		if err == nil && !i.IsDir() {
			if b, _ := os.ReadFile(p); strings.Contains(string(b), "потаємне") || strings.Contains(string(b), "GER40") {
				t.Error("розмова лишилась у ", p)
			}
		}
		return nil
	})
}

func TestClaudeEnv(t *testing.T) {
	got := strings.Join(claudeEnv([]string{"PATH=/bin", "ANTHROPIC_API_KEY=x", "CLAUDE_CODE_USE_VERTEX=1", "CLAUDE_CONFIG_DIR=/c", "no_proxy=a.com"}), "|")
	if !strings.HasPrefix(got, "PATH=/bin|CLAUDE_CONFIG_DIR=/c|NO_PROXY=a.com,127.0.0.1,localhost|") {
		t.Fatal(got)
	}
	ctx, stop := context.WithTimeout(context.Background(), time.Second)
	defer stop()
	t.Setenv("TT_CLAUDE", filepath.Join(t.TempDir(), "немає"))
	if l := NewChat(NewAccounts(t.TempDir())).check(ctx); l.State != "login" {
		t.Fatal(l)
	}
}
