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
    'https://127.0.0.1/product/a', URL + '/../../admin', URL + '%0a',
    'https://ozon.ru.evil/product/12/', 'https://wb.ru/catalog/0/detail.aspx',
    'https://market.yandex.ru/redirect/12', 'https://lenta.com/product/%2e%2e/',
    'https://basket-15.wbbasket.ru/vol2356/part235627/235627995/info/ru/card.json'])
def test_invalid_link_never_requested(monkeypatch, url):
    monkeypatch.setattr(market, '_load', lambda path: pytest.fail(path))
    response = client.post('/api/product', json={'url': url})
    assert response.status_code == 422 and response.json()['detail']['message']


def test_card(monkeypatch):
    data = {'@type': 'Product', 'name': 'Стол', 'sku': '033',
            'image': ['https://cdn.servicecdn.ru/photo.jpg'],
            'offers': {'price': '34990.00', 'priceCurrency': 'RUB'}}

    def fetch(url, deadline):
        assert url == URL
        return (f'<script type="application/ld+json">{json.dumps(data)}</script>'
                '<div><span>Размеры: </span><span>Длина 120 см</span>'
                '<span>Ширина 60 см</span><span>Высота 75,5 см</span></div>'
                '<div>Спальное место: Длина 200 см</div>'), url

    monkeypatch.setattr(market, '_request', fetch)
    response = client.post('/api/product', json={'url': URL + '/?utm=x#test'})
    assert response.json() == dict(url=URL, name='Стол', image=data['image'][0],
                                   sku='033', width=120, depth=60, height=75.5, price=34990, partial=False)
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
            body.getheader = lambda key: 'https://localhost/product/desk'
            return body

        def close(self):
            pass

    monkeypatch.setattr(market, 'MAX_BYTES', 4096)
    monkeypatch.setattr(market, 'HTTPSConnection', lambda *a, **kw: Connection())
    response = client.post('/api/product', json={'url': URL})
    assert response.status_code == 502 and response.json()['detail']['message']
    assert calls == [('GET', '/product/desk')]


def test_wb_enrichment(monkeypatch):
    def fetch(url):
        assert url == 'https://basket-15.wbbasket.ru/vol2356/part235627/235627995/info/ru/card.json'
        return json.dumps({'nm_id': 235627995, 'imt_name': 'Стол'})

    monkeypatch.setattr(market, '_fetch_wb', fetch)
    card = client.post('/api/product', json={'url': 'https://wb.ru/catalog/235627995/detail.aspx'}).json()
    assert card['name'] == 'Стол' and card['sku'] == '235627995'
    assert card['partial'] and card['price'] is None


@pytest.mark.parametrize('url,html', [
    ('https://www.ozon.ru/product/stol-123/', '<script type="application/ld+json">{"@type":"Product","name":"Стол"}</script>'),
    ('https://market.yandex.ru/card/chair/123', '<h1>Стол</h1>'),
    ('https://lenta.com/product/stol-123/', '<h1 automation-id="product-page-name-title">Стол</h1>'),
    ('https://www.vseinstrumenti.ru/product/stol-123/', '<h1 data-qa="get-product-title">Стол</h1>'),
])
def test_partial_cards(monkeypatch, url, html):
    monkeypatch.setattr(market, '_request', lambda target, deadline: (html, target))
    card = client.post('/api/product', json={'url': url}).json()
    assert card['url'] == url and card['name'] == 'Стол'
    assert card['partial'] and card['price'] is None
