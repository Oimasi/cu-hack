"""Deterministic, furniture-aware shortlist of structural changes."""

from bisect import bisect_right
from collections.abc import Iterator
from itertools import combinations, pairwise

from solver import _role


def _inside(x, y, boundary):
    return sum(x < a == c and b <= y < d for a, b, c, d in boundary) % 2


def _touch(a, b):
    return max(a[0], b[0]) <= min(a[2], b[2]) and max(a[1], b[1]) <= min(a[3], b[3])


def _rooms(boundary, lines, windows, doors=()):
    # Compress each grid axis at vertices. Closed walls are exact cell edges.
    segments = boundary + lines
    xs = sorted({s[i] for s in segments for i in (0, 2)})
    ys = sorted({s[i] for s in segments for i in (1, 3)})
    cells = {(i, j) for i, (a, c) in enumerate(pairwise(xs))
             for j, (b, d) in enumerate(pairwise(ys)) if _inside((a + c) / 2, (b + d) / 2, boundary)}
    if not cells:
        return []
    blocked = set()
    for a, b, c, d in lines:
        i, j = xs.index(a), ys.index(b)
        if a == c:
            blocked.update(((i - 1, k), (i, k)) for k in range(j, ys.index(d)))
        else:
            blocked.update(((k, j - 1), (k, j)) for k in range(i, xs.index(c)))

    labels = {}
    rooms = []
    for cell in sorted(cells):
        if cell in labels:
            continue
        stack = [cell]
        members = []
        labels[cell] = len(rooms)
        while stack:
            i, j = current = stack.pop()
            members.append(current)
            for other in ((i - 1, j), (i + 1, j), (i, j - 1), (i, j + 1)):
                edge = (current, other) if current < other else (other, current)
                if other in cells and other not in labels and edge not in blocked:
                    labels[other] = labels[cell]
                    stack.append(other)
        width = max(xs[i + 1] for i, _ in members) - min(xs[i] for i, _ in members)
        depth = max(ys[j + 1] for _, j in members) - min(ys[j] for _, j in members)
        area = sum((xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]) for i, j in members)
        rooms.append((width, depth, area, [], []))

    if any(a not in labels or b not in labels or labels[a] == labels[b] for a, b in blocked):
        return []  # At least one wall faces the outside or does not separate rooms.
    for index, (a, b, c, d) in enumerate((*windows, *doors)):
        x, y = (a + c) / 2, (b + d) / 2
        for dx, dy in ((-1, 0), (1, 0)) if a == c else ((0, -1), (0, 1)):
            cell = bisect_right(xs, x + dx) - 1, bisect_right(ys, y + dy) - 1
            if cell not in labels:
                continue
            room = rooms[labels[cell]]
            if index < len(windows):
                room[3].append((a == c, c - a + d - b))
                break
            room[4].append(index - len(windows))
    return rooms


