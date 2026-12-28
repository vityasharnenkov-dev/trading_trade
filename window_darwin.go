//go:build darwin && cgo

package main

/*
#cgo CFLAGS: -x objective-c -fobjc-arc -mmacosx-version-min=12.0
#cgo LDFLAGS: -framework Cocoa -framework WebKit -mmacosx-version-min=12.0
#include <stdlib.h>
void ttRun(const char *url, const void *icon, int iconLen, const char *shot);
void ttShow(void);
*/
import "C"

import (
	"os"
	"runtime"
	"unsafe"
)

// Cocoa працює лише в першому потоці програми.
func init() { runtime.LockOSThread() }

// runWindow показує власне вікно програми і повертається, коли його закрито.
func runWindow(url, _ string, icon []byte) bool {
	u, s := C.CString(url), C.CString(os.Getenv("TT_SHOT"))
	defer C.free(unsafe.Pointer(u))
	defer C.free(unsafe.Pointer(s))
	C.ttRun(u, unsafe.Pointer(&icon[0]), C.int(len(icon)), s)
	return true
}
func showWindow() { C.ttShow() }
