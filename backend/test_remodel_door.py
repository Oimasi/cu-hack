from planning import best_plan
from test_ergonomics import clearances


def test_move_central_door_to_keep_both_bed_sides_open():
    partition = [380, 0, 380, 400]
    apt = dict(outline=[[0, 0], [750, 0], [750, 100], [1050, 100], [1050, 400], [0, 400]],
               entry=[0, 160, 0, 250], windows=[[50, 0, 220, 0], [850, 400, 1000, 400], [450, 0, 680, 0]],
               walls=[dict(id='partition', line=partition, door=[380, 160, 380, 240], load_bearing=False),
                      dict(id='fixed', line=[750, 100, 750, 400], door=[750, 160, 750, 240], load_bearing=True)],
               furniture=[dict(id=name, name=name, size=size, required=True) for name, size in [
                   ('bed', [160, 200]), ('wardrobe', [180, 60]), ('desk', [140, 70])]],
               wishes=[dict(id='private', type='exclusive_room', items=['bed', 'wardrobe']),
                       dict(id='light', type='near_window', items=['desk'])])
    plan, report = best_plan(apt, 'remodel')
    assert report['valid'] and all(w['met'] for w in report['wishes'])
    assert plan['remove'] == ['partition'] and plan['add'][0]['line'] == partition
    _, start, _, end = plan['add'][0]['door']
    assert max(start, 400 - end) >= 160 + 60
    gaps = {key: edges for key, _, edges in clearances(apt, plan)}
    assert min(gaps['bed'][1:]) >= 60
    assert gaps['wardrobe'][2] >= 80
