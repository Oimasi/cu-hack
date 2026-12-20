import json
from io import BytesIO
from urllib.error import HTTPError, URLError

import pytest

import interpret


@pytest.fixture
def gateway(monkeypatch):
    monkeypatch.setenv('METRAZH_PROVIDER', 'cliproxy')
    monkeypatch.setenv('METRAZH_EMERGENCY_DSLAB', '1')
    monkeypatch.setenv('CLIPROXY_API_KEY', 'primary-key')
    monkeypatch.setenv('DSLAB_API_KEY', 'backup-key')
    monkeypatch.setenv('DSLAB_MODEL', 'other')
    monkeypatch.setattr(interpret, '_calls', interpret.deque())
    calls, replies = [], []

    def send(request, timeout):
        calls.append((request, timeout))
        result = replies.pop(0)
        if isinstance(result, int):
            raise HTTPError(request.full_url, result, 'private', {}, None)
        if isinstance(result, Exception):
            raise result
        return BytesIO(result)

    monkeypatch.setattr(interpret, 'urlopen', send)
    return calls, replies


def ask(image=None):
    source = interpret.Description.model_construct(text='private', image=image)
    return interpret._request(source, 'prompt', timeout=20, tokens=900)


@pytest.mark.parametrize('error', [401, 403, 429, 500, 503, URLError(ConnectionRefusedError()), ConnectionRefusedError()])
@pytest.mark.parametrize('image', [None, 'data:image/png;base64,private'])
def test_fallback_then_recovery(gateway, error, image, caplog):
    calls, replies = gateway
    replies.extend([error, b'{"choices":[{"message":{"content":"{}"}}]}',
                    b'{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"{}"}]}]}'])
    assert ask(image) == ask() == {}
    primary, (backup, timeout), recovered = calls
    assert primary[0].full_url == recovered[0].full_url == 'http://127.0.0.1:18317/v1/responses'
    assert backup.full_url == 'https://api.dslab.tech/v1/chat/completions'
    assert backup.get_header('Authorization') == 'Bearer backup-key'
    assert 5 <= timeout <= 20
    body = json.loads(backup.data)
    assert (body['model'], body['reasoning_effort'], body['max_tokens']) == ('gpt-6.3-astra', 'low', 900)
    content = body['messages'][1]['content']
    assert content[0]['text'] == 'private'
    if image:
        assert content[1]['image_url']['url'] == image
    assert 'dslab' in caplog.text.lower() and 'private' not in caplog.text and '-key' not in caplog.text
    assert len(interpret._calls) == 2


@pytest.mark.parametrize('error', [400, 408, 422, TimeoutError(), URLError(TimeoutError()), b'bad', b'{}'])
def test_no_retry(gateway, error):
    calls, replies = gateway
    replies.append(error)
    with pytest.raises(interpret.HTTPException):
        ask()
    assert len(calls) == 1


@pytest.mark.parametrize('missing', ['METRAZH_EMERGENCY_DSLAB', 'DSLAB_API_KEY', 'budget'])
def test_requires_opt_in_key_and_time(gateway, monkeypatch, missing):
    calls, replies = gateway
    if missing == 'budget':
        monkeypatch.setattr(interpret, 'monotonic', iter([0, 18]).__next__)
    else:
        monkeypatch.delenv(missing)
    replies.append(503)
    with pytest.raises(interpret.HTTPException):
        ask()
    assert len(calls) == 1


def test_backup_failure_is_final(gateway):
    calls, replies = gateway
    replies.extend([503, 429])
    with pytest.raises(interpret.HTTPException) as exc:
        ask()
    assert exc.value.status_code == 429 and len(calls) == 2
