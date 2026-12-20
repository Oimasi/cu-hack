"""Fit drawing furniture without relaxing its room assignment."""

from itertools import chain
from time import monotonic

from geometry import validate
from solver import FRONT_DEPTH, SIDE, STEP, _Floor, _role, _sample


def _options(floor, item, bounds, target, improve, deadline):
    left, bottom, right, top = floor.line(bounds)
    cells = floor.clipped_box(left, bottom, right, top) & floor.furnishable
    width, depth = (n // STEP for n in item['size'])
    role = _role(item)
    if 'тумб' in item['name'].casefold():
        role = ''
    if any(s in item['name'].casefold() for s in ('кух', 'гарнитур', 'kitchen', 'холодильник', 'комод')):
        role = 'wardrobe'
    tx, ty, angle = (left+right-width)/2, (bottom+top-depth)/2, 0
    if target:
        tx, ty = (target['x']-floor.x0)/STEP, (target['y']-floor.y0)/STEP
        angle = target['angle']
    choices = []
    for rotation, w, h in ((0, width, depth), (90, depth, width)):
        if w > right-left or h > top-bottom or max(w, h) < SIDE:
            continue
        starts = floor.starts(cells, w, h, floor.closed)
        # Always include the requested anchor and its immediate neighbourhood.
        a = min(max(round(tx), left), right-w)
        b = min(max(round(ty), bottom), top-h)
        near = floor.clipped_box(a-6, b-6, a+7, b+7)
        interior = floor.clipped_box(left+1, bottom+1, right-w, top-h)
        for index in chain(_sample(starts & near, 169), _sample(starts & ~near & ~interior, 200),
                           _sample(starts & ~near & interior, 80)):
            if monotonic() >= deadline:
                return []
            y, x = divmod(index, floor.pitch)
            facing = rotation + (180 if angle >= 180 else 0)
            distance = abs(tx-x) + abs(ty-y) + 6*(rotation != angle % 180)
            score = -distance
            clearance = 0
            if improve and (role in FRONT_DEPTH or role == 'bed'):
                vertical, horizontal = floor.blind
                if rotation:
                    backs = (floor.box(x+w, y, 1, h), floor.box(x, y, 1, h))
                    wall = vertical
                else:
                    backs = (floor.box(x, y, w, 1), floor.box(x, y+h, w, 1))
                    wall = horizontal
                fronts = tuple(floor.strips(x, y, w, h, rotation, SIDE, cells))
                scores = [80*(not back & ~wall) + 60*bool(front) + (rotation+180*i == angle)
                          for i, (back, front) in enumerate(zip(backs, fronts))]
                side = int(scores[1] > scores[0])
                facing = rotation + 180*side
                score += scores[side]
                if target and role == 'wardrobe':
                    score -= 8*max(0, distance-10)
                clearance = fronts[side]
                if role == 'bed':
                    for strip in floor.strips(x, y, w, h, not rotation, SIDE, cells):
                        score += 50*bool(strip)
                        clearance |= strip
            placement = dict(id=item['id'], x=floor.x0+x*STEP, y=floor.y0+y*STEP, angle=facing)
            choices.append((score, placement, floor.box(x, y, w, h), clearance))
    return sorted(choices, key=lambda c: -c[0])


def best(apt: dict, room_boxes, placements, *, improve=False):
    deadline = monotonic() + 1.4
    if not isinstance(room_boxes, dict) or not isinstance(placements, list) or len(placements) > 14:
        return None
    if not validate(apt, 'base', {'items': []}, partial=True)['valid']:
        return None
    floor = _Floor(apt, {})
    floor.furnishable &= ~floor.swings
    targets = {p['id']: p for p in placements if isinstance(p, dict) and isinstance(p.get('id'), str)
               and p.get('angle') in (0, 90, 180, 270) and all(
                   type(p.get(k)) in (int, float) and -100 <= p[k] <= 2100 for k in ('x', 'y'))}
    rooms = {}
    for item in apt['furniture']:
        box = room_boxes.get(item['id'])
        if not isinstance(box, (tuple, list)) or len(box) != 4 or not all(
                type(v) is int and 0 <= v <= 2000 and v % STEP == 0 for v in box):
            return None
        rooms.setdefault(tuple(box), []).append(item)

    chosen = []

    def search(i, occupied, reserved):
        if i == len(options):
            return True
        candidates = options[i]
        if improve and occupied:
            # A bedside or coffee table can sit in its companion's clearance.
            name = group[i]['name'].casefold()
            penalty = 0 if any(s in name for s in ('прикроват', 'журнальн', 'гарнитур')) else 18
            candidates = sorted(candidates, key=lambda c: penalty*bool(c[2] & reserved or c[3] & occupied)-c[0])
        for _, pos, mask, clearance in candidates:
            if monotonic() >= deadline:
                return False
            if mask & occupied:
                continue
            chosen.append(pos)
            if validate(apt, 'base', {'items': chosen}, partial=True)['valid'] and search(
                    i+1, occupied | mask, reserved | clearance):
                return True
            chosen.pop()
        return False

    for bounds, group in rooms.items():
        x, y, u, v = bounds
        if sum(f['size'][0]*f['size'][1] for f in group) > (u-x)*(v-y) - (SIDE*STEP)**2:
            return None
        group.sort(key=lambda f: -f['size'][0]*f['size'][1])
        options = [_options(floor, f, bounds, targets.get(f['id']), improve, deadline) for f in group]
        if not all(options) or not search(0, 0, 0):
            return None
    by_id = {p['id']: p for p in chosen}
    plan = {'items': [by_id[f['id']] for f in apt['furniture']]}
    report = validate(apt, 'base', plan)
    return (plan, report) if report['valid'] else None
