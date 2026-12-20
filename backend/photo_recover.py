"""Recover a validated subset when the normal photo search fails."""

from time import monotonic

from drawing_fit import _options
from geometry import validate
from models import Apartment
from solver import _Floor


def recover(apartment: Apartment, placements: list, warnings: list) -> tuple[dict, dict] | None:
    deadline = monotonic() + 0.8
    apt = apartment.model_dump()
    if not validate(apt, 'base', {'items': []}, partial=True)['valid']:
        return None

    floor = _Floor(apt, {})
    floor.furnishable &= ~floor.swings
    bounds = (floor.x0, floor.y0, max(x for x, _ in apt['outline']), max(y for _, y in apt['outline']))
    targets = {}
    for p in placements[:14] if isinstance(placements, list) else ():
        if (isinstance(p, dict) and isinstance(p.get('id'), str)
                and type(p.get('angle')) is int and p['angle'] in (0, 90, 180, 270)
                and all(type(p.get(k)) in (int, float) and -100 <= p[k] <= 2100 for k in ('x', 'y'))):
            targets[p['id']] = p

    area = {f.id: f.size[0] * f.size[1] for f in apartment.furniture}
    options = {}
    for item in apt['furniture']:
        key = item['id']
        # Without a photo anchor start at the upper left, keeping the centre free.
        target = targets.get(key, dict(x=bounds[0], y=bounds[3], angle=0))
        choices = _options(floor, item, bounds, target, False, deadline)
        if choices:
            options[key] = choices

    # Try smaller items first as well: one large object can displace several others.
    best, rank = {}, (0, 0, 0, 0)
    for order in (sorted(options, key=lambda k: (k not in targets, -area[k])),
                  sorted(options, key=area.get), sorted(options, key=lambda k: len(options[k]))):
        chosen = {}
        occupied = distance = 0
        for i, key in enumerate(order):
            # Share remaining time so one inaccessible item cannot starve the rest.
            now = monotonic()
            stop = now + (deadline - now) / (len(order) - i)
            free = [c for c in options[key] if not c[2] & occupied]
            # Probe nearby positions first, then spread attempts across the floor.
            for score, pos, mask, _ in free[:6] + free[6::max(1, len(free) // 40)]:
                if monotonic() >= stop:
                    break
                trial = {'items': [*chosen.values(), pos]}
                if validate(apt, 'base', trial, partial=True)['valid']:
                    chosen[key] = pos
                    occupied |= mask
                    if key in targets:
                        distance -= score
                    break
        quality = (len(chosen), len(chosen.keys() & targets.keys()), sum(area[k] for k in chosen), -distance)
        if quality > rank:
            best, rank = chosen, quality
        if len(best) == len(options) or monotonic() >= deadline:
            break

    plan = {'items': [best[f.id] for f in apartment.furniture if f.id in best]}
    for item in apartment.furniture:
        if item.id not in best:
            item.required = False
            if warnings is not None:
                warnings.append(f'«{item.name[:100]}»: не удалось разместить на плане с сохранением проходов.')
    return plan, validate(apartment.model_dump(), 'base', plan)
