"""Offline: python -B stress_ergonomics.py [output.json]; recheck: add --audit.

Fixed inputs, cm. Search uses wall-clock deadlines, so keep the raw plans.
HRFL = head/right/foot/left minimum over the whole edge, capped at 90.
Run = longest continuous reachable strip 60 cm deep. Detour is measured
against removing the double bed alone; chord is a visual risk, not a violation.
"""
import json
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from itertools import combinations
from pathlib import Path
from random import Random

import geometry as g
from audit_beds import run, walks
from planning import Apartment, solve_apartment
from test_ergonomics import clearances


def build(i):
    rng = Random(731 + i)
    a = rng.choice([310, 340, 380, 420])
    b = a + rng.choice([290, 330, 370])
    w = b + rng.choice([250, 270, 300, 320])
    h = rng.choice([400, 440, 470, 510])
    notch = rng.choice([100, 130, 150])
    shape = i % 3
    top = [[], [[b, 0], [b, notch]],
           [[a, 0], [a, notch], [b, notch], [b, 0]]][shape]
    outline = [[0, 0], *top, [w, notch if shape == 1 else 0], [w, h], [0, h]]
    mid = h // 20 * 10 - 40
    low = h - 100
    walls = []
    for x, y in [(a, notch if shape == 2 else 0), (b, notch if shape else 0)]:
        if x == a and i % 4 == 0:
            continue
        d = rng.choice([y+10, mid, low])
        walls.append(dict(id=f'w{x}', line=[x,y,x,h], door=[x,d,x,d+80],
                          load_bearing=x == b and i % 4 != 0))
    e = rng.choice([10, mid, low])
    entry = [0,e,0,e+90] if i % 4 < 2 else [a+40,h,a+130,h]
    windows = [[50,0,220,0], [w-200,h,w-50,h]]
    if i % 4 != 3:
        y = notch if shape == 2 else 0
        windows.append([a+70,y,b-70,y])
    names = [('bed','Двуспальная кровать',rng.choice([140,160,180]),200),
             ('wardrobe','Платяной шкаф',rng.choice([150,180,210]),60),
             ('desk','Письменный стол',140,70), ('sofa','Диван',220,100),
             ('table','Обеденный стол',130,80), ('rack','Стеллаж',100,40),
             ('chest','Комод',110,50), ('chair','Кресло',90,90),
             ('shoes','Обувница',90,30),
             rng.choice([('piano','Пианино',150,70), ('bike','Велотренажёр',60,140),
                         ('tank','Аквариум на тумбе',170,50), ('loom','Ткацкий станок',130,120)]),
             ('closet','Шкаф для верхней одежды',120,60), ('plant','Пальма в кадке',60,60),
             ('bench','Банкетка',110,40), ('cot','Детская кроватка',70,140)]
    furniture = [dict(id=k,name=n,size=[x,y],required=True) for k,n,x,y in names[:10+i%5]]
    rng.shuffle(furniture)
    wishes = [dict(id='light', type='near_window', items=['desk']),
              dict(id='sleep', type='separate', items=['bed','sofa']),
              dict(id='dining', type='same_room', items=['table','sofa'])]
    if i % 3 != 1:
        wishes.append(dict(id='storage',type='same_room',items=['bed','wardrobe']))
    if i % 4 == 1:
        wishes.append(dict(id='private',type='exclusive_room',items=['bed','wardrobe']))
    apt = dict(id=f'E{i:02}',name=['Анфилада','Г-образная','П-образная'][shape],
               outline=outline, entry=entry, windows=windows, walls=walls,
               furniture=furniture, wishes=wishes)
    Apartment(**apt)
    assert g.validate(apt, 'base', {'items': []}, partial=True)['valid'], apt
    return apt


def solve(apt):
    result = solve_apartment(Apartment(**apt))
    for variant, report in result['reports'].items():
        plan = result['result'][variant]
        if 'reason' not in plan:
            checked = g.validate(apt, variant, plan)
            if checked != report:
                print('REPORT MISMATCH', apt['id'], variant, flush=True)
            result['reports'][variant] = checked
    return dict(apartment=apt, **result)


def distances(layout, occupied):
    # A door counts only where the same 60 cm square can cross both landings.
    s = layout.stride
    allowed = layout.square_mask & ~g._spread(g._spread(occupied, 1), s)
    ports = [layout.entry_starts & allowed]
    for face, shift in layout.door_faces:
        aligned = face & allowed & (allowed << shift)
        ports.append(aligned | (aligned >> shift))
    for start, target in combinations(ports, 2):
        frontier, remaining, cm = start, allowed, 0
        while not frontier & target:
            assert frontier, 'unreachable door'
            remaining &= ~frontier
            frontier = remaining & ((frontier << s) | (frontier >> s) |
                                    (frontier << 1) | (frontier >> 1))
            cm += 10
        yield cm


