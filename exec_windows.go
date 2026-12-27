package main

import (
	"os"
	"os/exec"
)

const exeName = "Training Trade.exe"

func become(path string, env []string) error {
	c := exec.Command(path)
	c.Env = env
	if err := c.Start(); err != nil {
		return err
	}
	os.Exit(0)
	return nil
}

func asset() string { return "training-trade-windows.exe" }
