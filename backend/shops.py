import json
import re
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit


def _items(value):
    return [v for v in (value if isinstance(value, list) else [value]) if isinstance(v, dict)]


class _Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta = {}
        self.nodes = []
        self.text = []
        self.mode = ''

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('script', 'style', 'noframes', 'h1', 'title'):
            self.mode = 'json' if tag == 'script' and (a.get('type') or '').split(';')[0].lower() == 'application/ld+json' else tag
        if tag in ('meta', 'link'):
            key = a.get('property') or a.get('itemprop') or a.get('name')
            value = a.get('content') or a.get('href')
            if key and value:
                self.meta.setdefault(key.lower(), value.strip())

    def handle_endtag(self, tag):
        if tag == self.mode or tag == 'script':
            self.mode = ''

    def handle_data(self, data):
        if self.mode == 'json':
            try:
                for node in _items(json.loads(data)):
                    self.nodes.extend([node] + _items(node.get('@graph')) + _items(node.get('mainEntity')))
            except (ValueError, RecursionError):
                pass
        elif self.mode not in ('script', 'style', 'noframes') and data.strip():
            value = ' '.join(data.split())
            if self.mode:
                self.meta[self.mode] = (self.meta.get(self.mode, '') + ' ' + value).strip()
            self.text.append(value)


_AXES = {'ширина': 'width', 'глубина': 'depth', 'длина': 'depth', 'высота': 'height'}
_UNITS = {'мм': .1, 'mm': .1, 'mmt': .1, 'см': 1, 'cm': 1, 'cmt': 1, 'м': 100, 'm': 100, 'mtr': 100}


def _dimension(result, label, value, unit=''):
    key, _, suffix = str(label).lower().partition(',')
    key = _AXES.get(key.strip(), key.strip())
    if key not in ('width', 'depth', 'height') or key in result:
        return
    if isinstance(value, dict):
        unit = value.get('unitCode') or value.get('unitText')
        value = value.get('value')
    match = re.fullmatch(r'(\d{1,5}(?:[.,]\d{1,4})?)\s*([a-zа-я]*)\.?', str(value).strip().lower())
    if match:
        factor = _UNITS.get(match[2] or str(unit or suffix).strip().lower())
        if factor and (cm := float(match[1].replace(',', '.')) * factor) > 0:
            result[key] = round(cm, 4)


def _specs(result, text):
    for i, line in enumerate(text):
        if len(line) > 120:
            continue
        if re.match(r'^(?:упаковка|(?:габариты|размеры|вес и габариты|информация об) .*упаковк)', line, re.I):
            break
        match = re.fullmatch(r'(ширина|глубина|длина|высота)(?: (?:товара|изделия))?(?:, *(мм|см|м))?[: ]*(.*)', line, re.I)
        if match:
            value = match[3] or (text[i+1] if i+1 < len(text) else '')
            _dimension(result, match[1], value, match[2])
        elif line.lower().rstrip(':') in ('артикул маркета', 'артикул') and i+1 < len(text):
            if re.fullmatch(r'[\w.-]{1,80}', text[i+1]):
                result.setdefault('sku', text[i+1])


def parse(page: str, url: str) -> dict:
    doc = _Page()
    doc.feed(page)
    doc.close()
    m = doc.meta
    if m.get('title', '').lower() in ('ой!', 'just a moment...', 'вы не робот?'):
        return {}
    if re.search(r'вы не робот|я не робот|проверка браузера|captcha|капча|доступ ограничен|are you a robot',
                 ' '.join(doc.text[:40] + [m.get('og:title', '')]), re.I):
        return {}

    products = [n for n in doc.nodes if n.get('@type') == 'Product']
    item = next((p for p in products if p.get('url') == url), products[0] if products else {})
    result = {}
    name = item.get('name') or m.get('og:title') or m.get('h1') or m.get('twitter:title') or m.get('name')
    if isinstance(name, str) and name.strip():
        result['name'] = name.strip()
    sku = item.get('sku') or m.get('sku') or m.get('product:retailer_item_id')
    if type(sku) in (str, int) and str(sku).strip():
        result['sku'] = str(sku).strip()
    image = item.get('image') or m.get('og:image') or m.get('twitter:image') or m.get('image')
    if isinstance(image, list) and image:
        image = image[0]
    if isinstance(image, dict):
        image = image.get('url') or image.get('contentUrl')
    if isinstance(image, str) and image.strip():
        try:
            full = urljoin(url, image.strip())
            parts = urlsplit(full)
            if parts.scheme == 'https' and parts.hostname and not parts.username:
                result['image'] = full
        except ValueError:
            pass

    linked = {n['@id']: n for n in doc.nodes if isinstance(n.get('@id'), str)}
    offers = _items(item.get('offers')) or [n for n in doc.nodes if n.get('@type') in ('Offer', 'AggregateOffer')]
    for prefix in ('product:', 'og:', ''):
        offers.append({'price': m.get(prefix + 'price:amount' if prefix else 'price'),
                       'priceCurrency': m.get(prefix + 'price:currency' if prefix else 'pricecurrency')})
    for offer in offers:
        if isinstance(offer.get('@id'), str):
            offer = linked.get(offer['@id'], offer)
        amount = ''.join(str(offer.get('price', offer.get('lowPrice'))).split()).replace(',', '.')
        if str(offer.get('priceCurrency')).upper() == 'RUB' and re.fullmatch(r'\d{1,12}(?:\.\d{1,2})?', amount):
            result['price'] = float(amount)
            break
    for axis in ('width', 'depth', 'height'):
        _dimension(result, axis, item.get(axis) or m.get(axis))
    for prop in _items(item.get('additionalProperty')):
        _dimension(result, prop.get('name'), prop.get('value'), prop.get('unitCode') or prop.get('unitText'))
    _specs(result, doc.text)
    return result
