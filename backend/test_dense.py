from time import monotonic

from dense import recover
from geometry import validate


def test_tight_vertical_aisle():
    apt = {
        'outline': [[0, 0], [200, 0], [200, 200], [0, 200]],
        'entry': [80, 0, 140, 0], 'windows': [[0, 10, 0, 70]], 'walls': [],
        'furniture': [dict(id=k, name=k, required=True, size=[100, depth])
                      for k, depth in zip('abcd', [60, 80, 80, 60])],
        'wishes': [dict(id='light', type='near_window', items=['c'])],
    }
    assert recover(apt, 'base', {}, monotonic(), validate) is None
    plan = recover(apt, 'base', {}, monotonic() + 0.9, validate)
    report = validate(apt, 'base', plan)
    assert report['valid'] and report['wishes'][0]['met']
    assert recover(apt, 'base', {}, monotonic() + 0.9, lambda *_: {'valid': False}) is None
