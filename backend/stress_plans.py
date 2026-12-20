"""Offline: python -B stress_plans.py. Dimensions in cm."""
from copy import deepcopy
from random import Random
from time import perf_counter

from geometry import validate
from planning import Apartment, best_plan


def build(seed, counts, aisle, slack, notch, corner):
    rng = Random(seed)
    key = f'stress{seed:02}'
    furniture, items, walls, windows, wishes = [], [], [], [], []
    upper = rng.choice([90, 100, 120, 140])
    lower = rng.choice([60, 80, 90, 100])
    height = upper + aisle + lower
    entry = [0, 0, 0, 80] if corner else [0, upper, 0, upper + min(90, aisle)]
    outline = [[0, 0]]
    x = 0
    groups = []
    for r, count in enumerate(counts):
        if r:
            walls.append(dict(id=f'wall{r}', line=[x, 0, x, height],
                              door=[x, upper, x, upper + 80], load_bearing=r == 1))
        group = []
        groups.append(group)
        start = x + (80 if corner and not r else 0)
        step = notch if r == len(counts)-1 else 0
        if step:
            outline.extend([[start + 70, 0], [start + 70, step]])
        widths = [rng.choice([60, 70, 80, 90, 120, 140, 180]) for _ in range(count)]
        widths[1] = max(80, widths[1])
        span = max(sum(widths[::2]), sum(widths[1::2])) + slack
        for side in (0, 1):
            pos = start
            for i, width in enumerate(widths[side::2]):
                depth = (lower if side else upper - step) - rng.choice([0, 0, 10, 20])
                fid = f'F{len(items)+1}'
                group.append(fid)
                angle = rng.choice([0, 90])
                size = [depth, width] if angle else [width, depth]
                furniture.append(dict(id=fid, name='Стол' if side and not i else 'Шкаф',
                                      size=size, required=True))
                items.append(dict(id=fid, x=pos, y=height-depth if side else step, angle=angle))
                if side and not i:
                    windows.append([pos+10, height, pos+70, height])
                    wishes.append(dict(id=f'light{r}', type='near_window', items=[fid]))
                pos += width
        x = start + span
    outline.extend([[x, notch], [x, height], [0, height]])
    wishes.append(dict(id='pair', type='same_room', items=groups[0][:2]))
    if walls:
        wishes.extend([dict(id='private', type='exclusive_room', items=groups[-1]),
                       dict(id='apart', type='separate', items=[groups[0][0], groups[-1][0]])])
    rng.shuffle(furniture)
    apt = dict(id=key, name=key, outline=outline, entry=entry, windows=windows,
               walls=walls, furniture=furniture, wishes=wishes)
    return dict(apartment=apt, variant='base', plan=dict(items=items))


def cases():
    configs = [([4], 60, 0, 0, True), ([5], 70, 10, 30, False),
               ([6], 80, 0, 40, True), ([8], 60, 0, 20, False),
               ([10], 90, 10, 0, True), ([12], 70, 0, 30, False),
               ([14], 60, 0, 0, False), ([4, 4], 80, 0, 30, True),
               ([6, 4], 80, 0, 0, False), ([4, 6], 100, 30, 40, True),
               ([6, 6], 80, 10, 20, False), ([8, 6], 90, 0, 0, False),
               ([4, 4, 4], 80, 0, 30, True), ([4, 6, 4], 90, 0, 0, False),
               ([2, 4, 4], 120, 40, 0, True), ([4, 2, 4, 2], 80, 0, 0, False),
               ([6, 6], 160, 50, 0, False), ([4, 4, 4], 150, 40, 30, False)]
    base = [build(i, *cfg) for i, cfg in enumerate(configs)]
    for i in [8, 16]:
        case = deepcopy(base[i])
        apt = case['apartment']
        apt['id'] += '-reverse'
        apt['furniture'].reverse()
        apt['wishes'].reverse()
        base.append(case)
    for i in [7, 9, 12, 16]:
        case = deepcopy(base[i])
        case['variant'] = 'remodel'
        case['apartment']['id'] += '-open'
        wall = case['apartment']['walls'].pop()
        case['plan'].update(remove=[], add=[dict(line=wall['line'], door=wall['door'])])
        base.append(case)
    return base


if __name__ == '__main__':
    batch = cases()
    for case in batch:
        apt = case['apartment']
        Apartment(**apt)
        report = validate(**case)
        assert report['valid'] and all(w['met'] for w in report['wishes']), (apt['id'], report)
    failed = []
    for case in batch:
        apt, variant = case['apartment'], case['variant']
        start = perf_counter()
        plan, report = best_plan(deepcopy(apt), variant)
        elapsed = perf_counter() - start
        if report is not None:
            checked = validate(apt, variant, plan)
            assert checked['valid'] and checked == report
            outcome = ','.join(w['id'] for w in checked['wishes'] if not w['met']) or 'OK'
        else:
            outcome = 'FAIL ' + plan['reason']
        print(apt['id'], variant, len(apt['furniture']), round(elapsed, 3), outcome, flush=True)
        if outcome != 'OK':
            failed.append(apt['id'])
    if failed:
        raise SystemExit('Failed: ' + ', '.join(failed))
