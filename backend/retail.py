import re
from html import unescape
from urllib.parse import urlsplit


def _text(markup: str) -> str:
    return ' '.join(unescape(re.sub(r'<[^>]*>', '', markup)).split())


def _cm(number: str, unit: str) -> float:
    return float(number.replace(',', '.')) / (10 if unit == 'мм' else 1)


def parse(page: str, url: str) -> dict:
    host = urlsplit(url).hostname
    lenta = host == 'lenta.com'
    if not lenta and host != 'www.vseinstrumenti.ru':
        return {}
    if re.search(r'<title[^>]*>[^<]*(?:captcha|капча|не робот|доступ ограничен|access denied)', page, re.I):
        return {}
    marker = 'automation-id="product-page-name-title"' if lenta else 'data-qa="get-product-title"'
    heading = re.search(r'<h1\b[^>]*' + marker + r'[^>]*>(.{1,2000}?)</h1>', page, re.S)
    if not heading or not (name := _text(heading[1])):
        return {}
    result = {'name': name}
    cdn = 'cdn.api.lenta.com' if lenta else 'cdn.vseinstrumenti.ru'
    image = re.search(r'<meta\b[^>]*property="og:image"[^>]*content="([^"\s]+)"', page)
    if image and image[1].startswith(f'https://{cdn}/'):
        result['image'] = unescape(image[1])

    body = page[heading.end():]
    if lenta:
        block = page.partition('<lu-product-characteristics')[2].partition('</lu-product-characteristics>')[0]
        fields = dict(re.findall(r'<span\b[^>]*>\s*([^<>]+?)\s*</span>\s*(?:<!---->)?\s*<span\b[^>]*>([^<>]+)</span>', block))
        sku = fields.get('Артикул', '').strip()
        if not sku:
            article = re.search(r'Арт\.\s*(\d+)\s*$', _text(page[max(0, heading.start()-12000):heading.start()]))
            if article:
                sku = article[1]
        size = _text(fields.get('Размер', fields.get('Размер/Формат', ''))).lower()
        number = r'(\d{1,5}(?:[.,]\d{1,2})?)'
        match = re.fullmatch(r'\s*[xх×]\s*'.join([number] * 3) + r'\s*(мм|см)', size)
        if match:
            for key, value in zip(('width', 'depth', 'height'), match.groups()[:3]):
                result[key] = _cm(value, match[4])
        main = body.partition('automation-id="product-main-price"')[2][:2000].partition('</lui-view-price>')[0]
        rubles = re.search(r'automation-id="view-price-rubles"[^>]*>([^<]+)', main)
        cents = re.search(r'automation-id="view-price-kopecks"[^>]*>(\d{2})<', main)
        price = ''
        if rubles and '₽' in main:
            price = _text(rubles[1]) + '.' + (cents[1] if cents else '00')
    else:
        code = re.search(r'data-qa="product-code"[^>]*>\s*Код товара:\s*<span>(\d+)</span>', body)
        sku = code[1] if code else ''
        offer = body.partition('data-qa="price-now"')
        main = offer[2][:500].partition('>')[2].partition('</p>')[0]
        if 'последняя цена' in offer[0][-1500:].lower():
            main = ''
        price = _text(main).removesuffix('₽').strip() if '₽' in main else ''
        block = body.partition('data-qa="product-card-characteristics"')[2].partition('<h3')[0]
        labels = {'Ширина': 'width', 'Глубина': 'depth', 'Высота': 'height'}
        for item in block.split('data-qa="specification-item-name"')[1:]:
            label = _text(item.partition('>')[2].partition('</span>')[0])
            value = item.partition('data-qa="specification-item-value"')[2].partition('>')[2].partition('</div>')[0]
            match = re.fullmatch(r'(\d{1,5}(?:[.,]\d{1,2})?)\s*(мм|см)', _text(value))
            if label in labels and match:
                result[labels[label]] = _cm(*match.groups())
    if re.fullmatch(r'\d{1,20}', sku):
        result['sku'] = sku
    price = price.replace(' ', '').replace(',', '.')
    if re.fullmatch(r'\d{1,12}(?:\.\d{1,2})?', price):
        result['price'] = float(price)
    return result
