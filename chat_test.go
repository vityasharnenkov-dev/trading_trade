package main

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

// fakeClaude відповідає наперед заданими кроками й запам'ятовує запити.
type fakeClaude struct {
	mu    sync.Mutex
	steps []string
	code  int
	got   []map[string]any
}

func (f *fakeClaude) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("x-should-retry", "false")
	if auth := r.Header.Get("X-Api-Key") + r.Header.Get("Authorization"); !strings.Contains(auth, "sk-ant-good-key-1234") {
		w.WriteHeader(401)
		_, _ = io.WriteString(w, `{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}`)
		return
	}
	if r.Method == "GET" {
		_, _ = io.WriteString(w, `{"type":"model","id":"claude-opus-5-6","display_name":"x","created_at":"2026-01-01T00:00:00Z"}`)
		return
	}
	m := map[string]any{}
	_ = json.NewDecoder(r.Body).Decode(&m)
	f.got = append(f.got, m)
	if f.code != 0 || len(f.steps) == 0 {
		w.WriteHeader(max(f.code, 400))
		_, _ = io.WriteString(w, `{"type":"error","error":{"type":"invalid_request_error","message":"no"}}`)
		return
	}
	_, _ = io.WriteString(w, f.steps[0])
	f.steps = f.steps[1:]
}
func claudeSays(stop string, blocks ...string) string {
	return `{"id":"msg_1","type":"message","role":"assistant","model":"claude-opus-5-6","stop_reason":"` + stop + `","stop_sequence":null,"usage":{"input_tokens":1000,"output_tokens":100,"cache_read_input_tokens":0,"cache_creation_input_tokens":0},"content":[` + strings.Join(blocks, ",") + `]}`
}
func says(t string) string {
	j, _ := json.Marshal(t)
	return `{"type":"text","text":` + string(j) + `}`
}
func uses(id, name, in string) string {
	return `{"type":"tool_use","id":"` + id + `","name":"` + name + `","input":` + in + `}`
}

const thinks = `{"type":"thinking","thinking":"","signature":"c2ln"}`

