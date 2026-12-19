import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path


def decision(secret, body, signature, event):
    expected = 'sha256=' + hmac.digest(secret, body, 'sha256').hex()
    if not hmac.compare_digest(expected.encode(), signature.encode()):
        return 403
    if event == 'push' and json.loads(body).get('ref') == 'refs/heads/main':
        return 202
    return 204


class Hook(BaseHTTPRequestHandler):
    def do_POST(self):
        size = int(self.headers.get('Content-Length', '0'))
        if not 0 < size <= 25 * 1024 * 1024:
            return self.send_error(413)
        body = self.rfile.read(size)
        event = self.headers.get('X-GitHub-Event')
        status = decision(secret, body, self.headers.get('X-Hub-Signature-256', ''), event)
        if status == 202:
            Path('/srv/cu-hack/pending').touch()
        self.reply(status)

    def reply(self, status):
        self.send_response(status)
        self.end_headers()


if __name__ == '__main__':
    secret = (Path(os.environ['CREDENTIALS_DIRECTORY']) / 'hook').read_bytes().strip()
    HTTPServer(('127.0.0.1', 18261), Hook).serve_forever()
