package main

import (
	"archive/zip"
	"bytes"
	"compress/zlib"
	"context"
	"encoding/binary"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"sync"
	"time"
)

// Symbol: назва в застосунку, назва в архіві, ціле = ціна × Div, пара для переведення результату в долари.
type Symbol struct {
	Name, Code string
	Div        int
	FX         string
	FXInv      bool
	FXDiv      float64
	Crypto     bool    // свічки з Binance; зараз таких інструментів у списку немає
	Hist       string  // назва в HistData
	Min        float64 // нижча ціна означає, що у файлі інший інструмент
}

var symbols = map[string]Symbol{}
var order []string // у такій черзі й качаємо

func init() {
	for _, s := range []Symbol{
		{Name: "EURUSD", Code: "EURUSD", Div: 100000}, {Name: "GBPUSD", Code: "GBPUSD", Div: 100000}, {Name: "AUDUSD", Code: "AUDUSD", Div: 100000}, {Name: "NZDUSD", Code: "NZDUSD", Div: 100000},
		{Name: "USDCHF", Code: "USDCHF", Div: 100000, FX: "USDCHF", FXInv: true, FXDiv: 100000},
		{Name: "XAUUSD", Code: "XAUUSD", Div: 1000}, {Name: "XAGUSD", Code: "XAGUSD", Div: 1000},
		{Name: "GER40", Code: "DEUIDXEUR", Div: 1000, FX: "EURUSD", FXDiv: 100000, Hist: "GRXEUR", Min: 7000}, {Name: "JP225", Code: "JPNIDXJPY", Div: 1000, FX: "USDJPY", FXInv: true, FXDiv: 1000, Hist: "JPXJPY"},
		{Name: "ES", Code: "USA500IDXUSD", Div: 1000, Hist: "SPXUSD"}, {Name: "NASDAQ", Code: "USATECHIDXUSD", Div: 1000, Hist: "NSXUSD"},
	} {
		if !s.Crypto && s.Hist == "" {
			s.Hist = s.Code
		}
		symbols[s.Name] = s
		order = append(order, s.Name)
	}
}

const recSize = 24 // uint32 час (с), int32 o h l c, float32 обсяг

type bar struct {
	T          uint32
	O, H, L, C int32
	V          float32
}

type month struct{ y, m int }

func (m month) start() time.Time { return time.Date(m.y, time.Month(m.m), 1, 0, 0, 0, 0, time.UTC) }
func (m month) end() time.Time   { return m.start().AddDate(0, 1, 0) }
func monthsBack(now time.Time, years int) []month { // від нових до старих
	t := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	r := make([]month, years*12+1)
	for i := range r {
		x := t.AddDate(0, -i, 0)
		r[i] = month{x.Year(), int(x.Month())}
	}
	return r
}

// ── сховище: по стисненому файлу на місяць
type Store struct {
	dir string
	mu  sync.Mutex
	n   map[string]int64
	old map[string]int64 // збереження місяців, старших за два останні
}

func NewStore(dir string) *Store {
	return &Store{dir: dir, n: map[string]int64{}, old: map[string]int64{}}
}
func (s *Store) path(sym string, m month) string {
	return filepath.Join(s.dir, sym, fmt.Sprintf("%d-%02d.z", m.y, m.m))
}
func (s *Store) ready(sym string, m month) bool { // місяць скачано після його завершення
	i, err := os.Stat(s.path(sym, m))
	return err == nil && i.ModTime().After(m.end().Add(24*time.Hour))
}
func writeFile(p string, b []byte) error {
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(p+".tmp", b, 0o644); err != nil {
		return err
	}
	return os.Rename(p+".tmp", p)
}
func (s *Store) save(sym string, m month, bars []bar) error {
	var b bytes.Buffer
	z := zlib.NewWriter(&b)
	if err := binary.Write(z, binary.LittleEndian, bars); err != nil {
		return err
	}
	if err := z.Close(); err != nil {
		return err
	}
	if err := writeFile(s.path(sym, m), b.Bytes()); err != nil {
		return err
	}
	s.mu.Lock()
	s.n[sym]++
	if time.Since(m.end()) > 40*24*time.Hour {
		s.old[sym]++
	}
	s.mu.Unlock()
	return nil
}
func (s *Store) read(p string) []bar {
	f, err := os.Open(p)
	if err != nil {
		return nil
	}
	defer f.Close()
	z, err := zlib.NewReader(f)
	if err != nil {
		return nil
	}
	b, err := io.ReadAll(z)
	if err != nil {
		return nil
	}
	r := make([]bar, len(b)/recSize)
	if binary.Read(bytes.NewReader(b), binary.LittleEndian, r) != nil {
		return nil
	}
	return r
}

