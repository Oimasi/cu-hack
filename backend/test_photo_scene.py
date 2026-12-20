import pytest

import interpret
from planning import solve_apartment


def extract(monkeypatch, placements, view='perspective', furniture=None, text='', answers=None, **geometry):
    response = dict(name='Комната', outline=[[0, 0], [500, 0], [500, 400], [0, 400]],
                    entry=[200, 0, 290, 0], windows=[], walls=[], wishes=[],
                    furniture=furniture or [dict(id='A', name='Шкаф', size=[120, 60], required=True)],
                    placements=placements)
    response.update(geometry)
    if view:
        response['view'] = view
    monkeypatch.setattr(interpret, '_request', lambda *args, **kwargs: response)
    return interpret.extract_with_warnings(interpret.Description(image='data:image/jpeg;base64,/9j/', text=text,
                                                               answers=answers or []))


def test_office_photo(monkeypatch):
    scene = extract(monkeypatch, [dict(id='D', back='top', offset=58), dict(id='C', x=81, y=80, angle=0),
                                  dict(id='L', x=240, y=50, angle=0)],
                    outline=[[0, 0], [298, 0], [298, 303], [0, 303]], entry=[0, 81, 0, 169],
                    windows=[[298, 125, 298, 245]], furniture=[
                        dict(id='D', name='Письменный стол', size=[178, 59], required=True),
                        dict(id='C', name='Стул', size=[60, 70], required=True),
                        dict(id='L', name='Торшер', size=[40, 40], required=True)])
    apt = scene.apartment
    assert apt.entry == [0, 80, 0, 170] and apt.windows == [[300, 130, 300, 250]]
    assert [f.size for f in apt.furniture] == [[180, 60], [60, 70]]
    assert scene.placements == [dict(id='D', x=60, y=240, angle=180), dict(id='C', x=80, y=80, angle=0)]
    assert any('округл' in w for w in scene.warnings) and any('Торшер' in w for w in scene.warnings)
    assert solve_apartment(apt, photo=scene.placements)['reports']['base']['valid']


def test_small_items(monkeypatch):
    lamp = dict(id='L', name='Торшер', size=[40, 40], required=True)
    stool = dict(lamp, name='Табурет')
    assert extract(monkeypatch, [], furniture=[stool]).apartment.furniture
    assert extract(monkeypatch, [], furniture=[lamp], text='Не забудь о торшере').apartment.furniture
    answer = dict(id='lamp', question='Оставить торшер?', answer='Да')
    assert extract(monkeypatch, [], furniture=[lamp], answers=[answer]).apartment.furniture
    assert extract(monkeypatch, [], 'plan', [lamp]).apartment.furniture
    with pytest.raises(interpret.HTTPException) as exc:
        extract(monkeypatch, [], 'plan', [dict(lamp, size=[41, 40])])
    assert exc.value.status_code == 502


@pytest.mark.parametrize('wall,x,y,angle', [('left', 0, 40, 270), ('right', 440, 40, 90),
                                          ('top', 40, 340, 180), ('bottom', 40, 0, 0)])
def test_back_and_offset_override_valid_but_wrong_position(monkeypatch, wall, x, y, angle):
    scene = extract(monkeypatch, [dict(id='A', x=200, y=180, angle=0, back=wall, offset=40)])
    assert scene.placements == [dict(id='A', x=x, y=y, angle=angle)]
    assert scene.warnings


@pytest.mark.parametrize('view', ['plan', None])
def test_plan_and_legacy_unchanged(monkeypatch, view):
    items = [dict(id='A', x=200, y=180, angle=0)]
    scene = extract(monkeypatch, items, view)
    assert scene.placements == items and not scene.warnings


def test_keep_freestanding_sofa(monkeypatch):
    sofa = dict(id='A', name='Диван', size=[200, 90], required=True)
    scene = extract(monkeypatch, [dict(id='A', x=150, y=170, angle=180, back='free')], furniture=[sofa])
    assert scene.placements == [dict(id='A', x=150, y=170, angle=180)]


def test_two_views_one_bed_and_wardrobe(monkeypatch):
    furniture = [dict(id='A', name='Кровать', size=[140, 200], required=True),
                 dict(id='B', name='Шкаф', size=[120, 60], required=True)]
    bed = dict(id='A', x=0, y=0, angle=0, back='left', offset=260)
    wardrobe = dict(id='B', x=300, y=150, angle=0, back='right', offset=10)
    scene = extract(monkeypatch, [bed, bed, wardrobe], furniture=furniture)
    solution = solve_apartment(scene.apartment, photo=scene.placements)
    assert solution['reports']['base']['valid']
    assert solution['result']['base']['items'] == [dict(id='A', x=0, y=260, angle=270),
                                                  dict(id='B', x=440, y=10, angle=90)]
    assert not extract(monkeypatch, [bed, dict(wardrobe, back='left', offset=260)],
                       furniture=furniture).placements


@pytest.mark.parametrize('bad', [dict(back='unknown'), dict(back='left', offset=900),
                                dict(back=[], offset=True), dict(back='free', y=340)])
def test_unreliable_photo_uses_solver(monkeypatch, bad):
    scene = extract(monkeypatch, [dict(dict(id='A', x=170, y=150, angle=0), **bad)])
    assert scene.placements == [] and any('расстановк' in w for w in scene.warnings)
    solution = solve_apartment(scene.apartment, photo=scene.placements)
    assert solution['reports']['base']['valid']
    assert solution['result']['base']['items'][0]['id'] == 'A'
