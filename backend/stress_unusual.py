"""Из backend: python -B stress_unusual.py [имя сценария [base|remodel]]."""
import subprocess
import sys
from copy import deepcopy
from time import perf_counter


def item(key, name, width, depth, required=True):
    return dict(id=key, name=name, size=[width, depth], required=required)


tank = item('A', 'Аквариум', 180, 50)
console = item('C', 'Узкая консоль', 120, 10)
elliptical = item('E', 'Эллипсоид', 70, 180)
statue = item('S', 'Скульптура', 60, 60)
lounger = item('L', 'Шезлонг', 190, 70)
pet = item('P', 'Лежанка', 80, 50)
bench = item('B', 'Очень длинная лавка', 600, 40)
screen = item('D', 'Ширма', 10, 300)
mirrors = [item(f'M{i}', 'Зеркало', 60, 10) for i in range(4)]
unknown = item('X', 'Жмых-Ω/42', 90, 90)
giant = item('G', 'Монолит', 900, 900)
tiny = item('T', 'Миниатюра', 50, 50)
mix = [tank, console, elliptical, statue, lounger, pet, screen, unknown, *mirrors]
cases = {
    'aquarium': [tank, console], 'console': [console, statue],
    'fitness': [elliptical, pet], 'gallery': [statue, unknown],
    'rest': [lounger, pet], 'bench': [bench, pet], 'screen': [screen, console],
    'mirrors': mirrors, 'unknown': [unknown, item('Y', 'ヌル', 10, 60)],
    'giant': [tank, giant], 'tiny': [tiny, pet],
    'optional': [pet, dict(tiny, required=False)],
    'edge': [item('Z', 'Планка', 60, 10), dict(console, required=False)],
    'mix': mix, 'reverse': mix[::-1], 'rotate': mix[5:] + mix[:5],
}


def check(key, variant):
    from geometry import validate
    from planning import Apartment, best_plan

    furniture = cases[key]
    wishes = [dict(id='light', type='near_window', items=['A'])] if tank in furniture else []
    apt = dict(id=key, name=key, outline=[[0, 0], [600, 0], [600, 400], [0, 400]],
               entry=[0, 150, 0, 240], windows=[[100, 400, 320, 400]], walls=[],
               furniture=furniture, wishes=wishes)
    Apartment(**apt)
    start = perf_counter()
    plan, report = best_plan(deepcopy(apt), variant)
    elapsed = perf_counter() - start
    print(key, variant, f'{elapsed:.3f}s', plan.get('reason', len(plan.get('items', []))), flush=True)
    # FORMAT §4: ни одна сторона T не достигает 60 см; G больше контура.
    if report is None:
        assert set(plan) == {'reason'} and isinstance(plan['reason'], str)
        assert plan['reason'].strip() and len(plan['reason']) <= 500
        assert key in ('tiny', 'giant'), plan
    else:
        assert set(plan) == ({'items'} if variant == 'base' else {'items', 'remove', 'add'})
        checked = validate(apt, variant, plan)
        assert checked['valid'] and checked == report, checked
        assert {p['id'] for p in plan['items']} == {f['id'] for f in furniture if f != dict(tiny, required=False)}, plan
        assert all(w['met'] for w in checked['wishes']), checked['wishes']
    assert elapsed < (3 if variant == 'base' else 6), 'превышен бюджет поиска с запасом 0.5 с'


if __name__ == '__main__':
    if len(sys.argv) == 3:
        check(*sys.argv[1:])
    else:
        failed = []
        for key in sys.argv[1:] or cases:
            for variant in ('base', 'remodel'):
                try:
                    subprocess.run([sys.executable, '-X', 'utf8', '-B', __file__, key, variant], check=True, timeout=9)
                except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
                    print(exc, flush=True)
                    failed.append((key, variant))
        if failed:
            raise SystemExit(f'Failed: {failed}')