// saves: лічильник збережень інструмента; за ним сторінка дізнається про нові свічки.
func (s *Store) saves(sym string) (all, old int64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.n[sym], s.old[sym]
}

func (s *Store) files(sym string) []string {
	f, _ := filepath.Glob(filepath.Join(s.dir, sym, "*.z"))
	sort.Strings(f)
	return f
}

// WriteTail: лише свічки, новіші за after (секунди), щоб відкритий графік не перечитував усе.
func (s *Store) WriteTail(w io.Writer, sym string, after int64) {
	from := time.Unix(after, 0).UTC().Format("2006-01")
	for _, p := range s.files(sym) {
		if filepath.Base(p) < from {
			continue
		}
		b := s.read(p)
		k := sort.Search(len(b), func(i int) bool { return int64(b[i].T) > after })
		_ = binary.Write(w, binary.LittleEndian, b[k:])
	}
}
func (s *Store) WriteBars(w io.Writer, sym string, years int) {
	from := time.Now().UTC().AddDate(-years, 0, 0).Format("2006-01")
	for _, p := range s.files(sym) {
		if filepath.Base(p) < from {
			continue
		}
		f, err := os.Open(p)
		if err != nil {
			continue
		}
		z, err := zlib.NewReader(f)
		if err == nil {
			_, err = io.Copy(w, z)
		}
		f.Close()
		if err != nil {
			log.Print(p, ": ", err)
		}
	}
}
func (s *Store) fxPath(pair string, y int) string {
	return filepath.Join(s.dir, "fx", pair, strconv.Itoa(y)+".json")
}

// ReadFX: [[час мс, доларів за одиницю валюти котирування], …]
func (s *Store) ReadFX(sym Symbol) [][2]float64 {
	out := [][2]float64{}
	if sym.FX == "" {
		return out
	}
	fs, _ := filepath.Glob(filepath.Join(s.dir, "fx", sym.FX, "*.json"))
	sort.Strings(fs)
	for _, p := range fs {
		var r [][2]float64
		b, err := os.ReadFile(p)
		if err != nil || json.Unmarshal(b, &r) != nil {
			continue
		}
		for _, x := range r {
			if sym.FXInv {
				x[1] = 1 / x[1]
			}
			out = append(out, x)
		}
	}
	return out
}

// ── джерела
type Feed struct {
	client        *http.Client
	gap           time.Duration
	duka, binance string
	hist          string
	firstWait     time.Duration
}

func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
func NewFeed() *Feed {
	return &Feed{client: &http.Client{Timeout: 90 * time.Second}, gap: 120 * time.Millisecond, firstWait: 4 * time.Second,
		duka: env("TT_DUKA", "https://datafeed.dukascopy.com/datafeed/"), binance: env("TT_BINANCE", "https://data.binance.vision/data/spot/"), hist: env("TT_HIST", "https://www.histdata.com/")}
}
func sleep(ctx context.Context, d time.Duration) error {
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-time.After(d):
		return nil
	}
}

