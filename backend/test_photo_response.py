import pytest

import interpret


def read_photo(monkeypatch, **fields):
    reply = dict(view='plan', name='Кабинет', outline=[[0, 0], [300, 0], [300, 300], [0, 300]],
                 entry=[0, 80, 0, 170], known_openings=['entry'], windows=[], walls=[], wishes=[],
                 furniture=[dict(id='D', name='Стол', size=[180, 60], required=True)],
                 placements=[dict(id='D', x=60, y=240, angle=180)])
    reply.update(fields)
    monkeypatch.setattr(interpret, '_request', lambda *args, **kwargs: reply)
    return interpret.extract_with_warnings(interpret.Description(image='data:image/jpeg;base64,/9j/'))


def test_plan_with_opening_metadata(monkeypatch):
    scene = read_photo(monkeypatch)
    assert scene.apartment.entry == [0, 80, 0, 170]
    assert scene.placements == [dict(id='D', x=60, y=240, angle=180)]
    assert not scene.warnings


@pytest.mark.parametrize('bad', [dict(view='side'), dict(known_openings='entry'),
                                 dict(known_openings=[{}]), dict(extra=True),
                                 dict(view='perspective', furniture=[{}]),
                                 dict(view='perspective', entry=[True, 80, 0, 170])])
def test_invalid_photo_response(monkeypatch, bad):
    with pytest.raises(interpret.HTTPException) as exc:
        read_photo(monkeypatch, **bad)
    assert exc.value.status_code == 502 and exc.value.detail['code'] == 'invalid_plan'
