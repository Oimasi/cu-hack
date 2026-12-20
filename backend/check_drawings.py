"""python check_drawings.py https://cu.cushki.online/api/interpret/stream INPUT OUTPUT"""

import argparse
import base64
import json
from http.client import HTTPSConnection, HTTPException
from pathlib import Path
from time import monotonic

from geometry import validate


# Площадь, окна и ориентиры на исходниках. Координаты центров в % слева и сверху.
REFERENCES = {
    1: (None, 5, {'кроват': [(22, 82)], 'диван': [(39, 25)]}),
    2: (82.60, 5, {'кроват': [(23, 14), (48, 80), (80, 80)], 'диван': [(14, 44)]}),
    3: (48.14, 2, {'кроват': [(70, 18)], 'диван': [(77, 91)]}),
    4: (53.54, 3, {'кроват': [(71, 90)], 'диван': [(70, 63)]}),
}


def metrics(record, number):
    events = record['events']
    errors = [e for e in events if e.get('type') == 'error']
    if 'error' in record:
        errors.append(record['error'])
    done = [e for e in events if e.get('type') == 'done']
    expected_area, windows, landmarks = REFERENCES[number]
    result = dict(done=len(done), errors=errors, ok=False, area_m2=None, walls=None, windows=None,
                  expected_area_m2=expected_area, expected_windows=windows, furniture=None,
                  placed=None, valid=None, positions=None)
    if len(done) != 1 or done[0] is not events[-1]:
        errors.append('Expected one final done')
        return result
    data = done[0]['data']
    apt = data['apartment']
    outline = apt['outline']
    area = abs(sum(x*v - y*u for (x, y), (u, v) in zip(outline, outline[1:] + outline[:1]))) / 20000
    xs, ys = zip(*outline)
    catalog = {item['id']: item for item in apt['furniture']}
    plan = data['result']['base']
    report = data['reports']['base']
    positions = []
    for item in plan.get('items', []):
        spec = catalog[item['id']]
        w, h = spec['size']
        if item['angle'] in (90, 270):
            w, h = h, w
        left = round(100 * (item['x'] + w/2 - min(xs)) / (max(xs) - min(xs)))
        top = round(100 * (max(ys) - item['y'] - h/2) / (max(ys) - min(ys)))
        positions.append(dict(id=item['id'], name=spec['name'], left_pct=left, top_pct=top))
    # Широкий допуск: сравниваем часть комнаты, а не точность обмера по картинке.
    missed = [(name, x, y) for name, points in landmarks.items() for x, y in points
              if not any(name in p['name'].lower() and abs(p['left_pct'] - x) <= 20
                         and abs(p['top_pct'] - y) <= 20 for p in positions)]
    check = validate(apt, 'base', plan)
    result.update(area_m2=area, walls=len(apt['walls']), windows=len(apt['windows']),
                  furniture=len(catalog), placed=len(positions), positions=positions,
                  valid=bool(report and report['valid'] is True and check['valid']),
                  violations=check['violations'], missed_landmarks=missed,
                  area_error_pct=round(100 * abs(area / expected_area - 1), 1) if expected_area else None)
    result['ok'] = (record['status'] == 200 and not errors and result['valid'] and not missed
                    and result['walls'] > 0 and result['windows'] == windows
                    and (result['area_error_pct'] or 0) <= 10)
    return result


def capture(url, path):
    conn = HTTPSConnection('cu.cushki.online', timeout=90)
    start = monotonic()
    record = {'file': path.name, 'events': []}
    try:
        conn.request('GET', '/api/health')
        record['release'] = json.loads(conn.getresponse().read())['release']
        image = base64.b64encode(path.read_bytes()).decode('ascii')
        body = {'text': '', 'allow_estimates': True, 'image': f'data:image/{path.suffix[1:]};base64,{image}'}
        conn.request('POST', url.removeprefix('https://cu.cushki.online'), json.dumps(body),
                     {'Content-Type': 'application/json'})
        response = conn.getresponse()
        record['status'] = response.status
        for line in response:
            if line.strip():
                event = json.loads(line.replace(image.encode(), b'[removed]'))
                if not isinstance(event, dict):
                    raise ValueError('Expected an event object')
                record['events'].append(event)
    except (OSError, HTTPException, ValueError, KeyError) as exc:
        record['error'] = str(exc)
    finally:
        conn.close()
    record['seconds'] = round(monotonic() - start, 2)
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url', choices=['https://cu.cushki.online', 'https://cu.cushki.online/api/interpret/stream'])
    parser.add_argument('folder', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    url = args.url if args.url.endswith('/stream') else args.url + '/api/interpret/stream'
    args.output.mkdir(parents=True, exist_ok=True)
    success = True
    for i, ext in enumerate(('jpeg', 'png', 'png', 'png'), 1):
        path = args.folder / f'cu-drawing-{i}.{ext}'
        with (args.output / f'{path.stem}.json').open('x', encoding='utf-8') as out:
            record = capture(url, path)
            try:
                record['metrics'] = metrics(record, i)
            except (KeyError, TypeError, ValueError, ArithmeticError, AttributeError) as exc:
                record['metrics'] = {'ok': False, 'errors': [f'Invalid response: {exc}']}
            json.dump(record, out, ensure_ascii=False, indent=2)
            print(path.name, record.get('status'), record['seconds'], record['metrics'], flush=True)
            success &= record['metrics']['ok']
    return 0 if success else 1


if __name__ == '__main__':
    raise SystemExit(main())
