from retail import parse

LENTA = 'https://lenta.com/product/stol-skladnojj-ftab-01-kitajj-529879/'
VI = 'https://www.vseinstrumenti.ru/product/kompyuternyj-stol-alyans-mebel-s-2-vertikalnymi-yaschikami-1200h600h750-belyj-832461-20661626/'


def test_lenta():
    page = '''<h1 automation-id="product-page-name-title"><span>Стол ACTIWELL</span></h1>
    <span automation-id="product-main-price"><span automation-id="view-price-rubles">1&nbsp;299</span>
    <span automation-id="view-price-kopecks">09</span><span>₽</span></span>
    <lu-product-characteristics><span>Размер</span><!----><span>80x60x68см</span>
    <span>Артикул</span><span>529879</span></lu-product-characteristics>'''
    assert parse(page, LENTA) == dict(name='Стол ACTIWELL', sku='529879', price=1299.09,
                                     width=80, depth=60, height=68)
    for wrong in ['Вес', 'Размер упаковки']:
        assert 'width' not in parse(page.replace('Размер', wrong), LENTA)
    assert 'width' not in parse(page.replace('68см', '68/70см'), LENTA)


def test_tools():
    page = '''<meta property="og:image" content="https://cdn.vseinstrumenti.ru/images/table.jpg">
    <h1 data-qa="get-product-title"><!--[-->Стол &amp; ящики<!--]--></h1>
    <div data-qa="product-code"> Код товара: <span>41000561</span></div>
    <p data-qa="price-now"><!--[-->11 046 ₽<!--]--></p>
    <div data-qa="product-card-characteristics">'''
    for label, value in [('Ширина', '1200 мм'), ('Глубина', '60 см'), ('Высота', '750 мм'), ('Вес нетто', '30 кг')]:
        page += f'<span data-qa="specification-item-name">{label}</span><div data-qa="specification-item-value"><a>{value}</a></div>'
    page += '</div><h3>Информация об упаковке</h3><span>Ширина</span><span>300 мм</span>'
    assert parse(page, VI) == dict(name='Стол & ящики', sku='41000561', price=11046,
                                  image='https://cdn.vseinstrumenti.ru/images/table.jpg',
                                  width=120, depth=60, height=75)
    assert parse('<title>Captcha</title>' + page, VI) == {}
    assert 'price' not in parse(page.replace('<p ', 'Нет в наличии, последняя цена<p '), VI)
    assert parse(page, LENTA) == {}
