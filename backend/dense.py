"""Pack two rows per room around a straight, door-aligned aisle."""

from functools import lru_cache
from time import monotonic

from solver import SIDE, STEP, _Floor


def recover(apt, variant, changes, deadline, validate):
    if monotonic() >= deadline:
        return None
    changes = {k: changes[k] for k in ('remove', 'add')} if variant == 'remodel' else {}
    floor = _Floor(apt, changes)
    x, y, a, b = floor.line(apt['entry'])
    vertical = y == b
    along, across = (floor.pitch, 1) if vertical else (1, floor.pitch)
    length, depth = (floor.height, floor.width) if vertical else (floor.width, floor.height)
    lo, hi = (x, a) if vertical else (y, b)
    row = sum(1 << (j * along) for j in range(length))
    aisles = [i for i in range(lo, hi - SIDE + 1)
              if all(gate & (row << (i * across)) for gate, _ in floor.gates)]
    wishes = apt['wishes']
    near = {w['items'][0] for w in wishes if w['type'] == 'near_window'}
    groups = [(w['type'], set(w['items'])) for w in wishes if w['type'] != 'near_window']
    wanted = {k for w in wishes for k in w['items']}
    items = {f['id']: tuple(n // STEP for n in f['size']) for f in apt['furniture']
             if f['required'] or f['id'] in wanted}

    @lru_cache(None)
    def anchors(w, h, light):
        bits = floor.starts(floor.furnishable, w, h, floor.closed)
        return bits & floor.window_mask(w, h) if light else bits

    def pack(aisle, by_area):
        # Each cursor advances along its wall. The other coordinate hugs the
        # outermost available edge, including steps in a non-rectangular outline.
        lanes = []
        for room, cells in enumerate(floor.rooms):
            span = [j for j in range(length) if cells & (1 << (j * along + aisle * across))]
            if span:
                lanes.extend([(room, min(span), max(span) + 1, start, end)
                              for start, end in ((0, aisle), (aisle + SIDE, depth))])
        options = {}
        for key, (w, h) in items.items():
            choices = []
            for idx, (room, left, right, low, high) in enumerate(lanes):
                for angle, u, v in [(0, w, h), (90, h, w)]:
                    if angle and w == h:
                        continue
                    width, size = (v, u) if vertical else (u, v)
                    if SIDE <= width <= right - left and size <= high - low:
                        mask = anchors(u, v, key in near) & floor.rooms[room]
                        offsets = range(low, high - size + 1)
                        line = sum(1 << (i * across) for i in offsets)
                        if mask:
                            choices.append((width, idx, angle, mask, line))
            if not choices:
                return None
            options[key] = sorted(choices)
        order = sorted(items, key=lambda k: (k not in near, 0 if by_area else len(options[k]), k not in wanted,
                                              -items[k][0] * items[k][1]))
        placed = []
        failed = set()

        def search(cursors, rooms):
            if monotonic() >= deadline:
                return None
            state = cursors, rooms, len(placed)
            if state in failed:
                return None
            if len(placed) == len(order):
                plan = dict(changes, items=placed.copy())
                report = validate(apt, variant, plan)
                if report['valid'] and all(w['met'] for w in report['wishes']):
                    return plan
                return None
            key = order[len(placed)]
            for width, idx, angle, mask, line in options[key]:
                room, _, right, low, _ = lanes[idx]
                pos = cursors[idx]
                if pos + width > right:
                    continue
                bits = mask & (line << (pos * along))
                if not bits:
                    continue
                bit = 1 << room
                if any(used & (bit if kind == 'separate' else ~bit)
                       for (kind, group), used in zip(groups, rooms) if key in group):
                    continue
                if any((key in group) != (other in group)
                       for kind, group in groups if kind == 'exclusive_room'
                       for other in occupants[room]):
                    continue
                updated = tuple(used | bit if key in group else used
                                for (_, group), used in zip(groups, rooms))
                y, x = divmod((bits if low else bits & -bits).bit_length() - 1, floor.pitch)
                placed.append(dict(id=key, angle=angle, x=x * STEP + floor.x0, y=y * STEP + floor.y0))
                occupants[room].append(key)
                result = search(cursors[:idx] + (pos + width,) + cursors[idx+1:], updated)
                if result:
                    return result
                occupants[room].pop()
                placed.pop()
            failed.add(state)
            return None

        occupants = [[] for _ in floor.rooms]
        return search(tuple(lane[1] for lane in lanes), (0,) * len(groups))

    for by_area in (False, True):
        for aisle in sorted(aisles, key=lambda i: abs(2 * i + SIDE - lo - hi)):
            if monotonic() >= deadline:
                return None
            plan = pack(aisle, by_area)
            if plan:
                return plan
    return None
