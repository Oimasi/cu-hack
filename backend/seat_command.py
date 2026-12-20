from time import monotonic

import geometry
import meeting
import photo
import workstations


def _at_table(table, chairs, positions, sizes):
    anchor = positions[table]
    w, h, _ = sizes[table]
    vertical = (h > w) != bool(anchor['angle'] % 180)
    for gap in (1, 2, 0):
        for group in meeting._seating(table, chairs, sizes, vertical, gap, 0):
            yield [dict(id=k, x=anchor['x']+10*x, y=anchor['y']+10*y, angle=a)
                   for k, x, y, a in group[1:]]


def _at_desks(desks, chairs, positions, sizes, gap):
    for desk, chair in zip(desks, chairs):
        p = positions[desk]
        w, h, _ = sizes[desk]
        a, b, _ = sizes[chair]
        offset = (w-a)//2
        x, y = ((offset, h+gap), (-b-gap, offset), (offset, -b-gap), (h+gap, offset))[p['angle']//90]
        yield dict(id=chair, x=p['x']+10*x, y=p['y']+10*y, angle=(p['angle']+180) % 360)


def arrange(source):
    if not source.plan or not source.variant:
        return dict(message='Сначала выберите рассчитанный план.')
    apt, plan = source.apartment.model_dump(), source.plan.model_dump()
    before = geometry.validate_edit(apt, source.variant, plan)
    if not before['valid']:
        return dict(message=before['violations'][0]['message'])

    positions = {p['id']: p for p in plan['items']}
    catalog = {f['id']: f for f in apt['furniture'] if f['id'] in positions}
    # Both solvers see the current walls as base; only the reply carries the edit history.
    walls = [w for w in apt['walls'] if w['id'] not in plan.get('remove', [])]
    walls.extend(dict(w, id=f'added-{i}', load_bearing=False) for i, w in enumerate(plan.get('add', [])))
    current = dict(apt, walls=walls, furniture=list(catalog.values()))
    group = meeting.identify_group(current)
    sizes = geometry._furniture(current)
    if group:
        table, chairs, _ = group
        label = f'Мест за общим столом: {len(chairs)}.'
        if meeting.clear_doors(current, plan['items'], catalog) and not any(photo._spare_seats(table, chairs, positions, catalog)):
            return dict(message=f'Все стулья уже обращены к столу. {label}')
        fixed = _at_table(table, chairs, positions, sizes)
    else:
        desks, chairs, _ = workstations._groups(current)
        if not 1 <= len(desks) == len(chairs) <= 7:
            return dict(message='Не удалось определить общий стол или подобрать по стулу к каждому рабочему столу.')
        label = f'Рабочих мест: {len(desks)}. У каждого стола свой стул.'
        fixed = (_at_desks(desks, chairs, positions, sizes, gap) for gap in (1, 0, 2))

    failure = dict(message='Не удалось поставить все стулья к столам и сохранить проходы. План не изменён.')

    def reply(items):
        edited = dict(plan, items=items)
        report = geometry.validate_edit(apt, source.variant, edited)
        if report['valid']:
            return dict(plan=edited, report=report, message=f'{label} Стены сохранены, проходы проверены.')
        return failure

    others = [p for p in plan['items'] if p['id'] not in chairs]
    if group:
        for seats in fixed:
            items = others + seats
            if geometry.validate(current, 'base', dict(items=items))['valid'] and meeting.clear_doors(current, items, catalog):
                return reply(items)
        candidate = meeting.arrange_group(current, 'base', {}, monotonic()+0.75)
        if candidate:
            placed = {p['id']: p for p in candidate['items']}
            if not any(photo._spare_seats(table, chairs, placed, catalog)):
                return reply(candidate['items'])
    else:
        original = dict(items=plan['items'])
        best = workstations.best(current, original)
        if best and best[0] is original:
            return dict(message=f'Рабочие места уже расставлены. {label}')
        for seats in fixed:
            candidate = dict(items=others + list(seats))
            if not geometry.validate(current, 'base', candidate)['valid']:
                continue
            layout, _ = geometry._apartment_layout(current, 'base', {})
            if (meeting.clear_doors(current, candidate['items'], catalog)
                    and workstations._paired(candidate['items'], desks, chairs, sizes, layout)):
                return reply(candidate['items'])
        if best:
            return reply(best[0]['items'])
    return failure
