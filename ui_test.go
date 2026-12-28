package main

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"math/rand"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// TestUIFixture готує теку з вигаданими свічками й пробним адміністратором для tools/ui.js. Без UI_DIR нічого не робить.
func TestUIFixture(t *testing.T) {
	d := os.Getenv("UI_DIR")
	if d == "" {
		t.Skip()
	}
	r := rand.New(rand.NewSource(7))
	st := NewStore(filepath.Join(d, "data", "history"))
	now, p := time.Now().UTC(), 109000.0
	for i := 7; i >= 0; i-- {
		x := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -i, 0)
		var b []bar
		for q := x; q.Before(x.AddDate(0, 1, 0)) && q.Before(now); q = q.Add(time.Minute) {
			if !marketOpen(q.Truncate(time.Hour)) {
				continue
			}
			o := p
			p += r.NormFloat64() * 6
			hi, lo := max(o, p)+r.Float64()*4, min(o, p)-r.Float64()*4
			b = append(b, bar{uint32(q.Unix()), int32(o), int32(hi), int32(lo), int32(p), 1})
		}
		if len(b) > 0 {
			if err := st.save("EURUSD", month{x.Year(), int(x.Month())}, b); err != nil {
				t.Fatal(err)
			}
		}
	}
	pub, key, _ := ed25519.GenerateKey(nil)
	a := adminBundle{Key: key, Docs: map[string]json.RawMessage{"j_journal": json.RawMessage(`{"rows":[{"id":1,"d":"2026-01-05","p":"EURUSD","x":"L","s":"W","r":1.5,"k":1}]}`)}}
	for n, b := range map[string][]byte{"t.ttadmin": sealBundle(a, "AAAAA-BBBBB"), "public": []byte(base64.StdEncoding.EncodeToString(pub))} {
		if err := os.WriteFile(filepath.Join(d, n), b, 0o600); err != nil {
			t.Fatal(err)
		}
	}
}
