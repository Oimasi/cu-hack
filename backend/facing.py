"""Choose fronts after automatic placement, without moving any footprint."""

def _space(edge, stride, walls, free, access_depth):
    # Advance one ray per facade cell. A wall is indexed on its upper/right cell.
    depth = access = total = 0
    while edge:
        if stride > 0:
            edge = (edge << stride) & free & ~walls
        else:
            edge = ((edge & ~walls) >> -stride) & free
        total += edge.bit_count()
        depth += 1
        if depth <= access_depth:
            access = total
    return access, total


def orient(apt, plan):
    # The solver can also call orient at the end of its search.
    from solver import SIDE, STEP, _Floor, _role

    if not plan.get('items'):
        return plan.copy()
    floor = _Floor(apt, plan)
    catalog = {f['id']: f for f in apt['furniture']}
    free = floor.floor
    boxes = []
    seats = {}
    for item in plan['items']:
        f = catalog[item['id']]
        x, y = (item['x'] - floor.x0) // STEP, (item['y'] - floor.y0) // STEP
        w, h = (n // STEP for n in f['size'])
        if item['angle'] % 180:
            w, h = h, w
        free &= ~floor.box(x, y, w, h)
        boxes.append((f, x, y, w, h))
        mask = floor.chairs(_role(f), x, y, w, h, item['angle'])
        if mask > 0:
            seats[item['id']] = mask

    items = []
    vertical, horizontal = floor.solid
    for item, (f, x, y, w, h) in zip(plan['items'], boxes):
        result = item.copy()
        items.append(result)
        name = f['name'].casefold()
        role = _role(f)
        chair = role == 'chair' or 'стул' in name or 'chair' in name
        if role == 'bed' or not (chair or role in ('sofa', 'desk', 'wardrobe', 'dining') or any(
                stem in name for stem in ('стол', 'пианино', 'фортепиано', 'стеллаж', 'полк', 'комод',
                                          'тумб', 'table', 'piano', 'shelf', 'dresser', 'cabinet'))):
            continue
        fronts = {
            0: (floor.box(x, y+h-1, w, 1), floor.pitch, horizontal),
            90: (floor.box(x, y, 1, h), -1, vertical),
            180: (floor.box(x, y, w, 1), -floor.pitch, horizontal),
            270: (floor.box(x+w-1, y, 1, h), 1, vertical),
        }
        step = 90 if chair and w == h else 180
        angles = ((item['angle'] + delta) % 360 for delta in range(0, 360, step))
        if role == 'desk':
            available = free
            for key, mask in seats.items():
                if key != item['id']:
                    available &= ~mask
            options = {a: floor.chairs(role, x, y, w, h, a) for a in angles}
            angles = [a for a, mask in options.items() if not mask & ~available]
            if not angles:
                continue
        if role == 'chair':
            room = next(r for r in floor.rooms if r & floor.box(x, y, 1, 1))
            sofas = [(2*u+a-2*x-w, 2*v+b-2*y-h) for other, u, v, a, b in boxes
                     if _role(other) == 'sofa' and room & floor.box(u, v, 1, 1)]
            if sofas:
                dx, dy = min(sofas, key=lambda p: p[0]**2+p[1]**2)
                toward = max(angles, key=lambda a: (dy, -dx, -dy, dx)[a//90])
                if _space(*fronts[toward], free, SIDE)[0] >= SIDE * SIDE:
                    result['angle'] = toward
                    continue
                angles = range(item['angle'] % step, 360, step)
        result['angle'] = max(angles, key=lambda a: _space(*fronts[a], free, SIDE))
        if role == 'desk':
            seats[item['id']] = options[result['angle']]
    return {**plan, 'items': items}
