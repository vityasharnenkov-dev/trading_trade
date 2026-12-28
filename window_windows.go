package main

import (
	"log"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"

	"github.com/jchv/go-webview2"
)

func init() { runtime.LockOSThread() }

var (
	user32, shell32, dwmapi = syscall.NewLazyDLL("user32.dll"), syscall.NewLazyDLL("shell32.dll"), syscall.NewLazyDLL("dwmapi.dll")
	theWindow               webview2.WebView
)

// runWindow показує вікно програми на WebView2 (є в Windows 11 і в оновленій Windows 10).
// Якщо його немає, повертає false, і програма відкривається в браузері.
func runWindow(url, dir string, _ []byte) bool {
	// розмір з урахуванням масштабу екрана; на малому екрані — на весь екран
	metric, scale := user32.NewProc("GetSystemMetrics"), uintptr(96)
	if d := user32.NewProc("GetDpiForSystem"); d.Find() == nil {
		scale, _, _ = d.Call()
	}
	sw, _, _ := metric.Call(0)
	sh, _, _ := metric.Call(1)
	width, height := 1440*scale/96, 900*scale/96
	big := width+40 > sw || height+80 > sh
	if big {
		width, height = sw*9/10, sh*8/10
	}
	w := webview2.NewWithOptions(webview2.WebViewOptions{AutoFocus: true, DataPath: filepath.Join(dir, "window"),
		WindowOptions: webview2.WindowOptions{Title: "Training Trade", Width: uint(width), Height: uint(height), Center: true}})
	if w == nil {
		log.Print("WebView2 недоступний")
		return false
	}
	theWindow = w
	h := uintptr(w.Window())
	if p, err := os.Executable(); err == nil { // іконка з самого файлу програми
		if s, err := syscall.UTF16PtrFromString(p); err == nil {
			var large, small uintptr
			_, _, _ = shell32.NewProc("ExtractIconExW").Call(uintptr(unsafe.Pointer(s)), 0, uintptr(unsafe.Pointer(&large)), uintptr(unsafe.Pointer(&small)), 1)
			send := user32.NewProc("SendMessageW")
			if large != 0 {
				_, _, _ = send.Call(h, 0x80, 1, large)
			}
			if small != 0 {
				_, _, _ = send.Call(h, 0x80, 0, small)
			}
		}
	}
	dark := int32(1)
	_, _, _ = dwmapi.NewProc("DwmSetWindowAttribute").Call(h, 20, uintptr(unsafe.Pointer(&dark)), 4)
	if big {
		_, _, _ = user32.NewProc("ShowWindow").Call(h, 3)
	} else {
		w.SetSize(900, 600, webview2.HintMin)
	}
	w.Navigate(url)
	w.Run()
	return true
}

func showWindow() {
	if theWindow == nil {
		return
	}
	h := uintptr(theWindow.Window())
	theWindow.Dispatch(func() {
		if i, _, _ := user32.NewProc("IsIconic").Call(h); i != 0 {
			_, _, _ = user32.NewProc("ShowWindow").Call(h, 9)
		}
		_, _, _ = user32.NewProc("SetForegroundWindow").Call(h)
	})
}
