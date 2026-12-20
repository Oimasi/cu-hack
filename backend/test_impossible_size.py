from geometry import validate
from planning import best_plan


def apartment(size):
    return dict(id='test', name='Студия', outline=[[0, 0], [600, 0], [600, 400], [0, 400]],
                entry=[0, 150, 0, 240], windows=[], walls=[], wishes=[],
                furniture=[dict(id='X', name='Экспонат', size=size, required=True)])


def test_impossible_remodel_reasons():
    for size, detail in [([900, 900], 'габариты'), ([410, 410], 'габариты'), ([50, 50], '60 см')]:
        plan, report = best_plan(apartment(size), 'remodel')
        assert report is None
        assert 'Экспонат' in plan['reason'] and detail in plan['reason'], plan


def test_remodel_allows_rotation_and_skips_impossible_optional_items():
    apt = apartment([60, 600])
    apt['furniture'].extend([dict(id='T', name='Бюст', size=[50, 50], required=False),
                             dict(id='G', name='Гигант', size=[900, 900], required=False)])
    plan, report = best_plan(apt, 'remodel')
    assert report and validate(apt, 'remodel', plan)['valid'], plan
    assert [item['id'] for item in plan['items']] == ['X']


def test_a04_remodel_can_remove_partition():
    apt = apartment([420, 80])
    apt['walls'] = [dict(id='w1', line=[300, 0, 300, 400], door=[300, 120, 300, 210], load_bearing=False)]
    plan, report = best_plan(apt, 'remodel')
    assert report and validate(apt, 'remodel', plan)['valid'], plan
    assert 'w1' in plan['remove']
