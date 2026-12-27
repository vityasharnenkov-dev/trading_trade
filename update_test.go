package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func sum(b []byte) string { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }

func TestVersions(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{{"2.1", "2.0", true}, {"2.10", "2.9", true}, {"2.0", "2.0", false}, {"2.0", "2.0.1", false}, {"3", "2.9", true}} {
		if newer(c.a, c.b) != c.want {
			t.Error(c)
		}
	}
}

// Вбудований опис версії має відповідати файлам: забутий tools/stamp.py ламає збірку, а не програму.
func TestStamped(t *testing.T) {
	b, err := loadBundle(func(n string) ([]byte, error) { return fs.ReadFile(webFS, "web/"+n) })
	if err != nil {
		t.Fatal(err)
	}
	L, _ := fs.ReadDir(webFS, "web")
	if len(L) != len(b.data) || !strings.Contains(string(b.data["index.html"]), fmt.Sprintf(`content="%d"`, b.Build)) {
		t.Fatal("запустіть tools/stamp.py")
	}
}

func TestWebUpdate(t *testing.T) {
	sha := strings.Repeat("a", 40)
	files := map[string][]byte{}
	publish := func(build int64, needs, page string, broken bool) {
		files["index.html"] = []byte(page)
		m := Manifest{Build: build, App: "1.0", Needs: needs, Files: map[string]string{"index.html": sum([]byte(page))}}
		if broken {
			m.Files["index.html"] = sum([]byte("x"))
		}
		files["version.json"], _ = json.Marshal(m)
	}
	gh := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/commits/main" {
			fmt.Fprint(w, sha)
			return
		}
		n := r.URL.Path[strings.LastIndex(r.URL.Path, "/")+1:]
		if d, ok := files[n]; ok && strings.HasPrefix(r.URL.Path, "/raw/"+sha) {
			_, _ = w.Write(d)
			return
		}
		http.NotFound(w, r)
	}))
	defer gh.Close()
	t.Setenv("TT_GITHUB", gh.URL)
	dir := t.TempDir()
	u := NewUpdater(dir, nil)
	base := u.now().Build
	page := func(u *Updater) string {
		r := httptest.NewRecorder()
		u.ServeHTTP(r, httptest.NewRequest("GET", "/", nil))
		b, _ := io.ReadAll(r.Body)
		return string(b)
	}
	step := func(c rune) { sha = strings.Repeat(string(c), 40) }

	publish(base+1, "0", "new", true) // сума не збігається
	if u.Check() == nil || u.now().Build != base {
		t.Fatal("пошкоджене оновлення прийнято")
	}
	step('b')
	publish(base+1, "9.9", "future", false) // потрібен новіший двигун; dev < 9.9
	if u.Check(); u.now().Build != base {
		t.Fatal("несумісний інтерфейс прийнято")
	}
	step('c')
	publish(base+2, "0", "good", false)
	if err := u.Check(); err != nil || page(u) != "good" {
		t.Fatal("оновлення не встановлено", err)
	}
	u.Healthy()
	if u = NewUpdater(dir, nil); page(u) != "good" { // пережило перезапуск
		t.Fatal("оновлення не збереглось")
	}
	u.Healthy()
	step('d')
	publish(base+3, "0", "hangs", false)
	_ = u.Check()
	for i := 0; i < 3; i++ {
		if page(u) != "hangs" {
			t.Fatal("зарано повернулись")
		}
	}
	if p := page(u); !strings.Contains(p, "Training Trade") {
		t.Fatal("не повернулись до вбудованої версії")
	}
	u.last = ""
	if _ = u.Check(); u.now().Build != base {
		t.Fatal("зламану збірку встановлено повторно")
	}
}
