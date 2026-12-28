//go:build !darwin && !windows

package main

import (
	"os"
	"path/filepath"
)

// На Linux програма не випускається; для розробки секрет лежить у файлі з правами лише для власника.
func secretPath(dir, id string) string          { return filepath.Join(dir, "login-"+id+".key") }
func keepSecret(dir, id string, k []byte) error { return writePrivate(secretPath(dir, id), k) }
func readSecret(dir, id string) ([]byte, error) { return os.ReadFile(secretPath(dir, id)) }
func dropSecret(dir, id string)                 { _ = os.Remove(secretPath(dir, id)) }
