// Training Trade: локальна програма. Віддає застосунок на 127.0.0.1, качає історію, відкриває вікно Chrome.
package main

import (
	"embed"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

//go:embed web/*.html web/*.js web/*.css web/*.json web/icon.*
var webFS embed.FS

const appID = "training-trade"

var version = "dev"

func dataDir() string {
	if d := os.Getenv("TT_DATA"); d != "" {
		return d
	}
	d, err := os.UserConfigDir()
	if err != nil {
		d = "."
	}
	return filepath.Join(d, "TrainingTrade")
}

func openWindow(url string) {
	if os.Getenv("TT_NOOPEN") != "" || os.Getenv("TT_QUIET") != "" {
		return
	}
	switch runtime.GOOS {
	case "darwin":
		if exec.Command("open", "-na", "Google Chrome", "--args", "--app="+url).Run() != nil {
			_ = exec.Command("open", url).Run()
		}
	case "windows":
		for _, app := range []string{`Google\Chrome\Application\chrome.exe`, `Microsoft\Edge\Application\msedge.exe`} {
			for _, env := range []string{"ProgramFiles", "ProgramFiles(x86)", "LocalAppData"} {
				p := filepath.Join(os.Getenv(env), app)
				if _, err := os.Stat(p); err == nil && exec.Command(p, "--app="+url).Start() == nil {
					return
				}
			}
		}
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	default:
		_ = exec.Command("xdg-open", url).Start()
	}
}

func replaceOld(url string) bool {
	if v := running(url); v == "" || v == version {
		return false
	}
	me := strconv.Itoa(os.Getpid())
	if runtime.GOOS == "windows" {
		return exec.Command("taskkill", "/F", "/IM", "Training Trade.exe", "/FI", "PID ne "+me).Run() == nil
	}
	out, _ := exec.Command("pgrep", "-x", "training-trade").Output()
	n := 0
	for _, p := range strings.Fields(string(out)) {
		if p != me && exec.Command("kill", p).Run() == nil {
			n++
		}
	}
	return n > 0
}

func alive(url string) bool { return running(url) != "" }

// running: версія програми, що вже слухає порт, або порожньо.
func running(url string) string {
	c := http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	r, err := c.Get(url + "/api/ping")
	if err != nil {
		return ""
	}
	defer r.Body.Close()
	var v struct{ App, Version string }
	if json.NewDecoder(r.Body).Decode(&v) != nil || v.App != appID {
		return ""
	}
	return v.Version
}

var calls atomic.Int64

var localHost = regexp.MustCompile(`^(localhost|127\.0\.0\.1)(:\d+)?$`)

func handler(q *Queue, seen *atomic.Int64, up *Updater, acc *Accounts, news *News) http.Handler {
	mux := http.NewServeMux()
	reply := func(w http.ResponseWriter, v any) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(v)
	}
	post := func(f http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			// власний заголовок не дає стороннім сайтам керувати програмою
			if r.Method != "POST" || r.Header.Get("X-Training-Trade") != "1" {
				http.Error(w, "forbidden", 403)
				return
			}
			f(w, r)
		}
	}
	// open: лише для того, хто увійшов
	open := func(f http.HandlerFunc) http.HandlerFunc {
		return acc.need(func(w http.ResponseWriter, r *http.Request, _ *session) { f(w, r) })
	}
	state := func() any {
		b, _ := json.Marshal(q.State())
		m := map[string]any{}
		_ = json.Unmarshal(b, &m)
		m["update"] = up.State()
		return m
	}
	mux.HandleFunc("/api/update", post(open(func(w http.ResponseWriter, r *http.Request) { up.Check(); reply(w, up.State()) })))
	mux.HandleFunc("/api/show", post(func(w http.ResponseWriter, r *http.Request) {
		if !windowed.Load() {
			http.Error(w, "немає вікна", 404)
			return
		}
		showWindow()
		reply(w, true)
	}))
	mux.HandleFunc("/api/restart", post(func(w http.ResponseWriter, r *http.Request) {
		reply(w, true)
		time.AfterFunc(300*time.Millisecond, relaunch)
	}))
	// вкладку браузера закрито: якщо інших немає, програма завершується
	mux.HandleFunc("/api/bye", post(func(w http.ResponseWriter, r *http.Request) {
		if windowed.Load() || os.Getenv("TT_NOOPEN") != "" {
			return
		}
		n := calls.Load()
		time.AfterFunc(4*time.Second, func() {
			if calls.Load() == n {
				os.Exit(0)
			}
		})
	}))
	mux.HandleFunc("/api/healthy", post(func(w http.ResponseWriter, r *http.Request) { up.Healthy(); reply(w, true) }))
	acc.routes(mux, post)
	NewChat(acc).routes(mux, post)
	mux.HandleFunc("/api/news", open(func(w http.ResponseWriter, r *http.Request) {
		a, e1 := strconv.ParseInt(r.FormValue("from"), 10, 64)
		b, e2 := strconv.ParseInt(r.FormValue("to"), 10, 64)
		if e1 != nil || e2 != nil {
			http.Error(w, "bad request", 400)
			return
		}
		m, _ := strconv.Atoi(r.FormValue("min"))
		reply(w, news.Between(a, b, m))
	}))
	mux.HandleFunc("/api/ping", func(w http.ResponseWriter, r *http.Request) {
		reply(w, map[string]any{"app": appID, "version": version, "build": up.now().Build})
	})
	mux.HandleFunc("/api/state", open(func(w http.ResponseWriter, r *http.Request) { reply(w, state()) }))
	mux.HandleFunc("/api/bars", open(func(w http.ResponseWriter, r *http.Request) {
		s, ok := symbols[r.FormValue("sym")]
		years, err := strconv.Atoi(r.FormValue("years"))
		if !ok || err != nil || years < 1 || years > 20 {
			http.Error(w, "bad request", 400)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("X-Div", strconv.Itoa(s.Div))
		if after, err := strconv.ParseInt(r.FormValue("after"), 10, 64); err == nil {
			q.store.WriteTail(w, s.Name, after)
			return
		}
		q.store.WriteBars(w, s.Name, years)
	}))
	mux.HandleFunc("/api/fx", open(func(w http.ResponseWriter, r *http.Request) {
		s, ok := symbols[r.FormValue("sym")]
		if !ok {
			http.Error(w, "bad request", 400)
			return
		}
		reply(w, q.store.ReadFX(s))
	}))
	mux.HandleFunc("/api/load", post(open(func(w http.ResponseWriter, r *http.Request) {
		var b struct {
			Syms  []string
			Years int
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&b) != nil || b.Years < 1 || b.Years > 15 || len(b.Syms) == 0 {
			http.Error(w, "bad request", 400)
			return
		}
		for _, s := range b.Syms {
			if _, ok := symbols[s]; !ok {
				http.Error(w, "unknown symbol", 400)
				return
			}
		}
		q.Add(b.Syms, b.Years)
		reply(w, state())
	})))
	mux.HandleFunc("/api/stop", post(open(func(w http.ResponseWriter, r *http.Request) { q.Stop(); reply(w, state()) })))
	mux.Handle("/data/", http.FileServer(http.FS(packs())))
	mux.Handle("/", up)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !localHost.MatchString(r.Host) {
			http.Error(w, "forbidden", 403)
			return
		}
		seen.Store(time.Now().Unix())
		calls.Add(1)
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		w.Header().Set("Referrer-Policy", "no-referrer")
		mux.ServeHTTP(w, r)
	})
}

