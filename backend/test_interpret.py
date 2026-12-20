import json
from io import BytesIO
from urllib.error import URLError

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

import interpret
import main
from interpret import Description, extract


@pytest.fixture(autouse=True)
def reset_calls(monkeypatch):
    monkeypatch.setenv('METRAZH_PROVIDER', 'dslab')
    monkeypatch.setattr(interpret, '_calls', interpret.deque())


def test_invalid_sources():
    for data in ({}, {'text': '   '}, {'image': 'https://example.org/a.jpg'},
                 {'image': 'data:image/png;base64,Zm9v'}):
        with pytest.raises(ValidationError):
            Description(**data)


def test_missing_key(monkeypatch):
    monkeypatch.delenv('DSLAB_API_KEY', raising=False)
    with pytest.raises(HTTPException) as error:
        extract(Description(text='Спальня с окном'))
    assert error.value.status_code == 503


@pytest.mark.parametrize('image,override,model', [
    (None, None, 'gpt-6.2-sol'),
    ('data:image/jpeg;base64,/9j/', None, 'gpt-6-luna'),
    (None, 'custom', 'custom'),
])
def test_extract_plan(monkeypatch, image, override, model):
    monkeypatch.setenv('DSLAB_API_KEY', 'test-key')
    monkeypatch.setenv('DSLAB_MODEL', override or '')
    plan = {
        'name': 'Студия', 'outline': [[0, 0], [600, 0], [600, 400], [0, 400]],
        'entry': [40, 0, 130, 0], 'windows': [[220, 400, 400, 400]], 'walls': [],
        'furniture': [{'id': 'd', 'name': 'Стол', 'size': [120, 60], 'required': True}],
        'wishes': [{'id': 'p1', 'type': 'near_window', 'items': ['d']}],
    }

    def reply(request, *, timeout):
        assert json.loads(request.data)['model'] == model
        assert request.full_url == 'https://api.dslab.tech/v1/chat/completions'
        assert 'Authorization' not in request.headers
        assert request.get_header('Authorization') == 'Bearer test-key'
        return BytesIO(json.dumps({'choices': [{'message': {'content': json.dumps(plan)}}]}).encode())

    monkeypatch.setattr(interpret, 'urlopen', reply)
    source = Description(text='Студия 6x4 м, стол у окна', image=image)
    apartment = extract(source)
    assert apartment.id
    assert apartment.model_dump(exclude={'id'}) == plan
    if image or override:
        return
    source = Description(text='Комната 6х4, два стола у окна, без утреннего света на кровати, красная стена')
    plan['furniture'].extend([dict(plan['furniture'][0], id='d2'),
                              {'id': 'b', 'name': 'Кровать', 'size': [160, 200], 'required': True}])
    plan['wishes'].append({'id': 'p2', 'type': 'near_window', 'items': ['d2']})
    plan['warnings'] = ['Свет утром не проверяется.', 'Красный цвет стены не задан.', 'Столы приняты 120×60 см.']
    result = main.interpret(source)
    assert result.warnings[:-1] == plan['warnings']
    assert [wish.items for wish in result.apartment.wishes] == [['d'], ['d2']]
    for invalid in ('строка', [{}], ['x' * 241], ['x'] * 33):
        plan['warnings'] = invalid
        with pytest.raises(HTTPException) as error:
            extract(source)
        assert error.value.detail['code'] == 'invalid_plan'


def test_wrapped_provider_timeout(monkeypatch):
    monkeypatch.setenv('DSLAB_API_KEY', 'test-key')

    def timed_out(*args, **kwargs):
        raise URLError(TimeoutError())

    monkeypatch.setattr(interpret, 'urlopen', timed_out)
    with pytest.raises(HTTPException) as error:
        extract(Description(text='Спальня с окном'))
    assert (error.value.status_code, error.value.detail['code']) == (504, 'timeout')


def test_invalid_provider_plan(monkeypatch):
    monkeypatch.setenv('DSLAB_API_KEY', 'test-key')
    for content in (None, '{', '{"error":"not_apartment"}'):
        reply = json.dumps({'choices': [{'message': {'content': content}}]}).encode()
        monkeypatch.setattr(interpret, 'urlopen', lambda *args, **kwargs: BytesIO(reply))
        with pytest.raises(HTTPException) as error:
            extract(Description(text='Спальня с окном'))
        assert (error.value.status_code, error.value.detail['code']) == (502, 'invalid_plan')
