"""Independent plans.js audit, cm. Run: python backend/audit_seats.py [results.json] [batch.json]."""

import json
import sys
from itertools import combinations
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def footprint(item, spec):
    x, y, angle = item['x'], item['y'], item['angle']
    w, h = spec['size']
    name = spec['name'].lower()
    W, H = (h, w) if angle in (90, 270) else (w, h)
    yield '', (x, y, x + W, y + H)
    if 'обед' in name or 'кухонный стол' in name or 'dining' in name:
        r = 25
        centers = [(u * max(w, h), v) for v in (-r, min(w, h) + r) for u in (.25, .75)]
        if h > w:
            centers = [(v, u) for u, v in centers]
    elif any(key in name for key in ('стол', 'парта', 'парты', 'desk')):
        r = 30
        centers = [(w / 2, h + r)]
    else:
        return
    for i, (u, v) in enumerate(centers, 1):
        a, b = {0: (u, v), 90: (h-v, u), 180: (w-u, h-v), 270: (v, w-u)}[angle]
        yield f'#{i}', (x+a-r, y+b-r, x+a+r, y+b+r)


def sector(line, entry=False):
    x, y, X, Y = line
    # plans.js rotates vertical segments +90 degrees before the global Y flip.
    if x == X:
        return x, y, 1 if entry and not x else -1, 1, Y-y
    return x, y, 1, -1 if entry and y else 1, X-x


def swept(door, box):
    x, y, sx, sy, radius = door
    a, b, c, d = box
    lo, hi = sorted(((a-x)*sx, (c-x)*sx))
    bottom, top = sorted(((b-y)*sy, (d-y)*sy))
    return hi > 0 and top > 0 and max(lo, 0)**2 + max(bottom, 0)**2 < radius**2


def overlaps(box, other):
    a, b, c, d = box
    x, y, X, Y = other
    return a < X and x < c and b < Y and y < d


def audit(apt, mode, variant):
    print(apt['id'], mode, end=': ')
    if 'items' not in variant:
        print('N/A', variant.get('reason', 'missing variant'))
        return
    points = apt['outline']
    edges = [(min(x,X), min(y,Y), max(x,X), max(y,Y))
             for (x,y), (X,Y) in zip(points, points[1:] + points[:1])]
    walls = {w['id']: w for w in apt['walls'] if w['id'] not in variant.get('remove', [])}
    walls.update({f'add{i}': w for i, w in enumerate(variant.get('add', []), 1)})
    doors = {'entry': sector(apt['entry'], True)}
    solids = [(f'outline{i}', edge) for i, edge in enumerate(edges, 1)]
    for key, wall in walls.items():
        line, gap = wall['line'], wall['door']
        doors[key] = sector(gap)
        for span in (line[:2] + gap[:2], gap[2:] + line[2:]):
            if span[:2] != span[2:]:
                solids.append((key, span))

    catalog = {f['id']: f for f in apt['furniture']}
    boxes, seats = {}, set()
    for item in variant['items']:
        for suffix, box in footprint(item, catalog[item['id']]):
            key = item['id'] + suffix
            if key in boxes:
                raise ValueError(f'duplicate {key}')
            boxes[key] = box
            if suffix:
                seats.add(key)

    blocked, bad_doors, problems = set(), set(), []
    for key, box in boxes.items():
        a, b, c, d = box
        # A connected rectangle cannot leave a concave outline without crossing an edge.
        inside = sum(x == X and x > (a+c)/2 and y <= (b+d)/2 < Y for x,y,X,Y in edges) % 2
        hits = [wall for wall, span in solids if overlaps(box, span)]
        if not inside or hits:
            blocked.add(key)
            problems.append(f'{key}:wall=' + (','.join(hits) or 'outside'))
    for left, right in combinations(boxes, 2):
        if overlaps(boxes[left], boxes[right]):
            blocked.update((left, right))
            problems.append(f'{left}~{right}')
    for key, door in doors.items():
        hits = [obj for obj, box in boxes.items() if swept(door, box)]
        blocked.update(hits)
        hits.extend('wall:' + wall for wall, span in solids if swept(door, span))
        if hits:
            bad_doors.add(key)
            problems.append(f'{key}->' + ','.join(hits))
    print(f'clear doors={len(doors)-len(bad_doors)}/{len(doors)} '
          f'free seats={len(seats-blocked)}/{len(seats)} items={len(boxes)-len(seats)} '
          f'absent={",".join(sorted(catalog.keys()-boxes.keys())) or "-"}', *problems)


def main(results=ROOT/'results.json', batch=ROOT/'docs/Metrazh_Start_Data/batch.json'):
    door = sector([0, 0, 90, 0])
    assert swept(door, (55, 55, 100, 100)) and not swept(door, (54, 72, 90, 90))
    assert not swept(door, (-60, 10, 0, 70))
    assert not overlaps((0, 0, 50, 50), (50, 0, 50, 80))
    rows = json.loads(Path(results).read_text(encoding='utf-8-sig'))['results']
    plans = {r['id']: r for r in rows}
    for apt in json.loads(Path(batch).read_text(encoding='utf-8-sig'))['apartments']:
        for mode in ('base', 'remodel'):
            audit(apt, mode, plans.get(apt['id'], {}).get(mode, {}))


if __name__ == '__main__':
    main(*sys.argv[1:])
