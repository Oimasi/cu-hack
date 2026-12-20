"""Live photo check: python check_photos.py URL INPUT_DIR OUTPUT_DIR (trusted /api/interpret only)."""

import argparse
import base64
import json
import re
from http.client import HTTPException
from pathlib import Path
from time import monotonic
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def faces(seat, table):
    # Rotate coordinates so the chair looks along +Y. Test the centre ray, not just its angle.
    x, y, w, h, angle = seat
    u, v, a, b, _ = table
    for _ in range(angle // 90):
        x, y, w, h = y, -x - w, h, w
        u, v, a, b = v, -u - a, b, a
    return u <= x + w / 2 <= u + a and 0 <= v - y - h <= 60


def describe(body, variant):
    apartment = body['apartment']
    plan = body['result'][variant]
    if 'items' not in plan:
        return {'valid': False, 'missing': True}
    catalog = {f['id']: f for f in apartment['furniture']}
    seats, tables, placed = [], [], []
    for item in plan['items']:
        furniture = catalog[item['id']]
        name, angle = furniture['name'], item['angle']
        w, h = furniture['size']
        if angle in (90, 270):
            w, h = h, w
        box = item['x'], item['y'], w, h, angle
        placed.append([name, *box])
        if re.search('стул|кресл|табурет|chair|stool', name, re.I):
            seats.append(box)
        elif re.search('стол|остров|стойк|table|desk|island', name, re.I):
            tables.append(box)
    walls = len(apartment['walls'])
    return {'valid': body['reports'][variant]['valid'],
            'walls_before_after': [walls, walls - len(plan.get('remove', [])) + len(plan.get('add', []))],
            'placed_name_x_y_w_h_angle': placed,
            'seats': len(seats), 'facing_table_60cm': sum(any(faces(s, t) for t in tables) for s in seats)}


def post(url, path, text):
    raw = path.read_bytes()
    if not raw.startswith(b'\xff\xd8\xff') or len(raw) > 700 * 1024:
        raise ValueError('Expected JPEG up to 700 KiB')
    image = 'data:image/jpeg;base64,' + base64.b64encode(raw).decode('ascii')
    data = json.dumps({'image': image, 'text': text, 'allow_estimates': True}).encode()
    request = Request(url, data, {'Content-Type': 'application/json'})
    status = None
    start = monotonic()
    try:
        try:
            response = urlopen(request, timeout=75)
        except HTTPError as exc:
            response = exc
        with response:
            status = response.status
            body = json.loads(response.read(1024 * 1024))
        if status != 200:
            detail = body.get('detail') if isinstance(body, dict) else None
            body = {'error': detail.get('code', 'HTTP error') if isinstance(detail, dict) else 'HTTP error'}
        else:
            body = {key: body[key] for key in ('apartment', 'result', 'reports')}
            for key in ('id', 'name', 'wishes'):
                body['apartment'].pop(key, None)
            body['result'].pop('id', None)
            body['reports'] = {key: report and {'valid': report['valid']} for key, report in body['reports'].items()}
    except (OSError, HTTPException, ValueError, TypeError, KeyError) as exc:
        body = {'error': type(exc).__name__}
    return {'status': status, 'seconds': round(monotonic() - start, 2), 'response': body}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('input', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    meeting = args.input / 'cu-meeting-input.jpg'
    cases = [('meeting', meeting, ''), ('meeting-text', meeting,
             'Переговорка, расставь стулья вокруг стола, оставь свободные проходы')]
    for name in ('1-bedroom', '2-living', '3-dining', '4-office'):
        cases.append((name, args.input / 'cu-interiors' / f'{name}.jpg', ''))
    failed = False
    for name, path, text in cases:
        record = post(args.url, path, text)
        body = record['response']
        if 'error' not in body:
            try:
                record['metrics'] = {key: describe(body, key) for key in ('base', 'remodel')}
                failed |= not record['metrics']['base']['valid']
                for plan in record['metrics'].values():
                    if plan.get('missing'):
                        continue
                    failed |= not plan['valid']
                    if path == meeting:
                        failed |= plan['seats'] < 2 or plan['facing_table_60cm'] != plan['seats']
            except (TypeError, KeyError, ValueError):
                body = record['response'] = {'error': 'invalid_schema'}
        payload = json.dumps(record, ensure_ascii=False, indent=2)
        if re.search(r'base64,|[A-Za-z0-9+/]{128}', payload):
            raise ValueError('Unexpected encoded content')
        (args.output / f'{name}.json').write_text(payload, encoding='utf8')
        print(name, record['status'], record['seconds'], body.get('error', record.get('metrics')), flush=True)
        failed |= 'error' in body
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
