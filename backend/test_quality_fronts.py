import json
from pathlib import Path

import pytest

from planning import best_plan
from stress_ergonomics import build
from test_ergonomics import clearances


@pytest.mark.parametrize('case', [3, 4, 11, 19, 22, 23])
def test_unobstructed_seating_and_double_bed(case):
    apt = build(case)
    plan, report = best_plan(apt, 'base')
    assert report['valid'] and all(w['met'] for w in report['wishes'])
    gaps = {k: g for k, _, g in clearances(apt, plan)}
    assert min(gaps[k][2] for k in ('sofa', 'desk', 'shoes', 'rack', 'chest')) >= 60
    assert min(gaps['bed'][1:]) >= 60


@pytest.mark.parametrize('name', ['restaurant', 'showroom'])
@pytest.mark.parametrize('variant', ['base', 'remodel'])
def test_display_seating(name, variant):
    path = Path(__file__).parents[1] / 'frontend/public/preview' / (name + '.js')
    if not path.exists():
        pytest.skip('frontend examples not packaged')
    apt = json.loads(path.read_text('utf8').split(' = ', 1)[1])
    plan, report = best_plan(apt, variant)
    assert report['valid']
    gaps = {k: g for k, _, g in clearances(apt, plan)}
    if name == 'restaurant':
        for key in ('F2', 'F3', 'F5', 'F6', 'F8', 'F9'):
            assert min(gaps[key][1::2]) >= 60
    else:
        assert all(w['met'] for w in report['wishes'])
        assert min(gaps[k][2] for k in ('sofa', 'lounge', 'desk', 'samples', 'racks')) >= 60
        assert min(gaps[f'chair{i}'][0] for i in range(1, 5)) >= 60
