from geometry import _apartment_layout, _segment, _strip, validate_edit
from solver import STEP


def _rooms(apt, plan):
    variant = 'remodel' if plan['remove'] or plan['add'] else 'base'
    layout, _ = _apartment_layout(apt, variant, plan)
    return layout.stride, [cells for cells, _ in layout.rooms]


def merge(source, rooms, ids) -> dict:
    if source.variant != 'remodel':
        return dict(message='В варианте base стены менять нельзя. Выберите вариант с перепланировкой.')
    if not source.plan:
        return dict(message='Сначала выберите рассчитанный план.')
    if (not isinstance(ids, (list, tuple)) or len(ids) != 2 or ids[0] == ids[1]
            or any(type(i) is not int or not 1 <= i <= len(rooms) for i in ids)):
        return dict(message='Укажите две разные комнаты на текущем плане.')

    apt, plan = source.apartment.model_dump(), source.plan.model_dump()
    before = validate_edit(apt, 'remodel', plan)
    if not before['valid']:
        return dict(message=before['violations'][0]['message'])
    stride, masks = _rooms(apt, plan)
    if len(masks) != len(rooms):
        return dict(message='Состав комнат изменился. Выберите их заново.')
    a, b = (masks[i - 1] for i in ids)
    # Geometry indexes an edge by the cell on its positive side.
    shared = [(a & (b << delta)) | (b & (a << delta)) for delta in (stride, 1)]
    original = [w for w in apt['walls'] if w['id'] not in plan['remove']]
    additions = []
    changed = False
    for wall in original + plan['add']:
        line = _segment(wall['line'])
        vertical, k, start, end = line
        edges = _strip(line, stride)
        cut = edges & shared[vertical]
        if not cut:
            if 'id' not in wall:
                additions.append(wall)
            continue
        if wall.get('load_bearing'):
            return dict(message='Между комнатами есть несущая стена. Сносить её нельзя.')
        changed = True
        if 'id' in wall:
            plan['remove'].append(wall['id'])
        remaining = edges ^ cut
        if remaining:
            # A partition must have one door. Two disconnected pieces cannot share it.
            length = remaining.bit_count()
            first = k + start * stride if vertical else start + k * stride
            if remaining & (1 << first):
                end = start + length
            else:
                start = end - length
            door = _segment(wall['door'])
            if (_strip((vertical, k, start, end), stride) != remaining
                    or not (start < door[2] and door[3] < end)):
                return dict(message='Нельзя сохранить соседние комнаты и прежний дверной проём.')
            coords = [k, start, k, end] if vertical else [start, k, end, k]
            additions.append(dict(line=[c * STEP for c in coords], door=wall['door']))

    if not changed:
        return dict(message='У этих комнат нет общей стены. Выберите смежные комнаты.')
    plan['add'] = additions
    report = validate_edit(apt, 'remodel', plan)
    if not report['valid']:
        return dict(message='План не изменён. ' + report['violations'][0]['message'])
    _, after = _rooms(apt, plan)
    if len(after) != len(masks) - 1 or set(after) != (set(masks) - {a, b}) | {a | b}:
        return dict(message='Не удалось объединить только выбранные комнаты.')
    return dict(plan=plan, report=report, message='Комнаты объединены. Мебель осталась на месте, проходы проверены.')
