package main

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"unsafe"
)

type blob struct {
	n uint32
	p *byte
}

var crypt32, kernel32 = syscall.NewLazyDLL("crypt32.dll"), syscall.NewLazyDLL("kernel32.dll")

// dpapi шифрує або розшифровує ключем облікового запису Windows.
func dpapi(proc string, in []byte) ([]byte, error) {
	if len(in) == 0 {
		return nil, errors.New("порожньо")
	}
	a, out := blob{uint32(len(in)), &in[0]}, blob{}
	const noUI = 1
	if ok, _, err := crypt32.NewProc(proc).Call(uintptr(unsafe.Pointer(&a)), 0, 0, 0, 0, noUI, uintptr(unsafe.Pointer(&out))); ok == 0 {
		return nil, err
	}
	b := append([]byte(nil), unsafe.Slice(out.p, out.n)...)
	_, _, _ = kernel32.NewProc("LocalFree").Call(uintptr(unsafe.Pointer(out.p)))
	return b, nil
}
func secretPath(dir, id string) string { return filepath.Join(dir, "login-"+id+".key") }
func keepSecret(dir, id string, k []byte) error {
	b, err := dpapi("CryptProtectData", k)
	if err != nil {
		return err
	}
	return writePrivate(secretPath(dir, id), b)
}
func readSecret(dir, id string) ([]byte, error) {
	b, err := os.ReadFile(secretPath(dir, id))
	if err != nil {
		return nil, err
	}
	return dpapi("CryptUnprotectData", b)
}
func dropSecret(dir, id string) { _ = os.Remove(secretPath(dir, id)) }
