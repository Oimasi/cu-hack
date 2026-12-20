from time import monotonic

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import interpret
import solver
from geometry import validate
from test_preferences import apartment
from wish_language import router


@pytest.fixture
def plan(monkeypatch):
    monkeypatch.setattr(interpret, '_request', lambda *a, **kw: pytest.fail('Unexpected provider call'))
    data = apartment(['desk'])
    data['wishes'] = []
    data['furniture'][1:3] = [dict(id='bed', name='Двуспальная кровать', size=[160, 200], required=True)]
    return data


def post(plan, text):
    app = FastAPI()
    app.include_router(router)
    with TestClient(app) as client:
        return client.post('/api/wishes', json={'text': text, 'apartment': plan})


def test_real_two_rooms(plan):
    result = post(plan, 'в одной из комнат по минимуму мебели сделай').json()
    assert 'кровать' in result['message'].lower()
    plan['wishes'] = result['wishes']
    wish, = plan['wishes']
    assert (wish['type'], wish['items']) == ('exclusive_room', ['bed'])
    layout = solver.place(plan, 'base', {}, monotonic() + 2, validate)
    report = validate(plan, 'base', layout)
    assert report['valid'] and report['wishes'][0]['met'], report


@pytest.mark.parametrize('text,types', [
    ('Сделай минимум мебели в одной комнате!', ['exclusive_room']),
    ('Оставь одну из комнат почти пустой', ['exclusive_room']),
    ('В одной комнате оставь как можно меньше мебели, а стол у окна', ['exclusive_room', 'near_window']),
    ('стол у окна, кровать и стол в разных комнатах', ['near_window', 'separate']),
    ('Кровать и шкаф вместе; поставь стол к окну', ['same_room', 'near_window']),
    ('Отдельная комната для кровати', ['exclusive_room']),
])
def test_local(plan, text, types):
    wishes = post(plan, text).json()['wishes']
    assert [w['type'] for w in wishes] == types
    assert len({w['id'] for w in wishes}) == len(types)


def test_optional_bed_is_not_selected(plan):
    plan['furniture'][1]['required'] = False
    result = post(plan, 'в одной комнате мебели по минимуму').json()
    assert result['wishes'][0]['items'] == ['desk']


def test_no_partial_success(plan, monkeypatch):
    monkeypatch.setattr(interpret, '_request', lambda *a, **kw: {'wishes': [], 'missed': ['фонтан']})
    response = post(plan, 'стол у окна, добавь фонтан')
    assert response.status_code == 422 and 'фонтан' in response.json()['detail']['message']


@pytest.mark.parametrize('item,missed,status', [('desk', [], 200), ('unknown', [], 422), ('desk', ['фонтан'], 422)])
def test_free_text(plan, monkeypatch, item, missed, status):
    def request(source, prompt, **kwargs):
        assert 'дневной свет' in source.text
        return {'wishes': [{'id': 'w', 'items': [item], 'type': 'near_window'}], 'missed': missed}

    monkeypatch.setattr(interpret, '_request', request)
    text = 'Нужен дневной свет для работы' + (', добавь фонтан' if missed else '')
    assert post(plan, text).status_code == status
