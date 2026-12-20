import json
from io import BytesIO

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import market

app = FastAPI()
app.include_router(market.router)
client = TestClient(app)
URL = 'https://www.divan.ru/product/desk'


@pytest.mark.parametrize('url', [None, 42, 'http://divan.ru/product/a',
    'https://user@divan.ru/product/a', 'https://divan.ru@localhost/product/a',
    'https://www.divan.ru.evil.org/product/a', 'https://divan.ru:444/product/a',
    'https://127.0.0.1/product/a', URL + '/../../admin', URL + '%0a'])
def test_invalid_link_never_requested(monkeypatch, url):
    monkeypatch.setattr(market, '_fetch', lambda path: pytest.fail(path))
    response = client.post('/api/product', json={'url': url})
    assert response.status_code == 422 and response.json()['detail']['message']


def test_card(monkeypatch):
    data = {'@type': 'Product', 'name': 'Стол', 'sku': '033',
            'image': ['https://cdn.servicecdn.ru/photo.jpg'],
            'offers': {'price': '34990.00', 'priceCurrency': 'RUB'}}

    def fetch(path):
        assert path == '/product/desk'
        return (f'<script type="application/ld+json">{json.dumps(data)}</script>'
                '<div><span>Размеры: </span><span>Длина 120 см</span>'
                '<span>Ширина 60 см</span><span>Высота 75,5 см</span></div>'
                '<div>Спальное место: Длина 200 см</div>')

    monkeypatch.setattr(market, '_fetch', fetch)
    response = client.post('/api/product', json={'url': URL + '/?utm=x#test'})
    assert response.json() == dict(url=URL, name='Стол', image=data['image'][0],
                                   sku='033', width=120, depth=60, height=75.5, price=34990)
    other = dict(data, url=URL + '-other')
    bed_variant = dict(data, name='Кровать', url=URL,
                       offers={'price': 100, 'priceCurrency': 'USD'}, image=[])
    data = {'@type': 'ProductGroup', 'hasVariant': [other, bed_variant]}
    bed = client.post('/api/product', json={'url': URL}).json()
    assert (bed['width'], bed['depth'], bed['price'], bed['image']) == (60, 120, None, None)


@pytest.mark.parametrize('status,size', [(302, 0), (200, 4097), (200, 0)])
def test_bad_upstream(monkeypatch, status, size):
    calls = []

    class Connection:
        def request(self, method, path):
            calls.append((method, path))

        def getresponse(self):
            body = BytesIO(b'x' * size)
            body.status = status
            return body

        def close(self):
            pass

    monkeypatch.setattr(market, 'MAX_BYTES', 4096)
    monkeypatch.setattr(market, 'HTTPSConnection', lambda *a, **kw: Connection())
    response = client.post('/api/product', json={'url': URL})
    assert response.status_code == 502 and response.json()['detail']['message']
    assert calls == [('GET', '/product/desk')]
