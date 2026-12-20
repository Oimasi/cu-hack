"""Arrange complete dining or display groups, in 10 cm cells."""

from time import monotonic

import geometry
from meeting import _bounds, _group


def _groups(apt, sizes, showroom):
    tables, seats, displays = [], [], []
    for item in apt['furniture']:
        name = item['name'].casefold()
        if showroom and any(s in name for s in ('витрин', 'шкаф', 'стеллаж', 'shelf', 'cabinet')):
            displays.append(item['id'])
        elif 'стол' in name or 'table' in name:
            tables.append(item['id'])
        elif any(s in name for s in ('стул', 'кресл', 'chair') + (('диван', 'sofa') if showroom else ())):
            seats.append(item['id'])
        else:
            return []
    if showroom:
        if not seats or max(len(tables), len(displays)) > len(seats):
            return []
        groups = []
        for i, seat in enumerate(seats):
            group = [(seat, 0, 0, 0)]
            y = sizes[seat][1]
            for row, gap, angle in ((tables, 7, 0), (displays, 10, 180)):
                if i < len(row):
                    key = row[i]
                    group.append((key, (sizes[seat][0] - sizes[key][0]) // 2, y + gap, angle))
                    y += gap + sizes[key][1]
            groups.append(group)
        return groups

    if len(tables) < 2 or len(seats) < 2 * len(tables):
        return []
    counts = dict.fromkeys(tables, 2)
    # Allocate extra pairs to the table with most edge length per guest.
    for remaining in range(len(seats) - 2 * len(tables), 0, -2):
        table = max(tables, key=lambda t: max(sizes[t][:2]) / counts[t])
        counts[table] += min(2, remaining)
    groups = []
    for table, count in counts.items():
        groups.append(_group(table, seats[:count], sizes, False, count % 2, 1))
        seats = seats[count:]
    return groups


def _pack(groups, sizes, bounds, columns, vertical):
    left, bottom, right, top = bounds
    if vertical:
        left, bottom, right, top = bottom, left, top, right
    rows = []
    for start in range(0, len(groups), columns):
        row = []
        for group in groups[start:start + columns]:
            x0 = min(x for _, x, _, _ in group)
            y0 = min(y for _, _, y, _ in group)
            width = max(x + sizes[k][a // 90 % 2] for k, x, _, a in group) - x0
            height = max(y + sizes[k][1 - a // 90 % 2] for k, _, y, a in group) - y0
            row.append((width, height, x0, y0, group))
        rows.append(row)
    heights = [max(cell[1] for cell in row) for row in rows]
    free = top - bottom - sum(heights) - 10 * (len(rows) - 1)
    if free < 0:
        return []
    y = bottom + free // 2
    items = []
    for row, height in zip(rows, heights):
        space = right - left - sum(cell[0] for cell in row)
        if space < 10 * (len(row) - 1):
            return []
        gap = max(10, space // len(row))
        x = left + (space - gap * (len(row) - 1)) // 2
        for w, h, x0, y0, group in row:
            for key, dx, dy, angle in group:
                u, v = x + dx - x0, y + dy - y0 + (height - h) // 2
                if vertical:
                    u, v, angle = v, u, (270 - angle) % 360
                items.append(dict(id=key, x=u * 10, y=v * 10, angle=angle))
            x += w + gap
        y += height + 10
    return items


def arrange(apt, variant, changes, deadline):
    name = apt.get('name', '').casefold()
    showroom = any(s in name for s in ('шоурум', 'шоу-рум', 'showroom'))
    if not showroom and not any(s in name for s in ('ресторан', 'кафе', 'бистро', 'restaurant', 'cafe')):
        return None
    if monotonic() >= deadline:
        return None
    try:
        sizes = geometry._furniture(apt)
        layout, _ = geometry._apartment_layout(apt, variant, changes)
    except geometry._Invalid:
        return None
    groups = _groups(apt, sizes, showroom)
    rooms = [_bounds(room, layout.stride) for room, _ in sorted(layout.rooms, key=lambda r: -r[0].bit_count())]
    for n in range(min(len(groups), len(rooms)), 0, -1):
        for vertical in (False, True):
            for columns in range((len(groups) + n - 1) // n, 0, -1):
                if monotonic() >= deadline:
                    return None
                items = []
                for i, room in enumerate(rooms[:n]):
                    items.extend(_pack(groups[i::n], sizes, room, columns, vertical))
                plan = {**changes, 'items': items}
                if len(items) == len(sizes) and geometry.validate(apt, variant, plan)['valid']:
                    return plan
    return None
