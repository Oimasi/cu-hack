"""Place a single dining or meeting group in one room, in 10 cm cells."""

from time import monotonic

import geometry


def _bounds(room, stride):
    rows = (room.bit_length() - 1) // stride + 1
    columns = 0
    for y in range(rows):
        columns |= (room >> (y * stride)) & ((1 << stride) - 1)
    return ((columns & -columns).bit_length() - 1, ((room & -room).bit_length() - 1) // stride,
            columns.bit_length(), rows)


def _group(table, chairs, sizes, vertical, ends, gap):
    # Work in table coordinates, then transpose both footprints and fronts.
    w, h, _ = sizes[table]
    length, depth = max(w, h), min(w, h)
    items = [(table, 0, 0, 90 if vertical != (h > w) else 0)]
    pairs = (len(chairs) - ends) // 2
    pitch = max(max(sizes[c][0] for c in chairs), length // max(1, pairs))
    for i, chair in enumerate(chairs):
        width, back, _ = sizes[chair]
        if i < 2 * pairs:
            offset = (2 * (i // 2) + 1 - pairs) * pitch
            x = (length - width + offset + (offset > 0)) // 2
            y, angle = (depth + gap, 180) if i % 2 else (-back - gap, 0)
        else:
            x, angle = (length + gap, 90) if i % 2 else (-back - gap, 270)
            y = (depth - width) // 2
        if vertical:
            x, y, angle = y, x, (270 - angle) % 360
        items.append((chair, x, y, angle))
    return items


def identify_group(apt):
    meeting = ('конферен', 'переговор', 'совещан', 'митинг', 'conference', 'meeting', 'boardroom')
    hall = any(s in (apt.get('name') or '').casefold() for s in meeting)
    chairs, tables = [], []
    for item in apt['furniture']:
        name = item.get('name', '').casefold()
        if any(s in name for s in ('стул', 'стуль', 'кресл', 'chair')):
            chairs.append(item['id'])
        elif 'стол' in name or 'table' in name:
            explicit = any(s in name for s in meeting)
            dining = 'обеден' in name or 'dining' in name
            large = max(item['size']) >= 180 and min(item['size']) >= 80
            if explicit or dining or hall or (large and not any(s in name for s in ('рабоч', 'письмен', 'desk'))):
                tables.append((explicit, dining, item))
    if not tables or len(chairs) < 2:
        return None
    tables.sort(key=lambda t: (t[0], t[2]['size'][0] * t[2]['size'][1]), reverse=True)
    explicit, dining, table = tables[0]
    if len(tables) > 1 and tables[1][0] == explicit:
        return None
    if not (explicit or hall or dining) and len(chairs) < 4:
        return None
    return table['id'], chairs, explicit or hall or not dining


def _place_extras(apt, variant, plan, extras, bounds, deadline):
    left, bottom, right, top = bounds
    for item in extras:
        w, h = (n // 10 for n in item['size'])
        for x, y, angle in ((left, bottom, 0), (right-w, bottom, 0), (left, top-h, 180),
                            (right-w, top-h, 180), (left, (bottom+top-w)//2, 270),
                            (right-h, (bottom+top-w)//2, 90)):
            if monotonic() >= deadline:
                return False
            plan['items'].append(dict(id=item['id'], x=x*10, y=y*10, angle=angle))
            if geometry.validate(apt, variant, plan, partial=True)['valid']:
                break
            plan['items'].pop()
        else:
            return False
    return True


def arrange_group(apt: dict, variant: str, changes: dict, deadline: float) -> dict | None:
    group = identify_group(apt)
    if not group or monotonic() >= deadline:
        return None
    table, chairs, conference = group
    extras = [f for f in apt['furniture'] if f['id'] != table and f['id'] not in chairs]
    if extras and not conference:
        return None
    try:
        layout, windows = geometry._apartment_layout(apt, variant, changes)
        sizes = geometry._furniture(apt)
    except geometry._Invalid:
        return None

    near = {w['items'][0] for w in apt['wishes'] if w['type'] == 'near_window' and windows}
    best, score = None, -1
    for room, _ in sorted(layout.rooms, key=lambda r: -r[0].bit_count()):
        left, bottom, right, top = _bounds(room, layout.stride)
        vertical = top - bottom > right - left
        w, h = sorted(sizes[table][:2], reverse=not vertical)
        cx, cy = (left + right - w) // 2, (bottom + top - h) // 2
        # Leave the ends open for a 60 cm approach, or seat the odd chair at one end.
        options = [1] if len(chairs) % 2 else [0, 2]
        groups = [_group(table, chairs, sizes, vertical, ends, gap)
                  for gap in (1, 0, 6) for ends in options]
        positions = [(x, y) for x in range(left, right - w + 1) for y in range(bottom, top - h + 1)]
        positions.sort(key=lambda p: (p[0] - cx)**2 + (p[1] - cy)**2)
        for x, y in positions:
            for group in groups:
                if monotonic() >= deadline:
                    return best
                items = []
                possible = not best
                for id, dx, dy, angle in group:
                    a, b, _ = sizes[id]
                    if angle % 180:
                        a, b = b, a
                    u, v = x + dx, y + dy
                    if u < left or v < bottom or u + a > right or v + b > top:
                        break
                    mask = geometry._rectangle(layout.stride, a, b) << (u + v * layout.stride)
                    if mask & ~room:
                        break
                    if id in near and geometry._near_window((u, v, u+a, v+b, mask), windows, layout, 0):
                        possible = True
                    items.append(dict(id=id, x=u * 10, y=v * 10, angle=angle))
                else:
                    if not possible:
                        continue
                    plan = {**changes, 'items': items}
                    if extras and not _place_extras(apt, variant, plan, extras, (left, bottom, right, top), deadline):
                        continue
                    report = geometry.validate(apt, variant, plan)
                    if report['valid']:
                        met = sum(r['met'] for r in report['wishes'])
                        if met > score:
                            best, score = plan, met
                        if not near or all(r['met'] for r, wish in zip(report['wishes'], apt['wishes'])
                                           if wish['type'] == 'near_window'):
                            return best
    return best
