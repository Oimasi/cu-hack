"""python audit_beds.py ../docs/Metrazh_Start_Data/batch.json ../results.json

Centimetres. T/R/B/L = -y/+x/+y/-x. Side columns are in plan coordinates.
Run = longest continuous strip for a reachable 60 cm square inside the room.
Detour = max extra shortest walk from entry to a door landing vs removing
only this bed. Straight = depth/width of the bed's obstruction in the
nearest facing doorway's projection, including partial overlaps.
"""

import json
import math
import sys
from pathlib import Path

import geometry as g


def walks(layout, occupied):
    s = layout.stride
    allowed = layout.square_mask & ~g._spread(g._spread(occupied, 1), s)
    reached = g._flood(layout.entry_starts, allowed, s)
    targets = [face >> offset for face, offset in layout.door_faces]
    targets += [face for face, _ in layout.door_faces]
    distances = [math.inf] * len(targets)
    frontier = layout.entry_starts & reached
    remaining = reached
    distance = 0
    while frontier and math.inf in distances:
        for i, target in enumerate(targets):
            if target & frontier and distances[i] == math.inf:
                distances[i] = distance
        remaining ^= frontier
        frontier = remaining & ((frontier << s) | (frontier >> s) |
                                (frontier << 1) | (frontier >> 1))
        distance += 10
    return reached, distances


def run(starts, step):
    length = 0
    while starts:
        length = length + 10 if length else 60
        starts &= starts >> step
    return length


def audit(apartment, variant, plan):
    layout, windows = g._apartment_layout(apartment, variant, plan)
    s = layout.stride

    def invalid(code, ids, message):
        raise ValueError(apartment['id'], variant, code, ids, message)

    boxes, occupied = g._placed(plan['items'], g._furniture(apartment), layout, invalid, False)
    reached, distances = walks(layout, occupied)
    free = layout.square_mask & ~g._spread(g._spread(occupied, 1), s)
    entry = g._segment(apartment['entry'])
    doors = [g._segment(w['door']) for w in apartment['walls']
             if w['id'] not in plan.get('remove', [])]
    doors += [g._segment(w['door']) for w in plan.get('add', [])]
    beds = {i['id'] for i in apartment['furniture'] if 'кроват' in i['name'].lower()}
    label = f"{apartment['id']} {variant:7}"
    if not beds:
        print(label, 'no beds')
    for item in plan['items']:
        if item['id'] not in beds:
            continue
        x, y, r, b, mask = boxes[item['id']]
        room, squares = next(pair for pair in layout.rooms if pair[0] & mask)

        def adjacent(seg):
            edge = g._strip(seg, s)
            return bool(room & (edge | (edge >> (1 if seg[0] else s))))

        def gap(seg):
            vertical, k, lo, hi = seg
            a, z, p, q = (x, r, y, b) if vertical else (y, b, x, r)
            return max(a-k, k-z, 0), min(q, hi) - max(p, lo)

        def nearest(openings):
            values = [10 * math.hypot(d, min(overlap, 0))
                      for d, overlap in map(gap, openings)]
            return round(min(values)) if values else '-'

        flags = []
        lengths = []
        for seg, shift in [((False, y, x, r), 6*s), ((True, r, y, b), 0),
                           ((False, b, x, r), 0), ((True, x, y, b), 6)]:
            starts = (g._face_starts(seg, s) >> shift) & squares & free
            if starts and not starts & reached:
                flags.append('cut-' + 'TRBL'[len(lengths)])
            lengths.append(run(starts & reached, s if seg[0] else 1))
        head = item['angle'] // 90
        sides = (0, 2) if head % 2 else (3, 1)
        side_text = ' '.join(f'{"TRBL"[i]}{lengths[i]:3}' for i in sides)
        _, baseline = walks(layout, occupied ^ mask)
        delay = max((a-b for a, b in zip(distances, baseline) if math.isfinite(b)), default=0)
        local = [d for d in [entry, *doors] if adjacent(d)]
        projections = [(d, w) for d, w in map(gap, local) if w > 0]
        straight = '-'
        if projections:
            depth, width = min(projections)
            straight = f'{10*depth}/{10*width}'
        if adjacent(entry):
            flags.append('entry')
        if not any(map(adjacent, windows)):
            flags.append('no-window')
        print(label, f"{item['id']:2} {'TRBL'[head]}  {side_text} {lengths[(head+2)%4]:4}"
              f' {nearest([entry]):>5} {nearest(doors):>4} {straight:>8} {delay:6}', *flags)


def main(batch, results):
    assert run(0, 1) == 0 and run(0b110111, 1) == 80 and run(0b10001, 4) == 70
    apartments = {a['id']: a for a in json.loads(Path(batch).read_text('utf-8-sig'))['apartments']}
    print('plan        id H  sides(cm) foot entry door straight detour room')
    for result in json.loads(Path(results).read_text('utf-8-sig'))['results']:
        for variant in ('base', 'remodel'):
            if 'reason' not in result[variant]:
                audit(apartments[result['id']], variant, result[variant])


if __name__ == '__main__':
    main(*sys.argv[1:])