// get: запити по одному, з паузами на вимогу сервера. Немає файлу — nil.
func (f *Feed) get(ctx context.Context, url string, say func(string)) ([]byte, error) {
	return f.fetch(ctx, func() (*http.Request, error) { return http.NewRequestWithContext(ctx, "GET", url, nil) }, say)
}
func (f *Feed) fetch(ctx context.Context, build func() (*http.Request, error), say func(string)) ([]byte, error) {
	wait := f.firstWait
	var last string
	for i := 0; i < 12; i++ {
		if err := sleep(ctx, f.gap); err != nil {
			return nil, err
		}
		req, err := build()
		if err != nil {
			return nil, err
		}
		req.Header.Set("User-Agent", "Mozilla/5.0")
		pause := wait
		r, err := f.client.Do(req)
		if err == nil {
			b, e := io.ReadAll(io.LimitReader(r.Body, 256<<20))
			r.Body.Close()
			switch {
			case r.StatusCode == 404:
				return nil, nil
			case r.StatusCode == 200 && e == nil:
				f.gap = max(120*time.Millisecond, f.gap*97/100)
				return b, nil
			}
			last = fmt.Sprintf("код %d", r.StatusCode)
			if s, e := strconv.Atoi(r.Header.Get("Retry-After")); e == nil && s >= 0 && s < 600 {
				pause = max(pause, time.Duration(s)*time.Second)
			}
			if r.StatusCode == 429 {
				f.gap = min(1500*time.Millisecond, f.gap*3/2)
			}
		} else {
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			last = "немає зв’язку"
			log.Print(err)
		}
		say(fmt.Sprintf("сервер просить зачекати %d с (%s)", int(pause.Seconds()), last))
		if err := sleep(ctx, pause); err != nil {
			return nil, err
		}
		wait = min(90*time.Second, wait*8/5)
	}
	return nil, fmt.Errorf("архів не відповідає (%s). Спробуйте пізніше: готове збережено", last)
}

func (f *Feed) dukaBars(ctx context.Context, path string, t0 time.Time, say func(string)) ([]bar, error) {
	b, err := f.get(ctx, f.duka+path, say)
	if err != nil || len(b) == 0 {
		return nil, err
	}
	raw, err := unlzma(b)
	if err != nil {
		return nil, err
	}
	var out []bar
	be := binary.BigEndian
	for ; len(raw) >= recSize; raw = raw[recSize:] { // час, open, close, low, high, обсяг
		x := bar{uint32(t0.Unix()) + be.Uint32(raw), int32(be.Uint32(raw[4:])), int32(be.Uint32(raw[16:])), int32(be.Uint32(raw[12:])), int32(be.Uint32(raw[8:])), math.Float32frombits(be.Uint32(raw[20:]))}
		if x.V == 0 && x.O == x.H && x.L == x.C && x.O == x.L {
			continue // ринок закрито
		}
		out = append(out, x)
	}
	return out, nil
}

// marketOpen: чи торгуються валюти й індекси в годину, що починається о t (із запасом на літній час).
func marketOpen(t time.Time) bool {
	switch t.Weekday() {
	case time.Saturday:
		return false
	case time.Sunday:
		return t.Hour() >= 21
	case time.Friday:
		return t.Hour() < 22
	}
	return true
}

// behind: чи минула хоч одна торгова година після останньої свічки.
func behind(last, now time.Time) bool {
	for h := last.UTC().Truncate(time.Hour).Add(time.Hour); !h.Add(time.Hour + 5*time.Minute).After(now); h = h.Add(time.Hour) {
		if marketOpen(h) {
			return true
		}
	}
	return false
}

// tickBars складає хвилинні свічки bid із тиків: мс від початку години, ask, bid, обсяги.
func tickBars(raw []byte, t0 time.Time) []bar {
	var out []bar
	be := binary.BigEndian
	for ; len(raw) >= 20; raw = raw[20:] {
		t, p, v := uint32(t0.Unix())+be.Uint32(raw)/60000*60, int32(be.Uint32(raw[8:])), math.Float32frombits(be.Uint32(raw[16:]))
		if n := len(out); n > 0 && out[n-1].T == t {
			x := &out[n-1]
			x.H, x.L, x.C, x.V = max(x.H, p), min(x.L, p), p, x.V+v
		} else {
			out = append(out, bar{t, p, p, p, p, v})
		}
	}
	return out
}

