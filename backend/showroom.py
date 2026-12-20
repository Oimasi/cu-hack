"""Three shop displays around a clear cross aisle; stock along the right edge."""

from geometry import validate


def _roles(furniture):
    groups = [
        (('sofa',), ('диван', 'sofa')),
        (('lounge',), ('кресл', 'armchair')),
        (('chair1', 'chair2', 'chair3', 'chair4'), ('стул', 'chair')),
        (('left', 'right'), ('тумб', 'nightstand', 'bedside')),
        (('bed',), ('кроват', 'bed')),
        (('desk',), ('стойк', 'ресепш', 'консультант', 'reception', 'desk')),
        (('samples', 'racks'), ('стеллаж', 'shelf', 'rack')),
        (('coffee',), ('журналь', 'кофейн', 'coffee')),
        (('dining',), ('обеденн', 'dining')),
    ]
    remaining = sorted(furniture, key=lambda f: (f['size'], f['name'], f['id']))
    roles = {}
    for slots, stems in groups:
        matches = [f for f in remaining if any(s in f['name'].casefold() for s in stems)]
        if slots[0] in ('coffee', 'dining'):
            matches = [f for f in matches if any(s in f['name'].casefold() for s in ('стол', 'table'))]
        if len(matches) != len(slots):
            return None
        roles.update(zip(slots, matches))
        for f in matches:
            remaining.remove(f)
    return roles if not remaining else None


def best(apt, variant):
    if len(apt['walls']) != 1 or variant not in ('base', 'remodel'):
        return None
    roles = _roles(apt['furniture'])
    if not roles:
        return None
    sizes = {key: f['size'] for key, f in roles.items()}
    wall = apt['walls'][0]
    edge = wall['line'][0]
    width = max(x for x, _ in apt['outline'])
    depth = max(y for _, y in apt['outline'])
    start, y, end, v = apt['entry']
    if (wall['line'] != [edge, 0, edge, depth] or y or v or end >= edge
            or set(map(tuple, apt['outline'])) != {(0, 0), (width, 0), (width, depth), (0, depth)}):
        return None

    items = []
    plan = {'items': items}
    if variant == 'remodel':
        if wall['load_bearing']:
            return None
        # Keep a 110 cm service aisle beside the racks, returning surplus space to sales.
        edge = max(edge, width - max(sizes[k][1] for k in ('racks', 'samples')) - 110)
        plan.update(remove=[wall['id']], add=[dict(line=[edge, 0, edge, depth], door=[edge, 120, edge, 230])])

    def put(key, x, y, angle=0):
        items.append(dict(id=roles[key]['id'], x=x // 10 * 10, y=y // 10 * 10, angle=angle))

    sofa, h = sizes['sofa']
    put('sofa', (start - sofa) // 2, 30)
    # Leave a walker-wide strip on both seating fronts.
    put('coffee', max((start - sizes['coffee'][0]) // 2, 70 + sizes['lounge'][1]), 90 + h)
    put('lounge', 10, 90 + h, 270)

    w, h = sizes['dining']
    table_y = depth - 170 - h
    put('dining', 50, table_y)
    for i in range(4):
        key = f'chair{i + 1}'
        cw, ch = sizes[key]
        x = 50 + (1 + 2 * (i % 2)) * w // 4 - cw // 2
        put(key, x, table_y - ch - 10 if i < 2 else table_y + h + 10, 0 if i < 2 else 180)

    w, h = sizes['bed']
    bed_x = (end + edge - w) // 2
    put('bed', bed_x, depth - h, 180)
    put('left', bed_x - sizes['left'][0] - 10, depth - sizes['left'][1], 180)
    put('right', bed_x + w + 10, depth - sizes['right'][1], 180)
    put('desk', edge - 130 - sizes['desk'][1], 90, 90)
    put('samples', width - sizes['samples'][1], 50, 90)
    put('racks', width - sizes['racks'][1], depth - sizes['racks'][0] - 50, 90)

    report = validate(apt, variant, plan)
    if report['valid'] and all(w['met'] for w in report['wishes']):
        return plan, report
    return None