def access(layout, box, angle, reached):
    x,y,r,b,mask = box
    s = layout.stride
    squares = next(q for room,q in layout.rooms if room & mask)
    edges = [((False,y,x,r), 6*s), ((True,r,y,b), 0),
             ((False,b,x,r), 0), ((True,x,y,b), 6)]
    lengths = [run((g._face_starts(seg,s) >> shift) & squares & reached,
                   s if seg[0] else 1) for seg,shift in edges]
    head = angle // 90
    return lengths[head:] + lengths[:head]


def chords(apt, plan, layout, box):
    # Only openings in the bedroom; strict intersection excludes grazing a corner.
    x,y,r,b,mask = box
    room = next(room for room,_ in layout.rooms if room & mask)
    walls = [w for w in apt['walls'] if w['id'] not in plan.get('remove', [])]
    points = []
    for wall in [{'door': apt['entry']}, *walls, *plan.get('add', [])]:
        seg = g._segment(wall['door'])
        edge = g._strip(seg, layout.stride)
        if room & (edge | edge >> (1 if seg[0] else layout.stride)):
            a,c,u,v = wall['door']
            points.append(((a+u)/20, (c+v)/20))
    for (a,c),(u,v) in combinations(points,2):
        if min(a,u) >= r or max(a,u) <= x or min(c,v) >= b or max(c,v) <= y:
            continue
        cross = [(u-a)*(j-c)-(v-c)*(i-a) for i in (x,r) for j in (y,b)]
        if min(cross) < 0 < max(cross):
            return True
    return False


def audit(rows):
    stats = Counter()
    for row in rows:
        apt = row['apartment']
        for variant, report in row['reports'].items():
            label = apt['id'] + '/' + variant
            plan = row['result'][variant]
            if 'reason' in plan:
                print(label, 'NO PLAN', plan['reason'])
                stats['missing'] += 1
                continue
            assert g.validate(apt, variant, plan) == report
            if not report['valid']:
                print(label, report['violations'])
                stats['invalid'] += 1
                continue
            stats['valid'] += 1
            missed = [w['id'] for w in report['wishes'] if not w['met']]
            stats['all_met'] += not missed
            stats['wishes'] += len(report['wishes'])
            stats['missed'] += len(missed)
            layout, _ = g._apartment_layout(apt, variant, plan)
            boxes, occupied = g._placed(plan['items'], g._furniture(apt), layout, None, False)
            bed = boxes['bed'][-1]
            delays = [a-b for a,b in zip(distances(layout, occupied), distances(layout, occupied ^ bed))]
            n = len(layout.door_faces)
            entry, doors = max(delays[:n], default=0), max(delays[n:], default=0)
            stats['entry_pairs'] += n > 0
            stats['door_pairs'] += n > 1
            stats['entry_detour'] += entry > 0
            stats['doors_detour'] += doors > 0
            gaps = {k: (blind, d) for k,blind,d in clearances(apt, plan)}
            blind, (head, right, foot, left) = gaps['bed']
            fronts = [gaps[k][1][2] for k in ('wardrobe','closet') if k in gaps]
            reached, _ = walks(layout, occupied)
            runs = {i['id']: access(layout, boxes[i['id']], i['angle'], reached)
                    for i in plan['items'] if i['id'] in ('bed','wardrobe','closet')}
            sides = runs['bed'][1::2]
            facade = [runs[k][2] for k in ('wardrobe','closet') if k in runs]
            chord = chords(apt, plan, layout, boxes['bed'])
            stats['chord'] += chord
            stats['side_inaccessible'] += not min(sides)
            stats['front_inaccessible'] += not min(facade)
            stats['head_not_blind'] += not blind
            stats['side_under60'] += min(left, right) < 60
            stats['both_under60'] += max(left, right) < 60
            stats['foot_under60'] += foot < 60
            stats['closet_under80'] += min(fronts) < 80
            print(label, 'detour(entry,doors)', entry, doors, 'bed(HRFL)', head,right,foot,left,
                  'blind', blind, 'front', fronts, 'miss', missed, 'sideRun', sides,
                  'frontRun', facade, 'chord', chord)
    print(dict(stats))


if __name__ == '__main__':
    path = Path(sys.argv[1] if len(sys.argv) > 1 else 'erg-runs.json')
    if '--audit' not in sys.argv:
        cases = [build(i) for i in range(24)]
        with ProcessPoolExecutor(4) as pool:
            rows = list(pool.map(solve, cases))
        path.write_text(json.dumps(rows, ensure_ascii=False), encoding='utf-8')
    audit(json.loads(path.read_text(encoding='utf-8')))
