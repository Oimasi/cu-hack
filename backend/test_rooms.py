import pytest

import geometry
from models import Apartment, Furniture
from rooms import design


def flat(w=1000, h=1500):
    return Apartment(id='new', name='New', outline=[[0, 0], [w, 0], [w, h], [0, h]],
                     entry=[40, 0, 130, 0], windows=[], walls=[], furniture=[], wishes=[])


def check(apt, count):
    result = design(apt, count)
    assert result == design(apt, count)
    assert not apt.walls and len(result.walls) == count - 1
    assert result.entry == apt.entry and result.windows == apt.windows
    data = result.model_dump()
    assert geometry.validate(data, 'base', {'items': []}, partial=True)['valid']
    additions = [dict(line=w.line, door=w.door) for w in result.walls]
    assert geometry.validate(apt.model_dump(), 'remodel',
                             dict(items=[], remove=[], add=additions), partial=True)['valid']
    layout, _ = geometry._apartment_layout(data, 'base', {})
    assert len(layout.rooms) == count
    return result


def test_t_with_daylight_and_direct_doors():
    apt = flat()
    apt.windows = [[0, 220, 0, 400], [800, 0, 950, 0], [300, 1500, 600, 1500]]
    result = check(apt, 3)
    vertical, horizontal = sorted(result.walls, key=lambda w: w.line[2] - w.line[0])
    assert vertical.line[0] == vertical.line[2] and horizontal.line[1] == horizontal.line[3]
    assert vertical.door[3] < horizontal.line[1] and horizontal.door[2] < vertical.line[0]
    assert horizontal.line[1] > 400 and 130 < vertical.line[0] < 800


@pytest.mark.parametrize('count', [2, 3, 4])
def test_windows_on_one_side(count):
    apt = flat(1200, 420)
    apt.windows = [[x, 420, x + 120, 420] for x in (100, 400, 700, 1000)]
    result = check(apt, count)
    assert all(w.line[1::2] == [0, 420] for w in result.walls)
    assert design(result, 2) is result


def test_no_solution():
    apt = flat(400, 400)
    apt.windows = [[0, 0, 0, 400], [0, 400, 400, 400]]
    assert design(apt, 2) is apt
    apt.windows = []
    apt.furniture = [Furniture(id='f', name='Table', size=[350, 350], required=True)]
    assert design(apt, 2) is apt
    assert design(apt, 5) is apt


def test_five_windows_and_large_required_item():
    apt = flat()
    apt.windows = [[0, y, 0, y + 100] for y in (50, 350, 650, 950, 1250)]
    apt.furniture = [Furniture(id='f', name='Table', size=[800, 600], required=True)]
    result = check(apt, 3)
    assert all(w.line[::2] == [0, 1000] for w in result.walls)
    edges = [0, *sorted(w.line[1] for w in result.walls), 1500]
    assert max(b - a for a, b in zip(edges, edges[1:])) >= 600
    assert all(any(a < win[1] < b for win in apt.windows) for a, b in zip(edges, edges[1:]))