// hours: день, для якого ще немає денного файлу, годинами; old — вже наявні свічки цього дня.
func (f *Feed) hours(ctx context.Context, code string, d time.Time, old []bar, now time.Time, say func(string)) ([]bar, error) {
	h, all := d, append([]bar(nil), old...)
	if n := len(old); n > 0 {
		h = time.Unix(int64(old[n-1].T), 0).UTC().Truncate(time.Hour).Add(time.Hour)
	}
	for ; h.Before(d.AddDate(0, 0, 1)) && !h.Add(time.Hour).After(now); h = h.Add(time.Hour) {
		if !marketOpen(h) {
			continue
		}
		b, err := f.get(ctx, fmt.Sprintf("%s%s/%d/%02d/%02d/%02dh_ticks.bi5", f.duka, code, h.Year(), int(h.Month())-1, h.Day(), h.Hour()), say)
		if err != nil {
			return all, err
		}
		if len(b) == 0 {
			continue
		}
		raw, err := unlzma(b)
		if err != nil {
			return all, err
		}
		all = append(all, tickBars(raw, h)...)
	}
	return all, nil
}

func binanceBars(b []byte, div int) ([]bar, error) {
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil, err
	}
	var out []bar
	for _, zf := range z.File {
		r, err := zf.Open()
		if err != nil {
			return nil, err
		}
		c := csv.NewReader(io.LimitReader(r, 64<<20))
		c.ReuseRecord = true
		for {
			q, err := c.Read()
			if err == io.EOF {
				break
			}
			if err != nil || len(q) < 6 {
				r.Close()
				return nil, errors.New("неочікуваний формат архіву Binance")
			}
			t, err := strconv.ParseInt(q[0], 10, 64)
			if err != nil {
				continue // заголовок
			}
			if t > 1e14 {
				t /= 1000
			}
			var p [5]float64
			for i := range p {
				if p[i], err = strconv.ParseFloat(q[i+1], 64); err != nil {
					return nil, err
				}
			}
			n := func(i int) int32 { return int32(math.Round(p[i] * float64(div))) }
			out = append(out, bar{uint32(t / 1000), n(0), n(1), n(2), n(3), float32(p[4])})
		}
		r.Close()
	}
	return out, nil
}

func (f *Feed) month(ctx context.Context, s Symbol, m month, now time.Time, old []bar, say func(string)) ([]bar, error) {
	var all []bar
	from := m.start()
	if s.Crypto && !m.end().After(now) {
		b, err := f.get(ctx, fmt.Sprintf("%smonthly/klines/%s/1m/%s-1m-%d-%02d.zip", f.binance, s.Code, s.Code, m.y, m.m), say)
		if err != nil {
			return nil, err
		}
		if b != nil {
			return binanceBars(b, s.Div)
		}
		if now.Sub(m.end()) > 10*24*time.Hour {
			return nil, nil // монета ще не торгувалась
		}
	}
	if n := len(old); n > 0 && int64(old[0].T)-m.start().Unix() < 5*86400 { // дні до останнього збереженого вже є
		from = time.Unix(int64(old[n-1].T), 0).UTC().Truncate(24 * time.Hour)
		k := sort.Search(n, func(i int) bool { return int64(old[i].T) >= from.Unix() })
		all = append(all, old[:k]...)
		old = old[k:]
	} else {
		old = nil
	}
	for d := from; d.Before(m.end()) && d.Before(now); d = d.AddDate(0, 0, 1) {
		full := !d.AddDate(0, 0, 1).After(now)
		var x []bar
		var err error
		if s.Crypto && !full {
			break
		} else if s.Crypto {
			var b []byte
			b, err = f.get(ctx, fmt.Sprintf("%sdaily/klines/%s/1m/%s-1m-%s.zip", f.binance, s.Code, s.Code, d.Format("2006-01-02")), say)
			if err == nil && b != nil {
				x, err = binanceBars(b, s.Div)
			}
		} else if d.Weekday() != time.Saturday {
			if full {
				x, err = f.dukaBars(ctx, fmt.Sprintf("%s/%d/%02d/%02d/BID_candles_min_1.bi5", s.Code, d.Year(), int(d.Month())-1, d.Day()), d, say)
			}
			if err == nil && len(x) == 0 && now.Sub(d) < 72*time.Hour {
				var had []bar
				if d.Equal(from) {
					had = old
				}
				x, err = f.hours(ctx, s.Code, d, had, now, say)
			}
		}
		if err != nil {
			return append(all, x...), err
		}
		if len(x) < len(old) && d.Equal(from) {
			x = old // архів ще не має повного дня
		}
		all = append(all, x...)
	}
	if len(all) == 0 {
		all = old
	}
	return all, nil
}

