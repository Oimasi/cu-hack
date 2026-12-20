from time import monotonic

from geometry import validate
from solver import place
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
