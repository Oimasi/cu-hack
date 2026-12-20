import asyncio
import json
import re
from contextlib import closing
from http.client import HTTPException as HTTPError, HTTPSConnection
from time import monotonic
from urllib.parse import urljoin, urlsplit

import ozon_wb
import retail
import shops

from fastapi import APIRouter, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel

MAX_BYTES = 4 * 1024 * 1024
TIMEOUT = 8
INVALID = {'message': 'Укажите HTTPS-ссылку на карточку товара поддерживаемого магазина.'}
CARDS = {
    'www.divan.ru': r'/product/[a-zA-Z0-9_-]{1,256}/?',
    'www.ozon.ru': r'/(?:product/(?:[\w-]+-)?[0-9]+|t/[\w-]+)/?',
    'www.wildberries.ru': r'/catalog/[1-9][0-9]{0,9}(?:/detail\.aspx)?/?',
    'market.yandex.ru': r'/(?:(?:card|product--[\w-]+|product)/(?:[\w-]+/)?[0-9]+|cc/[\w-]+)/?',
    'lenta.com': r'/product/[\w-]+/?',
    'www.vseinstrumenti.ru': r'/product/[\w-]+/?',
}
HOSTS = {host.removeprefix('www.'): host for host in CARDS}
HOSTS['wb.ru'] = 'www.wildberries.ru'


def _card(url):
    if len(url) > 2048:
        return None
    match = re.fullmatch(r'https://(?:www\.|m\.)?([a-z.]+)(?::443)?(/[^?#]*)(?:[?#].*)?', url)
    host = match and HOSTS.get(match[1])
    if not host or not re.fullmatch(CARDS[host], match[2], re.ASCII):
        return None
    path = match[2].rstrip('/') if host == 'www.divan.ru' else match[2]
    return 'https://' + host + path


class ProductRoute(APIRoute):
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def validated(request: Request):
            try:
                return await handle(request)
            except RequestValidationError as exc:
                raise HTTPException(422, INVALID) from exc

        return validated


router = APIRouter(route_class=ProductRoute)


class ProductLink(BaseModel):
    url: str


class Product(ProductLink):
    partial: bool
    name: str
    image: str | None
    width: float | None
    depth: float | None
    height: float | None
    price: float | None
    sku: str | None


def _fetch_wb(url: str) -> str:
    parts = urlsplit(url)
    if parts.netloc not in ozon_wb.WB_HOSTS or not re.fullmatch(r'/vol\d+/part\d+/\d+/info/ru/card\.json', parts.path):
        raise ValueError('WB host')
    return _request(url, monotonic() + TIMEOUT, redirects=0)[0]


def _request(url, deadline, redirects=2):
    parts = urlsplit(url)
    host, path = parts.hostname, parts.path
    remaining = deadline - monotonic()
    if remaining <= 0:
        raise TimeoutError
    with closing(HTTPSConnection(host, 443, timeout=min(5, remaining))) as connection:
        connection.request('GET', path)
        with connection.getresponse() as response:
            if redirects and response.status in (301, 302, 303, 307, 308):
                location = response.getheader('Location')
                target = location and _card(urljoin(url, location))
                if target and target != url and urlsplit(target).hostname == host:
                    return _request(target, deadline, redirects - 1)
            if response.status != 200:
                raise HTTPException(502, {'message': 'Магазин не открыл карточку. Проверьте ссылку.'})
            body = bytearray()
            while chunk := response.read1(65536):
                if monotonic() > deadline:
                    raise TimeoutError
                if len(body) + len(chunk) > MAX_BYTES:
                    raise HTTPException(502, {'message': 'Страница товара слишком большая.'})
                body.extend(chunk)
            return body.decode('utf-8'), url


def _parse(page: str, url: str) -> dict:
    for raw in re.findall(r'<script type="application/ld\+json">(.*?)</script>', page, re.S):
        item = json.loads(raw)
        if isinstance(item, dict) and item.get('@type') == 'ProductGroup':
            variants = item.get('hasVariant')
            if not isinstance(variants, list):
                continue
            item = next((v for v in variants if isinstance(v, dict) and v.get('url') == url), None)
        if isinstance(item, dict) and item.get('@type') == 'Product':
            break
    else:
        raise ValueError('Product')
    name = item.get('name')
    if not isinstance(name, str) or not name.strip():
        raise ValueError('name')
    image = item.get('image')
    if isinstance(image, list):
        image = image[0] if image else None
    if not isinstance(image, str) or not image.startswith('https://cdn.servicecdn.ru/'):
        image = None
    offer = item.get('offers')
    price = None
    if isinstance(offer, dict) and offer.get('priceCurrency') == 'RUB' and offer.get('url', url) == url:
        value = str(offer.get('price'))
        if re.fullmatch(r'\d{1,12}(?:\.\d{1,2})?', value):
            price = float(value)

    # Only overall dimensions, not the next block (e.g. sleeping surface).
    block = page.partition('Размеры:')[2][:1024].partition('</div>')[0]
    sizes = {key: float(value.replace(',', '.')) for key, value in re.findall(
        r'>(Длина|Ширина|Глубина|Высота)\s+(\d{1,4}(?:[.,]\d+)?)\s+см', block)}
    width, depth = sizes.get('Длина'), sizes.get('Ширина')
    if 'Глубина' in sizes:
        width, depth = sizes.get('Ширина'), sizes['Глубина']
    elif re.search(r'\b(кровать|матрас)\b', name, re.I) and 'диван' not in name.lower():
        width, depth = depth, width
    sku = item.get('sku')
    return dict(name=name.strip(), image=image, width=width, depth=depth,
                   height=sizes.get('Высота'), price=price,
                   sku=str(sku) if type(sku) in (str, int) else None)


def _load(url):
    host = urlsplit(url).hostname
    if host == 'www.wildberries.ru':
        data = ozon_wb.enrich(url, _fetch_wb)
        data.setdefault('sku', urlsplit(url).path.split('/')[2])
    else:
        page, url = _request(url, monotonic() + TIMEOUT)
        parser = {'www.divan.ru': _parse, 'www.ozon.ru': ozon_wb.parse,
                  'market.yandex.ru': shops.parse}.get(host, retail.parse)
        data = parser(page, url)
        if host == 'market.yandex.ru' and not re.fullmatch(
                r'https://(?:[a-z0-9-]+\.)+(?:yandex\.net|yandex\.ru|yastatic\.net)/[^\s\\]+', data.get('image', '')):
            data.pop('image', None)
    if not data:
        raise ValueError('No product data')
    fields = {key: data.get(key) for key in ('sku', 'image', 'width', 'depth', 'height', 'price')}
    name = data.get('name', '')
    return Product(url=url, name=name, partial=not name or None in fields.values(), **fields)


@router.post('/api/product')
async def product(link: ProductLink) -> Product:
    url = _card(link.url.strip())
    if not url:
        raise HTTPException(422, INVALID)
    try:
        async with asyncio.timeout(TIMEOUT):
            return await asyncio.to_thread(_load, url)
    except TimeoutError as exc:
        raise HTTPException(504, {'message': 'Магазин не ответил вовремя.'}) from exc
    except (HTTPError, OSError, ValueError, RecursionError) as exc:
        raise HTTPException(502, {'message': 'Не удалось прочитать карточку товара.'}) from exc