func chatRig(t *testing.T) (client, *fakeClaude, *Accounts, ed25519.PrivateKey) {
	pub, key, _ := ed25519.GenerateKey(nil)
	t.Setenv("TT_ADMIN_PUBLIC", base64.StdEncoding.EncodeToString(pub))
	f := &fakeClaude{}
	cs := httptest.NewServer(f)
	t.Cleanup(cs.Close)
	t.Setenv("TT_CLAUDE", cs.URL)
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

func TestChatKey(t *testing.T) {
	c, _, acc, key := chatRig(t)
	if code, _ := c.do("POST", "/api/chat/send", map[string]any{"Text": "привіт"}); code != 502 {
		t.Fatal("без ключа", code)
	}
	for _, k := range []string{"щось", "sk-ant-wrong-key-0000"} {
		if code, m := c.do("POST", "/api/chat/key", map[string]string{"Key": k}); code == 200 {
			t.Fatal(k, m)
		}
	}
	code, m := c.do("POST", "/api/chat/key", map[string]string{"Key": " sk-ant-good-key-1234\n"})
	if code != 200 || m["key"] != "1234" {
		t.Fatal(code, m)
	}
	for _, p := range []string{"/api/doc/chatkey", "/api/doc/chat"} {
		if code, _ := c.do("GET", p, nil); code != 404 {
			t.Fatal(p, code)
		}
	}
	r, err := c.c.Get(c.u + "/api/backup")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(r.Body)
	r.Body.Close()
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range z.File {
		if strings.Contains(f.Name, "chatkey") {
			t.Fatal("ключ потрапив у резервну копію")
		}
	}
	if code, m = c.do("POST", "/api/chat/key", map[string]string{"Key": ""}); code != 200 || m["key"] != "" {
		t.Fatal(code, m)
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
	c.do("POST", "/api/chat/key", map[string]string{"Key": "sk-ant-good-key-1234"})
	png, _ := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")
	_, up := c.form("/journal/api/upload", png, nil)
	img := up["id"].(string)
	f.steps = []string{
		claudeSays("tool_use", thinks, uses("a", "read_journal", `{"what":"journal","s":"O"}`)),
		claudeSays("tool_use", says("Записую."),
			uses("b", "save_trade", `{"id":7,"s":"W","u":150,"k":1,"r":2}`), // не сходиться
			uses("c", "save_trade", `{"d":"2026-12-29","p":"GER40","x":"S","s":"O","tm":"09:40","a":"10k","m":"рядок\nдва","shots":["`+img+`"]}`),
			uses("d", "save_trade", `{"id":8,"r":1}`), uses("e", "save_trade", `{"d":"29.12","p":"GER40","x":"S","s":"O"}`), uses("g", "save_trade", `{"d":"2026-12-29","p":"X","x":"S","s":"O","a":"немає"}`)),
		claudeSays("tool_use", uses("h", "save_trade", `{"id":7,"s":"W","u":150,"k":1,"r":1.5,"m":"взяв тейк"}`)),
		claudeSays("end_turn", says("Готово."))}
	code, m := c.do("POST", "/api/chat/send", map[string]any{"Text": "EURUSD закрив +150", "Imgs": []string{img}})
	if code != 200 {
		t.Fatal(code, m)
	}
	bot := chatLog(m)[1].(map[string]any)
	if acts := bot["acts"].([]any); len(acts) != 2 || bot["text"] != "Записую.\n\nГотово." {
		t.Fatal(bot)
	}
	j, _ := json.Marshal(f.got[2]["messages"])
	if n := strings.Count(string(j), `"is_error":true`); n != 4 {
		t.Fatal("помилок інструментів", n, string(j))
	}
	if !strings.Contains(string(j), "має бути r = 1.5") {
		t.Fatal("немає підказки про r")
	}
	first, _ := json.Marshal(f.got[0]["messages"])
	if !strings.Contains(string(first), base64.StdEncoding.EncodeToString(png)) {
		t.Fatal("скрін не дійшов")
	}
	rows := journalRows(t, c)
	if len(rows) != 3 {
		t.Fatal(rows)
	}
	a, b := rows[0].(map[string]any), rows[2].(map[string]any)
	if a["r"] != 1.5 || a["m"] != "взяв тейк<br><img src='/_blob/0123456789abcdef0123456789abcdef'>" || b["id"] != 9. || b["m"] != "рядок<br>два<br><img src='/_blob/"+img+"'>" || b["r"] != 0. {
		t.Fatal(a, b)
	}

	// розмова лише доповнюється: попередні повідомлення йдуть слово в слово, з підписаним блоком
	f.steps = []string{claudeSays("end_turn", says("Так."))}
	if code, m = c.do("POST", "/api/chat/undo", map[string]any{"T": bot["t"], "Act": 0}); code != 200 {
		t.Fatal(code, m)
	}
	if rows = journalRows(t, c); len(rows) != 2 {
		t.Fatal("скасування не прибрало нову угоду", rows)
	}
	if code, _ = c.do("POST", "/api/chat/undo", map[string]any{"T": bot["t"], "Act": 0}); code == 200 {
		t.Fatal("скасовано двічі")
	}
	c.do("POST", "/api/chat/send", map[string]any{"Text": "ок"})
	was, now := f.got[3]["messages"].([]any), f.got[4]["messages"].([]any)
	for i := range was {
		if !sameJSON(was[i], now[i]) {
			t.Fatal("змінилось повідомлення", i)
		}
	}
	if !sameJSON(f.got[0]["tools"], f.got[4]["tools"]) || !sameJSON(f.got[0]["system"], f.got[4]["system"]) {
		t.Fatal("змінились правила розмови")
	}
	j, _ = json.Marshal(now)
	if !strings.Contains(string(j), `"signature":"c2ln"`) || !strings.Contains(string(j), "Користувач скасував запис") {
		t.Fatal(string(j))
	}

	// змінений руками запис скасувати не можна
	_, d := c.do("GET", "/journal/api/doc/journal", nil)
	d["rows"].([]any)[0].(map[string]any)["f"] = "Trend"
	c.do("PUT", "/journal/api/doc/journal", d)
	if code, _ = c.do("POST", "/api/chat/undo", map[string]any{"T": bot["t"], "Act": 1}); code != 409 {
		t.Fatal(code)
	}

	// помилка нічого не псує, а після відмови розмова починається з переказу
	f.code = 400
	if code, _ = c.do("POST", "/api/chat/send", map[string]any{"Text": "зламається"}); code != 502 {
		t.Fatal(code)
	}
	f.code, f.steps = 0, []string{claudeSays("end_turn", says("Знову тут."))}
	code, m = c.do("POST", "/api/chat/send", map[string]any{"Text": "а тепер?"})
	last := f.got[len(f.got)-1]["messages"].([]any)
	j, _ = json.Marshal(last)
	if code != 200 || len(chatLog(m)) != 6 || len(last) != 1 || !strings.Contains(string(j), "взяв тейк") && !strings.Contains(string(j), "Угода #7") || strings.Contains(string(j), "зламається") {
		t.Fatal(code, len(chatLog(m)), string(j))
	}
}

// Обрив посеред роботи: зроблене видно, недороблене не виконується.
func TestChatInterrupted(t *testing.T) {
	c, f, _, _ := chatRig(t)
	c.do("POST", "/api/chat/key", map[string]string{"Key": "sk-ant-good-key-1234"})
	f.steps = []string{claudeSays("tool_use", uses("a", "save_note", `{"n":"Перша"}`)), claudeSays("max_tokens", uses("b", "save_note", `{"n":"Друга"}`))}
	code, m := c.do("POST", "/api/chat/send", map[string]any{"Text": "дві нотатки"})
	if code != 200 || !strings.Contains(chatLog(m)[1].(map[string]any)["text"].(string), "обірвалась") {
		t.Fatal(code, m)
	}
	_, d := c.do("GET", "/journal/api/doc/notes", nil)
	if len(d["rows"].([]any)) != 1 {
		t.Fatal(d)
	}
}
