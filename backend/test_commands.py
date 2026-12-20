from fastapi.testclient import TestClient

import interpret
from main import app


def example():
    return dict(text='кровать в общую комнату поставь', variant='base',
                apartment=dict(id='a', name='Квартира', outline=[[0,0],[900,0],[900,500],[0,500]],
                    entry=[100,0,190,0], windows=[[600,500,800,500]], wishes=[],
                    walls=[dict(id='w', line=[350,0,350,500], door=[350,100,350,190], load_bearing=True)],
                    furniture=[dict(id='B',name='Кровать',size=[160,200],required=True),
                               dict(id='S',name='Диван',size=[180,90],required=True)]),
                plan=dict(items=[dict(id='B',x=80,y=300,angle=180),dict(id='S',x=700,y=0,angle=0)]))


def test_common_room(monkeypatch):
    body = example()
    monkeypatch.setattr(interpret, '_request', lambda *a, **kw: dict(action='common', item=1))
    for path in ['/api/edit', '/api/command']:
        response = TestClient(app).post(path, json=body)
        assert response.status_code == 200
        data = response.json()
        bed, sofa = data['plan']['items']
        assert data['report']['valid'] and bed['id'] == 'B' and bed['x'] >= 350
        assert sofa == body['plan']['items'][1]


def test_reject_invented_move(monkeypatch):
    for intent in [dict(action='common',item=42), dict(action='common',item=1,x=900)]:
        monkeypatch.setattr(interpret, '_request', lambda *a, **kw: intent)
        assert TestClient(app).post('/api/edit', json=example()).status_code == 502
