from time import monotonic

from geometry import validate
from solver import place


def solve(apt):
    plan = place(apt, 'base', {}, monotonic() + 1, validate)
    assert 'items' in plan and validate(apt, 'base', plan)['valid']
    return plan['items'][0]


def test_bed_leaves_direct_route_between_opposite_openings():
    for hall in (0, 120):
        right = hall + 400
        walls = [dict(id=str(x), line=[x, 0, x, 400], door=[x, 100, x, 180], load_bearing=True)
                 for x in (hall, right) if x]
        apt = dict(outline=[[0, 0], [right+120, 0], [right+120, 400], [0, 400]],
                   walls=walls, entry=[0, 100, 0, 180], wishes=[],
                   windows=[[hall+60, y, right-60, y] for y in (0, 400)],
                   furniture=[dict(id='B', name='Кровать', size=[160, 200], required=True)])
        bed = solve(apt)
        # A 60 cm square can walk straight through, with 30 cm to spare at the bed.
        assert bed['y'] >= 190


def test_private_room_preferred_over_larger_transit_room():
    apt = dict(outline=[[0, 0], [760, 0], [760, 400], [0, 400]],
               walls=[dict(id=str(x), line=[x, 0, x, 400], door=[x, 40, x, 120], load_bearing=True)
                      for x in (120, 520)], entry=[0, 40, 0, 120], wishes=[],
               windows=[[200, 0, 320, 0], [550, 0, 700, 0]],
               furniture=[dict(id='B', name='Кровать', size=[160, 200], required=True)])
    assert solve(apt)['x'] >= 520


def test_compact_studio_accepts_only_minimum_passage():
    apt = dict(outline=[[0, 0], [220, 0], [220, 260], [0, 260]],
               walls=[], entry=[0, 0, 0, 80], windows=[], wishes=[],
               furniture=[dict(id='B', name='Тахта', size=[160, 200], required=True)])
    solve(apt)
