"""Geometry of Metrazh v1: grid cells, walls on cell edges, and square passages."""

from functools import lru_cache, partial
from typing import NamedTuple


_SQUARE = 6
_ANGLES = (0, 90, 180, 270)


class _Invalid(ValueError):
    pass


def _grid(value):
    return type(value) is int and value % 10 == 0


def _array(value, name, limit=None):
    if not isinstance(value, list) or (limit is not None and len(value) > limit):
        raise _Invalid("structure", f"Некорректный массив {name}")
    return value


def _fields(value, keys):
    return isinstance(value, dict) and value.keys() == keys


def _coordinates(value, n):
    if not isinstance(value, list) or len(value) != n or not all(
        _grid(v) and 0 <= v <= 2000 for v in value
    ):
        raise _Invalid("structure", "Координаты контура, стен и проёмов должны лежать на сетке 10 см")
    return tuple(v // 10 for v in value)


# Segments: (vertical, fixed coordinate, start, end), measured in 10 cm cells.
def _segment(value):
    x, y, x2, y2 = _coordinates(value, 4)
    if x == x2 and y < y2:
        return True, x, y, y2
    if y == y2 and x < x2:
        return False, y, x, x2
    raise _Invalid("wall_geometry", "Отрезок должен идти вправо или вверх")


def _fits(seg, width, height):
    v, k, _, b = seg
    return k <= (width if v else height) and b <= (height if v else width)


def _intersects(a, b, *, strict=False):
    av, ak, a0, a1 = a
    bv, bk, b0, b1 = b
    if av == bv:
        if ak != bk:
            return False
        lo, hi = max(a0, b0), min(a1, b1)
        return lo < hi if strict else lo <= hi
    return (a0 < bk < a1 and b0 < ak < b1) if strict else (
        a0 <= bk <= a1 and b0 <= ak <= b1
    )


@lru_cache(maxsize=256)
def _rectangle(stride, w, h):
    row = (1 << w) - 1
    return sum(row << (y * stride) for y in range(h))


def _strip(seg, stride):
    v, k, a, b = seg
    if v:
        return _rectangle(stride, 1, b - a) << (k + a * stride)
    return ((1 << (b - a)) - 1) << (a + k * stride)


def _edges(segments, stride):
    edges = [0, 0]
    for seg in segments:
        edges[seg[0]] |= _strip(seg, stride)
    return tuple(edges)


@lru_cache(maxsize=32)
def _outline(points):
    if len(points) < 4 or min(p[0] for p in points) or min(p[1] for p in points):
        raise _Invalid("outline", "Контур должен начинаться от границ габаритного прямоугольника")
    width, height = map(max, zip(*points))
    stride = width + 1  # one unused column keeps horizontal bit shifts in their row
    row_edges = [0] * height
    vertices = set()
    area2 = 0
    for (x, y), (x2, y2) in zip(points, points[1:] + points[:1]):
        if (x == x2) == (y == y2):
            raise _Invalid("outline", "Сторона контура должна быть горизонтальной или вертикальной")
        area2 += x * y2 - x2 * y
        if x == x2:
            for yy in range(min(y, y2), max(y, y2)):
                row_edges[yy] |= 1 << x
            edge_vertices = ((x, yy) for yy in range(y, y2, 1 if y < y2 else -1))
        else:
            edge_vertices = ((xx, y) for xx in range(x, x2, 1 if x < x2 else -1))
        for vertex in edge_vertices:
            if vertex in vertices:
                raise _Invalid("outline", "Контур не должен пересекать себя")
            vertices.add(vertex)
    if area2 <= 0:
        raise _Invalid("outline", "Вершины контура должны идти против часовой стрелки")
    tiles = 0
    for y, edges in enumerate(row_edges):
        while edges:
            lo = edges & -edges
            edges ^= lo
            hi = edges & -edges
            edges ^= hi
            tiles |= (hi - lo) << (y * stride)
    return width, height, tiles


def _six(bits, step):
    pairs = bits & (bits >> step)
    return pairs & (pairs >> (2 * step)) & (pairs >> (4 * step))


def _spread(bits, step):
    pairs = bits | (bits >> step)
    return pairs | (pairs >> (2 * step)) | (pairs >> (4 * step))


def _crosses(cells, edges, stride):
    h, v = edges
    return bool((v & cells & (cells << 1)) or (h & cells & (cells << stride)))


def _flood(start, allowed, stride, edges=(0, 0)):
    h, v = edges
    seen = frontier = start & allowed
    remaining = allowed ^ seen
    while frontier and remaining:
        frontier = remaining & (
            ((frontier << 1) & ~v) | ((frontier & ~v) >> 1)
            | ((frontier << stride) & ~h) | ((frontier & ~h) >> stride)
        )
        seen |= frontier
        remaining ^= frontier
    return seen


def _face_starts(seg, stride):
    v, k, a, b = seg
    if b - a < _SQUARE:
        return 0
    return _strip((v, k, a, b - _SQUARE + 1), stride)


class _Layout(NamedTuple):
    stride: int
    height: int
    tiles: int
    walls: tuple
    solid: tuple
    occupied_faces: tuple
    reserved: int
    square_mask: int
    entry_starts: int
    door_faces: tuple
    rooms: tuple


@lru_cache(maxsize=64)
def _layout(points, entry, windows, walls):
    width, height, tiles = _outline(points)
    stride = width + 1
    for seg in (entry, *windows):
        if not _fits(seg, width, height):
            raise _Invalid("opening", "Вход и окна должны лежать на наружной стене")
        shift = 1 if seg[0] else stride
        if _strip(seg, stride) & ~(tiles ^ (tiles << shift)):
            raise _Invalid("opening", "Вход и окна должны лежать на наружной стене")

    for i, (line, door) in enumerate(walls):
        v, k, a, b = line
        shift = 1 if v else stride
        if not _fits(line, width, height) or _strip(line, stride) & ~(tiles & (tiles << shift)):
            raise _Invalid("wall_geometry", "Внутренняя стена должна целиком лежать внутри контура")
        if door[:2] != (v, k) or not a <= door[2] < door[3] <= b:
            raise _Invalid("door_geometry", "Дверной проём должен лежать на своей стене")
        if any(_intersects(line, other, strict=True) for other, _ in walls[:i]):
            raise _Invalid("wall_intersection", "Стены не могут накладываться или пересекаться крест-накрест")
        if any(_intersects(line, opening) for opening in (entry, *windows)) or any(
            j != i and _intersects(line, other_door) for j, (_, other_door) in enumerate(walls)
        ):
            raise _Invalid("wall_opening", "Стена не может касаться входа, окна или чужого проёма")

    closed = _edges((line for line, _ in walls), stride)
    doors = _edges((door for _, door in walls), stride)
    remaining = tiles
    rooms = []
    while remaining:
        room = _flood(remaining & -remaining, remaining, stride, closed)
        if _crosses(room, closed, stride):
            raise _Invalid("wall_rooms", "С обеих сторон участка стены должны быть разные комнаты")
        remaining ^= room
        rooms.append((room, _six(_six(room, 1), stride)))

    solid = closed[0] & ~doors[0], closed[1] & ~doors[1]
    oh, ov = _spread(solid[0], 1), _spread(solid[1], stride)
    # Internal edges of a square are offsets 1 through 5, not its perimeter.
    bad_h = (oh >> stride) | (oh >> (2 * stride)) | (oh >> (3 * stride)) | (oh >> (4 * stride)) | (oh >> (5 * stride))
    bad_v = (ov >> 1) | (ov >> 2) | (ov >> 3) | (ov >> 4) | (ov >> 5)
    square_mask = _six(_six(tiles, 1), stride) & ~(bad_h | bad_v)
    entry_faces = _face_starts(entry, stride)
    entry_shift = 1 if entry[0] else stride
    entry_starts = (entry_faces | (entry_faces >> (_SQUARE * entry_shift))) & square_mask

    eh, ev = _edges((entry,), stride)
    dh, dv = doors[0] | eh, doors[1] | ev
    reserved = dh | (dh >> stride) | dv | (dv >> 1)
    door_faces = tuple((_face_starts(d, stride), _SQUARE * (1 if d[0] else stride)) for _, d in walls)
    return _Layout(stride, height, tiles, closed, solid, (oh, ov), reserved,
                   square_mask, entry_starts, door_faces, tuple(rooms))


def _apartment_layout(apartment, variant, plan):
    points = tuple(_coordinates(p, 2) for p in _array(apartment.get("outline"), "outline"))
    entry = _segment(apartment.get("entry"))
    windows = tuple(_segment(w) for w in _array(apartment.get("windows"), "windows"))
    original = {}
    for wall in _array(apartment.get("walls"), "walls", 12):
        if not isinstance(wall, dict) or not isinstance(wall.get("id"), str) or not wall["id"] or (
            wall["id"] in original or type(wall.get("load_bearing")) is not bool
        ):
            raise _Invalid("structure", "Некорректное описание исходной стены")
        original[wall["id"]] = ((_segment(wall.get("line")), _segment(wall.get("door"))), wall["load_bearing"])

    if variant == "base":
        return _layout(points, entry, windows, tuple(w for w, _ in original.values())), windows

    removed = set()
    for id in _array(plan.get("remove"), "remove", 3):
        if not isinstance(id, str) or id not in original or id in removed:
            raise _Invalid("wall_remove", "Удаляемые стены должны иметь разные известные ID")
        if original[id][1]:
            raise _Invalid("load_bearing", f"Нельзя удалить несущую стену {id}")
        removed.add(id)
    active = [w for id, (w, _) in original.items() if id not in removed]
    for addition in _array(plan.get("add"), "add", 3):
        if not _fields(addition, {"line", "door"}):
            raise _Invalid("structure", "Новая перегородка должна содержать только line и door")
        line, door = _segment(addition["line"]), _segment(addition["door"])
        if door[:2] != line[:2] or not (
            line[2] < door[2] and door[3] < line[3] and 8 <= door[3] - door[2] <= 12
        ):
            raise _Invalid("door_geometry", "Новый проём должен быть 80–120 см с отступами от концов стены")
        active.append((line, door))

    layout = _layout(points, entry, windows, tuple(active))
    original_lines = _edges((line for (line, _), _ in original.values()), layout.stride)
    original_doors = _edges((door for (_, door), _ in original.values()), layout.stride)
    if layout.walls == original_lines and layout.solid == (
        original_lines[0] & ~original_doors[0], original_lines[1] & ~original_doors[1]
    ):
        raise _Invalid("remodel_unchanged", "Перепланировка должна изменить стену или положение проёма")
    return layout, windows


def _furniture(apartment):
    catalog = {}
    for item in _array(apartment.get("furniture"), "furniture", 14):
        if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not item["id"]:
            raise _Invalid("structure", "У предмета должен быть строковый ID")
        id, size, required = item["id"], item.get("size"), item.get("required")
        if id in catalog or type(required) is not bool or not isinstance(size, list) or len(size) != 2 or not all(
            _grid(n) and n > 0 for n in size
        ):
            raise _Invalid("structure", f"Некорректное описание предмета {id}")
        catalog[id] = size[0] // 10, size[1] // 10, required
    return catalog


def _placed(items, catalog, layout, violation, partial):
    stride = layout.stride
    occupied = 0
    boxes = {}
    seen = set()
    for item in items:
        if not _fields(item, {"id", "x", "y", "angle"}) or not isinstance(item["id"], str):
            violation("structure", [], "Предмет должен содержать id, x, y и angle")
            continue
        id, x, y, angle = item["id"], item["x"], item["y"], item["angle"]
        if id not in catalog:
            violation("unknown_item", [id], f"Неизвестный предмет {id}")
            continue
        if id in seen:
            violation("duplicate_item", [id], f"Предмет {id} размещён несколько раз")
            continue
        seen.add(id)
        if not _grid(x) or not _grid(y) or type(angle) is not int or angle not in _ANGLES:
            violation("placement", [id], "Нужны координаты на сетке 10 см и угол 0, 90, 180 или 270")
            continue
        x, y = x // 10, y // 10
        w, h, _ = catalog[id]
        if angle in (90, 270):
            w, h = h, w
        if x < 0 or y < 0 or x + w >= stride or y + h > layout.height:
            violation("outside", [id], "Предмет выходит за контур квартиры")
            continue
        mask = _rectangle(stride, w, h) << (x + y * stride)
        if mask & ~layout.tiles:
            violation("outside", [id], "Предмет выходит за контур квартиры")
            continue
        if _crosses(mask, layout.walls, stride):
            violation("wall_crossing", [id], "Предмет пересекает стену")
        if mask & layout.reserved:
            violation("door_blocked", [id], "Предмет занял клетки непосредственно вдоль входа или проёма")
        if mask & occupied:
            for other, box in boxes.items():
                if box[4] & mask:
                    violation("overlap", [other, id], "Предметы пересекаются")
        occupied |= mask
        boxes[id] = (x, y, x + w, y + h, mask)
    missing = [id for id, (_, _, required) in catalog.items() if required and id not in seen]
    if missing and not partial:
        violation("missing_required", missing, "Не размещена обязательная мебель")
    return boxes, occupied


def _item_accessible(box, layout, reachable):
    x, y, x2, y2, _ = box
    stride = layout.stride
    for seg, approaches in (
        ((False, y, x, x2), reachable << (_SQUARE * stride)),
        ((False, y2, x, x2), reachable),
        ((True, x, y, y2), reachable << _SQUARE),
        ((True, x2, y, y2), reachable),
    ):
        if _face_starts(seg, stride) & approaches & ~layout.occupied_faces[seg[0]]:
            return True
    return False


def _near_window(box, windows, layout, occupied):
    x, y, x2, y2, _ = box
    stride = layout.stride
    for v, k, a, b in windows:
        p0, p1, f0, f1 = (x, x2, y, y2) if v else (y, y2, x, x2)
        lo, hi = max(a, f0), min(b, f1)
        if hi - lo < 6 or p0 < k < p1:
            continue
        face = p1 if p1 <= k else p0
        start, end = sorted((face, k))
        if end - start > 5:
            continue
        if end == start:
            return True
        cx, cy, w, h = (start, lo, end - start, hi - lo) if v else (lo, start, hi - lo, end - start)
        corridor = _rectangle(stride, w, h) << (cx + cy * stride)
        if corridor & (occupied | ~layout.tiles) or _crosses(corridor, layout.solid, stride):
            continue
        if not (_strip((v, face, lo, hi), stride) & layout.solid[v]):
            return True
    return False


def _wishes(apartment, boxes, windows, layout, occupied):
    wishes = []
    ids = set()
    names = {item["id"]: str(item.get("name") or item["id"]) for item in apartment["furniture"]}
    for wish in _array(apartment.get("wishes"), "wishes", 8):
        if not isinstance(wish, dict) or not isinstance(wish.get("id"), str) or not wish["id"]:
            raise _Invalid("structure", "У пожелания должен быть строковый ID")
        id, kind, items = wish["id"], wish.get("type"), wish.get("items")
        if (
            id in ids or kind not in ("near_window", "same_room", "separate", "exclusive_room")
            or not isinstance(items, list) or not 1 <= len(items) <= 14
            or not all(isinstance(item, str) and item for item in items)
        ):
            raise _Invalid("structure", f"Некорректное пожелание {id}")
        if kind == "exclusive_room":
            targets = set(items)
            if len(targets) != len(items) or not targets <= names.keys():
                raise _Invalid("structure", f"Некорректное пожелание {id}")
        elif len(items) != (1 if kind == "near_window" else 2):
            raise _Invalid("structure", f"Некорректное пожелание {id}")
        ids.add(id)
        if not all(item in boxes for item in items):
            met, message = False, "Не все предметы из пожелания размещены"
        elif kind == "near_window":
            met = _near_window(boxes[items[0]], windows, layout, occupied)
            message = "Предмет у окна" if met else "Предмет не у окна или обзор закрыт"
        elif kind == "exclusive_room":
            room = next((room for room, _ in layout.rooms if all(room & boxes[item][4] for item in items)), 0)
            if room:
                extra = [names[other] for other, box in boxes.items() if other not in targets and room & box[4]]
                met = not extra
                message = f"Лишние предметы в комнате: {', '.join(extra)}" if extra else "В комнате только указанные предметы"
            else:
                met, message = False, "Предметы находятся в разных комнатах"
        else:
            first, second = (boxes[item][4] for item in items)
            same = any(room & first and room & second for room, _ in layout.rooms)
            met = same == (kind == "same_room")
            message = "Предметы находятся в одной комнате" if same else "Предметы находятся в разных комнатах"
        wishes.append(dict(id=id, met=met, message=message))
    return wishes


def validate(apartment: dict, variant: str, plan: dict, *, partial: bool = False, flexible: bool = False) -> dict:
    """Partial allows missing items; flexible allows editing before the first wall change."""
    report = dict(valid=False, violations=[], wishes=[])

    def violation(code, items, message):
        report["violations"].append(dict(code=code, items=items, message=message))

    try:
        if variant not in ("base", "remodel"):
            raise _Invalid("variant", "Вариант должен быть base или remodel")
        if not isinstance(apartment, dict) or not _fields(
            plan, {"items"} if variant == "base" else {"items", "remove", "add"}
        ):
            raise _Invalid("structure", "Неверная структура квартиры или варианта")
        items = _array(plan["items"], "items", 14)
        if flexible and variant == "remodel" and plan["remove"] == [] and plan["add"] == []:
            variant = "base"
        layout, windows = _apartment_layout(apartment, variant, plan)
        catalog = _furniture(apartment)
        boxes, occupied = _placed(items, catalog, layout, violation, partial)
        if report["violations"]:
            return report

        stride = layout.stride
        blocked = _spread(_spread(occupied, 1), stride)
        reachable = _flood(layout.entry_starts, layout.square_mask & ~blocked, stride)
        if not reachable:
            violation("entry_unreachable", [], "У входа нет свободной площадки 60 × 60 см")
            return report
        for i, (faces, offset) in enumerate(layout.door_faces, start=1):
            # Two aligned adjacent landing squares cover the full straight sweep.
            if not (faces & reachable & (reachable << offset)):
                violation("door_unreachable", [], f"Нет доступного прямого прохода 60 см через проём {i}")
        if any(not (reachable & squares) for _, squares in layout.rooms):
            violation("room_unreachable", [], "Не во все комнаты можно попасть из входа")
        for id, box in boxes.items():
            if not _item_accessible(box, layout, reachable):
                violation("item_unreachable", [id], "Нет доступного подхода к предмету шириной 60 см")
        if not report["violations"]:
            report["wishes"] = _wishes(apartment, boxes, windows, layout, occupied)
            report["valid"] = True
    except _Invalid as error:
        code, message = error.args
        violation(code, [], message)
    return report


validate_edit = partial(validate, flexible=True)
