package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Оновлення з GitHub.
// Інтерфейс (web/) програма бере з гілки main і підміняє на ходу; двигун (сам файл програми) — з останнього релізу.
// Обидва лежать у теці даних, тож файл у «Програмах» не змінюється і дозвіл macOS удруге не потрібен.

const repo = "vityasharnenkov-dev/trading_trade"

// Manifest — web/version.json: створює tools/stamp.py перед кожним випуском.
type Manifest struct {
	Build int64             `json:"build"` // зростає з кожною зміною інтерфейсу
	App   string            `json:"app"`   // остання версія двигуна
	Needs string            `json:"needs"` // найстаріший двигун, з яким працює цей інтерфейс
	Files map[string]string `json:"files"` // ім'я → sha256
}

type Bundle struct {
	Manifest
	data map[string][]byte
}

var fileName = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]*\.(html|js|css|svg|png|json)$`)

// newer: чи версія a новіша за b («2.10» > «2.9»).
func newer(a, b string) bool {
	x, y := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < max(len(x), len(y)); i++ {
		var p, q int
		if i < len(x) {
			p, _ = strconv.Atoi(x[i])
		}
		if i < len(y) {
			q, _ = strconv.Atoi(y[i])
		}
		if p != q {
			return p > q
		}
	}
	return false
}

func (m Manifest) valid() bool {
	if m.Build <= 0 || m.Files["index.html"] == "" || len(m.Files) > 60 {
		return false
	}
	for n := range m.Files {
		if !fileName.MatchString(n) {
			return false
		}
	}
	return true
}

func loadBundle(read func(string) ([]byte, error)) (*Bundle, error) {
	b := &Bundle{data: map[string][]byte{}}
	j, err := read("version.json")
	if err != nil {
		return nil, err
	}
	if json.Unmarshal(j, &b.Manifest) != nil || !b.valid() {
		return nil, errors.New("пошкоджений опис версії")
	}
	b.data["version.json"] = j
	for n, sum := range b.Files {
		d, err := read(n)
		if err != nil {
			return nil, err
		}
		if h := sha256.Sum256(d); hex.EncodeToString(h[:]) != sum {
			return nil, fmt.Errorf("файл %s не збігається з описом версії", n)
		}
		b.data[n] = d
	}
	return b, nil
}

type Updater struct {
	mu         sync.Mutex
	check      sync.Mutex
	dir        string
	ln         net.Listener
	cur, base  *Bundle
	note       string
	last       string // коміт, який уже опрацьовано
	api, raw   string
	dl         string
	restarting atomic.Bool
	ready      string // завантажено й чекає перезапуску програми
}

func NewUpdater(dir string, ln net.Listener) *Updater {
	u := &Updater{dir: dir, ln: ln, api: "https://api.github.com/repos/" + repo, raw: "https://raw.githubusercontent.com/" + repo, dl: "https://github.com/" + repo + "/releases/download"}
	if t := os.Getenv("TT_GITHUB"); t != "" { // для тестів
		u.api, u.raw, u.dl = t+"/api", t+"/raw", t+"/dl"
	}
	b, err := loadBundle(func(n string) ([]byte, error) { return fs.ReadFile(webFS, "web/"+n) })
	if err != nil {
		log.Fatal("вбудований інтерфейс: ", err)
	}
	u.base, u.cur = b, b
	if l, err := loadBundle(func(n string) ([]byte, error) { return os.ReadFile(filepath.Join(u.live(), n)) }); err == nil && l.Build > b.Build && !newer(l.Needs, version) && l.Build != u.bad() {
		u.cur = l
	}
	return u
}

func (u *Updater) live() string { return filepath.Join(u.dir, "live") }

// bad: збірка, яка не змогла відкритись; tries.txt = «збірка спроби».
func (u *Updater) tries() (b int64, n int) {
	d, _ := os.ReadFile(filepath.Join(u.dir, "tries.txt"))
	_, _ = fmt.Sscan(string(d), &b, &n)
	return
}
func (u *Updater) bad() int64 {
	if b, n := u.tries(); n >= 3 {
		return b
	}
	return 0
}

func (u *Updater) Healthy() {
	if b, n := u.tries(); n > 0 && n < 3 && b == u.now().Build {
		_ = os.Remove(filepath.Join(u.dir, "tries.txt"))
	}
}

func (u *Updater) now() *Bundle { u.mu.Lock(); defer u.mu.Unlock(); return u.cur }

func (u *Updater) State() map[string]any {
	u.mu.Lock()
	defer u.mu.Unlock()
	return map[string]any{"build": u.cur.Build, "app": version, "note": u.note, "restart": u.ready, "own": windowed.Load(), "later": os.Getenv("TT_QUIET") != ""}
}
func (u *Updater) say(s string) { u.mu.Lock(); u.note = s; u.mu.Unlock() }

// ServeHTTP віддає інтерфейс. Якщо завантажена збірка тричі не відкрилась, повертаємось до вбудованої.
func (u *Updater) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	n := strings.TrimPrefix(r.URL.Path, "/")
	if n == "" {
		n = "index.html"
	}
	b := u.now()
	if n == "index.html" && b != u.base {
		t, c := u.tries()
		if t != b.Build {
			c = 0
		}
		if c++; c > 3 {
			u.mu.Lock()
			u.cur, u.note = u.base, "Нова версія не відкрилась, повернуто попередню."
			b = u.cur
			u.mu.Unlock()
		} else {
			_ = writeFile(filepath.Join(u.dir, "tries.txt"), []byte(fmt.Sprint(b.Build, " ", c)))
		}
	}
	d, ok := b.data[n]
	if !ok {
		http.NotFound(w, r)
		return
	}
	http.ServeContent(w, r, n, time.Time{}, bytes.NewReader(d))
}

var errMissing = errors.New("ще немає")

func (u *Updater) get(ctx context.Context, url, accept string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "TrainingTrade")
	if accept != "" {
		req.Header.Set("Accept", accept)
	}
	r, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, errors.New("немає зв’язку з GitHub")
	}
	defer r.Body.Close()
	if r.StatusCode == 404 {
		return nil, errMissing
	}
	if r.StatusCode != 200 {
		return nil, fmt.Errorf("GitHub відповів %d", r.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, limit+1))
	if err == nil && int64(len(b)) > limit {
		err = errors.New("файл завеликий")
	}
	return b, err
}

func (u *Updater) Loop() {
	time.AfterFunc(10*time.Second, func() { // двигун запустився — він справний
		_ = os.Remove(filepath.Join(u.dir, "bin", "tries.txt"))
	})
	for {
		wait := 2 * time.Minute // 30 запитів на годину; GitHub без входу дозволяє 60
		if err := u.Check(); err != nil {
			wait = 10 * time.Minute
		}
		time.Sleep(wait)
	}
}

func (u *Updater) Check() error {
	u.check.Lock()
	defer u.check.Unlock()
	ctx, c := context.WithTimeout(context.Background(), 5*time.Minute)
	defer c()
	done, err := u.run(ctx)
	switch {
	case errors.Is(err, errMissing):
		u.say("Нова версія ще збирається на GitHub.")
		return nil
	case err != nil:
		log.Print("оновлення: ", err)
		u.say("Не вдалося перевірити: " + err.Error() + ".")
	case u.waiting():
		u.say("Нова версія готова. Перезапустіть програму, щоб її ввімкнути.")
	case done:
		u.say("Встановлено нову версію.")
	default:
		u.say("Перевірено о " + time.Now().Format("15:04") + ", це остання версія.")
	}
	return err
}

func (u *Updater) waiting() bool { u.mu.Lock(); defer u.mu.Unlock(); return u.ready != "" }

func (u *Updater) run(ctx context.Context) (bool, error) {
	b, err := u.get(ctx, u.api+"/commits/main", "application/vnd.github.sha", 100)
	if err != nil {
		return false, err
	}
	sha := strings.TrimSpace(string(b))
	if !regexp.MustCompile(`^[0-9a-f]{40}$`).MatchString(sha) {
		return false, errors.New("неочікувана відповідь GitHub")
	}
	if sha == u.last {
		return false, nil
	}
	read := func(n string) ([]byte, error) { return u.get(ctx, u.raw+"/"+sha+"/web/"+n, "", 8<<20) }
	j, err := read("version.json")
	if err != nil {
		return false, err
	}
	var m Manifest
	if json.Unmarshal(j, &m) != nil || !m.valid() {
		return false, errors.New("пошкоджений опис версії")
	}
	did := false
	if m.Build > u.now().Build && m.Build != u.bad() && !newer(m.Needs, version) {
		n, err := loadBundle(read)
		if err != nil {
			return false, err
		}
		if err := u.store(n); err != nil {
			return false, err
		}
		u.mu.Lock()
		u.cur = n
		u.mu.Unlock()
		did = true
	}
	if newer(m.App, version) && version != "dev" {
		if err := u.engine(ctx, m.App); err != nil {
			return did, err
		}
		return true, nil
	}
	u.last = sha
	return did, nil
}

func (u *Updater) store(b *Bundle) error {
	tmp := u.live() + ".tmp"
	_ = os.RemoveAll(tmp)
	if err := os.MkdirAll(tmp, 0o755); err != nil {
		return err
	}
	for n, d := range b.data {
		if err := os.WriteFile(filepath.Join(tmp, n), d, 0o644); err != nil {
			return err
		}
	}
	_ = os.RemoveAll(u.live())
	return os.Rename(tmp, u.live())
}

// engine качає новий двигун, звіряє суму з SHA256SUMS релізу й перезапускає програму.
func (u *Updater) engine(ctx context.Context, v string) error {
	if !regexp.MustCompile(`^\d+(\.\d+){1,3}$`).MatchString(v) {
		return errors.New("неправильний номер версії")
	}
	u.mu.Lock()
	have := u.ready == v
	u.mu.Unlock()
	if have {
		return nil
	}
	if engineBad(u.dir) == v {
		return errors.New("версія " + v + " не запустилась на цьому комп’ютері")
	}
	sums, err := u.get(ctx, u.dl+"/v"+v+"/SHA256SUMS", "", 1<<16)
	if err != nil {
		return err
	}
	want := ""
	for _, l := range strings.Split(string(sums), "\n") {
		if f := strings.Fields(l); len(f) == 2 && strings.TrimPrefix(f[1], "*") == asset() {
			want = f[0]
		}
	}
	if want == "" {
		return errMissing
	}
	u.say("Завантажую версію " + v + "…")
	b, err := u.get(ctx, u.dl+"/v"+v+"/"+asset(), "", 200<<20)
	if err != nil {
		return err
	}
	if h := sha256.Sum256(b); hex.EncodeToString(h[:]) != want {
		return errors.New("файл програми пошкоджено під час завантаження")
	}
	d := filepath.Join(u.dir, "bin", v)
	if err := os.MkdirAll(d, 0o755); err != nil {
		return err
	}
	p := filepath.Join(d, exeName)
	if err := os.WriteFile(p+".part", b, 0o755); err != nil {
		return err
	}
	if err := os.Rename(p+".part", p); err != nil {
		return err
	}
	if windowed.Load() { // своє вікно не закриваємо без дозволу: нова версія запуститься наступного разу
		u.mu.Lock()
		u.ready = v
		u.mu.Unlock()
		return nil
	}
	u.restarting.Store(true)
	return u.ln.Close() // http.Serve завершиться, main викличе restart
}

func (u *Updater) restart() {
	time.Sleep(300 * time.Millisecond)
	_ = os.Setenv("TT_QUIET", "1") // вікно вже відкрите, воно перезавантажиться саме
	runNewest(u.dir)
	// новий двигун не запустився — повертаємось цією ж версією
	if p, err := os.Executable(); err == nil {
		_ = become(p, append(os.Environ(), "TT_OLD=1"))
	}
}

func engineBad(dir string) string {
	var v string
	var n int
	d, _ := os.ReadFile(filepath.Join(dir, "bin", "tries.txt"))
	_, _ = fmt.Sscan(string(d), &v, &n)
	if n >= 3 {
		return v
	}
	return ""
}

// runNewest: якщо в теці даних є новіший двигун, далі працює він.
func runNewest(dir string) {
	if version == "dev" || os.Getenv("TT_OLD") != "" {
		return
	}
	best := version
	L, _ := os.ReadDir(filepath.Join(dir, "bin"))
	for _, e := range L {
		if e.IsDir() && newer(e.Name(), best) {
			if _, err := os.Stat(filepath.Join(dir, "bin", e.Name(), exeName)); err == nil {
				best = e.Name()
			}
		}
	}
	for _, e := range L { // прибираємо старі
		if e.IsDir() && e.Name() != best && e.Name() != version {
			_ = os.RemoveAll(filepath.Join(dir, "bin", e.Name()))
		}
	}
	if best == version || engineBad(dir) == best {
		return
	}
	var v string
	var n int
	t := filepath.Join(dir, "bin", "tries.txt")
	d, _ := os.ReadFile(t)
	if _, _ = fmt.Sscan(string(d), &v, &n); v != best {
		n = 0
	}
	_ = os.WriteFile(t, []byte(fmt.Sprint(best, " ", n+1)), 0o644)
	env := os.Environ()
	if runtime.GOOS == "darwin" {
		env = append(env, "TT_RES="+resources())
	}
	if err := become(filepath.Join(dir, "bin", best, exeName), env); err != nil {
		log.Print("новий двигун: ", err)
	}
}
