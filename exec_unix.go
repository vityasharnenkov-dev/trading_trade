//go:build !windows

package main

import (
	"os"
	"os/exec"
	"syscall"
)

const exeName = "training-trade"

// become: той самий процес продовжує роботу вже новою версією.
func become(path string, env []string) error { return syscall.Exec(path, []string{path}, env) }

func asset() string { return "training-trade-" + goos() }

func goos() string {
	if _, err := os.Stat("/System/Library"); err == nil {
		return "mac"
	}
	return "linux"
}

func hideConsole(*exec.Cmd) {}
