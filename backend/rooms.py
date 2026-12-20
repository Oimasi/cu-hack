"""Initial partitions for a confirmed, newly created rectangular apartment."""

from functools import cache
from heapq import nsmallest

from geometry import validate
from models import Apartment, Wall


def _contains(room, opening):
    x, y, u, v = room
    a, b, c, d = opening
    return x <= a <= c <= u and y <= b <= d <= v


def _line(axis, pos, start, end):
    return [pos, start, pos, end] if axis == 0 else [start, pos, end, pos]


def _splits(room, openings, count):
    for axis in (0, 1):
        lo, hi = room[axis], room[axis + 2]
        start, end = room[1 - axis], room[3 - axis]
        # Sample balanced fractions and both sides of blocked intervals.
        targets = {round((lo + (hi - lo) * i / n) / 10) * 10
                   for n in range(2, count + 1) for i in range(1, n)}
        blocked = set()
        for o in openings:
            if o[1 - axis] in (start, end) and o[axis] < o[axis + 2]:
                blocked.update(range(o[axis], o[axis + 2] + 10, 10))
        legal = [p for p in range(lo + 120, hi - 110, 10) if p not in blocked]
        if not legal:
            continue
        positions = {legal[0], legal[-1]}
        positions.update(min(legal, key=lambda p: abs(p - t)) for t in targets)
        for a, b in zip(legal, legal[1:]):
            if b - a > 10:
                positions.update((a, b))
        for pos in sorted(positions):
            left, right = list(room), list(room)
            left[axis + 2] = right[axis] = pos
            yield tuple(left), tuple(right), (axis, pos, start, end)


def _doors(cuts, hall):
    # Each cut joins two subtrees. Put its door next to the entry room if possible.
    doors = []
    direct = 0
    for axis, pos, start, end in cuts:
        other = 1 - axis
        points = {start, end}
        for direction, p, a, b in cuts:
            if direction == other and start < p < end and pos in (a, b):
                points.add(p)
        points = sorted(points)
        adjacent = pos in (hall[axis], hall[axis + 2])
        spans = [(adjacent and hall[other] <= a and b <= hall[other + 2], b - a, a)
                 for a, b in zip(points, points[1:]) if b - a >= 110]
        if not spans:
            return None
        connected, length, a = max(spans)
        direct += connected
        doors.append(a + (length - 90) // 20 * 10)
    return direct, doors


def design(apt: Apartment, count: int) -> Apartment:
    if apt.walls or count not in (2, 3, 4):
        return apt
    x, y, u, v = apt.entry
    if u - x + v - y < 60:
        return apt
    xs, ys = zip(*apt.outline)
    box = min(xs), min(ys), max(xs), max(ys)
    if len(set(xs)) != 2 or len(set(ys)) != 2 or min(box[2] - box[0], box[3] - box[1]) < 120:
        return apt
    openings = [apt.entry, *apt.windows]
    sizes = {tuple(sorted(f.size)) for f in apt.furniture if f.required}
    target = (box[2] - box[0]) * (box[3] - box[1]) / count

    @cache
    def splits(room):
        return list(_splits(room, openings, count))

    @cache
    def quality(room):
        x, y, u, v = room
        short, long = sorted((u - x, v - y))
        area = short * long / target
        penalty = (area - 1) ** 2 + .25 * (long / short - 1) ** 2
        fits = {s for s in sizes if s[0] <= short and s[1] <= long}
        return any(_contains(room, w) for w in apt.windows), penalty, fits

    # Bound the search before the expensive grid flood. Reconsider doors after
    # each split: a later T junction may land exactly on an earlier opening.
    beam = [((box,), ())]
    for depth in range(1, count):
        candidates = []
        for rooms, cuts in beam:
            for i, room in enumerate(rooms):
                for left, right, cut in splits(room):
                    parts = rooms[:i] + (left, right) + rooms[i + 1:]
                    walls = cuts + (cut,)
                    hall = next(r for r in parts if _contains(r, apt.entry))
                    result = _doors(walls, hall)
                    if not result:
                        continue
                    direct, doors = result
                    light, penalties, fits = zip(*(quality(r) for r in parts))
                    if sizes and not sizes.issubset(set().union(*fits)):
                        continue
                    # If there are too few windows, prefer a dark hall to a dark bedroom.
                    score = (-sum(light), sum(penalties) + 1.5 * (depth - direct) + quality(hall)[0])
                    candidates.append((score, parts, walls, doors))
        if not candidates:
            return apt
        best = nsmallest(48, candidates)
        beam = [(parts, walls) for _, parts, walls, _ in best]

    for _, _, cuts, doors in best:
        walls = [Wall(id=f'w{i}', load_bearing=False, line=_line(*cut),
                      door=_line(*cut[:2], d, d + 90))
                 for i, (cut, d) in enumerate(zip(cuts, doors), 1)]
        result = Apartment(**{**apt.model_dump(), 'walls': walls})
        if validate(result.model_dump(), 'base', {'items': []}, partial=True)['valid']:
            return result
    return apt
