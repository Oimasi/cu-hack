"""Independent desks and seats, in 10 cm cells."""

from time import monotonic

import geometry
import meeting


def _groups(apt):
    desks, chairs, extras = [], [], []
    for item in apt['furniture']:
        name = item.get('name', '').casefold()
        if any(s in name for s in ('стул', 'стуль', 'кресл', 'chair')):
            chairs.append(item['id'])
        elif ('desk' in name or name.startswith('парт') or 'парта' in name or
              (('стол' in name or 'table' in name) and not any(s in name for s in (
                  'столик', 'журнал', 'обеден', 'кухон', 'переговор', 'конферен', 'туалет',
                  'coffee', 'dining', 'meeting', 'kitchen', 'conference')))):
            desks.append(item['id'])
        else:
            extras.append(item)
    return desks, chairs, extras


def _paired(items, desks, chairs, sizes, layout):
    positions = {p['id']: p for p in items}
    if not positions.keys() >= set(desks + chairs):
        return False

    def center(key):
        p = positions[key]
        w, h, _ = sizes[key]
        if p['angle'] % 180:
            w, h = h, w
        return p['x']//10 + w/2, p['y']//10 + h/2

    remaining = set(chairs)
    for desk in desks:
        x, y = center(desk)
        angle = positions[desk]['angle']
        dx, dy = ((0, 1), (-1, 0), (0, -1), (1, 0))[angle//90]
        for chair in remaining:
            if (positions[chair]['angle'] - angle) % 360 != 180:
                continue
            u, v = center(chair)
            offset = abs((u-x)*dy - (v-y)*dx)
            gap = (u-x)*dx + (v-y)*dy - (sizes[desk][1] + sizes[chair][1])/2
            if offset > 1 or not 0 <= gap <= 2:
                continue
            # A partition between two otherwise aligned items invalidates the pair.
            a, b = int(min(x, u)), int(min(y, v))
            mask = geometry._rectangle(layout.stride, int(max(x, u))-a+1, int(max(y, v))-b+1)
            if any(not (mask << (a+b*layout.stride)) & ~room for room, _ in layout.rooms):
                break
        else:
            return False
        remaining.remove(chair)
    return True


def _axes(space, count, size, gaps):
    for gap in gaps if count > 1 else (0,):
        spare = space - count*size - (count-1)*gap
        if spare >= 0:
            for start in dict.fromkeys((spare//2, 0, spare)):
                yield start, size + gap


def _rows(bounds, pairs, sizes):
    left, bottom, right, top = bounds
    width, height = right-left, top-bottom
    span = max(sizes[k][0] for pair in pairs for k in pair)
    depth = max(sizes[d][1]+sizes[c][1] for d, c in pairs)
    n = len(pairs)
    for rows in sorted(range(1, n+1), key=lambda r: (abs(r-2), r)):
        cols = (n+rows-1)//rows
        for transpose in (height > width, height <= width):
            across, length = (height, width) if transpose else (width, height)
            # Prefer a usable shared aisle to a decorative gap at the desktop.
            for clearance, aisles in ((1, (10, 8, 6)), (0, (10, 8, 7, 6)), (0, (4, 0))):
                block = depth + clearance
                for x0, pitch in _axes(across, cols, span, (8, 6, 10, 3, 0)):
                    for y0, step in _axes(length, rows, block, aisles):
                        items = []
                        for i, (desk, chair) in enumerate(pairs):
                            row, col = divmod(i, cols)
                            x, y = x0+col*pitch, y0+row*step
                            reverse = row == rows-1 and rows > 1
                            for key, offset, angle in ((desk, 0, 0), (chair, sizes[desk][1]+clearance, 180)):
                                w, h, _ = sizes[key]
                                a, b = x+(span-w)//2, y+offset
                                if reverse:
                                    b, angle = y+block-offset-h, 180-angle
                                if transpose:
                                    a, b, angle = b, a, 270-angle
                                items.append(dict(id=key, x=(left+a)*10, y=(bottom+b)*10, angle=angle))
                        yield items


def best(apt: dict, base_plan: dict | None = None):
    deadline = monotonic() + 0.75
    desks, chairs, extras = _groups(apt)
    if not 1 <= len(desks) == len(chairs) <= 7:
        return None
    try:
        layout, _ = geometry._apartment_layout(apt, 'base', {})
        sizes = geometry._furniture(apt)
    except geometry._Invalid:
        return None
    if any(max(w, h) < 6 for w, h, required in sizes.values() if required):
        return None
    catalog = {item['id']: item for item in apt['furniture']}
    if base_plan:
        report = geometry.validate(apt, 'base', base_plan)
        if (report['valid'] and meeting.clear_doors(apt, base_plan['items'], catalog)
                and _paired(base_plan['items'], desks, chairs, sizes, layout)):
            return base_plan, report

    pairs = list(zip(desks, chairs))
    doors = meeting._door_space(apt, {}, layout.stride)
    for room, _ in sorted(layout.rooms, key=lambda r: -r[0].bit_count()):
        bounds = meeting._bounds(room, layout.stride)
        for items in _rows(bounds, pairs, sizes):
            if monotonic() >= deadline:
                return None
            if not meeting.clear_doors(apt, items, catalog):
                continue
            plan = {'items': items}
            if extras and not meeting._place_extras(apt, 'base', plan, extras, bounds, deadline, doors, layout.stride):
                continue
            report = geometry.validate(apt, 'base', plan)
            if report['valid'] and _paired(items, desks, chairs, sizes, layout):
                return plan, report
    return None
