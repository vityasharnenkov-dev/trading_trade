package main

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	_ "time/tzdata"
)

// Економічний календар Forex Factory. Сам сайт роботів не пускає, тому:
//   - минулі роки програма бере з відкритих збірок календаря на GitHub;
//   - поточний тиждень — з офіційного файлу експорту Forex Factory і накопичує його далі сама.

type Event struct {
	T int64  `json:"t"` // секунди UTC
	C string `json:"c"` // валюта
	I int    `json:"i"` // 0 вихідний, 1 низька, 2 середня, 3 висока важливість
	N string `json:"n"`
	A string `json:"a,omitempty"` // факт
	F string `json:"f,omitempty"` // прогноз
	P string `json:"p,omitempty"` // попереднє
}

type newsSource struct {
	name, url string
	parse     func([]byte) ([]Event, error)
	every     time.Duration
	maybe     bool // файлу може не бути: це не помилка
}

var newsSources = []newsSource{
	{"all", "https://raw.githubusercontent.com/EPSOFT/dataset-forexfactory/main/events.csv", parseEventsCSV, 90 * 24 * time.Hour, false},
	{"high", "https://raw.githubusercontent.com/ehsanrs2/forexfactory-scraper/main/high_impact_events_calendar.csv", parseHighCSV, 24 * time.Hour, false},
	{"recent", "https://raw.githubusercontent.com/timkraACN/ForexFactoryCalendar/main/data/events.json", parseWeek, time.Hour, false},
	{"week", "https://nfs.faireconomy.media/ff_calendar_thisweek.json", parseWeek, time.Hour, false},
	{"next", "https://nfs.faireconomy.media/ff_calendar_nextweek.json", parseWeek, time.Hour, true},
}

type News struct {
	path   string
	mu     sync.Mutex
	ev     []Event
	got    map[string]time.Time
	tried  map[string]time.Time // невдалі спроби повторюємо не частіше, ніж раз на 10 хвилин
	err    string
	client *http.Client
}

func NewNews(dir string) *News {
	n := &News{path: filepath.Join(dir, "news.json"), got: map[string]time.Time{}, tried: map[string]time.Time{}, client: &http.Client{Timeout: 90 * time.Second}}
	var f struct {
		Got map[string]time.Time
		Ev  []Event
	}
	if b, err := os.ReadFile(n.path); err == nil && json.Unmarshal(b, &f) == nil && f.Got != nil {
		n.got, n.ev = f.Got, f.Ev
	}
	return n
}

func impact(s string) int {
	s = strings.ToLower(s)
	switch {
	case strings.HasPrefix(s, "high"), s == "3":
		return 3
	case strings.HasPrefix(s, "med"), s == "2":
		return 2
	case strings.HasPrefix(s, "low"), s == "1":
		return 1
	}
	return 0
}

func readCSV(b []byte) ([][]string, map[string]int, error) {
	r := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(b), "\ufeff")))
	r.FieldsPerRecord, r.LazyQuotes = -1, true
	L, err := r.ReadAll()
	if err != nil || len(L) < 2 {
		return nil, nil, io.ErrUnexpectedEOF
	}
	h := map[string]int{}
	for i, x := range L[0] {
		h[strings.ToLower(strings.TrimSpace(x))] = i
	}
	return L[1:], h, nil
}
func cell(r []string, h map[string]int, k string) string {
	if i, ok := h[k]; ok && i < len(r) && r[i] != "NULL" {
		return strings.TrimSpace(r[i])
	}
	return ""
}

// parseEventsCSV: час за Нью-Йорком, «15/5/5 18:45».
func parseEventsCSV(b []byte) ([]Event, error) {
	ny, err := time.LoadLocation("America/New_York")
	if err != nil {
		return nil, err
	}
	L, h, err := readCSV(b)
	if err != nil {
		return nil, err
	}
	var out []Event
	for _, r := range L {
		t, err := time.ParseInLocation("6/1/2 15:4", cell(r, h, "timeofevent"), ny)
		if err != nil {
			t, err = time.ParseInLocation("06/1/2 15:4", cell(r, h, "timeofevent"), ny)
		}
		if err != nil {
			continue
		}
		out = append(out, Event{t.Unix(), cell(r, h, "currency"), impact(cell(r, h, "impact")), cell(r, h, "title"), cell(r, h, "actual"), cell(r, h, "forcast"), cell(r, h, "previous")})
	}
	return out, nil
}
func parseHighCSV(b []byte) ([]Event, error) {
	L, h, err := readCSV(b)
	if err != nil {
		return nil, err
	}
	var out []Event
	for _, r := range L {
		t, err := time.Parse(time.RFC3339, cell(r, h, "datetime"))
		if err != nil {
			continue
		}
		out = append(out, Event{t.Unix(), cell(r, h, "currency"), impact(cell(r, h, "impact")), cell(r, h, "event"), cell(r, h, "actual"), cell(r, h, "forecast"), cell(r, h, "previous")})
	}
	return out, nil
}

