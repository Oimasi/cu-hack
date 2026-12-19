import hmac
import unittest

from hook import decision


class WebhookTest(unittest.TestCase):
    def test_only_signed_main_pushes(self):
        for branch in ('main', 'feature'):
            body = ('{"ref":"refs/heads/%s"}' % branch).encode()
            signature = 'sha256=' + hmac.digest(b'key', body, 'sha256').hex()
            self.assertEqual(decision(b'key', body, signature, 'push'), 202 if branch == 'main' else 204)
            self.assertEqual(decision(b'key', body, signature, 'ping'), 204)
            self.assertEqual(decision(b'key', body + b' ', signature, 'push'), 403)
