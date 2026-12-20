"""python audit_sol.py batch.json results.json --limit 2 [--dry-run]
Or pass one JSON array of {apartment,result,reports}. Synthetic plans only.
"""

import argparse
import json
import os
from pathlib import Path

import geometry as g
from audit_beds import run, walks
from solver import _role


PROMPT = """Проверь каждый вариант квартиры. См, x вправо, y вверх, box=[x1,y1,x2,y2].
B — низ (y1), R — справа (x2), T — верх (y2), L — слева (x1).
room — номер помещения; спальни определяй по bed. head — сторона изголовья.
run — максимальная непрерывная длина доступной от входа полосы глубиной 60 см
вдоль каждой стороны кровати, не ширина прохода. 0 не доказывает отсутствие зазора.
Проверь проходы, проекцию дверей на кровать, доступ по бокам и опору изголовья.
Только проверяемые претензии к конкретной кровати с числами и стороной/координатами.
Не выдумывай открывание двери, жильцов, нормы, перекрытие маршрута по близости.
Верни только JSON {"issues":[{"variant":"base","id":"f1","fact":"короткий замер",
"hypothesis":"возможное неудобство или пустая строка"}]}. До 2 замечаний на кровать,
без доказательств пропускай, при отсутствии замечаний верни пустой список."""


def pairs(source, results):
    def load(path):
        return json.loads(path.read_text('utf-8-sig'))

    if results:
        apartments = {a['id']: a for a in load(source)['apartments']}
        for result in load(results)['results']:
            yield apartments[result['id']], result
    else:
        for row in load(source):
            yield row['apartment'], row['result']


def invalid(code, ids, message):
    raise ValueError(code, ids, message)


def prepare(apt, result):
    if apt['id'] != result['id']:
        raise ValueError('Несовпадение ID квартиры')
    roles = {f['id']: _role(f) or 'other' for f in apt['furniture']}
    aliases = {key: f'f{i}' for i, key in enumerate(roles, 1)}
    plans, beds = {}, {}
    for variant in ('base', 'remodel'):
        plan = result[variant]
        if 'reason' in plan or not any(roles[i['id']] == 'bed' for i in plan['items']):
            continue
        layout, _ = g._apartment_layout(apt, variant, plan)
        boxes, occupied = g._placed(plan['items'], g._furniture(apt), layout, invalid, False)
        reached, _ = walks(layout, occupied)
        s = layout.stride
        items = []
        for item in plan['items']:
            key = item['id']
            x, y, r, b, mask = boxes[key]
            room = next(n for n, (area, _) in enumerate(layout.rooms) if area & mask)
            obj = dict(id=aliases[key], role=roles[key], room=room, box=[10*v for v in (x, y, r, b)])
            if roles[key] == 'bed':
                beds[variant, aliases[key]] = key
                obj['head'] = 'BRTL'[item['angle'] // 90]
                edges = [(False, y, x, r), (True, r, y, b), (False, b, x, r), (True, x, y, b)]
                obj['run'] = {
                    side: run((g._face_starts(edge, s) >> shift) & layout.rooms[room][1] & reached,
                              s if edge[0] else 1)
                    for side, edge, shift in zip('BRTL', edges, (6*s, 0, 0, 6))
                }
            items.append(obj)
        walls = apt['walls']
        if variant == 'remodel':
            walls = [w for w in walls if w['id'] not in plan['remove']] + plan['add']
        plans[variant] = dict(items=items, walls=[{'line': w['line'], 'door': w['door']} for w in walls])
    return dict(outline=apt['outline'], entry=apt['entry'], windows=apt['windows'], plans=plans), beds


def audit(data, beds, timeout):
    from interpret import Description, _request

    os.environ['DSLAB_MODEL'] = 'gpt-6.2-sol'
    issues = _request(Description(text=data), PROMPT, timeout=timeout, tokens=2200)['issues']
    if not isinstance(issues, list) or len(issues) > 2 * len(beds):
        raise ValueError('Некорректный список замечаний Sol')
    for issue in issues:
        if (not isinstance(issue, dict) or set(issue) != {'variant', 'id', 'fact', 'hypothesis'}
                or not all(isinstance(v, str) and len(v) <= 400 for v in issue.values())
                or not issue['fact'].strip() or (issue['variant'], issue['id']) not in beds):
            raise ValueError('Некорректное замечание Sol или неизвестная кровать')
        issue['id'] = beds[issue['variant'], issue['id']]
    return issues


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('results', nargs='?', type=Path)
    parser.add_argument('--limit', type=int, default=10)
    parser.add_argument('--timeout', type=int, default=30)
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    if args.limit < 1 or args.timeout < 1:
        parser.error('limit и timeout должны быть положительными')
    count = 0
    for apt, result in pairs(args.source, args.results):
        payload, beds = prepare(apt, result)
        if not beds:
            continue
        data = json.dumps(payload, separators=(',', ':'))
        if len(data) > 4000:
            raise ValueError('Геометрия превышает лимит Description (4000 символов)')
        if args.dry_run:
            print(data, flush=True)
        else:
            out = dict(id=apt['id'], issues=audit(data, beds, args.timeout))
            print(json.dumps(out, ensure_ascii=False), flush=True)
        count += 1
        if count == args.limit:
            break


if __name__ == '__main__':
    main()
