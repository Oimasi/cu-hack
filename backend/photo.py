from time import monotonic

from geometry import validate
from meeting import arrange_group, identify_group


PHOTO_PROMPT = '''
Для плана или фото восстанови существующую обстановку, не подбирай типовую мебель.
Сохрани число видимых предметов (до 14, каждый отдельно), размеры, стороны и взаимное расположение.
Не додумывай предметы. Отличай кабинет с рабочим столом от переговорной с общим столом и стульями.
В тот же JSON добавь поле "placements":[{"id":"D","x":100,"y":200,"angle":0}] для всех видимых
предметов по id из furniture. Не копируй пример. x,y — левый нижний угол после поворота, см по сетке 10,
X вправо, Y вверх. angle 0/90/180/270: фасад вверх/влево/вниз/вправо; при 90/270 стороны size меняются.
Оцени координаты сверху по изображению. Для перспективы без масштаба укажи в warnings, что размеры
и положения приблизительны. Если положение не определить, пропусти его и предупреди в warnings.'''


_SHIFTS = sorted(((x, y) for x in range(-100, 101, 10) for y in range(-100, 101, 10)),
                 key=lambda d: d[0] ** 2 + d[1] ** 2)


def _together(table, chairs, positions, catalog):
    def box(key):
        p = positions[key]
        w, h = catalog[key]['size']
        if p['angle'] % 180:
            w, h = h, w
        return p['x'], p['y'], p['x'] + w, p['y'] + h

    if table not in positions or not positions.keys() >= set(chairs):
        return False
    left, bottom, right, top = box(table)
    sides = set()
    for key in chairs:
        x, y, u, v = box(key)
        angle = positions[key]['angle']
        gap = {0: bottom-v, 90: x-right, 180: y-top, 270: left-u}[angle]
        aligned = left < u and x < right if angle % 180 == 0 else bottom < v and y < top
        if not aligned or not 0 <= gap <= 60:
            return False
        sides.add(angle)
    return len(sides) >= 2


def preserve(apt: dict, placements: object, solution: dict) -> list[str]:
    deadline = monotonic() + 0.39
    failed = ['Не удалось восстановить расстановку по фото.']
    if not isinstance(placements, list) or not 1 <= len(placements) <= 14:
        return failed
    catalog = {f['id']: f for f in apt['furniture']}
    photo = {}
    for p in placements:
        if not isinstance(p, dict) or not isinstance(p.get('id'), str):
            continue
        key = p['id']
        if key not in catalog or key in photo or type(p.get('angle')) is not int or p['angle'] not in (0, 90, 180, 270):
            continue
        if not all(type(p.get(k)) in (int, float) and -100 <= p[k] <= 2100 for k in ('x', 'y')):
            continue
        photo[key] = dict(id=key, x=p['x'], y=p['y'], angle=p['angle'])
    if not photo:
        return failed

    original = {p['id']: p for p in solution['result']['base'].get('items', [])}
    targets = photo.copy()
    for key, f in catalog.items():
        if f['required'] and key not in targets:
            if key not in original:
                return failed
            targets[key] = original[key]

    def snap(p):
        return dict(p, x=round(p['x'] / 10) * 10, y=round(p['y'] / 10) * 10)

    start = {k: snap(p) for k, p in targets.items()}
    group = identify_group(apt)
    if group and group[2]:
        table, chairs, _ = group
        if not (_together(table, chairs, start, catalog) and
                validate(apt, 'base', {'items': list(start.values())})['valid']):
            plan = ({'items': list(original.values())} if _together(table, chairs, original, catalog)
                    else arrange_group(apt, 'base', {}, deadline))
            if plan:
                for i, p in enumerate(plan['items']):
                    key = p['id']
                    if key != table and key not in chairs and key in start:
                        plan['items'][i] = start[key]
                        if not validate(apt, 'base', plan)['valid']:
                            plan['items'][i] = p
                solution['result']['base'] = plan
                solution['reports']['base'] = validate(apt, 'base', plan)
                return ['Координаты по фото неточны. Стулья расставлены вокруг общего стола с проверкой проходов.']
    best = None
    visited = set()

    def search(fixed):
        nonlocal best
        keys = frozenset(fixed)
        if keys in visited or monotonic() >= deadline:
            return
        visited.add(keys)
        report = validate(apt, 'base', {'items': list(fixed.values())}, partial=True)
        if not report['valid']:
            # A blocked approach may be caused by a neighbour, not the inaccessible item.
            error = report['violations'][0]
            if error['code'] in ('outside', 'wall_crossing', 'door_blocked', 'overlap'):
                candidates = error['items']
            elif error['code'].endswith('_unreachable'):
                candidates = fixed
            else:
                return
            for key in candidates:
                search({k: p for k, p in fixed.items() if k != key})
            return

        placed = fixed.copy()
        for key, p in start.items():
            if key in placed:
                continue
            shifts = _SHIFTS
            target = targets[key]
            if target != p:
                shifts = sorted(shifts, key=lambda d: (p['x'] + d[0] - target['x']) ** 2
                                + (p['y'] + d[1] - target['y']) ** 2)
            for dx, dy in shifts:
                if monotonic() >= deadline:
                    return
                candidate = dict(p, x=p['x'] + dx, y=p['y'] + dy)
                if validate(apt, 'base', {'items': [*placed.values(), candidate]}, partial=True)['valid']:
                    placed[key] = candidate
                    break
            else:
                if catalog[key]['required']:
                    return
        if not photo.keys() & placed.keys() or monotonic() >= deadline:
            return
        plan = {'items': [placed[k] for k in start if k in placed]}
        report = validate(apt, 'base', plan)
        if not report['valid']:
            return
        kept = sum(placed.get(k) == p for k, p in photo.items())
        distance = sum((p[c] - targets[k][c]) ** 2 for k, p in placed.items() for c in ('x', 'y'))
        score = len(placed), kept, -distance
        if best is None or score > best[0]:
            best = score, plan, report

    search(start)
    if not best:
        return failed
    (_, kept, _), plan, report = best
    solution['result']['base'] = plan
    solution['reports']['base'] = report
    restored = sum(p['id'] in photo for p in plan['items'])
    return [f'По фото сохранено: {kept}, сдвинуто: {restored - kept}, не определено: {len(catalog) - restored}.']
