"""Rotate work desks under windows without moving any other furniture."""

from geometry import validate
from solver import FRONT_DEPTH, SIDE, STEP, _Floor, _role
from table_clearance import _role_of


def _options(floor, length, depth, x, y):
    for a, b, c, d in floor.windows:
        vertical = a == c
        lo, hi = sorted((b, d) if vertical else (a, c))
        for start in range(lo-length+1, hi):
            overlap = min(hi, start+length)-max(lo, start)
            if overlap < min(SIDE, length, hi-lo):
                continue
            poses = ((a, start, 270), (a-depth, start, 90)) if vertical else (
                (start, b, 0), (start, b-depth, 180))
            for u, v, angle in poses:
                yield abs(u-x)+abs(v-y), -overlap, u, v, angle


def align(apt, variant, plan):
    if not plan or not plan.get('items'):
        return plan
    specs = {f['id']: f for f in apt['furniture']}
    desks = [i for i in plan['items'] if _role(specs[i['id']]) == 'desk']
    if not desks or not apt['windows']:
        return plan
    report = validate(apt, variant, plan)
    if not report['valid']:
        return plan
    floor = _Floor(apt, plan)

    def pose(item):
        w, h = (n//STEP for n in specs[item['id']]['size'])
        if item['angle'] % 180:
            w, h = h, w
        return (item['x']-floor.x0)//STEP, (item['y']-floor.y0)//STEP, w, h, item['angle']

    for desk in desks:
        x, y, w, h, angle = pose(desk)
        room = next(r for r in floor.rooms if r & floor.box(x, y, w, h))
        length, depth = (h, w) if angle % 180 else (w, h)
        blocked = floor.swings | ~room
        occupied = floor.box(x, y, w, h)
        fixed = []
        for item in plan['items']:
            if item == desk:
                continue
            p = pose(item)
            role = _role_of(specs[item['id']])
            occupied |= floor.box(*p[:4])
            blocked |= floor.box(*p[:4]) | floor.chairs(role, *p)
            fixed.append((role, p))
        # Preserve usable fronts and both bedside passages, even for narrow rooms.
        for role, (a, b, u, v, face) in fixed:
            faces = (face, (face+90)%360, (face+270)%360) if role == 'bed' else (face,)
            for f in faces:
                for n in range(FRONT_DEPTH.get(role, SIDE), 0, -1):
                    strip = tuple(floor.strips(a, b, u, v, f%180, n, room & ~occupied))[f//180]
                    if strip:
                        blocked |= strip
                        break
        for _, _, a, b, f in sorted(_options(floor, length, depth, x, y)):
            if (a, b, f) == (x, y, angle):
                break
            u, v = (depth, length) if f % 180 else (length, depth)
            if min(a, b) < 0 or a+u > floor.width or b+v > floor.height:
                continue
            body = floor.box(a, b, u, v)
            seat = floor.chairs('desk', a, b, u, v, f)
            if body & ~floor.furnishable or (body | seat) & blocked:
                continue
            moved = dict(desk, x=a*STEP+floor.x0, y=b*STEP+floor.y0, angle=f)
            candidate = dict(plan, items=[moved if i == desk else i for i in plan['items']])
            after = validate(apt, variant, candidate)
            if after['valid'] and after['wishes'] == report['wishes']:
                plan = candidate
                break
    return plan
