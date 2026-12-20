"""Search for noticeable moves relative to the selected, possibly edited plan."""
from random import Random
from time import monotonic

from facing import orient
from geometry import validate
from solver import STEP, _Floor, _role


def redesign(apt, variant, plan, before):
    deadline = monotonic() + 1.5
    floor = _Floor(apt, plan)
    catalog = {f['id']: f for f in apt['furniture']}
    near = {w['items'][0] for w in apt['wishes'] if w['type'] == 'near_window'}
    minimum = sum(w['met'] for w in before['wishes'])
    items = [p.copy() for p in plan['items']]
    trial = dict(plan, items=items)
    rng = Random(str([(p['x'], p['y']) for p in items]))
    boxes = {}
    occupied = 0
    for p in items:
        x, y = (p['x'] - floor.x0)//STEP, (p['y'] - floor.y0)//STEP
        w, h = (n//STEP for n in catalog[p['id']]['size'])
        if p['angle'] % 180:
            w, h = h, w
        mask = floor.box(x, y, w, h)
        boxes[p['id']] = mask, x+w/2, y+h/2
        occupied |= mask

    moved = 0
    for p in rng.sample(items, len(items)):
        if monotonic() >= deadline:
            break
        key = p['id']
        size, role = tuple(catalog[key]['size']), _role(catalog[key])
        mask, ox, oy = boxes[key]
        other = occupied & ~mask
        options = []
        for c in floor.candidates(size, key in near or role == 'desk', role, deadline):
            if c.occupied & other:
                continue
            w, h = (n//STEP for n in (size[::-1] if c.angle % 180 else size))
            distance = ((c.x+w/2-ox)**2 + (c.y+h/2-oy)**2)**0.5
            if distance * STEP < 60:
                continue
            score = c.contact + min(distance, 40)*4 - 500*bool(c.clearance & other)
            if role == 'bed':
                room = floor.rooms[c.room-1]
                doors = sum(bool(room & (gate | gate << shift)) for gate, shift in floor.gates)
                if doors > 1 or (len(floor.rooms) > 1 and room & floor.entry):
                    continue
                if any(max(a-c.x-w, c.x-u, b-c.y-h, c.y-v) < 9 for a, b, u, v in floor.doors):
                    continue
            options.append((score + rng.uniform(0, 100), c))

        original = p.copy()
        for _, c in sorted(options, reverse=True)[:32]:
            if monotonic() >= deadline:
                break
            p.update(x=c.x*STEP+floor.x0, y=c.y*STEP+floor.y0, angle=c.angle)
            report = validate(apt, variant, trial)
            if report['valid'] and sum(w['met'] for w in report['wishes']) >= minimum:
                occupied = other | c.occupied
                moved += 1
                break
            p.update(original)
    if moved:
        result = orient(apt, trial)
        report = validate(apt, variant, result)
        if report['valid'] and sum(w['met'] for w in report['wishes']) >= minimum:
            return result, report, moved
