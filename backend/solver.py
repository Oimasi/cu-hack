"""Bounded furniture search for one already chosen wall configuration."""

from collections import Counter
from heapq import nlargest
from time import monotonic
from typing import NamedTuple


STEP = 10
SIDE = 6
BEAM = 12
FRONT_DEPTH = {'desk': 9, 'wardrobe': 8, 'sofa': SIDE, 'piano': 8, 'storage': SIDE, 'shelf': SIDE}


def _role(item):
    name = item['name'].casefold()
    for role, stems in [('bed', ('кроват', 'тахт', 'кушетк', 'спальное место', 'bed')),
                        ('wardrobe', ('шкаф', 'wardrobe')),
                        ('chair', ('кресл', 'armchair')), ('sofa', ('диван', 'sofa')),
                        ('piano', ('пианино', 'фортепиано', 'рояль', 'piano')),
                        ('shelf', ('стеллаж', 'shelf')),
                        ('storage', ('обувниц', 'комод', 'dresser', 'shoe cabinet')),
                        ('plant', ('растени', 'куст', 'цветок', 'пальм', 'фикус', 'plant', 'shrub')),
                        ('dining', ('обеден', 'dining')), ('desk', ('письмен', 'рабочий стол', 'парта', 'парты', 'desk'))]:
        if any(stem in name for stem in stems):
            return role
    return ''


def _shift_union(bits, length, stride):
    span = 1
    while span < length:
        delta = min(span, length - span)
        bits |= bits >> (delta * stride)
        span += delta
    return bits


def _shift_intersection(bits, length, stride):
    span = 1
    while span < length:
        delta = min(span, length - span)
        bits &= bits >> (delta * stride)
        span += delta
    return bits


