import re

from meeting import _bounds
from solver import STEP, _Floor


_ROLES = {
    'гостиная': r'диван|телевиз|\bтв\b|\btv\b|sofa',
    'спальня': r'\bкроват|тахт|спальное место|\bbed\b',
    'кухня': r'кух|гарнитур|холодильник|варочн|духов|посудомо|\bплита\b',
    'кабинет': r'письмен|рабоч(?:ий|ее|ие) (?:стол|мест)|компьютер|\bdesk\b',
    'детская': r'детск|двухъярус|игруш|\bпарта\b',
    'санузел': r'унитаз|\bванн|\bдуш(?:ев|\b)|биде|раковин|туалет\b',
    'прихожая': r'обувниц|прихож|вешалк',
    'гардеробная': r'гардеробн',
    'столовая': r'обеденн|\bdining\b',
}


def describe(source) -> list[dict]:
    apt = source.apartment.model_dump()
    plan = source.plan.model_dump() if source.plan else {}
    floor = _Floor(apt, plan)
    positions = {p['id']: p for p in plan.get('items', ())}
    rooms = []
    for i, cells in enumerate(floor.rooms, 1):
        x, y, u, v = _bounds(cells, floor.pitch)
        bounds = [floor.x0 + x * STEP, floor.y0 + y * STEP, floor.x0 + u * STEP, floor.y0 + v * STEP]
        items = []
        for number, item in enumerate(apt['furniture'], 1):
            p = positions.get(item['id'])
            if not p:
                continue
            w, h = item['size'][::-1] if p['angle'] % 180 else item['size']
            if not (bounds[0] <= p['x'] <= bounds[2] - w and bounds[1] <= p['y'] <= bounds[3] - h):
                continue
            mask = floor.box((p['x'] - floor.x0) // STEP, (p['y'] - floor.y0) // STEP, w // STEP, h // STEP)
            if cells & mask == mask:
                items.append(number)
        names = '\n'.join(apt['furniture'][n - 1]['name'].casefold() for n in items)
        roles = [role for role, pattern in _ROLES.items() if re.search(pattern, names)]
        if cells & floor.entry and 'прихожая' not in roles:
            roles.append('прихожая')
        rooms.append(dict(id=i, roles=roles, items=items, bounds=bounds, neighbors=[]))

    walls = [w for w in apt['walls'] if w['id'] not in plan.get('remove', ())]
    walls.extend(plan.get('add', ()))
    for number, wall in enumerate(walls, 1):
        vertical, horizontal = floor.edges([floor.line(wall['line'])])
        shift = 1 if vertical else floor.pitch
        # Match opposite cells at the same point along the wall, even between T junctions.
        for i, cells in enumerate(floor.rooms):
            side = (cells << shift) & (vertical | horizontal)
            if not side:
                continue
            for j, other in enumerate(floor.rooms):
                if i != j and side & other:
                    rooms[i]['neighbors'].append([j + 1, number])
                    rooms[j]['neighbors'].append([i + 1, number])
    return rooms