def _quality(rooms, furniture, wishes):
    if not rooms:
        return None
    fits, near = {}, {}
    for item in furniture:
        key = item["id"]
        a, b = item["size"]
        fits[key], near[key] = set(), set()
        for i, (width, depth, area, windows, _) in enumerate(rooms):
            if a * b + 3600 > area:
                continue
            for w, d in ((a, b), (b, a)):
                if not ((w + 60 <= width and 60 <= d <= depth)
                        or (d + 60 <= depth and 60 <= w <= width)):
                    continue
                fits[key].add(i)
                if any(length >= 60 and (d if vertical else w) >= 60
                       for vertical, length in windows):
                    near[key].add(i)
        if item["required"] and not fits[key]:
            return None

    by_window = {w["items"][0] for w in wishes if w["type"] == "near_window"}
    preferred = {key: (near[key] or options) if key in by_window else options
                 for key, options in fits.items()}
    score = 0
    for wish in wishes:
        a, *rest = wish["items"]
        kind = wish["type"]
        if kind == "near_window":
            score += 100 * bool(near.get(a))
        elif kind in {"same_room", "separate"}:
            b = rest[0]
            left, right = preferred.get(a, set()), preferred.get(b, set())
            if kind == "same_room":
                shared = left & right
                score += 100 * bool(shared)
                if a in by_window and b in by_window:
                    # Two desks can share a wide window without darkening the bedroom.
                    score += 12 * any(sum(n // 60 for _, n in rooms[i][3]) >= 2 for i in shared)
            else:
                score += 100 * bool(left and right and len(left | right) > 1)

    target = 2 if any(w["type"] in ("separate", "exclusive_room") for w in wishes) else 1
    beds = {f['id'] for f in furniture if _role(f) == 'bed'}
    if any(w['type'] == 'separate' and beds.issuperset(w['items']) for w in wishes):
        target = 3
    score -= 8 * abs(len(rooms) - target)
    score += 3 * sum(any(n >= 60 for _, n in room[3]) for room in rooms)
    score += 14 * min(r[2] for r in rooms) / sum(r[2] for r in rooms)
    return score


def _on_axis(axis, fixed, start, end):
    return (start, fixed, end, fixed) if axis == 0 else (fixed, start, fixed, end)


def _splits(boundary, walls, openings):
    segments = boundary + tuple(wall["line"] for wall in walls)
    for axis in (0, 1):
        other = 1 - axis
        low, high = min(s[other] for s in boundary), max(s[other + 2] for s in boundary)
        for fixed in range(low + 10, high, 10):
            cuts = {s[i] for s in segments if s[other] <= fixed <= s[other + 2]
                    for i in (axis, axis + 2)}
            for start, end in pairwise(sorted(cuts)):
                if end - start < 100:
                    continue
                line = _on_axis(axis, fixed, start, end)
                if any(_touch(line, opening) for opening in openings):
                    continue
                if any(s[other] == s[other + 2] == fixed
                       and max(start, s[axis]) < min(end, s[axis + 2]) for s in segments):
                    continue
                middle = (start + end) / 2
                if axis == 0 and not (_inside(middle, fixed - 1, boundary)
                                      and _inside(middle, fixed + 1, boundary)):
                    continue
                if axis == 1 and not (_inside(fixed - 1, middle, boundary)
                                      and _inside(fixed + 1, middle, boundary)):
                    continue
                yield line


def _doors(line, boundary, walls, entry, old_door, hall=False, bed_span=0, storage=False):
    axis = int(line[0] == line[2])
    other = 1 - axis
    start, end, fixed = line[axis], line[axis + 2], line[other]
    obstacles = boundary + walls
    old_width = old_door[axis + 2] - old_door[axis] if old_door else 0
    widths = (old_width, 90, 80) if 80 <= old_width <= 120 else (90, 80)
    for width in dict.fromkeys(widths):
        lo, hi = start + 10, end - width - 10
        if lo > hi:
            continue
        # Favor approaches near the entry; keep several substantially different door positions.
        entry_at = (entry[axis] + entry[axis + 2]) / 2
        preferred = min(max(entry_at, start + .33 * (end - start)), start + .67 * (end - start))
        if hall:
            # Offset the door toward a side wall, leaving a door-width return.
            preferred = start + 1.5 * width
        if storage:
            # Keep the longest continuous wall for the wardrobe and its working front.
            preferred = start if entry_at <= (start+end)/2 else end
        if old_door and max(old_door[axis] - start, end - old_door[axis+2]) < bed_span <= hi - start:
            # Free a continuous wall for the bed and its approach on the longer side.
            preferred = start if old_door[axis] - start <= end - old_door[axis+2] else end
        accepted = []
        starts = sorted(range(lo, hi + 1, 10), key=lambda at: abs(at + width / 2 - preferred))
        for at in starts:
            door = _on_axis(axis, fixed, at, at + width)
            if door == old_door or any(abs(at - p) < 70 for p in accepted):
                continue
            if any(_touch(door, wall) for wall in walls):
                continue
            for offset in range(0, width - 59, 10):
                p = at + offset
                x, y, u, v = ((p, fixed - 60, p + 60, fixed + 60) if axis == 0
                              else (fixed - 60, p, fixed + 60, p + 60))
                if _inside((x + u) / 2, (y + v) / 2, boundary) and not any(
                    a < u and c > x and b < v and d > y for a, b, c, d in obstacles
                ):
                    accepted.append(at)
                    yield door
                    break
            if len(accepted) == 3:
                return
        if accepted:
            return


def proposals(apartment: dict) -> Iterator[dict]:
    """Yield ranked wall edits in centimeters for downstream placement and validation."""
    outline = apartment["outline"]
    boundary = tuple((*map(min, a, b), *map(max, a, b))
                     for a, b in pairwise([*outline, outline[0]]))
    entry, windows = apartment["entry"], tuple(apartment["windows"])
    walls = tuple(apartment["walls"])
    removable = tuple(w for w in walls if not w["load_bearing"])
    private = {key for wish in apartment['wishes'] if wish['type'] == 'exclusive_room'
               for key in wish['items']}
    bed_span = max((f['size'][0] + 60 for f in apartment['furniture'] if f['id'] in private
                    and f['size'][0] >= 140 and _role(f) == 'bed'), default=0)
    beds = {f['id'] for f in apartment['furniture'] if _role(f) == 'bed'}
    family = any(w['type'] == 'separate' and beds.issuperset(w['items']) for w in apartment['wishes'])
    candidates = []
    private_splits = []
    wardrobes = [f['size'] for f in apartment['furniture'] if _role(f) == 'wardrobe']
    # In a studio, try a coat closet and an aisle before the windowed living space.
    hall_depth = 0
    if not walls and len(boundary) == 4 and any(_role(f) == 'bed' for f in apartment['furniture']):
        hall_depth = max((min(f['size']) + 80 for f in apartment['furniture']
                          if _role(f) == 'wardrobe'), default=0)

    def rank(removed, remaining, line=None, old_door=None):
        lines = tuple(w["line"] for w in remaining)
        # A new split away from existing openings has the same neighbours along its length.
        portals = (entry, *(w['door'] for w in remaining), line) if (family or wardrobes) and line and not removed else ()
        rooms = _rooms(boundary, lines + ((line,) if line else ()), windows, portals)
        score = _quality(rooms, apartment["furniture"], apartment["wishes"])
        if score is None:
            return
        normal = int(entry[1] == entry[3])
        hall = (hall_depth and line and line[normal] == line[normal+2]
                and abs(line[normal]-entry[normal]) == hall_depth)
        if hall:
            score += 10
        storage = False
        if wardrobes and walls and portals and not family:
            storage = any(not windows_here and links == [len(portals)-1] and
                          any(min(w, h) == depth+80 and max(w, h) >= width for width, depth in wardrobes)
                          for w, h, _, windows_here, links in rooms)
            if storage:
                score += 6
        doors = tuple(_doors(line, boundary, lines, entry, old_door, hall, bed_span, storage)) if line else (None,)
        if doors:
            cost = len(removed) + bool(line) - bool(old_door)
            if line:
                # Leave a return for trim and the swing of an existing door.
                for a, b, u, v in (entry, *(w['door'] for w in remaining)):
                    gap = max(a-line[2], line[0]-u, b-line[3], line[1]-v)
                    cost += max(0, 30-gap) / 10
            if family and portals and cost == 1:
                # Balance a daylight living area against the smaller of two private bedrooms.
                bedrooms = [r for r in rooms if r[3] and len(r[4]) == 1 and 0 not in r[4]
                            and min(r[:2]) >= 220 and r[2] >= 80000]
                living = max((r[2] for r in rooms if r[3] and len(r[4]) > 1 and 0 not in r[4]), default=0)
                if len(bedrooms) >= 2 and living >= 120000:
                    for door in doors:
                        gap = min(max(a-door[2], door[0]-u, b-door[3], door[1]-v)
                                  for a, b, u, v in portals[:-1])
                        # Beyond a 2.4 m short side, reserve spare space for the common room.
                        short = min(min(r[:2]) for r in bedrooms)
                        private_splits.append((living * min(short, 240), gap, line, door))
                    return
            candidates.append((score - cost, tuple(w["id"] for w in removed), line, doors))

    for count in range(1, len(removable) + 1):
        for removed in combinations(removable, count):
            rank(removed, tuple(w for w in walls if w not in removed))
    # Consider re-dividing two merged rooms as well as replacing a single partition.
    for removed in ((), *((wall,) for wall in removable), *combinations(removable, 2)):
        remaining = tuple(w for w in walls if w not in removed)
        openings = (entry, *windows, *(w["door"] for w in remaining))
        if len(removed) == 1:
            rank(removed, remaining, tuple(removed[0]["line"]), tuple(removed[0]["door"]))
        for line in _splits(boundary, remaining, openings):
            if not removed or line != tuple(removed[0]["line"]):
                rank(removed, remaining, line)

        # Try these before spending the placement budget ranking demolition options.
        if not removed:
            for _, _, line, door in sorted(private_splits, reverse=True):
                yield {'remove': [], 'add': [{'line': list(line), 'door': list(door)}]}

    # Spread the first few solver calls across distinct edits, not adjacent grid lines.
    distinct, nearby, groups = [], [], {}
    for candidate in sorted(candidates, key=lambda c: -c[0]):
        _, removed, line, _ = candidate
        if not line:
            distinct.append(candidate)
            continue
        axis = int(line[0] == line[2])
        fixed = line[1 - axis]
        positions = groups.setdefault((removed, axis, line[axis], line[axis + 2]), [])
        if any(abs(fixed - other) < 70 for other in positions):
            nearby.append(candidate)
        else:
            distinct.append(candidate)
            positions.append(fixed)

    def emit(candidate, index):
        _, removed, line, doors = candidate
        return {"remove": list(removed),
                "add": [{"line": list(line), "door": list(doors[index])}] if line else []}

    for i, candidate in enumerate(distinct[:7]):
        yield emit(candidate, 0)
        # A central entry may leave neither side wide enough for a bed and a walk-around.
        if i == 1 and not walls and len(boundary) == 4 and len(windows) >= 2 and any(
                _role(f) == 'bed' and f['size'][0] >= 140 for f in apartment['furniture']):
            axis = int(entry[0] == entry[2])
            low, high = min(s[axis] for s in boundary), max(s[axis+2] for s in boundary)
            middle = (low + high) // 20 * 10
            edge = entry[1-axis]
            far = max((s[j] for s in boundary for j in (1-axis, 3-axis)), key=lambda a: abs(a-edge))
            hall = edge + (150 if far > edge else -150)
            if abs(far-edge) >= 420 and low+260 <= middle <= high-260:
                cross = _on_axis(axis, hall, low, high)
                divider = _on_axis(1-axis, middle, min(hall, far), max(hall, far))
                if any(_touch(line, w) for line in (cross, divider) for w in windows):
                    continue
                near = hall + 20 if far > edge else hall - 110
                yield {'remove': [], 'add': [
                    {'line': list(cross), 'door': list(_on_axis(axis, hall, middle-180, middle-90))},
                    {'line': list(divider), 'door': list(_on_axis(1-axis, middle, near, near+90))}]}
    for candidate in distinct[:3]:
        if len(candidate[3]) > 1:
            yield emit(candidate, 1)
    for i, candidate in enumerate(distinct + nearby):
        first = 2 if i < 3 else 1 if i < 7 else 0
        for index in range(first, len(candidate[3])):
            yield emit(candidate, index)
