//go:build !darwin

package main

import (
	"embed"
	"io/fs"
)

//go:embed web/data
var packFS embed.FS

// packs: вкладені файли історії (зараз порожньо), шляхи починаються з data/.
func packs() fs.FS {
	f, _ := fs.Sub(packFS, "web")
	return f
}

func resources() string { return "" }
