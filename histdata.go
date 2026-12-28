package main

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// HistData віддає рік хвилинних свічок одним файлом (поточний рік — помісячно).
// Обсягу там немає, а останні тижні з'являються із запізненням: їх додає Dukascopy.

var (
	formRe = regexp.MustCompile(`(?s)id="file_down".*?</form>`)
	fieldR = regexp.MustCompile(`name="(\w+)"[^>]*value="([^"]*)"`)
)

func (f *Feed) histFile(ctx context.Context, code, period string, say func(string)) ([]byte, error) {
	page := f.hist + "download-free-forex-historical-data/?/ascii/1-minute-bar-quotes/" + strings.ToLower(code) + "/" + period
	b, err := f.get(ctx, page, say)
	if err != nil || b == nil {
		return nil, err
	}
	form := url.Values{}
	for _, m := range fieldR.FindAllStringSubmatch(string(formRe.Find(b)), -1) {
		form.Set(m[1], m[2])
	}
	if form.Get("tk") == "" {
		return nil, nil // за цей період файлу ще немає
	}
	return f.fetch(ctx, func() (*http.Request, error) {
		r, err := http.NewRequestWithContext(ctx, "POST", f.hist+"get.php", strings.NewReader(form.Encode()))
		if err == nil {
			r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			r.Header.Set("Referer", page)
		}
		return r, err
	}, say)
}

func lastSunday(y int, m time.Month) time.Time {
	t := time.Date(y, m+1, 0, 1, 0, 0, 0, time.UTC)
	return t.AddDate(0, 0, -int(t.Weekday()))
}

func nthSunday(y int, m time.Month, n int, h int) time.Time {
	t := time.Date(y, m, 1, h, 0, 0, 0, time.UTC)
	return t.AddDate(0, 0, (7-int(t.Weekday()))%7+7*(n-1))
}

// Годинник файлів: узимку UTC−5, улітку UTC−4. Межі літнього часу до 2018 року — як у США,
// з 2019-го — як у Європі. Встановлено за відкриттям тижня в усіх інструментах за 2016–2025 роки.
func histUTC(t time.Time) time.Time {
	u, y := t.Add(5*time.Hour), t.Year()
	from, to := nthSunday(y, time.March, 2, 7), nthSunday(y, time.November, 1, 6)
	if y >= 2019 {
		from, to = lastSunday(y, time.March), lastSunday(y, time.October)
	}
	if s := u.Add(-time.Hour); !s.Before(from) && s.Before(to) {
		return s
	}
	return u
}

func histBars(b []byte, div int) ([]bar, error) {
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil, errors.New("HistData повернув не архів")
	}
	var out []bar
	for _, zf := range z.File {
		if !strings.HasSuffix(strings.ToLower(zf.Name), ".csv") {
			continue
		}
		r, err := zf.Open()
		if err != nil {
			return nil, err
		}
		raw, err := io.ReadAll(io.LimitReader(r, 128<<20))
		r.Close()
		if err != nil {
			return nil, err
		}
		for _, line := range strings.Split(string(raw), "\n") {
			q := strings.Split(strings.TrimSpace(line), ";")
			if len(q) < 5 {
				continue
			}
			t, err := time.Parse("20060102 150405", q[0])
			if err != nil {
				return nil, err
			}
			var p [4]int32
			for i := range p {
				x, err := strconv.ParseFloat(q[i+1], 64)
				if err != nil {
					return nil, err
				}
				p[i] = int32(math.Round(x * float64(div)))
			}
			x := bar{T: uint32(histUTC(t).Unix()), O: p[0], H: p[1], L: p[2], C: p[3]}
			if n := len(out); n > 0 && x.T <= out[n-1].T {
				continue
			}
			out = append(out, x)
		}
	}
	return out, nil
}