// ── черга: зберігається на диску й продовжується після перезапуску
type Job struct {
	Sym   string `json:"sym"`
	Years int    `json:"years"`
	State string `json:"state"` // wait run done error
	Done  int    `json:"done"`
	Total int    `json:"total"`
	Note  string `json:"note"`
	Live  bool   `json:"live"`  // звичайне поповнення свіжими свічками
	Phase int    `json:"phase"` // 0 — великі файли за роки, 1 — дрібні докачування
}
type Queue struct {
	mu     sync.Mutex
	jobs   []*Job
	store  *Store
	wake   chan struct{}
	cancel map[*Job]context.CancelFunc
	topped map[string]time.Time // коли востаннє шукали нові свічки
	deep   map[string]bool      // чи вже добирали давні роки під час цього запуску
	seen   map[string]uint32    // і якою тоді була остання
	// ОЧІКУЄМО ПИСЬМОВОГО ДОЗВОЛУ DUKASCOPY (waiting for Dukascopy permission).
	// Запит надіслано 28.12.2026. До відповіді програма до їхнього сервера не звертається.
	// Коли дозвіл буде: у NewQueue поставити Duka: true і підняти VERSION. Решта коду готова:
	// свіжі свічки щогодини, останні тижні та GER40 за червень 2020 — листопад 2023.
	Duka bool
	Auto bool // качати все, чого ще немає, без запитань
}

// Кожне джерело качає у своїй черзі, незалежно від інших: HistData — два інструменти разом, Binance і Dukascopy — по одному.
var lanes = map[string]int{"hist": 2, "binance": 1, "duka": 1}

func (j *Job) lane() string {
	if symbols[j.Sym].Crypto {
		return "binance"
	}
	if j.Phase == 0 {
		return "hist"
	}
	return "duka"
}

func NewQueue(s *Store) *Queue {
	q := &Queue{store: s, wake: make(chan struct{}), cancel: map[*Job]context.CancelFunc{}, topped: map[string]time.Time{}, seen: map[string]uint32{}, deep: map[string]bool{}, Duka: os.Getenv("TT_DUKASCOPY") == "1"}
	if b, err := os.ReadFile(q.path()); err == nil {
		_ = json.Unmarshal(b, &q.jobs)
	}
	known := q.jobs[:0]
	for _, j := range q.jobs {
		if _, ok := symbols[j.Sym]; !ok {
			continue // інструмент прибрали зі списку
		}
		if j.State == "run" {
			j.State = "wait"
		}
		if j.Phase == 1 && !q.Duka && !symbols[j.Sym].Crypto {
			j.State, j.Note, j.Live = "done", "", false
		}
		known = append(known, j)
	}
	q.jobs = known
	for l, n := range lanes {
		for range n {
			go q.work(l, NewFeed())
		}
	}
	go func() {
		for time.Sleep(time.Second); ; time.Sleep(3 * time.Minute) {
			q.TopUp(time.Now().UTC())
		}
	}()
	return q
}

