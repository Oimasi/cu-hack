from time import monotonic

from geometry import validate
from solver import _Floor, place
from test_ergonomics import clearances


def test_double_bed_and_cot_do_not_compete_for_the_narrow_room():
    apt = dict(outline=[[0, 0], [710, 0], [710, 100], [960, 100], [960, 510], [0, 510]],
               entry=[0, 10, 0, 100], windows=[[50, 0, 220, 0], [760, 510, 910, 510], [410, 0, 640, 0]],
               walls=[dict(id='w', line=[710, 100, 710, 510], door=[710, 110, 710, 190], load_bearing=False)],
               wishes=[dict(id='storage', type='same_room', items=['bed', 'wardrobe'])],
               furniture=[dict(id=key, name=name, size=size, required=True) for key, name, size in [
                   ('bed', 'bed', [160, 200]), ('wardrobe', 'wardrobe', [210, 60]),
                   ('cot', 'Детская кроватка', [70, 140])]])
    plan = place(apt, 'base', {}, monotonic() + 1, validate)
    report = validate(apt, 'base', plan)
    assert report['valid'] and report['wishes'][0]['met']
    gaps = {key: edges for key, _, edges in clearances(apt, plan)}
    assert min(gaps['bed'][1:]) >= 60
    assert max(gaps['cot'][1::2]) >= 60
    assert gaps['wardrobe'][2] >= 80


def test_tight_private_room_keeps_the_whole_wardrobe_front_free():
    apt = dict(outline=[[0, 0], [150, 0], [150, 100], [450, 100], [450, 400], [0, 400]],
               walls=[dict(id='p', line=[150, 100, 150, 400], door=[150, 160, 150, 240], load_bearing=True)],
               entry=[0, 160, 0, 240], windows=[[250, 400, 400, 400]],
               wishes=[dict(id='private', type='exclusive_room', items=['bed', 'wardrobe'])],
               furniture=[dict(id=key, name=key, size=size, required=True)
                          for key, size in [('bed', [160, 200]), ('wardrobe', [180, 60])]])
    plan = place(apt, 'base', {}, monotonic() + 1, validate)
    report = validate(apt, 'base', plan)
    assert report['valid'] and report['wishes'][0]['met']
    gaps = {key: edges for key, _, edges in clearances(apt, plan)}
    assert gaps['wardrobe'][2] >= 80
    assert max(gaps['bed'][1::2]) >= 60 and gaps['bed'][2] >= 60


def test_tight_transit_rooms_preserve_both_sides_and_shortest_walk():
    # Opposite doors, staggered doors, and a turn into a recessed hall.
    for width, height, bed, entry_y, door_y, recess in [
        (260, 320, 140, 230, 230, 0), (280, 370, 160, 270, 240, 0),
        (300, 340, 180, 240, 250, 0), (290, 330, 160, 220, 240, 0),
        (310, 390, 180, None, 300, 30), (270, 380, 140, None, 290, 20),
        (300, 420, 160, 300, 280, 50), (320, 360, 180, None, 240, 20),
    ]:
        top = [[width, 0], [width, recess]] if recess else []
        entry = ([0, entry_y, 0, entry_y+80] if entry_y is not None else
                 [width-100, height, width-20, height])
        apt = dict(outline=[[0, 0], *top, [width+100, recess], [width+100, height], [0, height]],
                   walls=[dict(id='p', line=[width, recess, width, height], load_bearing=True,
                               door=[width, door_y, width, door_y+80])], entry=entry, windows=[], wishes=[],
                   furniture=[dict(id='bed', name='bed', size=[bed, 200], required=True)])
        plan = place(apt, 'base', {}, monotonic() + 1, validate)
        assert validate(apt, 'base', plan)['valid']
        _, _, gaps = next(clearances(apt, plan))
        assert min(gaps[1:]) >= 60
        floor = _Floor(apt, {})
        area, start, end, direct = next(floor.routes(floor.rooms[0]))
        item = plan['items'][0]
        x, y = item['x'] // 10, item['y'] // 10
        w, h = (20, bed // 10) if item['angle'] % 180 else (bed // 10, 20)
        free = area & ~floor.clipped_box(x-5, y-5, x+w, y+h)
        assert floor.walk_length(free, start, end, direct+1) == direct
