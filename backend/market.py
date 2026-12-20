import asyncio
import json
import re
from contextlib import closing
from http.client import HTTPException as HTTPError, HTTPSConnection
from time import monotonic

from fastapi import APIRouter, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel

MAX_BYTES = 4 * 1024 * 1024
TIMEOUT = 8
INVALID = {'message': 'Укажите HTTPS-ссылку на карточку товара Диван.ру.'}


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
    name: str
    image: str | None
    width: float | None
    depth: float | None
    height: float | None
    price: float | None
    sku: str | None


def _fetch(path: str) -> str:
    deadline = monotonic() + TIMEOUT
    with closing(HTTPSConnection('www.divan.ru', 443, timeout=5)) as connection:
        connection.request('GET', path)
        with connection.getresponse() as response:
            if response.status != 200:  # Never follow Location, even on the same host.
                raise HTTPException(502, {'message': 'Магазин не открыл карточку. Проверьте ссылку.'})
            body = bytearray()
            while chunk := response.read1(65536):
                if monotonic() > deadline:
                    raise TimeoutError
                if len(body) + len(chunk) > MAX_BYTES:
                    raise HTTPException(502, {'message': 'Страница товара слишком большая.'})
                body.extend(chunk)
            return body.decode('utf-8')


def _parse(page: str, url: str) -> Product:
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
    return Product(url=url, name=name.strip(), image=image, width=width, depth=depth,
                   height=sizes.get('Высота'), price=price,
                   sku=str(sku) if type(sku) in (str, int) else None)


@router.post('/api/product')
async def product(link: ProductLink) -> Product:
    match = re.fullmatch(r'https://(?:www\.)?divan\.ru(?::443)?(/product/[a-zA-Z0-9_-]{1,256})/?(?:[?#].*)?',
                         link.url.strip())
    if not match:
        raise HTTPException(422, INVALID)
    path = match[1]
    try:
        async with asyncio.timeout(TIMEOUT):
            page = await asyncio.to_thread(_fetch, path)
        return _parse(page, 'https://www.divan.ru' + path)
    except TimeoutError as exc:
        raise HTTPException(504, {'message': 'Магазин не ответил вовремя.'}) from exc
    except (HTTPError, OSError, ValueError, RecursionError) as exc:
        raise HTTPException(502, {'message': 'Не удалось прочитать карточку товара.'}) from exc
