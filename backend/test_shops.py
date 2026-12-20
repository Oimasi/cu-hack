from shops import parse

URL = 'https://market.yandex.ru/card/chair/4388312438'


def test_market_card():
    page = '''<title>Яндекс Маркет</title><script type="application/ld+json">bad</script>
    <script type="application/ld+json">{"@type":"Product","name":"Стул","sku":"5812445604",
    "image":[{"url":"//avatars.mds.yandex.net/photo"}],"offers":{"@type":"Offer",
    "price":5881,"priceCurrency":"RUB"}}</script>
    <span>Высота сиденья</span><span>47 см</span><span>Высота</span><span>100 см</span>
    <span>Ширина</span><div></div><span>40 см</span><span>Глубина</span><span>410 мм</span>'''
    assert parse(page, URL) == dict(name='Стул', sku='5812445604', price=5881,
                                   image='https://avatars.mds.yandex.net/photo',
                                   width=40, depth=41, height=100)


def test_graph_and_units():
    page = '''<script type='application/ld+json'>{"@graph":[{"@type":"Product","name":"Стол",
    "width":{"value":1.2,"unitCode":"MTR"},"additionalProperty":[
    {"name":"Вес","value":"3 кг"},{"name":"Длина упаковки","value":"200 см"},
    {"name":"Высота, мм","value":755}],"offers":[{"price":12,"priceCurrency":"USD"}]}]}</script>'''
    assert parse(page, URL) == dict(name='Стол', width=120, height=75.5)


def test_meta_and_package():
    page = '''<meta property="og:title" content="Кресло &amp; пуф">
    <meta itemprop="price" content="12 399,90"><meta itemprop="priceCurrency" content="RUB">
    <meta property="og:image" content="javascript:alert(1)"><script>document.write('Ширина 90 см')</script>
    <dt>Вес</dt><dd>18 кг</dd><h3>Габариты упаковки</h3><dt>Ширина</dt><dd>100 см</dd>'''
    assert parse(page, URL) == dict(name='Кресло & пуф', price=12399.9)
    assert parse('<title>Ой!</title>Подтвердите, что вы не робот' + page, URL) == {}


def test_linked_offer():
    page = '''<script type="application/ld+json">{"@graph":[
    {"@type":"Product","name":"Пуф","offers":{"@id":"#price"}},
    {"@type":"AggregateOffer","@id":"#price","priceCurrency":"RUB","lowPrice":"900"}]}</script>'''
    assert parse(page, URL) == {'name': 'Пуф', 'price': 900}
