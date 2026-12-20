from time import monotonic

import geometry
import meeting
from workstations import best


def office(n=6, width=400, height=600, desk=90):
    furniture = []
    for i in range(n):
        furniture.append(dict(id=f'd{i}', name=('Письменный стол', 'Парта', 'Office desk')[i % 3],
                              size=[desk, 60], required=True))
        furniture.append(dict(id=f'c{i}', name='Стул' if i % 2 else 'Кресло офисное',
                              size=[60, 60], required=True))
    return dict(outline=[[0, 0], [width, 0], [width, height], [0, height]],
                entry=[0, 20, 0, 110], windows=[], walls=[], wishes=[], furniture=furniture)


def check(apt, initial=None):
    started = monotonic()
    plan, report = best(apt, initial)
    assert monotonic() - started < 1
    assert report['valid'] and report == geometry.validate(apt, 'base', plan)
    catalog = {f['id']: f for f in apt['furniture']}
    assert meeting.clear_doors(apt, plan['items'], catalog)
    chairs = [p for p in plan['items'] if p['id'].startswith('c')]
    for p in plan['items']:
        if not p['id'].startswith('d'):
            continue
        def center(item):
            w, h = catalog[item['id']]['size']
            if item['angle'] % 180:
                w, h = h, w
            return item['x'] + w/2, item['y'] + h/2
        x, y = center(p)
        dx, dy = [(0, 1), (-1, 0), (0, -1), (1, 0)][p['angle']//90]
        matches = []
        for chair in chairs:
            u, v = center(chair)
            distance = (u-x)*dx + (v-y)*dy
            if (chair['angle']-p['angle']) % 360 == 180 and abs((u-x)*dy-(v-y)*dx) <= 5:
                gap = distance - (catalog[p['id']]['size'][1] + catalog[chair['id']]['size'][1])/2
                if 0 <= gap <= 20:
                    matches.append(chair)
        assert len(matches) == 1
        chairs.remove(matches[0])
    assert not chairs
    return plan


def test_six_seats():
    for width, height in [(400, 600), (400, 650), (500, 700)]:
        for desk in (90, 100, 120):
            apt = office(6, width, height, desk)
            check(apt)
            apt['entry'] = [width//2-40, 0, width//2+40, 0]
            check(apt)


def test_photo_keeps_six_usable_workstations_in_both_views():
    from models import Apartment
    from planning import solve_apartment

    apt = office()
    photo = check(apt)['items']
    solution = solve_apartment(Apartment(id='office', name='Кабинет', **apt), photo=photo, flexible=True)
    result = solution['result']
    assert result['base']['items'] == result['remodel']['items'] == photo
    assert not result['remodel']['add'] and not result['remodel']['remove']
    assert all(report['valid'] for report in solution['reports'].values())


def test_varied_sizes_and_count():
    for n in range(1, 8):
        apt = office(n)
        apt['furniture'][0]['size'] = [100, 70]
        apt['furniture'][1]['size'] = [50, 60]
        check(apt)
    # The validator requires at least one 60 cm face per item.
    apt['furniture'][1]['size'] = [50, 50]
    assert best(apt) is None


def test_preserve_or_repair():
    apt = office()
    plan = check(apt)
    plan['items'].reverse()
    assert check(apt, plan) == plan
    chair = next(p for p in plan['items'] if p['id'] == 'c1')
    chair['angle'] = (chair['angle'] + 180) % 360
    assert check(apt, plan) != plan
    apt['furniture'].pop()
    assert best(apt) is None
    assert best(office(6, 200, 200)) is None
