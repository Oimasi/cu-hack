from planning import best_plan
from solver import _Floor


def clearances(apt, plan):
    floor = _Floor(apt, plan)
    sizes = {i['id']: i['size'] for i in apt['furniture']}
    boxes = []
    free = floor.floor
    for item in plan['items']:
        angle = item['angle'] // 90
        w, h = (n // 10 for n in sizes[item['id']])
        if angle % 2:
            w, h = h, w
        x, y = (item['x'] - floor.x0) // 10, (item['y'] - floor.y0) // 10
        boxes.append((item['id'], x, y, w, h, angle))
        free &= ~floor.box(x, y, w, h)
    for key, x, y, w, h, angle in boxes:
        room = next(r for r in floor.rooms if r & floor.box(x, y, 1, 1))
        gaps = []
        for dx, dy in [(0, -1), (1, 0), (0, 1), (-1, 0)]:
            for d in range(1, 11):
                a = x + (w+d-1 if dx > 0 else dx*d)
                b = y + (h+d-1 if dy > 0 else dy*d)
                if a < 0 or b < 0 or floor.box(a, b, 1 if dx else w, 1 if dy else h) & ~(room & free):
                    break
            gaps.append((d-1)*10)
        head = [(x,y,w,1), (x+w,y,1,h), (x,y+h,w,1), (x,y,1,h)][angle]
        blind = not floor.box(*head) & ~floor.blind[1-angle%2]
        yield key, blind, gaps[angle:] + gaps[:angle]


def test_furniture_keeps_usable_sides_after_other_items_are_added():
    apt = dict(outline=[[0, 0], [720, 0], [720, 520], [0, 520]], entry=[300, 0, 390, 0],
               windows=[[20, 520, 200, 520]], walls=[],
               wishes=[dict(id='light', type='near_window', items=['desk'])],
               furniture=[dict(id=name, name=name, size=size, required=True) for name, size in [
                   ('desk', [120, 60]), ('bed', [160, 200]), ('wardrobe', [150, 60]),
                   ('dining table', [140, 80]), ('sofa', [200, 90]), ('shelf', [90, 40])]])
    plan, report = best_plan(apt, 'base')
    assert report['valid'] and report['wishes'][0]['met']
    for key, blind, (back, right, front, left) in clearances(apt, plan):
        if key == 'bed':
            assert blind and min(right, left) >= 60
        if key == 'dining table':
            assert min(back, front) >= 60
        if key in ('desk', 'wardrobe', 'sofa'):
            assert front >= {'desk': 90, 'wardrobe': 80, 'sofa': 60}[key]


def test_plant_shares_daylight_without_displacing_desk_or_blocking_bed():
    apt = dict(outline=[[0, 0], [600, 0], [600, 450], [0, 450]], entry=[200, 0, 290, 0],
               windows=[[150, 450, 410, 450]], walls=[],
               wishes=[dict(id='light', type='near_window', items=['desk'])],
               furniture=[dict(id=name, name=name, size=size, required=True) for name, size in [
                   ('desk', [120, 60]), ('bed', [160, 200]), ('Куст в горшке', [60, 40])]])
    plan, report = best_plan(apt, 'base')
    assert report['valid'] and report['wishes'][0]['met']
    plant = next(i for i in plan['items'] if i['id'] == 'Куст в горшке')
    w, h = (60, 40) if plant['angle'] % 180 == 0 else (40, 60)
    assert plant['y'] + h == 450 and plant['x'] < 410 and plant['x'] + w > 150
    _, blind, gaps = next(row for row in clearances(apt, plan) if row[0] == 'bed')
    assert blind and min(gaps[1::2]) >= 60
