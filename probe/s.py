import http.server,time
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(s): s.r(b'<html>ok')
    def do_POST(s): time.sleep(int(s.path[1:])); s.r(b'{}')
    def r(s,b): s.send_response(200); s.send_header('Content-Type','text/html'); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b)
http.server.ThreadingHTTPServer(('127.0.0.1',8799),H).serve_forever()
