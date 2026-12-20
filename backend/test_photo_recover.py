from geometry import validate
from models import Apartment
from photo_recover import recover


def apartment():
    return Apartment(
        id='photo', name='Фото', outline=[[0, 0], [610, 0], [610, 980], [0, 980]],
        entry=[200, 0, 290, 0], windows=[], wishes=[],
        walls=[dict(id=str(y), line=[0, y, 610, y], door=[200, y, 290, y], load_bearing=True)
               for y in (240, 480, 720)],
        furniture=[dict(id=k, name=k, size=size, required=True) for k, size in
                   [('Стол', [120, 80]), ('Шкаф', [990, 990]), ('Диван', [210, 90])]])


def test_recovers_exact_positions_around_impossible_item():
    apt = apartment()
    photo = [dict(id='Стол', x=0, y=0, angle=270), dict(id='Диван', x=400, y=800, angle=180)]
    warnings = []
    plan, report = recover(apt, photo, warnings)
    assert plan['items'] == photo
    assert report['valid'] and report == validate(apt.model_dump(), 'base', plan)
    assert [f.required for f in apt.furniture] == [True, False, True]
    assert len(warnings) == 1 and 'Шкаф' in warnings[0]


def test_custom_stream_returns_editable_subset_with_updated_requirements():
    import json
    from fastapi.testclient import TestClient
    from main import app
    res = TestClient(app).post('/api/solve/stream?flexible=true', json=apartment().model_dump())
    data = json.loads(res.text.splitlines()[-1])['data']
    for mode in ('base', 'remodel'):
        assert data['reports'][mode] and data['reports'][mode]['valid']
        assert len(data['result'][mode]['items']) == 2
    assert not data['apartment']['furniture'][1]['required'] and data['warnings']


def test_relocates_overlap_and_ignores_bad_hints():
    apt = apartment()
    apt.furniture[1].size = [100, 60]
    photo = [dict(id=k, x=0, y=100, angle=0) for k in ('Стол', 'Диван')]
    warnings = []
    plan, report = recover(apt, [*photo, None, {'id': []}], warnings)
    assert report['valid'] and len(plan['items']) == 3 and not warnings
    assert photo[1] in plan['items']


def test_two_small_items_beat_one_large_item():
    apt = apartment()
    apt.walls = []
    apt.outline = [[0, 0], [300, 0], [300, 150], [0, 150]]
    apt.furniture[1].size = [120, 80]
    apt.furniture[2].size = [300, 90]
    # Two 80 cm deep pieces need 170 cm with the 90 cm entrance swing.
    apt.outline = [[0, 0], [300, 0], [300, 170], [0, 170]]
    plan, report = recover(apt, [dict(id='Диван', x=0, y=60, angle=0)], [])
    assert report['valid'] and len(plan['items']) == 2
    assert all(p['y'] >= 90 for p in plan['items'] if p['x'] + 120 > 200)
    apt.outline = [[0, 0], [300, 0], [300, 150], [0, 150]]
    plan, report = recover(apt, [], [])
    assert report['valid'] and len(plan['items']) == 1


def test_no_fit_still_returns_valid_empty_plan():
    apt = apartment()
    apt.furniture = [apt.furniture[1]]
    plan, report = recover(apt, [], [])
    assert report['valid'] and plan == {'items': []}


def test_impossible_photo_item_does_not_cancel_either_view():
    from planning import solve_apartment

    apt = apartment()
    notes = []
    result = solve_apartment(apt, photo=[], flexible=True, warnings=notes)
    for mode in ('base', 'remodel'):
        assert result['reports'][mode]['valid']
        assert {p['id'] for p in result['result'][mode]['items']} == {'Стол', 'Диван'}
    assert any('Шкаф' in note for note in notes)


def test_narrow_door_does_not_change_input():
    apt = apartment()
    apt.walls[0].door[2] = 240
    before = apt.model_dump()
    warnings = []
    assert recover(apt, [], warnings) is None
    assert apt.model_dump() == before and not warnings