// histRange: свічки за рік; для поточного року — лише місяці from…12.
func (f *Feed) histRange(ctx context.Context, code string, div, y, from int, now time.Time, say func(string)) ([]bar, error) {
	if y < now.Year() {
		say(fmt.Sprintf("завантажується %d рік", y))
		b, err := f.histFile(ctx, code, strconv.Itoa(y), say)
		if err != nil {
			return nil, err
		}
		if b != nil {
			return histBars(b, div)
		}
	}
	var all []bar
	for m := max(1, from); m <= 12 && time.Date(y, time.Month(m), 1, 0, 0, 0, 0, time.UTC).Before(now); m++ {
		say(fmt.Sprintf("завантажується %02d.%d", m, y))
		b, err := f.histFile(ctx, code, strconv.Itoa(y)+"/"+strconv.Itoa(m), say)
		if err != nil {
			return nil, err
		}
		if b == nil {
			continue
		}
		x, err := histBars(b, div)
		if err != nil {
			return nil, err
		}
		all = append(all, x...)
	}
	return all, nil
}

func split(bars []bar) map[month][]bar {
	r := map[month][]bar{}
	for _, x := range bars {
		t := time.Unix(int64(x.T), 0).UTC()
		m := month{t.Year(), int(t.Month())}
		r[m] = append(r[m], x)
	}
	return r
}

// sane: чи це справді той інструмент. У файлах GRXEUR за 2022–2023 роки лежить Euro Stoxx 50.
func sane(s Symbol, bars []bar) bool {
	for _, x := range bars {
		if x.L <= 0 || float64(x.C) < s.Min*float64(s.Div) {
			return false
		}
	}
	return true
}

func (f *Feed) loadHist(ctx context.Context, st *Store, s Symbol, years int, now time.Time, done func(), say func(string)) error {
	want := map[int]int{} // рік → перший місяць, якого бракує
	for _, m := range monthsBack(now, years) {
		if !st.ready(s.Name, m) {
			want[m.y] = m.m
		}
	}
	for y := now.Year(); y >= now.Year()-years; y-- {
		from, ok := want[y]
		if !ok {
			continue
		}
		bars, err := f.histRange(ctx, s.Hist, s.Div, y, from-1, now, say) // -1: кінець місяця за UTC лежить у попередньому файлі
		if err != nil {
			return err
		}
		first := monthsBack(now, years)[years*12]
		for m, b := range split(bars) {
			if m.y != y || m.start().Before(first.start()) || st.ready(s.Name, m) || !sane(s, b) {
				continue
			}
			whole := m.end().Unix()-int64(b[len(b)-1].T) < 5*86400 && int64(b[0].T)-m.start().Unix() < 5*86400
			if now.Sub(m.end()) < 90*24*time.Hour && behind(time.Unix(int64(b[len(b)-1].T), 0), m.end()) {
				whole = false // свіжий архів часто обривається за кілька днів до кінця місяця
			}
			if err := st.save(s.Name, m, b); err != nil {
				return err
			}
			if !whole { // неповний місяць показуємо, але потім докачаємо
				_ = os.Chtimes(st.path(s.Name, m), m.start(), m.start())
			}
		}
		done()
	}
	return nil
}

// loadFX: денні курси валюти котирування до долара.
func (f *Feed) loadFX(ctx context.Context, st *Store, s Symbol, years int, now time.Time, say func(string)) error {
	if s.FX == "" {
		return nil
	}
	for y := now.Year() - years; y <= now.Year(); y++ {
		p := st.fxPath(s.FX, y)
		if i, err := os.Stat(p); err == nil && (i.ModTime().After(time.Date(y+1, 1, 20, 0, 0, 0, 0, time.UTC)) || now.Sub(i.ModTime()) < 7*24*time.Hour) {
			continue
		}
		bars, err := f.histRange(ctx, s.FX, int(s.FXDiv), y, 1, now, say)
		if err != nil {
			return err
		}
		r := [][2]float64{}
		for _, x := range bars {
			day := float64(x.T/86400) * 86400000
			if n := len(r); n > 0 && r[n-1][0] == day {
				r[n-1][1] = float64(x.C) / s.FXDiv
			} else {
				r = append(r, [2]float64{day, float64(x.C) / s.FXDiv})
			}
		}
		j, _ := json.Marshal(r)
		if err := writeFile(p, j); err != nil {
			return err
		}
	}
	return nil
}