// signal будить усіх робітників; викликати під mu.
func (q *Queue) signal() { close(q.wake); q.wake = make(chan struct{}) }

// TopUp щогодини дотягує свіжі свічки, а з Auto ще й ставить у чергу інструменти, яких бракує.
func (q *Queue) TopUp(now time.Time) {
	q.mu.Lock()
	defer q.mu.Unlock()
	added := false
next:
	for _, s := range order {
		fs := q.store.files(s)
		if len(fs) == 0 && !q.Auto || now.Sub(q.topped[s]) < 10*time.Minute {
			continue
		}
		years, at := max(1, len(fs)/12), -1
		for i, j := range q.jobs {
			if j.Sym != s {
				continue
			}
			if j.State != "done" && !(j.State == "error" && j.Note != stopped) {
				continue next // ще качається або користувач зупинив сам
			}
			years, at = max(1, j.Years), i
		}
		j := &Job{Sym: s, Years: 10, State: "wait", Total: 121}
		short := q.Auto && !q.deep[s] && len(fs) > 0 && filepath.Base(fs[0]) > now.AddDate(-10, 3, 0).Format("2006-01")
		if short { // колись завантажили менше, ніж 10 років
			q.deep[s] = true
		} else if len(fs) > 0 {
			bars := q.store.read(fs[len(fs)-1])
			if len(bars) == 0 {
				continue
			}
			last := bars[len(bars)-1].T
			t := time.Unix(int64(last), 0)
			if !q.Duka { // HistData викладає нове раз на кілька тижнів: досить питати раз на добу
				if now.Sub(t) < 48*time.Hour || now.Sub(q.topped[s]) < 24*time.Hour {
					continue
				}
				j = &Job{Sym: s, Years: 1, State: "wait", Total: 13, Done: 12, Live: true}
			} else {
				// свято або пауза в торгах: коли минулого разу нічого не з'явилось, питаємо раз на пів години
				if !behind(t, now) || q.seen[s] == last && now.Sub(q.topped[s]) < 30*time.Minute {
					continue
				}
				q.seen[s] = last
				j = &Job{Sym: s, Years: years, State: "wait", Total: years*12 + 1, Done: years * 12, Phase: 1, Live: true}
				if now.Sub(t) > 45*24*time.Hour {
					j.Phase, j.Live = 0, false
				}
			}
		}
		q.topped[s] = now
		if at >= 0 {
			q.jobs[at] = j
		} else {
			q.jobs = append(q.jobs, j)
		}
		added = true
	}
	if added {
		q.save()
		q.signal()
	}
}

const stopped = "зупинено"

