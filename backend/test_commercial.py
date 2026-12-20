import json
from pathlib import Path
from time import monotonic

import geometry
import pytest
from commercial import arrange
from layouts import proposals
from models import Apartment


def examples():
    path = Path(__file__).parents[1] / 'frontend/public/preview/commercial.js'
    if not path.exists():
        pytest.skip('Commercial examples are in the frontend checkout')
    source = path.read_text('utf8')
    for block in source.split('const apt')[1:]:
        data, _ = json.JSONDecoder().raw_decode(block.split(' = ', 1)[1])
        yield Apartment.model_validate(data).model_dump()


def test_examples():
    restaurant, showroom = examples()
    for apt in (restaurant, showroom):
        for extra in (0, 60):
            for point in apt['outline']:
                if point[0]:
                    point[0] += extra
            for window in apt['windows']:
                if window[0] == window[2] and window[0]:
                    window[0] += extra
                    window[2] += extra
            apt['furniture'][0]['size'][0] += extra // 3
            apt['id'] = 'edited'
            plan = arrange(apt, 'base', {}, monotonic() + 0.3)
            assert plan and geometry.validate(apt, 'base', plan)['valid']
            items = {i['id']: i for i in plan['items']}
            assert len(items) == len(apt['furniture'])
            if apt is restaurant:
                for table in apt['furniture'][:3]:
                    t = items[table['id']]
                    w, h = table['size']
                    around = [c['angle'] for c in plan['items'] if t['x'] <= c['x'] < t['x'] + w
                              and c['y'] in (t['y'] - 60, t['y'] + h + 10)]
                    assert set(around) == {0, 180}
            else:
                for sofa, table, display in (('F1', 'F2', 'F3'), ('F4', 'F5', 'F6')):
                    assert items[sofa]['y'] < items[table]['y'] < items[display]['y']
                    assert items[sofa]['angle'] == 0 and items[display]['angle'] == 180
        apt['name'] = 'Квартира'
        assert arrange(apt, 'base', {}, monotonic() + 0.3) is None


def test_remodel_and_fallback():
    for apt in examples():
        changes = next(proposals(apt))
        plan = arrange(apt, 'remodel', changes, monotonic() + 0.3)
        assert plan and plan['add'] == changes['add']
        report = geometry.validate(apt, 'remodel', plan)
        assert report['valid'] and all(w['met'] for w in report['wishes'])
        assert arrange(apt, 'base', {}, monotonic()) is None
        apt['furniture'][0]['name'] = 'Холодильник'
        assert arrange(apt, 'base', {}, monotonic() + 0.3) is None
