"""Place a single dining or meeting group in one room, in 10 cm cells."""

from itertools import product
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
    title = (apt.get('name') or '').casefold()
    hall = any(s in title for s in meeting)
    chairs, tables = [], []
    for item in apt['furniture']:
        name = item.get('name', '').casefold()
        if any(s in name for s in ('стул', 'стуль', 'кресл', 'chair')):
            chairs.append(item['id'])
        elif 'стол' in name or 'table' in name:
            explicit = any(s in name for s in meeting)
            dining = 'обеден' in name or 'dining' in name
            large = max(item['size']) >= 180 and min(item['size']) >= 80
            if explicit or dining or ((hall or large) and not any(s in name for s in ('рабоч', 'письмен', 'desk'))):
                tables.append((explicit, dining, item))
    if not tables or len(chairs) < 2:
        return None
    tables.sort(key=lambda t: (t[0], t[2]['size'][0] * t[2]['size'][1]), reverse=True)
    explicit, dining, table = tables[0]
    if len(tables) > 1 and tables[1][0] == explicit:
        return None
    if not (explicit or hall or dining) and (len(chairs) < 4 or any(
            s in title for s in ('квартир', 'гостин', 'кухн', 'спальн', 'apartment', 'living room', 'kitchen'))):
        return None
    return table['id'], chairs, explicit or hall or not dining


def _door_space(apt, changes, stride, *, compact=False):
    doors = [apt['entry'], *(w['door'] for w in apt['walls'] if w['id'] not in changes.get('remove', [])),
             *(w['door'] for w in changes.get('add', []))]
    mask = 0
    for door in doors:
        vertical, k, a, b = geometry._segment(door)
        depth = 6 if compact else b-a
        stop = min(stride-1, k+depth) if vertical else k+depth
        for offset in range(max(0, k-depth), stop):
            mask |= geometry._strip((vertical, offset, a, b), stride)
    return mask


