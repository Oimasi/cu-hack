import pytest

from drawing_rooms import build
from geometry import validate


# Hand-transcribed cuts, in image coordinates, not model responses.
@pytest.mark.parametrize('area,aspect,tree,entry,windows,item,count,corner', [
    (65, 1.7, ['y', 55, 60,
               ['x', 64, 80, ['x', 25, 45, 'balcony', 'living'], 'kitchen'],
               ['x', 49, 15, ['x', 67, 25, 'bed', 'closet'],
                ['x', 41, 28, 'bath', ['x', 40, 45, 'store', 'hall']]]],
     ['bottom', 85], [['top', 32, 150], ['top', 55, 130], ['top', 82, 150], ['left', 82, 120]],
     ['bed', 'Кровать', 160, 200, 55, 60, 90], 7, 'bottom-left'),
    (82.6, 1.35, ['x', 38, 52, ['y', 40, 70, 'bed', 'living'],
                  ['x', 55, 50, ['y', 58, 75, ['x', 28, 35, 'hall',
                   ['y', 55, 50, 'wc', 'wash']], 'child'],
                   ['y', 20, 50, 'void', ['y', 30, 50, 'bath', 'master']]]],
     ['right', 9], [['left', 25, 140], ['left', 75, 120], ['bottom', 24, 140],
                    ['bottom', 50, 130], ['bottom', 84, 150]],
     ['master', 'Кровать', 160, 200, 45, 70, 270], 7, 'bottom-right'),
    (48.14, 1.32, ['y', 49, 34, ['x', 40, 80, ['y', 58, 50, 'bath', 'hall'], 'bed'],
                   ['x', 19, 50, 'void', 'living']],
     ['left', 40], [['right', 26, 150], ['right', 75, 200]],
     ['bed', 'Кровать', 160, 200, 55, 25, 180], 3, 'top-right'),
    (52.28, .63, ['x', 41, 27, ['y', 17, 40, 'closet', ['y', 18, 75, 'hall',
                   ['y', 72, 75, ['x', 50, 20, ['y', 50, 50, 'wc', 'store'], 'pass'], 'bath']]],
                  ['y', 32, 10, 'kitchen', ['y', 53, 12, 'living', 'bed']]],
     ['left', 23], [['right', 15, 110], ['right', 50, 80], ['right', 85, 110]],
     ['kitchen', 'Кухня', 240, 60, 50, 12, 180], 8, 'top-right'),
])
def test_drawing(area, aspect, tree, entry, windows, item, count, corner):
    apt = build(dict(area=area, aspect=aspect, drawing=tree, entry=entry,
                     windows=windows, furniture=[item]))
    points = apt['outline']
    w, h = map(max, zip(*points))
    actual = sum(x*v-y*u for (x,y),(u,v) in zip(points, points[1:]+points[:1])) / 20000
    assert actual == pytest.approx(area, rel=.02)
    assert w/h == pytest.approx(aspect, rel=.02)
    assert len(apt['walls']) == count
    assert len(apt['windows']) == len(windows)
    assert len(points) == (6 if area in (48.14, 82.6) else 4)
    for (side, *rest), (a,b,c,d) in zip([entry, *windows], [apt['entry'], *apt['windows']]):
        assert {'left': a == c == 0, 'right': a == c and (a == w or b > h*.75),
                'bottom': b == d == 0, 'top': b == d == h}[side]
    p, = apt['placements']
    x,y,u,v = apt['room_boxes'][p['id']]
    assert (x == 0 if 'left' in corner else u == w)
    assert (y == 0 if 'bottom' in corner else v == h)
    assert apt['furniture'][0]['size'] == item[2:4]
    report = validate(apt, 'base', {'items': [p]}, partial=True)
    assert report['valid'], report


def test_twelve_walls_and_furniture_limit():
    tree = 'last'
    for i in range(12):
        tree = ['x', 100/(i+2), 50, str(i), tree]
    apt = build(dict(area=52, aspect=3.25, drawing=tree, entry=['left', 90],
                     furniture=[['last', 'Тумба', 40, 40, 50, 50, 0]] +
                               [[str(i), 'Стол', 80, 60, 50, 10, 180] for i in range(12)]))
    assert len(apt['walls']) == len(apt['placements']) == 12
    assert validate(apt, 'base', {'items': apt['placements']})['valid']


def test_junction_and_duplicate_window():
    apt = build(dict(area=36, aspect=1, drawing=['x', 50, 50, ['y', 50, 50, 'a', 'b'], 'c'],
                     entry=['top', 50], windows=[['top', 50, 150]] * 2, furniture=[]))
    spans = sorted((a,c) for a,b,c,d in [apt['entry'], *apt['windows']])
    assert all(not a <= 300 <= c for a,c in spans)
    assert all(b < c for (_,b),(c,_) in zip(spans, spans[1:]))
    assert validate(apt, 'base', {'items': []}, partial=True)['valid']


@pytest.mark.parametrize('tree', [['x', 50, 50, 'a', 'a'], ['y', 25, 10], {}, ['x', 100, 50, 'a', 'b']])
def test_bad_tree(tree):
    with pytest.raises(ValueError):
        build(dict(area=50, aspect=1, drawing=tree, entry=['left', 40]))
