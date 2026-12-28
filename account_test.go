package main

import (
	"bytes"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

type client struct {
	t *testing.T
	c *http.Client
	u string
}

func (c client) do(method, path string, in any) (int, map[string]any) {
	c.t.Helper()
	var b io.Reader
	if in != nil {
		j, _ := json.Marshal(in)
		b = bytes.NewReader(j)
	}
	r, _ := http.NewRequest(method, c.u+path, b)
	r.Header.Set("X-Training-Trade", "1")
	return c.send(r)
}
func (c client) send(r *http.Request) (int, map[string]any) {
	res, err := c.c.Do(r)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	m := map[string]any{}
	_ = json.NewDecoder(res.Body).Decode(&m)
	return res.StatusCode, m
}
func (c client) form(path string, file []byte, f map[string]string) (int, map[string]any) {
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	p, _ := w.CreateFormFile("file", "f")
	_, _ = p.Write(file)
	for k, v := range f {
		_ = w.WriteField(k, v)
	}
	w.Close()
	r, _ := http.NewRequest("POST", c.u+path, &b)
	r.Header.Set("Content-Type", w.FormDataContentType())
	r.Header.Set("X-Training-Trade", "1")
	return c.send(r)
}

func machine(t *testing.T, pub string) (string, func() client) {
	t.Setenv("TT_ADMIN_PUBLIC", pub)
	dir := t.TempDir()
	a := NewAccounts(dir)
	mux := http.NewServeMux()
	a.routes(mux, func(f http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("X-Training-Trade") != "1" {
				w.WriteHeader(403)
				return
			}
			f(w, r)
		}
	})
	s := httptest.NewServer(mux)
	t.Cleanup(s.Close)
	return dir, func() client {
		j, _ := cookiejar.New(nil)
		return client{t, &http.Client{Jar: j}, s.URL}
	}
}

