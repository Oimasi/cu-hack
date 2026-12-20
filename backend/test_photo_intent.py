from test_photo_scene import extract


def meeting(count):
    return [dict(id='T', name='Общий стол', size=[300, 120], required=True),
            *(dict(id=f'C{i}', name='Стул', size=[60, 60], required=True) for i in range(count))]


def test_split_photo_table(monkeypatch):
    scene = extract(monkeypatch, [dict(id='T', x=100, y=100, angle=0)], furniture=meeting(10),
                    text='Раздели большой стол на маленькие, каждому своё рабочее место')
    items = scene.apartment.furniture
    assert len(items) == len({i.id for i in items}) == 14
    assert sum(i.name == 'Рабочий стол' for i in items) == 7
    assert sum(i.name == 'Стул' for i in items) == 7
    assert not scene.placements
    assert any('7 из 10' in w and '3' in w for w in scene.warnings)


def test_separate_desks_keep_other_items(monkeypatch):
    shelf = dict(id='desk1', name='Шкаф', size=[120, 60], required=True)
    scene = extract(monkeypatch, [], furniture=[*meeting(6), shelf], text='По столу каждому сотруднику')
    assert len(scene.apartment.furniture) == 13
    assert shelf in [item.model_dump() for item in scene.apartment.furniture]


def test_no_split(monkeypatch):
    for text in ['Оставь стол', 'Не разделяй стол на маленькие', 'Не нужны отдельные рабочие места',
                 'Оставь общий стол, каждому своё рабочее место']:
        scene = extract(monkeypatch, [], furniture=meeting(6), text=text)
        assert [i.model_dump() for i in scene.apartment.furniture] == meeting(6)


def test_pairs_unchanged_and_source_count_reported(monkeypatch):
    items = meeting(6)[1:] + [dict(id=f'D{i}', name='Рабочий стол', size=[110, 60], required=True)
                              for i in range(6)]
    pos = [dict(id=f'{prefix}{i}', x=80 + 130*(i % 3) + dx, y=50 + 180*(i // 3) + dy, angle=angle)
           for i in range(6) for prefix, dx, dy, angle in [('D', 0, 70, 180), ('C', 20, 0, 0)]]
    scene = extract(monkeypatch, [dict(p, back='free') for p in pos], furniture=items,
                    text='Нужны индивидуальные рабочие места', work_seats=10)
    assert [i.model_dump() for i in scene.apartment.furniture] == items
    assert scene.placements == pos
    assert any('6 из 10' in w for w in scene.warnings)
