package main

import (
	"io/fs"
	"os"
	"path/filepath"
)

// packs: у Mac-версії історія лежить у Resources один раз на обидві архітектури.
// Оновлений двигун працює з теки даних, тому шлях до Resources йому передає сама програма.
func packs() fs.FS { return os.DirFS(resources()) }

func resources() string {
	if d := os.Getenv("TT_RES"); d != "" {
		return d
	}
	p, err := os.Executable()
	if err != nil {
		p = "."
	}
	return filepath.Join(filepath.Dir(p), "..", "Resources")
}