func TestAccounts(t *testing.T) {
	pub, key, _ := ed25519.GenerateKey(nil)
	pk := base64.StdEncoding.EncodeToString(pub)
	shot := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 64)...)
	id := strings.Repeat("ab", 16)
	file := sealBundle(adminBundle{key, map[string]json.RawMessage{"j_journal": json.RawMessage(`{"rows":[{"id":1,"m":"СЕКРЕТ"}]}`)}, map[string][]byte{id: shot}}, "ABCDE-FGHJK")

	dir, open := machine(t, pk)
	adm := open()
	if c, _ := adm.do("GET", "/api/doc/app", nil); c != 401 {
		t.Fatal("документ без входу", c)
	}
	if c, _ := adm.form("/api/adminfile", file, map[string]string{"code": "WRONG", "login": "sharix", "pass": "password-1"}); c != 403 {
		t.Fatal("чужий код", c)
	}
	if c, m := adm.form("/api/adminfile", file, map[string]string{"code": "abcde fghjk", "login": "sharix", "pass": "короткий"[:4]}); c != 403 {
		t.Fatal("слабкий пароль", c, m)
	}
	c, m := adm.form("/api/adminfile", file, map[string]string{"code": "abcde fghjk", "login": "sharix", "pass": "password-1"})
	if c != 200 || m["user"].(map[string]any)["role"] != "admin" {
		t.Fatal(c, m)
	}
	rec := m["recovery"].(string)
	if c, m := adm.do("GET", "/journal/api/doc/journal", nil); c != 200 || len(m["rows"].([]any)) != 1 {
		t.Fatal("журнал", c, m)
	}
	if c, _ := adm.do("GET", "/_blob/"+id, nil); c != 200 {
		t.Fatal("скрін", c)
	}
	if c, _ := adm.do("GET", "/api/doc/adminkey", nil); c != 404 {
		t.Fatal("ключ адміністратора віддається", c)
	}
	// на диску немає нічого відкритого
	_ = filepath.Walk(dir, func(p string, i os.FileInfo, _ error) error {
		if !i.IsDir() {
			b, _ := os.ReadFile(p)
			if bytes.Contains(b, []byte("СЕКРЕТ")) || bytes.Contains(b, []byte("PNG")) || bytes.Contains(b, []byte("password-1")) || bytes.Contains(b, key.Seed()) {
				t.Error("відкриті дані у", p)
			}
			if runtime.GOOS != "windows" && i.Mode().Perm() != 0o600 {
				t.Error("права", p, i.Mode())
			}
		}
		return nil
	})

	// заявка: друг на іншому комп'ютері
	_, open2 := machine(t, pk)
	fr := open2()
	_, m = fr.do("POST", "/api/request", map[string]string{"Login": "друг"})
	req := m["code"].(string)
	if c, _ := fr.do("POST", "/api/issue", map[string]any{"Request": req}); c != 401 {
		t.Fatal("видача без входу", c)
	}
	c, m = adm.do("POST", "/api/issue", map[string]any{"Request": req, "Days": 30})
	if c != 200 {
		t.Fatal(c, m)
	}
	code := m["code"].(string)
	_, open3 := machine(t, pk)
	if c, _ := open3().do("POST", "/api/activate", map[string]string{"Login": "друг", "Pass": "friend-pass", "Code": code}); c != 403 {
		t.Fatal("код заявки спрацював на чужому комп'ютері", c)
	}
	if c, _ := fr.do("POST", "/api/activate", map[string]string{"Login": "друг", "Pass": "friend-pass", "Code": code[:len(code)-6] + "AAAAAA"}); c != 403 {
		t.Fatal("підроблений код", c)
	}
	if c, m := fr.do("POST", "/api/activate", map[string]string{"Login": "друг", "Pass": "friend-pass", "Code": code}); c != 200 || m["recovery"] == "" {
		t.Fatal(c, m)
	}
	if _, m := fr.do("GET", "/journal/api/doc/journal", nil); len(m["rows"].([]any)) != 0 {
		t.Fatal("чужий журнал має бути порожній", m)
	}
	if c, _ := fr.do("POST", "/api/issue", map[string]any{"Login": "ще", "Pass": "12345678"}); c != 403 {
		t.Fatal("звичайний користувач видає доступ", c)
	}

	// готовий логін і пароль від адміністратора
	_, m = adm.do("POST", "/api/issue", map[string]any{"Login": "olena", "Pass": "start-2026"})
	code = m["code"].(string)
	n := open3()
	if c, _ := n.do("POST", "/api/activate", map[string]string{"Login": "olena", "Pass": "other-pass", "Code": code}); c != 403 {
		t.Fatal("чужий пароль", c)
	}
	if c, m := n.do("POST", "/api/activate", map[string]string{"Login": "olena", "Pass": "start-2026", "Code": code}); c != 200 {
		t.Fatal(c, m)
	}
	// двоє на одному комп'ютері не бачать даних одне одного
	n.do("PUT", "/api/doc/app", map[string]string{"x": "оленине"})
	if _, m := open3().do("GET", "/api/me", nil); m["user"] != nil {
		t.Fatal("вхід без пароля")
	}

	// відновлення і зміна пароля
	x := open()
	if c, _ := x.do("POST", "/api/login", map[string]string{"Login": "SHARIX", "Pass": "nope-nope"}); c != 403 {
		t.Fatal("неправильний пароль", c)
	}
	if c, m := x.do("POST", "/api/recover", map[string]string{"Login": "sharix", "Code": strings.ToLower(rec), "New": "password-2"}); c != 200 {
		t.Fatal(c, m)
	}
	if c, m := x.do("POST", "/api/password", map[string]string{"Pass": "password-2", "New": "password-3"}); c != 200 || m["recovery"] == rec {
		t.Fatal(c, m)
	}
	if c, _ := x.do("POST", "/api/recover", map[string]string{"Login": "sharix", "Code": rec, "New": "password-4"}); c != 403 {
		t.Fatal("старий код відновлення досі діє", c)
	}
	if c, _ := x.do("POST", "/api/login", map[string]string{"Login": "sharix", "Pass": "password-3"}); c != 200 {
		t.Fatal(c)
	}

	// резервна копія → інший комп'ютер
	r, _ := http.NewRequest("GET", x.u+"/api/backup", nil)
	res, _ := x.c.Do(r)
	zip, _ := io.ReadAll(res.Body)
	res.Body.Close()
	_, open4 := machine(t, pk)
	y := open4()
	if c, _ := y.form("/api/restore", zip, map[string]string{"pass": "password-1"}); c != 403 {
		t.Fatal("копія відкрилась старим паролем", c)
	}
	if c, m := y.form("/api/restore", zip, map[string]string{"pass": "password-3"}); c != 200 {
		t.Fatal(c, m)
	}
	if _, m := y.do("GET", "/journal/api/doc/journal", nil); len(m["rows"].([]any)) != 1 {
		t.Fatal("журнал не перенісся", m)
	}
	y.do("POST", "/api/logout", nil)
	if c, _ := y.do("GET", "/journal/api/doc/journal", nil); c != 401 {
		t.Fatal("після виходу дані відкриті", c)
	}
	// перебір пароля
	for i := 0; i < 6; i++ {
		c, m = y.do("POST", "/api/login", map[string]string{"Login": "sharix", "Pass": "guess-guess"})
	}
	if c, m = y.do("POST", "/api/login", map[string]string{"Login": "sharix", "Pass": "password-3"}); c != 403 || !strings.Contains(m["error"].(string), "забагато") {
		t.Fatal("немає захисту від перебору", c, m)
	}
}

