import json

import pytest

from desk_alignment import align
from geometry import validate
from table_clearance import repair
from test_table_clearance import BATCH, ROOT, check


@pytest.mark.skipif(not BATCH.exists() or not (ROOT/'results.json').exists(), reason='Batch not packaged')
def test_window_desks():
    plans = {p['id']: p for p in json.loads((ROOT/'results.json').read_text('utf8'))['results']}
    for apt in json.loads(BATCH.read_text('utf8'))['apartments']:
        for variant in ('base', 'remodel'):
            old = repair(apt, variant, plans[apt['id']][variant])
            new = align(apt, variant, old)
            if 'items' not in old:
                assert new == old
                continue
            items = check(apt, variant, new)
            assert validate(apt, variant, old)['wishes'] == validate(apt, variant, new)['wishes']
            assert align(apt, variant, new) == new
            assert all(i == items[i['id']] for i in old['items'] if not i['id'].startswith('D'))
            if apt['id'] == 'A05':
                for key, left in [('D1', 80), ('D2', 380)]:
                    desk = items[key]
                    assert desk['angle'] == desk['y'] == 0
                    assert left <= desk['x'] <= left + 20