def clear_doors(apt, items, catalog):
    stride = max(x for x, _ in apt['outline']) // 10 + 1
    doors = _door_space(apt, {}, stride)
    for p in items:
        w, h = catalog[p['id']]['size']
        if p['angle'] % 180:
            w, h = h, w
        if doors & (geometry._rectangle(stride, w//10, h//10) << (p['x']//10+p['y']//10*stride)):
            return False
    return True


def _seating(table, chairs, sizes, vertical, gap, preferred_end):
    # Prefer one free short edge for a direct approach to the tabletop.
    w, h, _ = sizes[table]
    length, depth = max(w, h), min(w, h)
    capacity = depth // min(sizes[c][0] for c in chairs)
    counts = sorted(range(len(chairs)-1), key=lambda n: abs(n-abs(preferred_end)))
    end_order = (1, 0) if preferred_end < 0 else (0, 1)
    for ends in counts:
        rows = [chairs[ends::2], chairs[ends+1::2], chairs[:min(ends, capacity)], chairs[capacity:ends]]
        # A compact second end can share its edge with a 60 cm approach.
        spare = depth - sum(sizes[key][0] for key in rows[3])
        offsets = (None,) if not rows[3] or spare < 6 else (0, spare, None)
        for offset, end in product(offsets, end_order if ends else (0,)):
            group = [(table, 0, 0, 90 if vertical != (h > w) else 0)]
            for side, row in enumerate(rows):
                span = depth if side >= 2 else length
                free = span - sum(sizes[key][0] for key in row)
                if free < 0:
                    break
                used = 0
                for i, key in enumerate(row):
                    width, back, _ = sizes[key]
                    along = used + round(free * (2*i+1) / (2*len(row)))
                    used += width
                    if side >= 2:
                        distance = gap if side == 2 or offset is not None else 6
                        if side == 3 and offset is not None:
                            along = used - width + offset
                        positive = (end == 0) if side == 2 else (end == 1)
                        x, angle = (length+distance, 90) if positive else (-back-distance, 270)
                        y = along
                    else:
                        x = along
                        y, angle = (depth+gap, 180) if side else (-back-gap, 0)
                    if vertical:
                        x, y, angle = y, x, (270-angle) % 360
                    group.append((key, x, y, angle))
            else:
                yield group


def _place_extras(apt, variant, plan, extras, bounds, deadline, doors, stride):
    left, bottom, right, top = bounds
    for item in extras:
        w, h = (n // 10 for n in item['size'])
        for x, y, angle in ((left, bottom, 0), (right-w, bottom, 0), (left, top-h, 180),
                            (right-w, top-h, 180), (left, (bottom+top-w)//2, 270),
                            (right-h, (bottom+top-w)//2, 90)):
            if monotonic() >= deadline:
                return False
            a, b = (h, w) if angle % 180 else (w, h)
            if min(x, y) < 0 or doors & (geometry._rectangle(stride, a, b) << (x+y*stride)):
                continue
            plan['items'].append(dict(id=item['id'], x=x*10, y=y*10, angle=angle))
            if geometry.validate(apt, variant, plan, partial=True)['valid']:
                break
            plan['items'].pop()
        else:
            return False
    return True


def arrange_group(apt: dict, variant: str, changes: dict, deadline: float, *, anchor=None, preferred_end=0) -> dict | None:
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

    # Reserve part of the search for spare seating when a full row would block a door.
    counts = [len(chairs)]
    shared = conference and max(sizes[table][:2]) >= 3 * min(sizes[c][0] for c in chairs)
    if shared and not anchor:
        counts.extend(range(len(chairs)-1, 1, -1))
    for count in counts:
        now = monotonic()
        if now >= deadline:
            break
        stop = deadline if count == counts[-1] else now + (deadline-now)*0.65
        spare = [f for f in apt['furniture'] if f['id'] in chairs[count:]]
        plan = _fit(apt, variant, changes, stop, anchor, preferred_end, (table, chairs[:count], conference),
                    extras + spare, layout, windows, sizes, allow_overhang=not shared)
        if plan:
            return plan
    return None


def _fit(apt, variant, changes, deadline, anchor, preferred_end, group,
         extras, layout, windows, sizes, allow_overhang):
    table, chairs, conference = group
    near = {w['items'][0] for w in apt['wishes'] if w['type'] == 'near_window' and windows}
    door_zone = _door_space(apt, changes, layout.stride) if conference else 0
    best, score = None, -1
    for room, _ in sorted(layout.rooms, key=lambda r: -r[0].bit_count()):
        left, bottom, right, top = _bounds(room, layout.stride)
        vertical = top - bottom > right - left
        if anchor:
            vertical = (sizes[table][1] > sizes[table][0]) != bool(anchor['angle'] % 180)
        w, h = sorted(sizes[table][:2], reverse=not vertical)
        doors = door_zone
        if conference and variant == 'base' and not anchor:
            across = (right-left if vertical else top-bottom) - min(w, h)
            if across < 2 * (max(sizes[c][1] for c in chairs)+1) + 16:
                # In a narrow existing room the entrance may only have a 60 cm landing.
                doors = _door_space(apt, changes, layout.stride, compact=True)
        cx, cy = (left + right - w) // 2, (bottom + top - h) // 2
        if anchor:
            cx, cy = anchor['x']//10, anchor['y']//10
        # Leave the ends open for a 60 cm approach, or seat the odd chair at one end.
        options = [1] if len(chairs) % 2 else [0, 2]
        groups = []
        if conference:
            for gap in ((2, 1) if variant == 'remodel' else (1,)):
                groups.extend(_seating(table, chairs, sizes, vertical, gap, preferred_end))
        if not groups and not allow_overhang:
            continue
        if not groups:
            # Oversubscribed short tables cannot fit every seat within the edges.
            groups = [_group(table, chairs, sizes, vertical, ends, gap)
                      for gap in (1, 0, 6) for ends in options]
        margin = 6 if anchor or (conference and variant == 'remodel') else 0
        blocked = ~room | doors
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
                    if u < left+margin or v < bottom+margin or u+a > right-margin or v+b > top-margin:
                        break
                    mask = geometry._rectangle(layout.stride, a, b) << (u + v * layout.stride)
                    if mask & blocked:
                        break
                    if id in near and geometry._near_window((u, v, u+a, v+b, mask), windows, layout, 0):
                        possible = True
                    items.append(dict(id=id, x=u * 10, y=v * 10, angle=angle))
                else:
                    if not possible:
                        continue
                    plan = {**changes, 'items': items}
                    if extras and not _place_extras(apt, variant, plan, extras, (left, bottom, right, top),
                                                    deadline, doors, layout.stride):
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
