package main

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

func TestLZMA(t *testing.T) {
	fs, _ := filepath.Glob("testdata/*.lzma")
	if len(fs) < 3 {
		t.Fatal("немає зразків")
	}
	for _, f := range fs {
		in, _ := os.ReadFile(f)
		want, _ := os.ReadFile(f[:len(f)-5] + ".raw")
		got, err := unlzma(in)
		if err != nil || !bytes.Equal(got, want) {
			t.Errorf("%s: %v, %d байтів замість %d", f, err, len(got), len(want))
		}
		if _, err := unlzma(in[:len(in)/2]); err == nil {
			t.Errorf("%s: обрізаний файл прийнято", f)
		}
	}
}
