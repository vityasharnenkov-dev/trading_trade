package main

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func say(string) {}

// Справжній файл EURUSD за 08.01.2024; сервер спершу відмовляє, як це робить архів під навантаженням.
func TestDukascopyMonth(t *testing.T) {
	day, err := os.ReadFile("testdata/private/eurusd-2024-01-08.lzma")
	if err != nil {
		t.Skip("файл Dukascopy не лежить у репозиторії")
	}
	hits := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		switch {
		case hits == 1:
			w.WriteHeader(429)
		case hits == 2:
			w.WriteHeader(503)
		case r.URL.Path == "/EURUSD/2024/00/08/BID_candles_min_1.bi5":
			_, _ = w.Write(day)
		case strings.Contains(r.URL.Path, "/2024/00/"):
		default:
			w.WriteHeader(404)
		}
	}))
	defer srv.Close()
	f := &Feed{client: srv.Client(), duka: srv.URL + "/", firstWait: time.Millisecond}
	b, err := f.month(context.Background(), symbols["EURUSD"], month{2024, 1}, time.Now(), nil, say)
	if err != nil || len(b) < 1400 || hits != 2+27 { // 31 день без 4 субот
		t.Fatal(err, len(b), hits)
	}
	for i, x := range b {
		p := float64(x.C) / 100000
		if x.H < max(x.O, x.C) || x.L > min(x.O, x.C) || p < 1.08 || p > 1.11 || i > 0 && x.T <= b[i-1].T {
			t.Fatal(i, x)
		}
	}
	if b[0].T != 1704672000 {
		t.Fatal(b[0].T)
	}
	st := NewStore(t.TempDir())
	now := time.Now().UTC()
	m := month{now.Year(), int(now.Month())}
	if err := st.save("EURUSD", m, b); err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	st.WriteBars(&out, "EURUSD", 1)
	if out.Len() != len(b)*recSize || int32(binary.LittleEndian.Uint32(out.Bytes()[16:])) != b[0].C {
		t.Fatal(out.Len())
	}
	if st.ready("EURUSD", m) {
		t.Fatal("поточний місяць не може бути готовим")
	}
}

// Лондонський годинник −5 год: звірено з Dukascopy (січень) і відкриттям тижня за Нью-Йорком.
func TestHistClock(t *testing.T) {
	for in, want := range map[string]string{"20240108 000000": "2024-01-08 05:00", "20240310 160000": "2024-03-10 21:00", "20240707 170000": "2024-07-07 21:00", "20241101 073000": "2024-11-01 12:30", "20240331 170000": "2024-03-31 21:00", "20180311 170000": "2018-03-11 21:00", "20180304 170000": "2018-03-04 22:00", "20181028 170000": "2018-10-28 21:00", "20181104 170000": "2018-11-04 22:00"} {
		x, _ := time.Parse("20060102 150405", in)
		if g := histUTC(x).Format("2006-01-02 15:04"); g != want {
			t.Errorf("%s: %s замість %s", in, g, want)
		}
	}
}

func TestHistRejectsWrongIndex(t *testing.T) {
	s := symbols["GER40"]
	if sane(s, []bar{{O: 1, H: 1, L: 1, C: 4300 * 1000}}) || !sane(s, []bar{{O: 1, H: 1, L: 1, C: 13900 * 1000}}) {
		t.Fatal("GER40 має відкидати Euro Stoxx 50")
	}
}

func TestBinance(t *testing.T) {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	w, _ := z.Create("x.csv")
	_, _ = w.Write([]byte("open_time,open,high,low,close,volume\n1704067200000,42283.58,42298.62,42261.02,42298.61,35.9\n1735689600000000,93576,93610.93,93537.5,93610.93,8.2\n"))
	z.Close()
	r, err := binanceBars(b.Bytes(), 100)
	if err != nil || len(r) != 2 || r[0].T != 1704067200 || r[1].T != 1735689600 || r[0].C != 4229861 {
		t.Fatal(r, err)
	}
}

func csvZip(t *testing.T, from time.Time, n int) []byte {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	w, err := z.Create("x.csv")
	if err != nil {
		t.Fatal(err)
	}
	for i := range n {
		fmt.Fprintf(w, "%d,10,12,9,11,5\n", from.Add(time.Duration(i)*time.Minute).UnixMilli())
	}
	_ = z.Close()
	return b.Bytes()
}

var btc = Symbol{Name: "BTCUSDT", Code: "BTCUSDT", Div: 100, Crypto: true}