def _sample(bits, limit):
    count = bits.bit_count()
    if count <= limit:
        while bits:
            low = bits & -bits
            yield low.bit_length() - 1
            bits ^= low
        return
    targets = iter(i * (count - 1) // (limit - 1) for i in range(limit))
    target = next(targets)
    seen = 0
    for i, byte in enumerate(bits.to_bytes((bits.bit_length() + 7) // 8, "little")):
        size = byte.bit_count()
        while target < seen + size:
            n = byte
            for _ in range(target - seen):
                n &= n - 1
            yield 8 * i + (n & -n).bit_length() - 1
            target = next(targets, count)
        seen += size


class _Candidate(NamedTuple):
    x: int
    y: int
    angle: int
    room: int
    occupied: int
    blocked: int
    access: int
    gates: tuple
    sight: tuple
    contact: int
    clearance: int
    seat_access: int
    approaches: tuple
    chairs: int


def _conversation(sofa, size, chair, chair_size):
    # Aim for a chair across the coffee-table space, not behind the sofa.
    width, depth = (n // STEP for n in size)
    w, h = (n // STEP for n in chair_size)
    if chair.angle % 180:
        w, h = h, w
    x, y = chair.x - sofa.x, chair.y - sofa.y
    gap = (y-depth, -x-w, -y-h, x-depth)[sofa.angle // 90]
    offset = abs((2*y+h if sofa.angle % 180 else 2*x+w) - width)
    return max(0, 210 - 10*abs(gap-12) - 3*offset)


class _Floor:
    def __init__(self, apartment, changes):
        outline = apartment["outline"]
        self.x0, self.y0 = min(p[0] for p in outline), min(p[1] for p in outline)
        points = [((x - self.x0) // STEP, (y - self.y0) // STEP) for x, y in outline]
        width, self.height = max(x for x, _ in points), max(y for _, y in points)
        self.width = width
        # A blank column separates the rows of each cell/anchor bitset.
        self.pitch = width + 1
        self.shapes = {}
        p = self.pitch
        border = [(min(x, a), min(y, b), max(x, a), max(y, b))
                  for (x, y), (a, b) in zip(points, points[1:] + points[:1])]
        floor = 0
        for y in range(self.height):
            ends = sorted(x for x, low, a, high in border if x == a and low <= y < high)
            for left, right in zip(ends[::2], ends[1::2]):
                floor |= self.box(left, y, right - left, 1)
        self.floor = floor

        removed = set(changes.get("remove", ()))
        walls = [(self.line(w["line"]), self.line(w["door"])) for w in
                 [w for w in apartment["walls"] if w["id"] not in removed] + list(changes.get("add", ()))]
        self.closed = self.edges(line for line, _ in walls)
        dv, dh = self.edges(door for _, door in walls)
        self.solid = self.closed[0] & ~dv, self.closed[1] & ~dh
        bv, bh = self.edges(border)
        self.contact = self.solid[0] | bv, self.solid[1] | bh
        ev, eh = self.edges([self.line(apartment["entry"])])
        openings = dv | ev | dh | eh | ((dv | ev) >> 1) | ((dh | eh) >> p)
        self.furnishable = floor & ~openings
        self.squares = self.starts(floor, SIDE, SIDE, self.solid)
        self.wall_side = _shift_union(self.solid[0], SIDE, p), _shift_union(self.solid[1], SIDE, 1)
        low, high, _ = self.landings(self.line(apartment["entry"]))
        self.entry = self.squares & (low | high)
        self.gates = [(low, shift) for _, door in walls for low, _, shift in [self.landings(door)]]
        self.doors = [self.line(apartment['entry']), *(door for _, door in walls)]
        self.swings = 0
        for i, (x, y, a, b) in enumerate(self.doors):
            radius = a - x + b - y
            # plans.js hinges at the first endpoint. Entry swings inward.
            inside = not i and floor & self.box(x, y, 1, 1)
            for d in range(radius):
                span = int((radius*radius - d*d - 1)**0.5) + 1
                if x == a:
                    left = x if inside else x - span
                    self.swings |= self.clipped_box(left, y+d, left+span, y+d+1)
                else:
                    bottom = y - span if not i and not inside else y
                    self.swings |= self.clipped_box(x+d, bottom, x+d+1, bottom+span)
        self.windows = [self.line(window) for window in apartment["windows"]]
        windows = self.edges(self.windows)
        self.window_edges = windows
        self.daylight = windows[0] | (windows[0] >> 1) | windows[1] | (windows[1] >> p)
        self.blind = tuple(wall & ~opening for wall, opening in zip(self.contact, windows))
        self.lattice = sum(self.box(x, 0, 1, self.height) for x in range(0, width, 4)) & sum(
            self.box(0, y, width, 1) for y in range(0, self.height, 4))

        rooms = []
        remaining = floor
        v, h = self.closed
        while remaining:
            reached = remaining & -remaining
            while True:
                expanded = reached | remaining & (((reached & ~v) >> 1) | ((reached << 1) & ~v)
                                                   | ((reached & ~h) >> p) | ((reached << p) & ~h))
                if expanded == reached:
                    break
                reached = expanded
            rooms.append(reached)
            remaining ^= reached
        self.rooms = rooms

    def line(self, line):
        x, y, a, b = line
        return ((x - self.x0) // STEP, (y - self.y0) // STEP,
                (a - self.x0) // STEP, (b - self.y0) // STEP)

    def box(self, x, y, w, h):
        if w <= 0 or h <= 0:
            return 0
        size = w, h
        if size not in self.shapes:
            row = (1 << w) - 1
            self.shapes[size] = sum(row << (i * self.pitch) for i in range(h))
        return self.shapes[size] << (x + y * self.pitch)

    def edges(self, lines):
        v = h = 0
        for x, y, a, b in lines:
            if x == a:
                v |= self.box(x, y, 1, b - y)
            else:
                h |= self.box(x, y, a - x, 1)
        return v, h

    def starts(self, cells, w, h, walls):
        p = self.pitch
        starts = _shift_intersection(_shift_intersection(cells, w, 1), h, p)
        if w > 1:
            starts &= ~(_shift_union(_shift_union(walls[0], w - 1, 1), h, p) >> 1)
        if h > 1:
            starts &= ~(_shift_union(_shift_union(walls[1], w, 1), h - 1, p) >> p)
        return starts

    def landings(self, door):
        x, y, a, b = door
        if x == a:
            high = self.box(x, y, 1, b - y - SIDE + 1)
            return high >> SIDE if x >= SIDE else 0, high, SIDE
        high = self.box(x, y, a - x - SIDE + 1, 1)
        shift = SIDE * self.pitch
        return high >> shift if y >= SIDE else 0, high, shift

    def window_mask(self, w, h):
        mask = 0
        for x, y, a, b in self.windows:
            if x == a and h >= SIDE and b - y >= SIDE:
                for left in (x - w - 5, x):
                    mask |= self.clipped_box(left, y + SIDE - h, left + 6, b - SIDE + 1)
            if y == b and w >= SIDE and a - x >= SIDE:
                for bottom in (y - h - 5, y):
                    mask |= self.clipped_box(x + SIDE - w, bottom, a - SIDE + 1, bottom + 6)
        return mask

    def clipped_box(self, left, bottom, right, top):
        x, y = max(0, left), max(0, bottom)
        return self.box(x, y, max(0, min(self.width, right) - x), max(0, min(self.height, top) - y))

    def sight(self, x, y, w, h):
        for a, b, u, v in self.windows:
            if a == u:
                lo, hi = max(y, b), min(y + h, v)
                if hi - lo < SIDE or x < a < x + w:
                    continue
                start, end = (x + w, a) if x < a else (a, x)
                clearance = self.corridor(start, lo, end - start, hi - lo, x < a, True)
            else:
                lo, hi = max(x, a), min(x + w, u)
                if hi - lo < SIDE or y < b < y + h:
                    continue
                start, end = (y + h, b) if y < b else (b, y)
                clearance = self.corridor(lo, start, hi - lo, end - start, y < b, False)
            if clearance is not None:
                yield clearance

    def corridor(self, x, y, w, h, before, vertical):
        if not 0 <= (w if vertical else h) <= 5:
            return None
        if w == 0 or h == 0:
            return 0
        # Include the furniture-facing edge in the no-wall test.
        left, bottom = x + (not vertical or not before), y + (vertical or not before)
        cells = self.box(x, y, w, h)
        if (cells & ~self.floor or self.box(left, y, w - (not vertical), h) & self.solid[0]
                or self.box(x, bottom, w, h - vertical) & self.solid[1]):
            return None
        return cells

    def strips(self, x, y, w, h, angle, depth, cells):
        # Full-width floor strips, in front and behind at this rotation.
        if angle:
            boxes = ((x-depth, y, depth, h), (x+w, y, depth, h))
        else:
            boxes = ((x, y+h, w, depth), (x, y-depth, w, depth))
        for a, b, u, v in boxes:
            mask = self.box(a, b, u, v) if a >= 0 and b >= 0 and a+u <= self.width else 0
            yield 0 if mask & ~cells else mask

    def chairs(self, role, x, y, w, h, angle):
        if role not in ('desk', 'dining'):
            return 0
        vertical = angle % 180 == 90 if role == 'desk' else h > w
        length = h if vertical else w
        if role == 'desk':
            depth, centers, sides = SIDE, (length*2,), (angle in (0, 270),)
        else:
            depth, centers, sides = 5, (length, 3*length), (False, True)
            if length < 2*depth:
                return -1
        mask = 0
        for center in centers:
            # Quarter-cell centers; round the two outside edges outwards.
            start = (center - 2*depth)//4
            end = (center + 2*depth + 3)//4
            for positive in sides:
                if vertical:
                    left, bottom, u, v = x + (w if positive else -depth), y+start, depth, end-start
                else:
                    left, bottom, u, v = x+start, y + (h if positive else -depth), end-start, depth
                if left < 0 or bottom < 0 or left+u > self.width or bottom+v > self.height:
                    return -1
                mask |= self.box(left, bottom, u, v)
        room = next((r for r in self.rooms if r & self.box(x, y, 1, 1)), 0)
        return -1 if mask & (~room | self.swings) else mask

    def walk_length(self, free, start, end, limit):
        reached = free & start
        p = self.pitch
        for distance in range(limit):
            if reached & end:
                return distance
            more = reached | free & (reached << 1 | reached >> 1 | reached << p | reached >> p)
            if more == reached:
                break
            reached = more
        return limit

    def routes(self, cells):
        # Keep each walk inside this room, including both ends of a transit route.
        free = self.starts(cells, SIDE, SIDE, self.closed)
        openings = [self.entry, *(gate | gate << shift for gate, shift in self.gates)]
        faces = [opening & free for opening in openings if opening & free]
        limit = free.bit_count()
        for i, start in enumerate(faces):
            for end in faces[:i]:
                distance = self.walk_length(free, start, end, limit)
                if distance < limit:
                    yield free, start, end, distance

    def candidates(self, size, wants_window, role, deadline):
        w, h = (n // STEP for n in size)
        p = self.pitch
        for angle, w, h in [(0, w, h)] + ([(90, h, w)] if w != h or role == 'bed' else []):
            if monotonic() >= deadline:
                return
            if w > self.width or h > self.height:
                continue
            starts = self.starts(self.furnishable & ~self.swings, w, h, self.closed)
            v, f = self.contact
            v, f = _shift_intersection(v, h, p), _shift_intersection(f, w, 1)
            touches = v, v >> w, f, f >> (h * p)
            edge = touches[0] | touches[1] | touches[2] | touches[3]
            near = self.window_mask(w, h) if wants_window else 0
            if role == 'plant' and not wants_window:
                near = _shift_union(_shift_union(self.daylight, w, 1), h, p)
            if role in ('bed', 'sofa', 'piano'):
                vertical, horizontal = self.blind
                if angle == 0:
                    front = _shift_intersection(horizontal, w, 1)
                    reverse = front >> (h * p)
                else:
                    reverse = _shift_intersection(vertical, h, p)
                    front = reverse >> w
            for room, cells in enumerate(self.rooms, 1):
                anchors = starts & cells
                routes = tuple(self.routes(cells)) if anchors and role in ('bed', 'chair') and self.gates else ()
                interior = anchors & ~edge & ~near
                # shortcut: sample wall and interior anchors; increase sampling for tighter cases.
                for group, limit in ((anchors & near & edge, 24), (anchors & near & ~edge, 16),
                                     (anchors & edge & ~near, 60 if role == 'bed' and size[0] < 140 else 24),
                                     (interior & self.lattice, 12),
                                     (interior & ~self.lattice, 8)):
                    if monotonic() >= deadline:
                        return
                    for index in _sample(group, limit):
                        y, x = divmod(index, p)
                        lv, lh = self.wall_side
                        west = east = north = south = 0
                        if h >= SIDE:
                            if x >= SIDE:
                                west = self.box(x - SIDE, y, 1, h - SIDE + 1) & ~(lv >> SIDE)
                            east = self.box(x + w, y, 1, h - SIDE + 1) & ~lv
                        if w >= SIDE:
                            if y >= SIDE:
                                north = self.box(x, y - SIDE, w - SIDE + 1, 1) & ~(lh >> (SIDE * p))
                            south = self.box(x, y + h, w - SIDE + 1, 1) & ~lh
                        access = (north | south | west | east) & self.squares
                        approaches = ()
                        if not access:
                            continue
                        blocked = self.clipped_box(x - 5, y - 5, x + w, y + h)
                        free = self.squares & ~blocked
                        gates = tuple(free & (free >> shift) & gate for gate, shift in self.gates)
                        if not free & self.entry or not all(gates):
                            continue
                        bit = 1 << index
                        contact = sum(length for mask, length in zip(touches, (h, h, w, w)) if mask & bit)
                        sight = tuple(self.sight(x, y, w, h)) if wants_window and near & bit else ()
                        facing = angle
                        clearance = 0
                        seat_access = 0
                        if role == 'plant':
                            contact += 30 * (self.box(x, y, w, h) & self.daylight).bit_count()
                        if role in FRONT_DEPTH:
                            depth = FRONT_DEPTH[role]
                            clearance, other = self.strips(x, y, w, h, angle, depth, cells)
                            if not (clearance or other) and depth > SIDE:
                                clearance, other = self.strips(x, y, w, h, angle, SIDE, cells)
                                contact -= 30
                            if not clearance and other:
                                facing += 180
                                clearance = other
                            if clearance:
                                contact += 70
                            if role in ('sofa', 'piano') and (reverse if facing >= 180 else front) & bit:
                                contact += 190 if role == 'sofa' else 70
                            if role == 'sofa':
                                seat_access = clearance
                                lounge = tuple(self.strips(x, y, w, h, angle, 19, cells))[facing // 180]
                                if lounge:
                                    contact += 40
                                    clearance = lounge
                            if role == 'sofa' and cells & self.entry:
                                a, b, u, v = self.doors[0]
                                aligned = y < v and b < y+h if angle else x < u and a < x+w
                                if aligned and (b >= y+h, u <= x, v <= y, a >= x+w)[facing // 90]:
                                    contact -= 130
                            # Side light avoids glare on a desk screen.
                            if role == 'desk' and 0 in sight:
                                ends = (self.box(x, y, w, 1) | self.box(x, y+h, w, 1) if angle else
                                        self.box(x, y, 1, h) | self.box(x+w, y, 1, h))
                                if ends & self.window_edges[angle // 90]:
                                    contact += 25
                        if role == 'dining' or (role == 'bed' and size[0] >= 140):
                            axis = not angle if role == 'bed' else angle
                            left, right = self.strips(x, y, w, h, axis, SIDE, cells)
                            clearance = left | right
                            if left and right:
                                contact += 400 if role == 'bed' else 85
                                if role == 'bed':
                                    # Allow a 60 cm wardrobe plus 80 cm in front of it.
                                    if angle:
                                        walls = ((x+3, y-14, w-6, 1), (x+3, y+h+14, w-6, 1))
                                    else:
                                        walls = ((x-14, y+3, 1, h-6), (x+w+14, y+3, 1, h-6))
                                    if any(0 <= a <= self.width and 0 <= b <= self.height and
                                           not self.box(a, b, u, v) & ~self.blind[angle // 90] for a, b, u, v in walls):
                                        contact += 20
                        if role == 'chair':
                            for area, start, end, direct in routes:
                                detour = self.walk_length(area & free, start, end, direct + SIDE) - direct
                                contact -= 180 * max(0, detour)
                        if role == 'bed':
                            if routes:
                                # Prefer another 30 cm beside the walker, but keep tight studios feasible.
                                margin = SIDE // 2
                                tight = self.clipped_box(x-SIDE+1-margin, y-SIDE+1-margin,
                                                         x+w+margin, y+h+margin)
                                for area, start, end, direct in routes:
                                    wide = self.walk_length(area & ~tight, start, end, direct + SIDE)
                                    if wide > direct:
                                        walk = self.walk_length(area & free, start, end, wide)
                                        contact -= 150 * (wide-direct) + 60 * (walk-direct)
                            if front & bit:
                                contact += 270
                            elif reverse & bit:
                                facing += 180
                                contact += 270
                            approaches = (north, south) if angle else (west, east)
                            if size[0] < 140:
                                approaches = (approaches[0] | approaches[1],)
                                sides = self.strips(x, y, w, h, not angle, SIDE, cells)
                                clearance = next((side for side in sides if side), 0)
                                if clearance:
                                    contact += 45
                                foot = tuple(self.strips(x, y, w, h, angle, SIDE, cells))[facing // 180]
                                if foot:
                                    contact += 40
                                    clearance |= foot
                            else:
                                foot = tuple(self.strips(x, y, w, h, angle, SIDE, cells))[facing // 180]
                                if foot:
                                    contact += 25
                                    clearance |= foot
                                else:
                                    contact -= 210
                        if role in ('bed', 'sofa'):
                            for a, b, u, v in self.doors:
                                gap = max(a - x - w, x - u, b - y - h, y - v, 0)
                                contact -= max(0, 9 - gap) * (30 if role == 'bed' else 5)
                        if role in FRONT_DEPTH:
                            approaches = ((south, west, north, east)[facing // 90],)
                        if role == 'wardrobe':
                            backs = touches[:2] if angle else touches[2:]
                            if (backs[0] | backs[1]) & bit:
                                contact += 115
                            if self.box(x, y, w, h) & self.daylight:
                                contact -= 350
                        if role in ('bed', 'wardrobe', 'piano', 'shelf'):
                            for a, b, u, v in self.windows:
                                gap = max(a - x - w, x - u, b - y - h, y - v, 0)
                                contact -= max(0, (12 if role == 'piano' else 7) - gap) * 24
                        chairs = self.chairs(role, x, y, w, h, facing)
                        if chairs < 0 and role == 'desk':
                            facing = (facing + 180) % 360
                            chairs = self.chairs(role, x, y, w, h, facing)
                            approaches = ((south, west, north, east)[facing // 90],)
                            clearance = tuple(self.strips(x, y, w, h, angle, SIDE, cells))[facing // 180]
                        if chairs >= 0:
                            yield _Candidate(x, y, facing, room, self.box(x, y, w, h),
                                             blocked, access, gates, sight, contact, clearance, seat_access, approaches, chairs)

    def reachable(self, free, chosen):
        reached = free & self.entry
        if not reached or any(not (free & (free >> shift) & gate) for gate, shift in self.gates):
            return False
        p = self.pitch
        while True:
            expanded = reached | free & ((reached << 1) | (reached >> 1) | (reached << p) | (reached >> p))
            if expanded == reached:
                break
            reached = expanded
        return (all(reached & (reached >> shift) & gate for gate, shift in self.gates)
                and all(reached & room for room in self.rooms)
                and all(not candidate or reached & candidate.access for candidate in chosen) and reached)


class _State(NamedTuple):
    rank: tuple
    chosen: tuple
    occupied: int
    free: int
    rooms: int
    relations: int
    sight: tuple
    chairs: int = 0


def place(apartment: dict, variant: str, changes: dict, deadline: float, validate: callable, emit=None,
          on_score=None) -> dict:
    """Return a validator-approved plan or a reason; emitted previews may be partial."""
    timed_out = {"reason": "Не удалось завершить поиск расстановки за отведённое время"}
    if monotonic() >= deadline:
        return timed_out
    required = [item for item in apartment["furniture"] if item["required"]]
    for item in required:
        if max(item["size"]) < SIDE * STEP:
            return {"reason": f'К предмету {item["id"]} нет стороны длиной 60 см для подхода'[:500]}

    changes = {"remove": changes["remove"], "add": changes["add"]} if variant == "remodel" else {}
    floor = _Floor(apartment, changes)
    if not floor.reachable(floor.squares, ()):
        return {"reason": "Не удалось обеспечить сквозной проход шириной 60 см при этих стенах"}
    wishes = apartment["wishes"]
    near = Counter(wish["items"][0] for wish in wishes if wish["type"] == "near_window")
    exclusive = [set(wish["items"]) for wish in wishes if wish["type"] == "exclusive_room"]
    # Include the four 50 cm chairs when ordering pieces by area.
    items = sorted((item for item in apartment["furniture"] if max(item["size"]) >= SIDE * STEP),
                   key=lambda item: (not item["required"], -near[item["id"]],
                                      not any(item['id'] in group for group in exclusive),
                                      -item["size"][0] * item["size"][1] - (4*50*50 if _role(item) == 'dining' else 0),
                                      item["id"]))

    roles = [_role(item) for item in items]
    beds = {i['id'] for i, r in zip(items, roles) if r == 'bed'}
    bedroom_items = {key for wish in wishes if wish['type'] == 'same_room' and beds.intersection(wish['items'])
                     for key in wish['items']}
    # Prefer a private bedroom over a walk-through room or the entrance hall.
    privacy = [0]
    closets = set()
    closet_doors = 0
    for i, cells in enumerate(floor.rooms, 1):
        doors = [gate | (gate << shift) for gate, shift in floor.gates if cells & (gate | (gate << shift))]
        if (changes.get('add') and 'wardrobe' in roles and len(doors) == 1
                and not cells & (floor.entry | floor.daylight) and cells.bit_count() <= 600):
            closets.add(i)
            closet_doors |= doors[0]
    for cells in floor.rooms:
        # A door to a private walk-in wardrobe does not make the bedroom a passage.
        doors = sum(bool(cells & (gate | (gate << shift)) & ~closet_doors) for gate, shift in floor.gates)
        privacy.append(-320 * bool(cells & floor.entry) - 720 * max(0, doors - 1)
                       - 90 * (not cells & floor.daylight) - 45 * (cells.bit_count() < 800))

    def snapshot(state):
        return {**changes, "items": [
            {"id": item["id"], "x": c.x * STEP + floor.x0,
             "y": c.y * STEP + floor.y0, "angle": c.angle}
            for item, c in zip(items, state.chosen) if c]}

    pools = {}
    # A corridor-width room cannot comfortably serve as a furnished living area.
    cramped = sum(not _shift_intersection(_shift_intersection(room, 15, 1), 15, floor.pitch)
                  for room in floor.rooms)
    # Reserve swing space between new openings and all preceding doors, including the entry.
    conflict = sum(max(0, 9 - max(a-u, x-c, b-v, y-d))
                   for i, (x, y, u, v) in enumerate(floor.doors)
                   if i >= len(floor.doors) - len(changes.get('add', ()))
                   for a, b, c, d in floor.doors[:i])
    initial = (0, 0, -180 * len(floor.rooms) - 80 * cramped - 60 * conflict, floor.squares.bit_count())
    beam = [_State(initial, (), 0, floor.squares, 0, 0, ())]
    best = None
    best_rank = (-1,)
    reason = "Не удалось расставить обязательную мебель, сохранив подходы шириной 60 см"

    for depth in range(len(items) + 1):
        if depth >= len(required):
            # Geometry is authoritative; only send the best locally feasible plans.
            for state in beam:
                if monotonic() >= deadline:
                    break
                if best:
                    # Exclusive pair scores guide search; a group counts as only one final wish.
                    upper = min(len(wishes), state.rank[0] + len(exclusive))
                    if (upper, *state.rank[1:]) <= best_rank:
                        continue
                plan = snapshot(state)
                report = validate(apartment, variant, plan)
                if report["valid"]:
                    rank = (sum(w["met"] for w in report["wishes"]), *state.rank[1:])
                    if rank > best_rank:
                        best, best_rank = plan, rank
                elif not best and report["violations"]:
                    reason = report["violations"][0]["message"][:500] or reason
        if depth == len(items) or monotonic() >= deadline:
            break

        item = items[depth]
        role = roles[depth]
        key = tuple(item["size"]), item["id"] in near or role == 'desk', role
        if key not in pools:
            pools[key] = tuple(floor.candidates(*key, deadline))
        candidates = pools[key]
        if not candidates and item["required"]:
            if monotonic() >= deadline:
                break
            width, height = item["size"]
            w, h = width // STEP, height // STEP
            name = item["name"][:400]
            if not any(x <= floor.width and y <= floor.height and floor.starts(floor.floor, x, y, floor.closed)
                       for x, y in ((w, h), (h, w))):
                return {"reason": f'«{name}» ({width}×{height} см) не помещается ни в одну комнату даже с поворотом'}
            return {"reason": f'Не найдено место с подходом 60 см для предмета «{name}»'}
        pairs = []
        for wish in wishes:
            ids = wish["items"]
            if wish["type"] in ("same_room", "separate") and item["id"] in ids:
                other = ids[1] if ids[0] == item["id"] else ids[0]
                pairs += [(i, wish["type"] == "same_room") for i in range(depth) if items[i]["id"] == other]
        for group in exclusive:
            member = item["id"] in group
            for i in range(depth):
                previous = items[i]["id"] in group
                if member or previous:
                    pairs.append((i, member and previous))

        proposed = {}
        weight = near[item["id"]]
        # A private room cannot move its wardrobe elsewhere. Preserve the full
        # facade rather than leaving only the end of it within reach.
        private_storage = role == 'wardrobe' and any(item['id'] in group for group in exclusive)
        for state in beam:
            if monotonic() >= deadline:
                break
            room_prefix = state.rooms * (len(floor.rooms) + 1)
            if not item["required"]:
                bucket = room_prefix, -1, -1
                if bucket not in proposed or state.rank > proposed[bucket].rank:
                    proposed[bucket] = state._replace(chosen=state.chosen + (None,), rooms=room_prefix)
            by_room = [state.relations + sum(bool(state.chosen[j] and (state.chosen[j].room == room) == same)
                                             for j, same in pairs) for room in range(len(floor.rooms) + 1)]
            accesses = [prev.access for prev in state.chosen if prev]
            gates = tuple(state.free & (state.free >> shift) & gate for gate, shift in floor.gates)
            lit = sum(amount for amount, rays in state.sight if 0 in rays)
            rays_to_check = [(amount, rays) for amount, rays in state.sight if 0 not in rays]
            optional = state.rank[1] + (not item["required"])
            # Reward using each room, but an armchair alone is not a functional zone.
            comfort = [state.rank[2]] * (len(floor.rooms) + 1)
            seats = []
            clearance = 0
            protected = 0
            bed_boxes = []
            work_zone = 0
            for placed, r, prev in zip(items, roles, state.chosen):
                if prev:
                    if not (role == 'chair' and r == 'sofa'):
                        clearance |= prev.clearance
                    if r in ('desk', 'bed', 'wardrobe'):
                        protected |= prev.clearance
                    if r == 'sofa':
                        # The chair may share the conversation area, not the seating approach.
                        protected |= prev.seat_access
                    if role == 'wardrobe' and r == 'bed':
                        w, h = (n // STEP for n in placed['size'])
                        if prev.angle % 180:
                            w, h = h, w
                        bed_boxes.append((prev.room, floor.clipped_box(prev.x-18, prev.y-18,
                                                                      prev.x+w+18, prev.y+h+18)))
                    if role == 'sofa' and r == 'desk':
                        w, h = (n // STEP for n in placed['size'])
                        if prev.angle % 180:
                            w, h = h, w
                        work_zone |= floor.clipped_box(prev.x-12, prev.y-12, prev.x+w+12, prev.y+h+12)
            for room in range(1, len(comfort)):
                here = {r for r, prev in zip(roles, state.chosen) if prev and prev.room == room}
                if role not in ('chair', 'plant') and not here - {'chair', 'plant'}:
                    comfort[room] += 180
                if role == 'bed':
                    comfort[room] += privacy[room]
                    if 'desk' in here and 'bed' not in here:
                        comfort[room] += 90
                    if 'piano' in here:
                        comfort[room] -= 480
                elif item['id'] in bedroom_items:
                    comfort[room] += privacy[room] // 2
                if role == 'piano' and 'bed' in here:
                    comfort[room] -= 480
                if role == 'desk' and len(beds) > 1:
                    cells = floor.rooms[room-1]
                    if (item['id'] not in bedroom_items and cells & floor.entry and cells & floor.daylight
                            and not _shift_intersection(_shift_intersection(cells, 25, 1), 25, floor.pitch)):
                        # Use a compact window bay before taking the family lounge.
                        comfort[room] += 60
                    else:
                        comfort[room] += privacy[room] // 3
                    if 'desk' in here:
                        comfort[room] -= 110
                if role in ('dining', 'sofa') and not floor.rooms[room-1] & floor.daylight:
                    comfort[room] -= 65
                if role == 'dining' and floor.rooms[room-1].bit_count() < 600:
                    comfort[room] -= 900
                if (role == 'bed' and 'dining' in here) or (role == 'dining' and 'bed' in here):
                    comfort[room] -= 1800
                if role == 'sofa' and not _shift_intersection(
                        _shift_intersection(floor.rooms[room-1], 25, 1), 25, floor.pitch):
                    comfort[room] -= 110
                if role == 'sofa' and any(prev and prev.room == room and placed['id'] in bedroom_items
                                          for placed, prev in zip(items, state.chosen)):
                    comfort[room] -= 100
                if role == 'chair' and 'bed' in here:
                    comfort[room] -= 35
                if role == 'shelf' and 'desk' in here:
                    comfort[room] += 20
                if role == 'wardrobe' and 'wardrobe' in here:
                    comfort[room] -= 55
                if room in closets and role == 'wardrobe' and not here:
                    comfort[room] += 500
                if closets and role == 'bed' and floor.rooms[room-1] & floor.entry:
                    comfort[room] -= 900
                if role in ('sofa', 'dining') and room in closets:
                    comfort[room] -= 700
                if (role == 'wardrobe' and not apartment['walls'] and floor.rooms[room-1] & floor.entry
                        and not floor.rooms[room-1] & floor.daylight):
                    comfort[room] += 140
                if (role == 'wardrobe' and 'bed' in here) or (role == 'bed' and 'wardrobe' in here):
                    comfort[room] += 260 if len(beds) > 1 and 'wardrobe' not in here else 140
                if (role == 'sofa' and 'bed' in here) or (role == 'bed' and 'sofa' in here):
                    comfort[room] -= 1450
                if role in ('sofa', 'dining') and 'desk' in here and 'bed' not in here and any(
                        wish['type'] == 'separate' and item['id'] in wish['items'] and
                        {roles[i] for i, f in enumerate(items) if f['id'] in wish['items']} == {'sofa', 'dining'}
                        for wish in wishes):
                    comfort[room] += 350
            if role in ('chair', 'sofa'):
                partner = 'chair' if role == 'sofa' else 'sofa'
                seats = [(prev, placed['size']) for r, prev, placed in zip(roles, state.chosen, items)
                         if prev and r == partner]
            for i, c in enumerate(candidates):
                if i % 32 == 0 and monotonic() >= deadline:
                    break
                if (c.occupied | c.chairs) & (state.occupied | state.chairs):
                    continue
                free = state.free & ~c.blocked
                if (not c.access & free or not floor.entry & free
                        or any(not access & free for access in accesses)
                        or any(not (a & b) for a, b in zip(gates, c.gates))):
                    continue
                relations = by_room[c.room]
                occupied = state.occupied | c.occupied
                light = lit
                if rays_to_check:
                    light += sum(amount for amount, rays in rays_to_check if any(not ray & occupied for ray in rays))
                if c.sight and any(not ray & state.occupied for ray in c.sight):
                    light += weight
                quality = comfort[c.room] + c.contact
                if bed_boxes and any(c.room == room and zone & c.occupied for room, zone in bed_boxes):
                    quality += 65
                if role == 'desk' and not weight and any(not ray & state.occupied for ray in c.sight):
                    quality += 90
                if protected & c.occupied:
                    quality -= 550
                elif clearance & c.occupied:
                    quality -= 155
                if c.clearance & state.occupied:
                    quality -= 900 if private_storage or role == 'desk' else 350 if role == 'wardrobe' else 155
                if work_zone & c.occupied:
                    quality -= 35
                if seats:
                    quality += max((_conversation(c, item['size'], s, size) if role == 'sofa' else
                                    _conversation(s, size, c, item['size'])
                                    for s, size in seats if s.room == c.room), default=0)
                rank = (relations + light, optional, quality, free.bit_count())
                rooms = room_prefix + c.room
                bucket = (rooms, c.x // 8, c.y // 8)
                if bucket not in proposed or rank > proposed[bucket].rank:
                    sight = state.sight + ((weight, c.sight),) if c.sight else state.sight
                    proposed[bucket] = _State(rank, state.chosen + (c,), occupied, free, rooms, relations, sight,
                                              state.chairs | c.chairs)

        beam = []
        for state in nlargest(BEAM * 4, proposed.values(), key=lambda s: s.rank):
            if monotonic() >= deadline:
                break
            reached = floor.reachable(state.free, state.chosen)
            if reached:
                # Empty floor beside furniture can still be cut off from the entrance.
                missing = sum(not edge & reached for c in state.chosen if c for edge in c.approaches)
                if missing:
                    a, b, q, d = state.rank
                    state = state._replace(rank=(a, b, q - 300 * missing, d))
                beam.append(state)
                # Keep alternative room assignments until the largest pieces compete for space.
                if len(beam) == (16 if depth < 2 else BEAM):
                    break
        if not beam:
            break
        if emit is not None:
            emit({"type": "preview", "variant": variant, "plan": snapshot(beam[0])})

    if best is not None:
        if on_score:
            on_score(best_rank)
        return best
    return timed_out if monotonic() >= deadline else {"reason": reason}
