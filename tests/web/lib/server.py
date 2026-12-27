"""測試用的網站伺服器。用法：python3 server.py 網站資料夾 [埠號] [拿來代替首頁的頁面]"""
import functools, http.server, os, sys

root = os.path.abspath(sys.argv[1])
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8813
page = sys.argv[3] if len(sys.argv) > 3 else ""


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def translate_path(self, path):
        full = super().translate_path(path)
        if page and full in (root, root + "/", os.path.join(root, "index.html")):
            return os.path.join(root, page)
        return full

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=root)).serve_forever()