// Повторне докачування місяця бере лише нові дні, а обрив не губить уже завантажене.
func TestIncrementalMonth(t *testing.T) {
	now := time.Date(2025, 5, 12, 6, 0, 0, 0, time.UTC)
	var hits []string
	broken := "2025-05-08"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		d := r.URL.Path[len(r.URL.Path)-14 : len(r.URL.Path)-4]
		hits = append(hits, d)
		if d == broken {
			w.WriteHeader(500)
			return
		}
		t0, err := time.Parse("2006-01-02", d)
		if err != nil {
			w.WriteHeader(404)
			return
		}
		_, _ = w.Write(csvZip(t, t0, 1440))
	}))
	defer srv.Close()
	f := &Feed{client: srv.Client(), binance: srv.URL + "/", firstWait: time.Microsecond}
	ctx, stop := context.WithTimeout(context.Background(), 1500*time.Millisecond)
	defer stop()
	part, err := f.month(ctx, btc, month{2025, 5}, now, nil, say)
	if err == nil || len(part) != 7*1440 {
		t.Fatal("обрив", err, len(part))
	}
	broken, hits = "", nil
	f.gap = 0
	b, err := f.month(context.Background(), btc, month{2025, 5}, now, part, say)
	if err != nil || len(b) != 11*1440 || len(hits) != 5 || hits[0] != "2025-05-07" {
		t.Fatal(err, len(b), hits)
	}
	for i := 1; i < len(b); i++ {
		if b[i].T != b[i-1].T+60 {
			t.Fatal("розрив або повтор на", i)
		}
	}
}

func TestTopUp(t *testing.T) {
	for _, k := range []string{"TT_DUKA", "TT_BINANCE", "TT_HIST"} {
		t.Setenv(k, "http://127.0.0.1:9/")
	}
	st := NewStore(t.TempDir())
	now := time.Now().UTC()
	put := func(s string, ago time.Duration) {
		x := now.Add(-ago)
		if err := st.save(s, month{x.Year(), int(x.Month())}, []bar{{T: uint32(x.Unix()), O: 1, H: 1, L: 1, C: 1}}); err != nil {
			t.Fatal(err)
		}
	}
	put("EURUSD", 6*24*time.Hour)
	put("GBPUSD", time.Minute)
	put("XAUUSD", 100*24*time.Hour)
	q := NewQueue(st)
	q.mu.Lock()
	q.Duka = true
	q.mu.Unlock()
	q.TopUp(now)
	q.TopUp(now)
	got := map[string]int{}
	for _, j := range q.State()["jobs"].([]Job) {
		got[j.Sym] = j.Phase + 1
	}
	if len(got) != 2 || got["EURUSD"] != 2 || got["XAUUSD"] != 1 {
		t.Fatal(got)
	}
	settle(q)
}

func TestAutoFill(t *testing.T) {
	for _, k := range []string{"TT_DUKA", "TT_HIST"} {
		t.Setenv(k, "http://127.0.0.1:9/")
	}
	q := NewQueue(NewStore(t.TempDir()))
	q.mu.Lock()
	q.Auto = true
	q.mu.Unlock()
	q.TopUp(time.Now().UTC())
	if n := len(q.State()["jobs"].([]Job)); n != len(symbols) {
		t.Fatal("перший запуск має сам поставити все в чергу", n)
	}
	settle(q)
	before := len(q.State()["jobs"].([]Job))
	q.TopUp(time.Now().UTC().Add(5 * time.Minute))
	if n := len(q.State()["jobs"].([]Job)); n != before {
		t.Fatal("зупинене користувачем запущено знову", before, n)
	}
}

// Інструмент, у якого лише 5 років, один раз за запуск добирає решту.
func TestDeepen(t *testing.T) {
	t.Setenv("TT_DUKA", "http://127.0.0.1:9/")
	t.Setenv("TT_HIST", "http://127.0.0.1:9/")
	st := NewStore(t.TempDir())
	now := time.Now().UTC()
	for _, back := range []int{5, 0} {
		x := now.AddDate(-back, 0, 0).Add(-time.Minute)
		if err := st.save("EURUSD", month{x.Year(), int(x.Month())}, []bar{{T: uint32(x.Unix()), O: 1, H: 1, L: 1, C: 1}}); err != nil {
			t.Fatal(err)
		}
	}
	q := NewQueue(st)
	q.mu.Lock()
	q.Auto = true
	q.mu.Unlock()
	q.TopUp(now)
	for _, j := range q.State()["jobs"].([]Job) {
		if j.Sym == "EURUSD" && (j.Years != 10 || j.Phase != 0 || j.Live) {
			t.Fatal(j)
		}
	}
	settle(q)
}