// Запам'ятований вхід: працює без пароля, зникає після виходу й зміни пароля, а копія його не містить.
func TestRemember(t *testing.T) {
	pub, key, _ := ed25519.GenerateKey(nil)
	pk := base64.StdEncoding.EncodeToString(pub)
	dir, open := machine(t, pk)
	a := open()
	code := sign(Licence{ID: "1", Login: "ivan", Role: "user"}, key)
	if c, m := a.do("POST", "/api/activate", map[string]string{"Login": "ivan", "Pass": "password-1", "Code": code}); c != 200 {
		t.Fatal(c, m)
	}
	if c, _ := open().do("POST", "/api/resume", nil); c != 403 {
		t.Fatal("вхід без дозволу запам'ятати", c)
	}
	on := func() {
		if c, m := a.do("POST", "/api/remember", map[string]bool{"On": true}); c != 200 {
			t.Fatal(c, m)
		}
	}
	on()
	a.do("PUT", "/api/doc/app", map[string]int{"x": 7})
	b := open()
	if c, m := b.do("POST", "/api/resume", nil); c != 200 || m["user"].(map[string]any)["login"] != "ivan" {
		t.Fatal(c, m)
	}
	if _, m := b.do("GET", "/api/doc/app", nil); m["x"] != 7.0 {
		t.Fatal("дані", m)
	}
	raw, _ := http.NewRequest("POST", b.u+"/api/resume", nil) // чужий сайт не має нашого заголовка
	if c, _ := open().send(raw); c != 403 {
		t.Fatal("вхід без заголовка", c)
	}
	r, _ := http.NewRequest("GET", b.u+"/api/backup", nil)
	res, _ := b.c.Do(r)
	zip, _ := io.ReadAll(res.Body)
	res.Body.Close()
	if bytes.Contains(zip, []byte("remember")) || bytes.Contains(zip, []byte("login-")) {
		t.Fatal("ключ входу потрапив у копію")
	}
	b.do("POST", "/api/password", map[string]string{"Pass": "password-1", "New": "password-2"})
	if c, _ := open().do("POST", "/api/resume", nil); c != 403 {
		t.Fatal("після зміни пароля вхід лишився", c)
	}
	on()
	a.do("POST", "/api/logout", nil)
	if c, _ := open().do("POST", "/api/resume", nil); c != 403 {
		t.Fatal("після виходу вхід лишився", c)
	}
	if fs, _ := filepath.Glob(filepath.Join(dir, "accounts", "login-*")); len(fs) != 0 {
		t.Fatal("секрет не стерто", fs)
	}
}

