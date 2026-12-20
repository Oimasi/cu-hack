"""Three window booths opposite a bar, with a separate rear service room."""

from geometry import validate


def best(apt, variant):
    furniture = apt.get('furniture', [])
    if len(furniture) != 14 or len(apt['walls']) != 1 or len(apt['outline']) != 4:
        return None
    tables = [f for f in furniture if 'стол' in f['name'].casefold().split()]
    benches = [f for f in furniture if f['name'] in ('Банкетка', 'Банкетка ресторанная')]
    stools = [f for f in furniture if f['name'] == 'Барный стул']
    by_name = {f['name']: f for f in furniture}
    counters = ('Барная стойка', 'Стойка хостес', 'Стойка выдачи')
    if (len(tables), len(benches), len(stools)) != (3, 6, 2) or not all(k in by_name for k in counters):
        return None
    bar, host, pickup = (by_name[k] for k in counters)
    wall = apt['walls'][0]
    left, rear, right, end = wall['line']
    xs, ys = zip(*apt['outline'])
    start, front, stop, y = apt['entry']
    if (left, right, rear, front, y) != (min(xs), max(xs), end, min(ys), min(ys)):
        return None
    centre = (start + stop) // 20 * 10
    remodel = variant == 'remodel'
    plan = {'items': []}
    if remodel:
        if wall['load_bearing']:
            return None
        door = [centre - 60, rear, centre + 60, rear]
        plan.update(remove=[wall['id']], add=[dict(line=wall['line'].copy(), door=door)])

    def put(item, x, y, angle):
        plan['items'].append(dict(id=item['id'], x=x, y=y, angle=angle))

    # Keep a transverse aisle to the old side door until it moves onto the entry axis.
    booths = list(zip(tables, benches[::2], benches[1::2]))
    lengths = [max(f['size'][0] for f in group) for group in booths]
    # Allow guests to slide onto either end of each two-seat bench.
    row = front + 60 if remodel else min(front + 60, rear - 150 - sum(lengths) - 120)
    if row < front:
        return None
    gap = (rear - (60 if remodel else 150) - row - sum(lengths)) // 20 * 10
    if gap < 60:
        return None
    for (table, window, aisle), length in zip(booths, lengths):
        x = left
        for item, angle in ((window, 270), (table, 90), (aisle, 90)):
            width, depth = item['size']
            put(item, x, row + (length - width) // 20 * 10, angle)
            x += depth + 10
        if x - 10 > start:
            return None
        row += length + gap

    length, depth = bar['size']
    x, y = right - 90 - depth, rear - 100 - length
    put(bar, x, y, 90)
    for stool, quarter in zip(stools, (1, 3)):
        width, depth = stool['size']
        if x - depth - 10 < stop:
            return None
        put(stool, x - depth - 10, y + (quarter * length - 2 * width) // 40 * 10, 270)
    put(host, stop + 60, front + 100, 180)
    pickup_y = max(ys) - 90 - pickup['size'][1]
    opening = door if remodel else wall.get('door')
    if not opening or pickup_y < rear + abs(opening[2] - opening[0]) + 20:
        return None
    put(pickup, centre - pickup['size'][0] // 20 * 10, pickup_y, 180)
    report = validate(apt, variant, plan)
    return (plan, report) if report['valid'] else None
