from commands import Command, Reply
from geometry import validate_edit
from models import Partition
from room_map import describe
from room_merge import merge
from test_commands import example


def test_merge_uses_current_room_roles_without_wall_keywords(monkeypatch):
    import json
    import interpret
    from commands import execute

    body = example()
    body['apartment']['walls'][0]['load_bearing'] = False
    body['apartment']['furniture'][1]['name'] = 'Тумба под телевизор'
    body['plan'].update(remove=[], add=[])
    source = Command(**dict(body, variant='remodel', text='Объедини гостиную и спальню'))

    def request(context, prompt, **kwargs):
        rooms = json.loads(context.text)['rooms']
        assert 'merge_rooms' in prompt
        return dict(action='merge_rooms', rooms=[next(r['id'] for r in rooms if role in r['roles'])
                                                for role in ('гостиная', 'спальня')])

    monkeypatch.setattr(interpret, '_request', request)
    result = execute(source)
    assert result.report.valid and result.plan.remove == ['w'] and not result.plan.add
    assert result.plan.items == source.plan.items and not source.plan.remove


def split_plan():
    body = example()
    body.update(variant='remodel', text='Объедини две комнаты')
    body['plan'].update(remove=[], add=[])
    walls = body['apartment']['walls']
    walls[0]['load_bearing'] = False
    walls.append(dict(id='side', line=[350,250,900,250], door=[500,250,590,250], load_bearing=True))
    return Command(**body)


def test_merge_keeps_other_half_and_door():
    source = split_plan()
    before = source.model_dump()
    rooms = describe(source)
    ids = [r['id'] for r in rooms if r['bounds'][1] == 250 or r['bounds'][0] == 0]
    result = merge(source, rooms, ids)
    Reply(**result)
    assert result['plan'] == dict(items=before['plan']['items'], remove=['w'],
                                  add=[dict(line=[350,0,350,250], door=[350,100,350,190])])
    assert result['report']['valid']
    assert result['report'] == validate_edit(before['apartment'], 'remodel', result['plan'])
    assert source.model_dump() == before


def test_refuse_bearing_lost_door_and_bad_selection():
    source = split_plan()
    rooms = describe(source)
    right = [r['id'] for r in rooms if r['bounds'][0] == 350]
    assert 'несущ' in merge(source, rooms, right)['message'].lower()
    top = [r['id'] for r in rooms if r['bounds'][1] == 0]
    assert 'проём' in merge(source, rooms, top)['message'].lower()
    for ids in ([0, 1], [1, 1], [1, 4], [True, 2], []):
        assert set(merge(source, rooms, ids)) == {'message'}


def test_remove_added_wall_only():
    source = split_plan()
    wall = source.apartment.walls.pop()
    source.plan.add.append(Partition(line=wall.line, door=wall.door))
    rooms = describe(source)
    right = [r['id'] for r in rooms if r['bounds'][0] == 350]
    result = merge(source, rooms, right)
    assert result['plan'] == dict(items=source.plan.model_dump()['items'], remove=[], add=[])


def test_base_and_nonadjacent_rooms():
    body = example()
    source = Command(**body)
    assert 'base' in merge(source, describe(source), [1, 2])['message']
    body.update(variant='remodel')
    body['plan'].update(remove=[], add=[dict(line=[550,0,550,500], door=[550,100,550,190])])
    source = Command(**body)
    assert 'нет общей стены' in merge(source, describe(source), [1, 3])['message']
