//go:build !windows && (!darwin || !cgo)

package main

// На цій системі власного вікна немає: програма відкривається в браузері.
func runWindow(_, _ string, _ []byte) bool { return false }
func showWindow()                          {}
