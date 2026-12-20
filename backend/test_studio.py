import pytest

from planning import best_plan
from solver import _Floor
from test_ergonomics import clearances


def studio(width):
    left = width // 2 - 50
    return dict(outline=[[0, 0], [width, 0], [width, 400], [0, 400]],
                entry=[left, 0, left+90, 0], walls=[], wishes=[],
                windows=[[40, 400, 180, 400], [width-180, 400, width-40, 400]],
                furniture=[dict(id=k, name=name, size=size, required=True) for k, name, size in [
                    ('B', 'Кровать', [160, 200]), ('W', 'Шкаф', [150, 60]),
                    ('D', 'Письменный стол', [120, 60])]])


@pytest.mark.parametrize('width', [500, 520, 540, 560])
def test_studio(width):
    apt = studio(width)
    plan, report = best_plan(apt, 'remodel')
    assert report['valid'] and len(plan['items']) == 3
    floor = _Floor(apt, plan)
    items = {i['id']: i for i in plan['items']}
    bed, desk = items['B'], items['D']
    bedroom = next(r for r in floor.rooms if r & floor.box(bed['x']//10, bed['y']//10, 1, 1))
    assert bedroom & floor.daylight and not bedroom & floor.entry
    _, blind, gaps = next(row for row in clearances(apt, plan) if row[0] == 'B')
    assert blind and min(gaps[1:]) >= 60
    x, y = bed['x']//10, bed['y']//10
    w, h = (20, 16) if bed['angle'] % 180 else (16, 20)
    for a, b, c, d in floor.doors:
        assert max(a-x-w, x-c, b-y-h, y-d) >= 9
    w, h = (6, 12) if desk['angle'] % 180 else (12, 6)
    assert tuple(floor.sight(desk['x']//10, desk['y']//10, w, h))
    for i, (x, y, u, v) in enumerate(floor.doors):
        for a, b, c, d in floor.doors[:i]:
            assert max(a-u, x-c, b-v, y-d) >= 9
