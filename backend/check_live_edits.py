"""Ручной запуск: python backend/check_live_edits.py https://example.org"""

import json
import sys
from math import prod
from pathlib import Path
from time import monotonic
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]


def load(path, key):
    return {row['id']: row for row in json.loads((ROOT / path).read_text(encoding='utf-8'))[key]}


def post(url, endpoint, data):
    request = Request(f'{url}/api/{endpoint}', json.dumps(data).encode(),
                      {'Content-Type': 'application/json'})
    with urlopen(request, timeout=60) as response:
        return json.load(response)


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def check_change(before, after, removed, desks):
    apt, plan = after['apartment'], after['plan']
    require(apt['walls'] == before['apartment']['walls'] and all(
        plan.get(k) == before['plan'].get(k) for k in ('remove', 'add')), 'изменены стены')
    old = {f['id']: f for f in before['apartment']['furniture']}
    new = {f['id']: f for f in apt['furniture']}
    placed = [item['id'] for item in plan['items']]
    require(len(new) == len(apt['furniture']) and sorted(placed) == sorted(new),
            'состав плана не совпадает с мебелью')
    if desks:
        require(old == new, 'при покраске изменён состав мебели')
        return desks

    table = old.pop(removed)
    require(all(new.get(k) == v for k, v in old.items()), 'изменена остальная мебель')
    added = new.keys() - old.keys()
    require(len(added) == 2, f'вместо двух предметов получено {len(added)}')
    for key in added:
        name, size = new[key]['name'].lower(), new[key]['size']
        if removed == 'T':
            require(key != removed and 'парт' in name, f'вместо новой парты: {key} {name}')
        else:
            require('стол' in name and max(size) < max(table['size']) and prod(size) < prod(table['size']),
                    f'ожидался меньший стол: {name} {size}')
    return added


def check_colors(reply, desks):
    colors = reply.get('colors', []) + ([reply['color']] if reply.get('color') else [])
    require({c['id'] for c in colors} == desks, 'цвет назначен не обеим партам или затронуты другие предметы')
    for color in colors:
        r, g, b = bytes.fromhex(color['hex'][1:])
        require(g > max(r, b), f"не зелёный: {color['hex']}")


def main(url):
    apartments = load('docs/Metrazh_Start_Data/batch.json', 'apartments')
    results = load('results.json', 'results')
    failures = 0
    for key, variant, removed, requests in [
        ('A05', 'remodel', 'T', ['Убери обеденный стол и добавь две школьные парты',
                              'Сделай обе парты зелёными']),
        ('A04', 'remodel', 'L', ['Раздели длинный стол на два маленьких']),
    ]:
        state = dict(apartment=apartments[key], variant=variant, plan=results[key][variant])
        history, desks = [], set()
        for step, text in enumerate(requests, 1):
            start = monotonic()
            message = ''
            try:
                reply = post(url, 'edit', dict(state, text=text, history=history))
                message = ' '.join(reply['message'].split())[:120]
                if not desks or reply.get('plan') is not None:
                    require(reply.get('plan') is not None and (reply.get('report') or {}).get('valid') is True,
                            'нет валидного плана в /edit')
                after = dict(state, apartment=reply.get('apartment') or state['apartment'],
                             plan=reply.get('plan') or state['plan'])
                report = post(url, 'validate', after)
                require(report['valid'] is True, f"/validate: {report.get('violations')}")
                if desks:
                    check_colors(reply, desks)
                desks = check_change(state, after, removed, desks)
                state = after
                history.append(dict(request=text, reply=reply['message'][:500]))
            except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
                failures += 1
                print(f'{key}.{step} FAIL {monotonic()-start:.1f}s {str(error)[:150]} | {message}')
                if step < len(requests):
                    print(f'{key}.{step+1} SKIP нет обновлённого контекста')
                break
            print(f'{key}.{step} OK {monotonic()-start:.1f}s {message}')
    print(f'Провалов: {failures}')
    return int(bool(failures))


if __name__ == '__main__':
    if len(sys.argv) != 2 or not sys.argv[1].startswith(('http://', 'https://')):
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1].rstrip('/')))
