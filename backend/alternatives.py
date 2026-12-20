"""Search for noticeable moves relative to the selected, possibly edited plan."""
from random import Random
from time import monotonic

from facing import orient
from geometry import validate_edit as validate
from solver import SIDE, STEP, _Floor, _role, _shift_intersection
from table_clearance import _role_of


def largest_rectangle(floor, occupied):
    # Intersect successive rows of possible origins. Each side must fit a walker.
    best = 0
    for room in floor.rooms:
        rows = _shift_intersection(room & ~occupied, SIDE, 1)
        starts = _shift_intersection(rows, SIDE, floor.pitch)
        height = SIDE
        while starts:
            width = max(SIDE, best // height + 1)
            wide = _shift_intersection(starts, width - SIDE + 1, 1)
            while wide:
                best = width * height
                wide &= starts >> (width - SIDE + 1)
                width += 1
            starts &= rows >> (height * floor.pitch)
            height += 1
    return best


def room_centers(floor):
    # Middle half of each room's bounding box, clipped to its actual outline.
    centers = 0
    for room in floor.rooms:
        columns = 0
        row = (1 << floor.width) - 1
        for y in range(floor.height):
            columns |= (room >> (y * floor.pitch)) & row
        left = (columns & -columns).bit_length() - 1
        bottom = ((room & -room).bit_length() - 1) // floor.pitch
        width = columns.bit_length() - left
        height = (room.bit_length() - 1) // floor.pitch + 1 - bottom
        centers |= room & floor.box(left + width//4, bottom + height//4, width - 2*(width//4), height - 2*(height//4))
    return centers


def _fixed_seating(apt, catalog):
    names = {key: f['name'].casefold().strip() for key, f in catalog.items()}
    benches = {'банкетка', 'банкетка ресторанная'}
    venue = apt.get('name', '').casefold()
    if not any(s in venue for s in ('ресторан', 'кафе', 'бистро', 'restaurant', 'cafe')) and not (
            'банкетка ресторанная' in names.values() or
            'барная стойка' in names.values() and benches.intersection(names.values())):
        return set()
    fixed = {key for key, name in names.items() if name in benches}
    if fixed:
        fixed.update(key for key, name in names.items() if 'стол' in name.split())
    if 'барная стойка' in names.values():
        fixed.update(key for key, name in names.items() if name in ('барная стойка', 'барный стул'))
    return fixed


def _seating_groups(catalog, bounds, positions, fixed, floor):
    tables, chairs = [], []
    for key in bounds:
        if key in fixed:
            continue
        name = catalog[key]['name'].casefold()
        if any(s in name for s in ('стул', 'стуль', 'кресл', 'chair', 'табурет', 'stool', 'банкетка')):
            chairs.append(key)
        elif _role(catalog[key]) in ('desk', 'dining') or any(
                s in name for s in ('стол', 'table', 'остров', 'island', 'барная стойка', 'bar counter')):
            tables.append(key)
    groups = {}
    for chair in chairs:
        x, y, w, h = bounds[chair]
        room = next(r for r in floor.rooms if r & floor.box(x, y, 1, 1))
        facing = positions[chair]['angle']//90
        adjacent = []
        for table in tables:
            a, b, u, v = bounds[table]
            dx, dy = max(x-a-u, a-x-w), max(y-b-v, b-y-h)
            if min(dx, dy) >= 0 or max(dx, dy) > SIDE or not room & floor.box(a, b, 1, 1):
                continue
            forward = (b-y-h, x-a-u, y-b-v, a-x-w)[facing] >= 0
            # A lounge armchair beside a table is not necessarily a dining seat.
            if not forward and _role(catalog[chair]) == 'chair':
                continue
            adjacent.append((not forward, max(dx, dy), dx+dy, table))
        if adjacent:
            groups.setdefault(min(adjacent)[-1], []).append(chair)
    return groups


def redesign(apt, variant, plan, before, *, space=False, center=False):
    deadline = monotonic() + 1.5
    floor = _Floor(apt, plan)
    catalog = {f['id']: f for f in apt['furniture']}
    fixed = _fixed_seating(apt, catalog)
    swings = floor.swings
    if fixed:
        # Reserve both possible swing directions; the plan does not specify hinges.
        for x, y, a, b in floor.doors:
            dx, dy = a - x, b - y
            swings |= floor.clipped_box(x - dy, y - dx, a + dy, b + dx)
    near = {w['items'][0] for w in apt['wishes'] if w['type'] == 'near_window'}
    required = {w['id'] for w in before['wishes'] if w['met']}

    def acceptable(report):
        met = {w['id'] for w in report['wishes'] if w['met']}
        return report['valid'] and required <= met
    items = [p.copy() for p in plan['items']]
    trial = dict(plan, items=items)
    rng = Random(str([(p['x'], p['y']) for p in items]))
    positions = {p['id']: p for p in items}
    bounds = {}
    for p in items:
        x, y = (p['x'] - floor.x0)//STEP, (p['y'] - floor.y0)//STEP
        w, h = (n//STEP for n in catalog[p['id']]['size'])
        if p['angle'] % 180:
            w, h = h, w
        bounds[p['id']] = x, y, w, h

    groups = _seating_groups(catalog, bounds, positions, fixed, floor)
    attached = {chair for chairs in groups.values() for chair in chairs}
    masks = {}
    for key, (x, y, w, h) in bounds.items():
        if key in attached:
            continue
        mask = floor.box(x, y, w, h)
        if key in groups:
            # Translate the whole set using its envelope, but measure only real footprints.
            left, bottom, right, top = x, y, x+w, y+h
            for chair in groups[key]:
                a, b, u, v = bounds[chair]
                mask |= floor.box(a, b, u, v)
                left, bottom = min(left, a), min(bottom, b)
                right, top = max(right, a+u), max(top, b+v)
            bounds[key] = left, bottom, right-left, top-bottom
        elif key not in fixed:
            seats = floor.chairs(_role_of(catalog[key]), x, y, w, h, positions[key]['angle'])
            if seats < 0:
                return None
            mask |= seats
        masks[key] = mask

    occupied = 0
    for mask in masks.values():
        if mask & occupied:
            return None
        occupied |= mask

    if space:
        centers = room_centers(floor) if center else 0

        def measure(mask):
            return (centers & ~mask).bit_count() if center else largest_rectangle(floor, mask)

        initial = current = measure(occupied)
    moved = 0
    for p in (items if space else rng.sample(items, len(items))):
        if monotonic() >= deadline:
            break
        key = p['id']
        if key in fixed or key in attached:
            continue
        x, y, width, height = bounds[key]
        size, role = tuple(catalog[key]['size']), _role_of(catalog[key])
        if key in groups:
            size, role = (width*STEP, height*STEP), ''
        mask, ox, oy = masks[key], x+width/2, y+height/2
        other = occupied & ~mask
        options = []
        for c in floor.candidates(size, key in near or role == 'desk', role, deadline):
            footprint = c.occupied | c.chairs
            if key in groups:
                if c.angle:
                    continue
                shift = c.x-x + (c.y-y)*floor.pitch
                footprint = mask << shift if shift >= 0 else mask >> -shift
            if footprint & (other | swings):
                continue
            if fixed and not mask & floor.rooms[c.room-1]:
                continue
            w, h = (n//STEP for n in (size[::-1] if c.angle % 180 else size))
            distance = ((c.x+w/2-ox)**2 + (c.y+h/2-oy)**2)**0.5
            if not space and distance * STEP < 60:
                continue
            score = c.contact + min(distance, 40)*4 - 500*bool(c.clearance & other)
            if role == 'bed':
                room = floor.rooms[c.room-1]
                doors = sum(bool(room & (gate | gate << shift)) for gate, shift in floor.gates)
                if doors > 1 or (len(floor.rooms) > 1 and room & floor.entry):
                    continue
                if any(max(a-c.x-w, c.x-u, b-c.y-h, c.y-v) < 9 for a, b, u, v in floor.doors):
                    continue
            if space:
                area = measure(other | footprint)
                # The original pass counter can already clip a remodel door by 10 cm.
                if area > current or (area == current and mask & swings):
                    options.append((area, c.contact - 500*bool(c.clearance & other), c, footprint))
            else:
                options.append((0, score + rng.uniform(0, 100), c, footprint))

        original = {k: positions[k].copy() for k in [key, *groups.get(key, [])]}
        for area, _, c, footprint in sorted(options, key=lambda opt: opt[:2], reverse=True)[:32]:
            if monotonic() >= deadline:
                break
            if key in groups:
                for k, old in original.items():
                    positions[k].update(x=old['x']+(c.x-x)*STEP, y=old['y']+(c.y-y)*STEP)
            else:
                p.update(x=c.x*STEP+floor.x0, y=c.y*STEP+floor.y0, angle=c.angle)
            report = validate(apt, variant, trial)
            if acceptable(report):
                occupied = other | footprint
                current = area
                moved += len(original)
                break
            for k, old in original.items():
                positions[k].update(old)
    if moved and not occupied & swings and (not space or current > initial):
        # A free-space facing pass would turn the stools away from the bar.
        result = trial if fixed else orient(apt, trial)
        # Changing a desk front would also move the seat used in the area calculation.
        for item in result['items']:
            key = item['id']
            if key in groups or key in attached or _role_of(catalog[key]) == 'desk':
                item['angle'] = positions[key]['angle']
        report = validate(apt, variant, result)
        if acceptable(report):
            return result, report, (initial, current) if space else moved
