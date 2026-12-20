"""One wall of kitchen units, optional parallel island, and a dining group (10 cm cells)."""

import geometry
from meeting import _group


def _kind(name):
    for kind, stems in [('stool', ('барный стул', 'табурет', 'stool', 'bar chair')),
                        ('chair', ('стул', 'кресл', 'chair')), ('island', ('остров', 'island')),
                        ('counter', ('гарнитур', 'столешниц', 'кухонный ряд', 'kitchen set', 'counter')),
                        ('fridge', ('холодиль', 'fridge', 'refrigerator')), ('sink', ('мойк', 'sink')),
                        ('stove', ('плита', 'варочн', 'stove', 'cooktop')), ('table', ('стол', 'table'))]:
        if any(s in name for s in stems):
            return kind


def _box(item, sizes):
    key, x, y, angle = item
    w, h = sizes[key][:2]
    return (x, y, h, w) if angle % 180 else (x, y, w, h)


def _rotate(group, sizes, w, h, turn, openings):
    items = []
    for item in group:
        x, y, a, b = _box(item, sizes)
        for i in range(turn):
            x, y, a, b = (w if i % 2 else h) - y - b, x, b, a
        for (vertical, k, lo, hi), clearance in openings:
            u, v, du, dv = (x, y, a, b) if vertical else (y, x, b, a)
            if u - clearance <= k <= u + du + clearance and v < hi and lo < v + dv:
                return None
        items.append(dict(id=item[0], x=x*10, y=y*10, angle=(item[3]+90*turn) % 360))
    return items


def _dining(table, chairs, sizes, bounds):
    left, bottom, right, top = bounds
    for vertical in (right - left < top - bottom, right - left >= top - bottom):
        for ends in ([1] if len(chairs) % 2 else [0, 2]):
            group = _group(table, chairs, sizes, vertical, ends, 1)
            # Narrow chairs need a side approach; open a 60 cm lane between pairs.
            if len(chairs) - ends == 4 and min(sizes[c][0] for c in chairs) < 6:
                mid = max(sizes[table][:2]) // 2
                for i in range(1, 5):
                    key, x, y, angle = group[i]
                    pos = mid - 3 - sizes[key][0] if i <= 2 else mid + 3
                    group[i] = (key, x if vertical else pos, pos if vertical else y, angle)
            boxes = [_box(p, sizes) for p in group]
            x0 = min(p[0] for p in boxes)
            y0 = min(p[1] for p in boxes)
            x1 = max(x + w for x, y, w, h in boxes)
            y1 = max(y + h for x, y, w, h in boxes)
            if x1 - x0 > right - left or y1 - y0 > top - bottom:
                continue
            dx = (left + right - x0 - x1) // 2
            dy = (bottom + top - y0 - y1) // 2
            yield [(k, x + dx, y + dy, a) for k, x, y, a in group]


def best(apt: dict):
    if apt.get('walls') or not apt.get('furniture'):
        return None
    try:
        sizes = geometry._furniture(apt)
    except geometry._Invalid:
        return None
    groups = {}
    for item in apt['furniture']:
        kind = _kind(str(item.get('name')).casefold())
        if not kind or (kind in groups and kind not in ('stool', 'chair', 'counter')):
            return None
        groups.setdefault(kind, []).append(item['id'])
    if 'table' not in groups or not ('counter' in groups or {'sink', 'stove'} <= groups.keys()):
        return None
    island = groups.get('island', [None])[0]
    stools, chairs = groups.get('stool', []), groups.get('chair', [])
    if not island:
        chairs = chairs + stools
        stools = []
    if not chairs:
        return None
    try:
        layout, windows = geometry._apartment_layout(apt, 'base', {})
    except geometry._Invalid:
        return None
    width, height = layout.stride - 1, layout.height
    if layout.tiles.bit_count() != width * height or any(max(s[:2]) < 6 for s in sizes.values()):
        return None
    # Keep six cells clear across the full door, not only a single reachable square.
    door = [(geometry._segment(apt['entry']), 5)]
    openings = door + [(window, 0) for window in windows]
    units = [k for role in ('fridge', 'sink', 'counter', 'stove') for k in groups.get(role, [])]
    length = sum(sizes[k][0] for k in units)
    depth = max(sizes[k][1] for k in units)
    # Work along the bottom wall, rotating the entire arrangement into the room.
    for turn in sorted(range(4), key=lambda t: width if t % 2 else height):
        w, h = (height, width) if turn % 2 else (width, height)
        if length > w:
            continue
        for start in dict.fromkeys([(w-length)//2, min(6, w-length), max(0, w-length-6), 0, w-length]):
            row = []
            x = start
            for key in units:
                row.append((key, x, 0, 0))
                x += sizes[key][0]
            zones = [(0, depth + 9, w, h)]
            if island:
                iw, ih, _ = sizes[island]
                span = sum(sizes[k][0] for k in stools)
                if span > iw or iw + 12 > w:
                    continue
                ix = min(w-iw-6, max(6, start + (length-iw)//2))
                iy = depth + 11
                row.append((island, ix, iy, 0))
                x = ix + (iw-span)//2
                for key in stools:
                    row.append((key, x, iy+ih, 180))
                    x += sizes[key][0]
                end = iy + ih + max((sizes[k][1] for k in stools), default=0)
                if end + 6 > h:
                    continue
                zones = [(ix+iw+6, depth+9, w, h), (0, depth+9, ix-6, h), (0, end+6, w, h)]
            items = _rotate(row, sizes, w, h, turn, openings)
            if not items:
                continue
            for zone in zones:
                for group in _dining(groups['table'][0], chairs, sizes, zone):
                    dining = _rotate(group, sizes, w, h, turn, door)
                    if not dining:
                        continue
                    plan = dict(items=items + dining)
                    report = geometry.validate(apt, 'base', plan)
                    if report['valid'] and all(wish['met'] for wish in report['wishes']):
                        return plan, report
