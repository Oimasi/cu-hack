import pytest

import check_photos
import geometry
import workstations
from commands import Command, Reply
from seat_command import arrange
from test_meeting import room


def run(apt, plan, variant):
    source = Command(text='Расставь стулья', apartment=apt, variant=variant, plan=plan)
    original = source.model_dump()
    reply = Reply(**arrange(source))
    assert source.model_dump() == original
    assert reply.plan and reply.report.valid, reply.message
    source.plan = reply.plan
    assert Reply(**arrange(source)).plan is None
    return reply.plan.model_dump()


@pytest.mark.parametrize('variant', ['base', 'remodel'])
def test_meeting_photo(variant, monkeypatch):
    apt = dict(room(460, 600, (140, 340)), id='m', name='meeting', entry=[190, 600, 280, 600],
               windows=[[0, 600, 190, 600], [280, 600, 460, 600]])
    # Positions from cu-photos-after-4939/meeting.json.
    coords = [(0, 0, 0), (400, 540, 180), (70, 0, 0), (150, 0, 0), (220, 0, 0), (30, 540, 270),
              (0, 480, 270), (400, 360, 90), (320, 540, 90), (0, 140, 270), (0, 290, 0),
              (70, 310, 180), (280, 480, 180)]
    apt['furniture'] = [apt['furniture'][0]] + [dict(apt['furniture'][1], id=str(i)) for i in range(13)]
    items = [dict(id='t', x=320, y=0, angle=0)]
    items.extend(dict(id=str(i), x=x, y=y, angle=a) for i, (x, y, a) in enumerate(coords))
    changes = dict(remove=[], add=[]) if variant == 'remodel' else {}
    result = run(apt, dict(items=items, **changes), variant)
    from test_commands import edit
    response = edit(monkeypatch, dict(text='Расставь стулья', apartment=apt, variant=variant,
                                      plan=dict(items=items, **changes)), action='seating')
    assert response.json()['plan'] == result
    assert result == dict(items=result['items'], **changes)
    report = geometry.validate_edit(apt, variant, result)
    metrics = check_photos.describe(dict(apartment=apt, result={variant: result}, reports={variant: report}), variant)
    assert metrics['valid']
    assert metrics['facing_table_60cm'] == metrics['seats'] == 13


def test_six_desks():
    apt = dict(room(800, 600), id='w', name='office', furniture=[])
    items = []
    for i in range(6):
        for prefix, name, width, y in [('d', 'Рабочий стол', 120, 0), ('c', 'Стул', 60, 540)]:
            key = prefix + str(i)
            apt['furniture'].append(dict(id=key, name=name, size=[width, 60], required=True))
            items.append(dict(id=key, x=120*i, y=y, angle=180))
    result = run(apt, dict(items=items), 'base')
    desks, chairs, _ = workstations._groups(apt)
    layout, _ = geometry._apartment_layout(apt, 'base', {})
    assert len(desks) == len(chairs) == 6
    assert workstations._paired(result['items'], desks, chairs, geometry._furniture(apt), layout)


def test_only_seats_move_with_added_wall():
    apt = dict(room(1000, 600, (240, 120)), id='m', name='meeting')
    wall = dict(line=[800, 0, 800, 600], door=[800, 200, 800, 300])
    table = dict(id='t', x=300, y=200, angle=180)
    items = [table, *(dict(id=str(i), x=60*i, y=0, angle=0) for i in range(8))]
    result = run(apt, dict(items=items, add=[wall], remove=[]), 'remodel')
    assert result['add'] == [wall] and table in result['items']
