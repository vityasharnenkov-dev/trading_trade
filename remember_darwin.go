package main

import (
	"encoding/hex"
	"errors"
	"fmt"
	"os/exec"
	"strings"
)

const keyService = "TrainingTrade"

// Через системну утиліту security: вона не перепитує дозвіл після кожного оновлення програми.
// Секрет іде через stdin, тож його не видно у списку процесів.
func keepSecret(_, id string, k []byte) error {
	c := exec.Command("/usr/bin/security", "-i")
	c.Stdin = strings.NewReader(fmt.Sprintf("add-generic-password -U -a %s -s %s -w %s\n", id, keyService, hex.EncodeToString(k)))
	if out, err := c.CombinedOutput(); err != nil || strings.Contains(string(out), "SecKeychain") {
		return errors.New("keychain")
	}
	b, err := readSecret("", id)
	if err != nil || string(b) != string(k) {
		return errors.New("keychain")
	}
	return nil
}
func readSecret(_, id string) ([]byte, error) {
	out, err := exec.Command("/usr/bin/security", "find-generic-password", "-a", id, "-s", keyService, "-w").Output()
	if err != nil {
		return nil, err
	}
	return hex.DecodeString(strings.TrimSpace(string(out)))
}
func dropSecret(_, id string) {
	_ = exec.Command("/usr/bin/security", "delete-generic-password", "-a", id, "-s", keyService).Run()
}
