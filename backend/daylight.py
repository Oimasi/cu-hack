"""A shared window office and two independent doors off the living room."""

from geometry import validate
from solver import _role


def best(apt: dict):
    groups = {}
    for item in apt['furniture']:
        groups.setdefault(_role(item), []).append(item)
    if (set(groups) - {'desk', 'bed', 'wardrobe', 'sofa', 'shelf'}
            or len(groups.get('desk', [])) != 2 or len(groups.get('shelf', [])) > 1
            or any(len(groups.get(k, [])) != 1 for k in ('bed', 'wardrobe', 'sofa'))
            or any(w['load_bearing'] for w in apt['walls'])):
        return None

    width, height = map(max, zip(*apt['outline']))
    windows = sorted(apt['windows'])
    entry, bottom, end, top = apt['entry']
    if (bottom or top or len(windows) != 2
            or any(y != height or t != height for _, y, _, t in windows)
            or sorted(apt['outline']) != [[0, 0], [0, height], [width, 0], [width, height]]):
        return None

    bed, wardrobe, sofa = (groups[k][0] for k in ('bed', 'wardrobe', 'sofa'))
    bw, length = bed['size']
    ww, depth = wardrobe['size']
    sw, sd = sofa['size']
    # Headboard east, wardrobe opposite the foot, bedroom door beyond the wardrobe.
    min_height = max(sw + 20, ww + 120)
    # Keep a 90 cm door sweep clear of the occupied 60 cm chair zone.
    max_height = height - max(d['size'][1] for d in groups['desk']) - 160
    min_width = max(end + 20, sd + 140, windows[0][2] + 10)
    max_width = width - length - depth - 90
    if height < bw + 120 or entry < sd + 10 or min_height > max_height or min_width > max_width:
        return None
    x = min(max_width, max(min_width, width // 20 * 10))
    y = max_height
    office_door = min(x - 100, max(sd + 20, (entry + end - 90) // 20 * 10))
    bedroom_door = ww + (y - ww - 90) // 20 * 10
    walls = [dict(line=[x, 0, x, height], door=[x, bedroom_door, x, bedroom_door + 90]),
             dict(line=[0, y, x, y], door=[office_door, y, office_door + 90, y])]
    items = []

    def put(item, left, bottom, angle):
        items.append(dict(id=item['id'], x=left, y=bottom, angle=angle))

    put(bed, width - length, (height - bw) // 20 * 10, 90)
    put(wardrobe, x, 0, 270)
    put(sofa, 0, (y - sw) // 20 * 10, 270)
    # Split the first window at the joint between desks; keep the second for the bed.
    a, _, b, _ = windows[0]
    joint = max(groups['desk'][0]['size'][0], (a + b) // 20 * 10)
    for i, desk in enumerate(groups['desk']):
        w, d = desk['size']
        start = joint if i else joint - w
        if min(start + w, b) - max(start, a) < 60:
            return None
        put(desk, start, height - d, 180)
    left = max(b, joint + groups['desk'][1]['size'][0])
    for shelf in groups.get('shelf', []):
        w, d = shelf['size']
        if w > x - left or height - y - d < 90:
            return None
        put(shelf, x - w, height - d, 180)

    plan = dict(items=items, remove=[w['id'] for w in apt['walls']], add=walls)
    report = validate(apt, 'remodel', plan)
    if report['valid'] and all(w['met'] for w in report['wishes']):
        return plan, report
