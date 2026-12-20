import json
from io import BytesIO
from urllib.error import HTTPError

import pytest
from fastapi import HTTPException

import interpret


@pytest.fixture
def source(monkeypatch):
    monkeypatch.setenv('METRAZH_PROVIDER', 'openai')
    monkeypatch.setenv('OPENAI_API_KEY', 'fake-secret')
    monkeypatch.setenv('DSLAB_API_KEY', 'other-fake')
    monkeypatch.setattr(interpret, '_calls', interpret.deque())
    monkeypatch.setattr(interpret, 'urlopen', lambda *a, **kw: pytest.fail('Unexpected request'))
    return interpret.Description(text='Студия 6x4 м')


def response(text, status='completed', kind='output_text'):
    output = [{'type': 'reasoning'}, {'type': 'message', 'content': [{'type': kind, 'text': text}]}]
    return BytesIO(json.dumps({'status': status, 'output': output}).encode())


@pytest.mark.parametrize('image', [None, 'data:image/jpeg;base64,/9j/'])
def test_responses(monkeypatch, source, image):
    def reply(request, *, timeout):
        assert request.full_url == 'https://api.openai.com/v1/responses'
        assert request.get_header('Authorization') == 'Bearer fake-secret'
        assert 'Authorization' not in request.headers
        data = json.loads(request.data)
        assert data['model'] == 'gpt-6.3-astra' and data['reasoning'] == {'effort': 'low'}
        assert data['text']['format']['type'] == 'json_object' and not data['store']
        assert data['max_output_tokens'] == 900 and timeout == 10
        parts = [{'type': 'input_text', 'text': source.text}]
        if image:
            parts.append({'type': 'input_image', 'image_url': image})
        assert data['input'] == [{'role': 'user', 'content': parts}]
        return response('{"questions":[]}')

    monkeypatch.setattr(interpret, 'urlopen', reply)
    assert interpret.clarify(interpret.Description(text=source.text, image=image)).questions == []


@pytest.mark.parametrize('args', [('[]',), ('bad',), ('{}', 'incomplete'), ('{}', 'completed', 'refusal'), ('{}',)])
def test_invalid_plan(monkeypatch, source, args):
    monkeypatch.setattr(interpret, 'urlopen', lambda *a, **kw: response(*args))
    with pytest.raises(HTTPException) as error:
        interpret.extract(source)
    assert error.value.status_code == 502


def test_local_gateway(monkeypatch, source):
    monkeypatch.setenv('METRAZH_PROVIDER', 'cliproxy')
    monkeypatch.setenv('CLIPROXY_API_KEY', 'local-only')

    def reply(request, **kwargs):
        assert request.full_url == 'http://127.0.0.1:18317/v1/responses'
        assert request.get_header('Authorization') == 'Bearer local-only'
        data = json.loads(request.data)
        assert data['model'] == 'gpt-6.3-astra' and data['reasoning']['effort'] == 'low'
        return response('{"questions":[]}')

    monkeypatch.setattr(interpret, 'urlopen', reply)
    assert interpret.clarify(source).questions == []
    monkeypatch.delenv('CLIPROXY_API_KEY')
    with pytest.raises(HTTPException) as error:
        interpret.clarify(source)
    assert error.value.status_code == 503


def test_no_fallback(monkeypatch, source):
    monkeypatch.delenv('OPENAI_API_KEY')
    with pytest.raises(HTTPException) as error:
        interpret.extract(source)
    assert error.value.status_code == 503


def test_shared_limit(monkeypatch, source):
    def reject(request, **kw):
        assert request.full_url == 'https://api.openai.com/v1/responses'
        raise HTTPError(request.full_url, 401, 'fake-secret', {}, None)

    monkeypatch.setattr(interpret, 'urlopen', reject)
    for _ in range(15):
        with pytest.raises(HTTPException) as error:
            interpret.extract(source)
        assert error.value.status_code == 502 and 'fake-secret' not in str(error.value.detail)
    monkeypatch.delenv('METRAZH_PROVIDER')
    with pytest.raises(HTTPException) as error:
        interpret.extract(source)
    assert error.value.status_code == 429
