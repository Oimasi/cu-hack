import json

from ozon_wb import enrich, parse

WB = 'https://www.wildberries.ru/catalog/235627995/detail.aspx?targetUrl=SN'
OZON = 'https://www.ozon.ru/product/stol-1698150528/?short=zJaA7a5'


def test_wb_card():
    base = 'https://basket-15.wbbasket.ru/vol2356/part235627/235627995/'

    def fetch(url):
        assert url == base + 'info/ru/card.json'
        return json.dumps({'nm_id': 235627995, 'imt_name': 'Стол детский письменный',
                           'media': {'photo_count': 15}, 'options': [
                               {'name': 'Высота упаковки', 'value': '9 см'},
                               {'name': 'Высота предмета', 'value': '75.3 см'},
                               {'name': 'Ширина предмета', 'value': '65.8 см'},
                               {'name': 'Длина предмета', 'value': '52.8 см'},
                               {'name': 'Ширина упаковки', 'value': '57 см'}]})

    assert enrich(WB, fetch) == dict(name='Стол детский письменный', sku='235627995',
                                     image=base + 'images/big/1.webp', width=65.8, depth=52.8, height=75.3)
    assert enrich(OZON, fetch) == {}
    assert parse('{"nm_id": 1, "imt_name": "Other"}', WB) == {}


def test_ozon_html():
    page = '''<script type="application/ld+json">{"@type":"Product","name":"Стол",
        "offers":{"price":"12 345,50","priceCurrency":"RUB"},
        "image":["https://ir.ozone.ru/a.jpg"]}</script>
        <dl><dt>Ширина, см</dt><dd><span>100</span></dd></dl>
        <dl><dt>Глубина, мм</dt><dd>550</dd></dl>
        <dl><dt>Высота упаковки, см</dt><dd>90</dd></dl>'''
    assert parse(page, OZON) == dict(name='Стол', sku='1698150528', width=100, depth=55,
                                    image='https://ir.ozone.ru/a.jpg', price=12345.5)
    assert 'price' not in parse(page.replace('RUB', 'KZT'), OZON)
    assert parse('<title>Captcha</title>', OZON) == {}