func main() {
	if os.Getenv("TT_WAIT") != "" {
		time.Sleep(1500 * time.Millisecond)
		_ = os.Unsetenv("TT_WAIT")
	}
	dir := dataDir()
	runNewest(dir)
	port := os.Getenv("TT_PORT")
	if port == "" {
		port = "8765"
	}
	url := "http://localhost:" + port
	if err := os.MkdirAll(dir, 0o755); err != nil {
		log.Fatal(err)
	}
	if f, err := os.OpenFile(filepath.Join(dir, "log.txt"), os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o644); err == nil && os.Getenv("TT_NOOPEN") == "" && !alive(url) {
		log.SetOutput(f)
	}
	ln, err := net.Listen("tcp", "127.0.0.1:"+port)
	if err != nil && replaceOld(url) { // стара версія ще працює — поступається новій
		for i := 0; i < 20 && err != nil; i++ {
			time.Sleep(200 * time.Millisecond)
			ln, err = net.Listen("tcp", "127.0.0.1:"+port)
		}
	}
	icon, _ := webFS.ReadFile("web/icon.png")
	if err != nil {
		if alive(url) { // уже запущено: показуємо те вікно, що є, або відкриваємо нове
			if !askShow(url) && os.Getenv("TT_NOOPEN") == "" && !runWindow(url, dir, icon) {
				openWindow(url)
			}
			return
		}
		log.Fatal("порт зайнятий іншою програмою: ", err)
	}
	var seen atomic.Int64
	seen.Store(time.Now().Unix())
	q := NewQueue(NewStore(filepath.Join(dir, "history")))
	q.mu.Lock()
	q.Auto = os.Getenv("TT_AUTO") != "0"
	q.mu.Unlock()
	go func() { // вікно закрите й нічого не качається — програма завершується сама
		for range time.Tick(time.Minute) {
			if q.Busy() {
				seen.Store(time.Now().Unix())
			} else if !windowed.Load() && time.Now().Unix()-seen.Load() > 180 {
				os.Exit(0)
			}
		}
	}()
	fmt.Println("Training Trade:", url)
	up := NewUpdater(dir, ln)
	go up.Loop()
	acc, news := NewAccounts(dir), NewNews(dir)
	go news.Loop()
	windowed.Store(os.Getenv("TT_NOOPEN") == "" && os.Getenv("TT_QUIET") == "")
	served := make(chan error, 1)
	go func() { served <- http.Serve(ln, handler(q, &seen, up, acc, news)) }()
	if windowed.Load() {
		if runWindow(url, dir, icon) { // вікно закрито — програма завершується
			os.Exit(0)
		}
		windowed.Store(false)
		openWindow(url)
	}
	err = <-served
	if up.restarting.Load() {
		up.restart()
	}
	log.Fatal(err)
}

// windowed: програма показує власне вікно, а не сторінку в браузері.
var windowed atomic.Bool

// askShow просить уже запущену програму вивести своє вікно наперед.
func askShow(url string) bool {
	r, err := http.NewRequest("POST", url+"/api/show", nil)
	if err != nil {
		return false
	}
	r.Header.Set("X-Training-Trade", "1")
	c := http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	a, err := c.Do(r)
	if err != nil {
		return false
	}
	a.Body.Close()
	return a.StatusCode == 200
}

// relaunch запускає програму наново після виходу цієї; далі вона сама обере найновішу версію.
func relaunch() {
	if d := resources(); runtime.GOOS == "darwin" && strings.HasSuffix(filepath.Dir(filepath.Dir(d)), ".app") {
		_ = exec.Command("/bin/sh", "-c", `sleep 1; exec /usr/bin/open "$0"`, filepath.Dir(filepath.Dir(d))).Start()
	} else if p, err := os.Executable(); err == nil {
		c := exec.Command(p)
		c.Env = append(os.Environ(), "TT_WAIT=1")
		_ = c.Start()
	}
	os.Exit(0)
}