func TestBehind(t *testing.T) {
	p := func(s string) time.Time { x, _ := time.Parse("2006-01-02 15:04", s); return x }
	for _, c := range []struct {
		last, now string
		want      bool
	}{
		{"2026-12-24 14:59", "2026-12-24 15:40", false}, {"2026-12-24 14:59", "2026-12-24 16:03", false}, {"2026-12-24 14:59", "2026-12-24 16:06", true},
		{"2026-12-18 21:59", "2026-12-20 20:00", false}, {"2026-12-18 21:59", "2026-12-20 23:10", true}, {"2026-12-18 12:00", "2026-12-19 12:00", true},
	} {
		if behind(p(c.last), p(c.now)) != c.want {
			t.Error(c)
		}
	}
}

// Сьогоднішній день складається з годинних тиків і доповнюється лише новими годинами.
func TestTodayFromTicks(t *testing.T) {
	raw := func(p ...uint32) []byte {
		var b []byte
		for i, x := range p {
			b = binary.BigEndian.AppendUint32(b, uint32(i)*20000)
			b = binary.BigEndian.AppendUint32(b, x+5)
			b = binary.BigEndian.AppendUint32(b, x)
			b = append(b, 0, 0, 0, 0, 0x3f, 0x80, 0, 0) // обсяг bid = 1
		}
		return b
	}
	h := time.Date(2026, 12, 23, 10, 0, 0, 0, time.UTC)
	b := tickBars(raw(100, 90, 110, 105), h)
	if len(b) != 2 || b[0] != (bar{uint32(h.Unix()), 100, 110, 90, 110, 3}) || b[1] != (bar{uint32(h.Unix()) + 60, 105, 105, 105, 105, 1}) {
		t.Fatal(b)
	}
	var hits []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits = append(hits, r.URL.Path)
		w.WriteHeader(404)
	}))
	defer srv.Close()
	f := &Feed{client: srv.Client(), duka: srv.URL + "/", firstWait: time.Millisecond}
	x, err := f.month(context.Background(), symbols["EURUSD"], month{2026, 12}, h.Add(5*time.Hour+20*time.Minute), func() []bar {
		o := []bar{{T: uint32(time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC).Unix())}}
		return append(o, b...)
	}(), say)
	if err != nil || len(x) != 3 || len(hits) != 4 || !strings.HasSuffix(hits[0], "/2026/11/23/11h_ticks.bi5") {
		t.Fatal(err, len(x), hits)
	}
}

// settle зупиняє чергу й чекає, поки робітники допишуть файли.
func settle(q *Queue) {
	q.Stop()
	for range 200 {
		q.mu.Lock()
		n := len(q.cancel)
		q.mu.Unlock()
		if n == 0 {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// Без дозволу до Dukascopy не йде жоден запит: ні з нової черги, ні зі збереженої старою версією.
func TestDukascopyOff(t *testing.T) {
	var duka atomic.Int64
	d := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { duka.Add(1); w.WriteHeader(404) }))
	defer d.Close()
	h := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(404) }))
	defer h.Close()
	t.Setenv("TT_DUKA", d.URL+"/")
	t.Setenv("TT_HIST", h.URL+"/")
	st := NewStore(t.TempDir())
	now := time.Now().UTC()
	x := now.AddDate(0, 0, -9)
	if err := st.save("EURUSD", month{x.Year(), int(x.Month())}, []bar{{T: uint32(x.Unix()), O: 1, H: 1, L: 1, C: 1}}); err != nil {
		t.Fatal(err)
	}
	if err := writeFile(filepath.Join(st.dir, "queue.json"), []byte(`[{"sym":"GER40","years":10,"state":"run","total":121,"phase":1},{"sym":"XAUUSD","years":10,"state":"wait","total":121,"phase":1,"live":true}]`)); err != nil {
		t.Fatal(err)
	}
	q := NewQueue(st)
	q.TopUp(now)
	q.Add([]string{"GBPUSD"}, 1)
	for range 300 {
		if !q.Busy() {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if q.Busy() || duka.Load() != 0 {
		t.Fatal("запитів до Dukascopy:", duka.Load(), q.State()["jobs"])
	}
	settle(q)
}
