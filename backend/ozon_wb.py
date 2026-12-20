import json
import re
from bisect import bisect_left
from html.parser import HTMLParser

# Inclusive volume limits: cdn.wbbasket.ru/api/v3/upstreams → origin.mediabasket_route_map.
_LIMITS = (143, 287, 431, 719, 1007, 1061, 1115, 1169, 1313, 1601, 1655, 1919,
           2045, 2189, *range(2405, 4566, 216), *range(4877, 8310, 312),
           8741, 9173, 9605, *range(10373, 33414, 768))
WB_HOSTS = tuple(f'basket-{i:02}.wbbasket.ru' for i in range(1, len(_LIMITS) + 1))
_WB = re.compile(r'https://(?:www\.)?(?:wildberries|wb)\.ru(?::443)?/catalog/([1-9][0-9]{0,9})(?:/detail\.aspx)?/?(?:[?#].*)?')


def _base(sku):
    n = int(sku)
    volume = n // 100000
    index = bisect_left(_LIMITS, volume)
    if index < len(WB_HOSTS):
        return f'https://{WB_HOSTS[index]}/vol{volume}/part{n // 1000}/{n}/'


def enrich(url, fetch):
    match = _WB.fullmatch(url)
    if match and (base := _base(match[1])):
        return parse(fetch(base + 'info/ru/card.json'), url)
    return {}


def _objects(value):
    return (v for v in (value if isinstance(value, list) else [value]) if isinstance(v, dict))


class _Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.items = []
        self.fields = []
        self.meta = {}
        self.active = self.label = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta':
            self.meta[attrs.get('property') or attrs.get('itemprop')] = attrs.get('content')
        if tag in ('dt', 'dd', 'th', 'td') or (tag == 'script' and attrs.get('type') == 'application/ld+json'):
            self.active = tag
            self.parts = []

    def handle_data(self, data):
        if self.active:
            self.parts.append(data)

    def handle_endtag(self, tag):
        if tag != self.active:
            return
        self.active = None
        text = ''.join(self.parts).strip()
        if tag == 'script':
            try:
                self.items.extend(_objects(json.loads(text)))
            except (ValueError, RecursionError):
                pass
        elif tag in ('dt', 'th'):
            self.label = text
        elif self.label:
            self.fields.append({'name': self.label, 'value': text})
            self.label = None


def _sizes(fields):
    sizes = {}
    for field in fields:
        label = re.fullmatch(r'(ширина|высота|глубина|длина)(?: предмета| изделия)?(?:,?\s*(мм|см|м))?',
                             str(field.get('name')).strip().lower())
        value = re.fullmatch(r'(\d{1,5}(?:[.,]\d{1,4})?)\s*(мм|см|м)?', str(field.get('value')).strip().lower())
        if label and value and (unit := value[2] or label[2]):
            cm = float(value[1].replace(',', '.')) * {'мм': .1, 'см': 1, 'м': 100}[unit]
            if cm > 0:
                sizes[label[1]] = round(cm, 5)
    return {'width': sizes.get('ширина'), 'height': sizes.get('высота'),
            'depth': sizes.get('глубина', sizes.get('длина'))}


def parse(page: str, url: str) -> dict:
    wb = _WB.fullmatch(url)
    match = wb or re.search(r'/product/(?:[^/?#]+-)?([0-9]+)/?(?:[?#]|$)', url)
    doc = _Page()
    if page.lstrip().startswith(('{', '[')):
        doc.items.extend(_objects(json.loads(page)))
    else:
        doc.feed(page)
    meta = doc.meta
    item = next((p for root in doc.items for p in _objects(root.get('@graph', root))
                 if p.get('@type') == 'Product' or (wb and 'nm_id' in p)), {})
    if wb and str(item.get('nm_id', wb[1])) != wb[1]:
        return {}
    name = item.get('imt_name') or item.get('name') or meta.get('og:title')
    if not isinstance(name, str) or not name.strip() or (not item and not (match and meta.get('og:image'))):
        return {}
    result = {'name': name.strip()}
    sku = match[1] if match else item.get('sku')
    if type(sku) in (str, int):
        result['sku'] = str(sku)
    image = item.get('image') or meta.get('og:image')
    if isinstance(image, list):
        image = image[0] if image else None
    if isinstance(image, dict):
        image = image.get('url')
    media = item.get('media')
    if wb and isinstance(media, dict) and type(media.get('photo_count')) is int and media['photo_count'] > 0:
        if base := _base(wb[1]):
            image = base + 'images/big/1.webp'
    if isinstance(image, str) and re.fullmatch(r'https://(?:[a-z0-9-]+\.)+(?:ozone|wbbasket|wbstatic)\.ru/[^\s\\]+', image):
        result['image'] = image
    offers = list(_objects(item.get('offers')))
    if len(offers) <= 1:
        offer = offers[0] if offers else meta
        currency = offer.get('priceCurrency') or offer.get('product:price:currency')
        price = str(offer.get('price') or offer.get('product:price:amount')).strip()
        if currency == 'RUB' and re.fullmatch(r'(?:\d{1,12}|\d{1,3}(?:\s\d{3}){1,3})(?:[.,]\d{1,2})?', price):
            result['price'] = float(''.join(price.split()).replace(',', '.'))
    doc.fields.extend(_objects(item.get('options')))
    doc.fields.extend(_objects(item.get('additionalProperty')))
    result.update((k, v) for k, v in _sizes(doc.fields).items() if v is not None)
    return result