func (q *Queue) path() string { return filepath.Join(q.store.dir, "queue.json") }
func (q *Queue) save() { // викликати під mu
	b, _ := json.Marshal(q.jobs)
	if err := writeFile(q.path(), b); err != nil {
		log.Print(err)
	}
}
func (q *Queue) Add(syms []string, years int) {
	q.mu.Lock()
	defer q.mu.Unlock()
	for _, s := range syms {
		keep, running := q.jobs[:0], false
		for _, j := range q.jobs {
			if j.Sym != s || j.State == "run" {
				keep = append(keep, j)
				running = running || j.Sym == s
			}
		}
		q.jobs = keep
		if !running {
			q.jobs = append(q.jobs, &Job{Sym: s, Years: years, State: "wait", Total: years*12 + 1})
		}
	}
	q.save()
	q.signal()
}
func (q *Queue) Stop() {
	q.mu.Lock()
	defer q.mu.Unlock()
	keep := q.jobs[:0]
	for _, j := range q.jobs {
		if j.State != "wait" {
			keep = append(keep, j)
		}
	}
	q.jobs = keep
	for _, c := range q.cancel {
		c()
	}
	q.save()
}
func (q *Queue) Busy() bool {
	q.mu.Lock()
	defer q.mu.Unlock()
	for _, j := range q.jobs {
		if j.State == "run" || j.State == "wait" {
			return true
		}
	}
	return false
}
func (q *Queue) State() map[string]any {
	q.mu.Lock()
	defer q.mu.Unlock()
	jobs := []Job{}
	for _, j := range q.jobs {
		jobs = append(jobs, *j)
	}
	have, rev, old := map[string]int{}, map[string]int64{}, map[string]int64{}
	for s := range symbols {
		if n := len(q.store.files(s)); n > 0 {
			have[s] = n
			rev[s], old[s] = q.store.saves(s)
		}
	}
	return map[string]any{"jobs": jobs, "have": have, "rev": rev, "old": old}
}
func (q *Queue) next(lane string) (*Job, context.Context, chan struct{}) {
	q.mu.Lock()
	defer q.mu.Unlock()
	var j *Job // у повільній черзі першим іде той, кому лишилося найменше
	for _, x := range q.jobs {
		if x.State == "wait" && x.lane() == lane && (j == nil || lane == "duka" && x.Total-x.Done < j.Total-j.Done) {
			j = x
		}
	}
	if j == nil {
		return nil, nil, q.wake
	}
	ctx, c := context.WithCancel(context.Background())
	j.State, q.cancel[j] = "run", c
	return j, ctx, nil
}
func (q *Queue) work(lane string, feed *Feed) {
	for {
		j, ctx, wake := q.next(lane)
		if j == nil {
			<-wake
			continue
		}
		set := func(f func()) { q.mu.Lock(); f(); q.mu.Unlock() }
		err := q.run(ctx, feed, j, set)
		set(func() {
			q.cancel[j]()
			delete(q.cancel, j)
			j.Note, j.State = "", "done"
			if err == nil && j.Phase == 0 && q.Duka && !symbols[j.Sym].Crypto {
				j.Phase, j.State = 1, "wait"
			} else if errors.Is(err, context.Canceled) {
				j.State, j.Note = "error", stopped
			} else if err != nil {
				j.State, j.Note = "error", err.Error()
			}
			q.save()
			q.signal()
		})
	}
}
func (q *Queue) run(ctx context.Context, feed *Feed, j *Job, set func(func())) error {
	s, now := symbols[j.Sym], time.Now().UTC()
	say := func(n string) { set(func() { j.Note = n }) }
	if j.Phase == 0 && !s.Crypto {
		count := func() {
			n := 0
			for _, m := range monthsBack(now, j.Years) {
				if q.store.ready(s.Name, m) {
					n++
				}
			}
			set(func() { j.Done, j.Note = n, "" })
		}
		count()
		if err := feed.loadHist(ctx, q.store, s, j.Years, now, count, say); err != nil {
			if ctx.Err() != nil {
				return err
			}
			log.Print("HistData: ", err)
			if !q.Duka {
				return err
			}
		}
		if err := feed.loadFX(ctx, q.store, s, j.Years, now, say); err != nil {
			return err
		}
		count()
		return nil
	}
	empty := 0
	for i, m := range monthsBack(now, j.Years) {
		if !q.store.ready(s.Name, m) {
			old := q.store.read(q.store.path(s.Name, m))
			b, err := feed.month(ctx, s, m, now, old, say)
			if err != nil {
				if len(b) > len(old) { // уже завантажені дні не пропадають
					if q.store.save(s.Name, m, b) == nil {
						_ = os.Chtimes(q.store.path(s.Name, m), m.start(), m.start())
					}
				}
				return err
			}
			if len(b) == 0 && now.Sub(m.end()) > 0 {
				if empty++; empty >= 3 { // історія інструмента почалася пізніше
					set(func() { j.Done = j.Total })
					return nil
				}
			} else if len(b) > 0 {
				empty = 0
				if err := q.store.save(s.Name, m, b); err != nil {
					return err
				}
			}
		}
		set(func() { j.Done, j.Note = max(j.Done, i+1), "" })
	}
	return nil
}
