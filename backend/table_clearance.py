"""Local repair of implicit seating after the solver has chosen rooms and fronts."""

from time import monotonic

from geometry import validate
from solver import FRONT_DEPTH, SIDE, STEP, _Floor, _role, _sample


def _swings(floor):
    return floor.swings


def _seats(role, w, h, angle):
    # Relative rectangles, rounded outwards for fractional cell boundaries.
    if role == 'desk':
        length = h if angle % 180 else w
        offset = (length-SIDE)//2
        span = length-2*offset
        yield ((offset, h, span, SIDE), (-SIDE, offset, SIDE, span),
               (offset, -SIDE, span, SIDE), (w, offset, SIDE, span))[angle//90]
    elif role == 'dining':
        length = max(w, h)
        for center in (length, 3*length):
            lo, hi = (center-10)//4, (center+13)//4
            for side in (-5, min(w, h)):
                yield (lo, side, hi-lo, 5) if w >= h else (side, lo, 5, hi-lo)


def _role_of(f):
    name = f['name'].casefold()
    if 'кухонный стол' in name:
        return 'dining'
    return _role(f) or ('desk' if name in ('стол', 'table') else '')


def _move_opening(plan, floor, occupied):
    # Only a proposed partition can move its opening, never an existing wall.
    for i, wall in enumerate(plan.get('add', [])):
        line, door = wall['line'], wall['door']
        axis = int(line[0] == line[2])
        x, y, a, b = floor.line(door)
        radius = a-x+b-y
        if not floor.clipped_box(x-axis*radius, y, x+(1-axis)*radius, y+radius) & occupied:
            continue
        for distance in range(STEP, line[axis+2]-line[axis], STEP):
            for delta in (distance, -distance):
                shifted = list(door)
                shifted[axis] += delta
                shifted[axis+2] += delta
                if line[axis] < shifted[axis] and shifted[axis+2] < line[axis+2]:
                    add = plan['add'].copy()
                    add[i] = dict(wall, door=shifted)
                    yield dict(plan, add=add)


def repair(apt, variant, plan):
    if not plan or not plan.get('items'):
        return plan
    catalog = {f['id']: f for f in apt['furniture']}
    if any(any(s in f['name'].casefold().replace('armchair', '')
               for s in ('стул', 'табурет', 'chair', 'stool')) for f in catalog.values()):
        return plan
    roles = {k: _role_of(f) for k, f in catalog.items()}
    if not {'desk', 'dining'} & set(roles.values()):
        return plan
    deadline = monotonic()+0.26
    baseline = validate(apt, variant, plan)
    if not baseline['valid']:
        return plan
    required = {w['id'] for w in baseline['wishes'] if w['met']}
    floor = _Floor(apt, plan)
    doors = _swings(floor)
    items = {i['id']: i for i in plan['items']}
    rooms, bodies, seats, fronts, positions = {}, {}, {}, {}, {}
    occupied = 0
    for k, item in items.items():
        x, y = (item['x']-floor.x0)//STEP, (item['y']-floor.y0)//STEP
        w, h = (n//STEP for n in catalog[k]['size'])
        angle = item['angle']
        if angle % 180:
            w, h = h, w
        positions[k] = x, y, w, h, angle
        bodies[k] = floor.box(x, y, w, h)
        occupied |= bodies[k]
        rooms[k] = next(r for r in floor.rooms if r & bodies[k])
        seats[k] = 0
        for a, b, u, v in _seats(roles[k], w, h, angle):
            if x+a < 0 or y+b < 0 or x+a+u > floor.width:
                seats[k] = -1
                break
            seats[k] |= floor.box(x+a, y+b, u, v)

    def conflict(moved):
        for k in items:
            if (bodies[k] | seats[k]) & (doors | ~rooms[k]):
                return k
        for k in items:
            for j in items:
                if j != k and seats[k] & (bodies[j] | seats[j]):
                    return j if k in moved else k

    if conflict(set()) is None:
        return plan
    # Keep beds fixed and protect every previously usable approach, including the foot.
    depths = {}
    for k, (x, y, w, h, angle) in positions.items():
        fronts[k] = 0
        depths[k] = []
        free = rooms[k] & ~occupied
        depth = FRONT_DEPTH.get(roles[k], SIDE)
        faces = range(0, 360, 90) if roles[k] == 'bed' else (angle,)
        if roles[k] == 'dining':
            faces = (angle, (angle+180)%360)
        for face in faces:
            if roles[k] == 'bed' and (face-angle)%360 == 180:
                continue
            for d in range(depth, 0, -1):
                strip = tuple(floor.strips(x, y, w, h, face%180, d, free))[face//180]
                if strip:
                    fronts[k] |= strip
                    depths[k].append(((face-angle)%360, d))
                    break

    daylight = {k for k, (x, y, w, h, _) in positions.items() if roles[k] == 'desk'
                and any(not ray & occupied for ray in floor.sight(x, y, w, h))}

    def checked(candidate):
        filled = sum(bodies.values())
        for k in daylight:
            item = items[k]
            w, h = (n//STEP for n in catalog[k]['size'])
            if item['angle'] % 180:
                w, h = h, w
            rays = floor.sight((item['x']-floor.x0)//STEP, (item['y']-floor.y0)//STEP, w, h)
            if not any(not ray & filled for ray in rays):
                return None
        report = validate(apt, variant, candidate)
        if report['valid'] and required <= {w['id'] for w in report['wishes'] if w['met']}:
            return candidate

    def options(k, fixed):
        x, y, w, h, angle = positions[k]
        role = roles[k]
        clear = rooms[k]
        free = rooms[k] & ~doors
        space = rooms[k]
        for j in fixed:
            clear &= ~bodies[j]
            free &= ~bodies[j]
            if not seats[j] & ~rooms[j]:
                free &= ~seats[j]
            if roles[j] == 'bed':
                free &= ~fronts[j]
            space &= ~(bodies[j] | fronts[j])
        for delta in ((0, 90) if role == 'dining' else (0, 180, 90, 270)):
            a = (angle+delta)%360
            u, v = (h, w) if delta%180 else (w, h)
            starts = floor.starts(free & space & floor.furnishable, u, v, floor.closed)
            if k in daylight:
                starts &= floor.window_mask(u, v)
            offsets = list(_seats(role, u, v, a))
            for dx, dy, sw, sh in offsets:
                allowed = floor.starts(free, sw, sh, floor.closed)
                shift = dx + dy*floor.pitch
                starts &= allowed >> shift if shift >= 0 else allowed << -shift
            for index in _sample(starts, 600):
                if monotonic() >= deadline:
                    return
                row, col = divmod(index, floor.pitch)
                body = floor.box(col, row, u, v)
                seat = 0
                for dx, dy, sw, sh in offsets:
                    seat |= floor.box(col+dx, row+dy, sw, sh)
                front = 0
                for offset, depth in depths[k]:
                    face = (a+offset)%360
                    strip = tuple(floor.strips(col, row, u, v, face%180, depth, clear))[face//180]
                    if not strip:
                        break
                    front |= strip
                else:
                    cost = abs(col-x)+abs(row-y)+int(delta != 0)*5
                    yield cost, col, row, a, body, seat, front

    def search(moved, forced=None):
        k = forced or conflict(moved)
        if k is None:
            return checked(dict(plan, items=list(items.values())))
        if k in moved or roles[k] == 'bed' or monotonic() >= deadline:
            return None
        fixed = items.keys()-{k}
        old = items[k], bodies[k], seats[k], fronts[k]
        neighbors = [j for j in fixed-moved if not forced and roles[j] in
                     ('chair', 'plant', 'shelf', 'sofa', 'desk', 'dining') and rooms[j] == rooms[k]]
        for other in [None, *sorted(neighbors)]:
            if monotonic() >= deadline:
                break
            for _, x, y, a, body, seat, front in sorted(options(k, fixed-{other})):
                if monotonic() >= deadline:
                    break
                if other and not (body | seat | front) & (bodies[other] | seats[other] | fronts[other]):
                    continue
                items[k] = dict(old[0], x=x*STEP+floor.x0, y=y*STEP+floor.y0, angle=a)
                bodies[k], seats[k], fronts[k] = body, seat, front
                result = search(moved | {k}, other)
                if result:
                    return result
                items[k], bodies[k], seats[k], fronts[k] = old

    result = search(set())
    if result:
        return result
    for seat in seats.values():
        occupied |= seat
    for candidate in _move_opening(plan, floor, occupied & doors):
        if monotonic() >= deadline:
            break
        doors = _swings(_Floor(apt, candidate))
        if conflict(set()) is None and checked(candidate):
            return candidate
    return plan