// parseWeek: файл експорту Forex Factory — масив або словник тих самих записів.
func parseWeek(b []byte) ([]Event, error) {
	type item struct{ Title, Country, Date, Impact, Forecast, Previous, Actual string }
	var L []item
	if err := json.Unmarshal(b, &L); err != nil {
		m := map[string]item{}
		if err := json.Unmarshal(b, &m); err != nil {
			return nil, err
		}
		for _, x := range m {
			L = append(L, x)
		}
	}
	var out []Event
	for _, x := range L {
		if t, err := time.Parse(time.RFC3339, x.Date); err == nil {
			out = append(out, Event{t.Unix(), x.Country, impact(x.Impact), x.Title, x.Actual, x.Forecast, x.Previous})
		}
	}
	return out, nil
}

// mergeNews: одна подія — валюта, назва й день; новіший запис доповнює старий.
func mergeNews(old, add []Event) []Event {
	key := func(e Event) string {
		return e.C + "|" + strings.ToLower(e.N) + "|" + strconv.FormatInt(e.T/(6*3600), 10)
	}
	at := map[string]int{}
	out := make([]Event, 0, len(old)+len(add))
	for _, e := range append(append([]Event(nil), old...), add...) {
		if e.N == "" || e.C == "" {
			continue
		}
		k := key(e)
		if i, ok := at[k]; ok {
			o := &out[i]
			if e.A == "" {
				e.A = o.A
			}
			if e.F == "" {
				e.F = o.F
			}
			if e.P == "" {
				e.P = o.P
			}
			*o = e
			continue
		}
		at[k] = len(out)
		out = append(out, e)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].T < out[j].T })
	return out
}

func (n *News) Loop() {
	for {
		n.Update(time.Now())
		time.Sleep(2 * time.Minute)
	}
}
func (n *News) Update(now time.Time) {
	for _, s := range newsSources {
		n.mu.Lock()
		due := now.Sub(n.got[s.name]) >= s.every && now.Sub(n.tried[s.name]) >= 10*time.Minute
		if due {
			n.tried[s.name] = now
		}
		n.mu.Unlock()
		if !due {
			continue
		}
		url := s.url
		if t := os.Getenv("TT_NEWS"); t != "" {
			url = t + "/" + s.name
		}
		ev, err := n.fetch(url, s.parse)
		n.mu.Lock()
		if err != nil && s.maybe {
			n.got[s.name] = now
		} else if err != nil {
			log.Print("новини ", s.name, ": ", err)
			n.err = "Частину новин не вдалося завантажити, спробую ще раз."
		} else {
			n.err = ""
			n.ev, n.got[s.name] = mergeNews(n.ev, ev), now
			if b, err := json.Marshal(map[string]any{"Got": n.got, "Ev": n.ev}); err == nil {
				_ = writeFile(n.path, b)
			}
		}
		n.mu.Unlock()
	}
}
func (n *News) fetch(url string, parse func([]byte) ([]Event, error)) ([]Event, error) {
	ctx, c := context.WithTimeout(context.Background(), 90*time.Second)
	defer c()
	r, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return nil, err
	}
	r.Header.Set("User-Agent", "Mozilla/5.0")
	res, err := n.client.Do(r)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, &http.ProtocolError{ErrorString: res.Status}
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, 64<<20))
	if err != nil {
		return nil, err
	}
	return parse(b)
}

// last: до якого дня відомий розклад.
func (n *News) last() int64 {
	if len(n.ev) == 0 {
		return 0
	}
	return n.ev[len(n.ev)-1].T
}

func (n *News) Between(a, b int64, min int) map[string]any {
	n.mu.Lock()
	defer n.mu.Unlock()
	i := sort.Search(len(n.ev), func(i int) bool { return n.ev[i].T >= a })
	j := sort.Search(len(n.ev), func(i int) bool { return n.ev[i].T >= b })
	out := []Event{}
	for _, e := range n.ev[i:max(i, j)] {
		if e.I >= min {
			out = append(out, e)
		}
	}
	return map[string]any{"events": out, "total": len(n.ev), "error": n.err, "last": n.last()}
}
