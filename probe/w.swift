import Cocoa
import WebKit
class D: NSObject, WKNavigationDelegate {
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
    w.callAsyncJavaScript("const f=async n=>{const t=Date.now();try{const r=await fetch('/'+n,{method:'POST',body:'{}'});return n+'s: ok '+r.status+' after '+(Date.now()-t)}catch(e){return n+'s: '+e+' after '+(Date.now()-t)}};return (await Promise.all([f(45),f(85)])).join(' | ')", arguments: [:], in: nil, in: .page) { r in print("PROBE", r); exit(0) }
  }
}
let a = NSApplication.shared, d = D(), w = WKWebView(frame: .init(x: 0, y: 0, width: 300, height: 300))
w.navigationDelegate = d; w.load(URLRequest(url: URL(string: "http://localhost:8799/")!)); a.run()