func TestExpired(t *testing.T) {
	pub, key, _ := ed25519.GenerateKey(nil)
	t.Setenv("TT_ADMIN_PUBLIC", base64.StdEncoding.EncodeToString(pub))
	a := NewAccounts(t.TempDir())
	l := Licence{ID: "1", Login: "ivan", Role: "user", Exp: time.Now().Unix() - 5}
	if _, _, err := a.activate("ivan", "12345678", sign(l, key)); err != errExpired {
		t.Fatal(err)
	}
	l.Exp = time.Now().Unix() + 1
	s, _, err := a.activate("ivan", "12345678", sign(l, key))
	if err != nil {
		t.Fatal(err)
	}
	if err := a.write(s, "app", []byte(`{"a":1}`)); err != nil {
		t.Fatal(err)
	}
	time.Sleep(2100 * time.Millisecond)
	if _, err := a.login("ivan", "12345678"); err != errExpired {
		t.Fatal(err)
	}
	l.Exp = 0
	if s, _, err = a.activate("ivan", "12345678", sign(l, key)); err != nil {
		t.Fatal(err)
	}
	if b, err := a.read(s, "app"); err != nil || string(b) != `{"a":1}` {
		t.Fatal("дані після поновлення", err)
	}
}

func TestNews(t *testing.T) {
	a, err := parseEventsCSV([]byte("ID,Currency,Impact,title,previous,forcast,actual,timeofevent,positive\n1,NZD,3,Employment Change q/q,1.20%,0.80%,0.70%,15/5/5 18:45,\n2,USD,3,CPI m/m,,0.2%,,23/3/14 8:30,\n"))
	if err != nil || len(a) != 2 || time.Unix(a[0].T, 0).UTC().Format("2006-01-02 15:04") != "2015-05-05 22:45" || time.Unix(a[1].T, 0).UTC().Format("15:04") != "12:30" {
		t.Fatal(err, a)
	}
	b, err := parseHighCSV([]byte("DateTime,Currency,Impact,Event,Actual,Forecast,Previous,Detail\n2023-03-14T12:30:00+00:00,USD,High Impact Expected,CPI m/m,0.4%,0.4%,0.5%,\n"))
	if err != nil || len(b) != 1 {
		t.Fatal(err)
	}
	m := mergeNews(a, b)
	if len(m) != 2 || m[1].A != "0.4%" || m[1].I != 3 {
		t.Fatal(m)
	}
	w, err := parseWeek([]byte(`[{"title":"NFP","country":"USD","date":"2026-12-04T08:30:00-05:00","impact":"High","forecast":"1","previous":"2"}]`))
	if err != nil || len(w) != 1 || w[0].I != 3 || w[0].T != 1796391000 {
		t.Fatal(err, w)
	}
}

// Щогодини питаємо знову, невдачу повторюємо не раніше ніж за 10 хвилин, відсутній наступний тиждень не помилка.
func TestNewsSchedule(t *testing.T) {
	hits := map[string]int{}
	down := true
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits[r.URL.Path]++
		if r.URL.Path == "/next" || down && r.URL.Path == "/week" {
			w.WriteHeader(404)
			return
		}
		if r.URL.Path == "/week" || r.URL.Path == "/recent" {
			_, _ = w.Write([]byte(`[{"title":"CPI","country":"USD","date":"2027-01-13T08:30:00-05:00","impact":"High"}]`))
			return
		}
		_, _ = w.Write([]byte("ID,Currency,Impact,title,timeofevent\n1,USD,3,Old,15/5/5 18:45\n"))
	}))
	defer srv.Close()
	t.Setenv("TT_NEWS", srv.URL)
	n := NewNews(t.TempDir())
	now := time.Date(2026, 12, 28, 10, 0, 0, 0, time.UTC)
	n.Update(now)
	if n.err == "" {
		t.Fatal("помилку тижневого файлу приховано")
	}
	n.Update(now.Add(5 * time.Minute))
	if hits["/week"] != 1 {
		t.Fatal("зачаста повторна спроба", hits)
	}
	down = false
	n.Update(now.Add(11 * time.Minute))
	n.Update(now.Add(30 * time.Minute))
	if hits["/week"] != 2 || hits["/next"] != 1 || n.err != "" {
		t.Fatal(hits, n.err)
	}
	n.Update(now.Add(75 * time.Minute))
	if hits["/week"] != 3 || hits["/next"] != 2 || hits["/all"] != 1 {
		t.Fatal(hits)
	}
}
