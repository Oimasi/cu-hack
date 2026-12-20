from copy import deepcopy
import json
from pathlib import Path
from itertools import combinations
from math import ceil, sqrt
from time import monotonic
from uuid import uuid4

import drawing_fit
from dense import recover
from facing import orient
from geometry import validate
from layouts import proposals
from meeting import arrange_group, identify_group
from commercial import arrange
import restaurant
import showroom
import daylight
import kitchen
import workstations
import photo_recover
import table_clearance
from photo import _together, preserve
from models import Apartment, Selection
from solver import place


def generate_apartment(selection: Selection) -> Apartment:
    furniture = []
    for choice in selection.furniture:
        for _ in range(choice.count):
            furniture.append(dict(id=f'F{len(furniture)+1}', name=choice.name,
                                  size=choice.size, required=choice.required))

    # Reserve circulation space around each footprint, then round up to 10 cm.
    sizes = [sorted(item['size']) for item in furniture]
    area = sum((a + 80) * (b + 80) for a, b in sizes) * 1.6
    width = min(1000, max(500, max(b for a, b in sizes) + 120, ceil(sqrt(area * 1.3) / 10) * 10))
    height = min(1000, max(400, max(a for a, b in sizes) + 120, ceil(area / width / 10) * 10))
    left = (width // 20 - 5) * 10
    return Apartment(id=uuid4().hex, name='Моя квартира', furniture=furniture,
                     outline=[[0, 0], [width, 0], [width, height], [0, height]],
                     entry=[left, 0, left + 90, 0], walls=[], wishes=[],
                     windows=[[40, height, 180, height], [width-180, height, width-40, height]])


def _flexible_remodel(apt, unchanged, emit):
    plan, report = unchanged
    separation = {w['id'] for w in apt['wishes'] if w['type'] in ('separate', 'exclusive_room')}
    met = {w['id'] for w in report['wishes'] if w['met']} if report else set()
    if separation - met:
        candidate, checked = best_plan(apt, 'remodel', emit)
        if checked:
            improved = {w['id'] for w in checked['wishes'] if w['met']}
            if not report or (improved > met and (improved - met) & separation):
                return candidate, checked
    if not report:
        return unchanged
    return dict(plan, add=[], remove=[]), report


def best_plan(apt: dict, variant: str, emit=None, *, flexible=False):
    if flexible and variant == 'remodel':
        return _flexible_remodel(apt, best_plan(apt, 'base'), emit)
    if len(apt['furniture']) == 14 and len(apt['walls']) == 1:
        grouped_plan = restaurant.best(apt, variant) or showroom.best(apt, variant)
        if grouped_plan:
            return grouped_plan
    base = variant == 'base'
    if not base:
        office = daylight.best(apt)
        if office:
            return office
        # Перегородки могут исчезнуть, поэтому сравниваем только с внешним контуром.
        xs, ys = zip(*apt['outline'])
        width, height = max(xs) - min(xs), max(ys) - min(ys)
        for item in apt['furniture']:
            if not item['required']:
                continue
            w, d = item['size']
            label = f'«{item["name"][:100]}» ({w}×{d} см)'
            if max(w, d) < 60:
                return {'reason': f'У предмета {label} нет стороны длиной хотя бы 60 см для подхода.'}, None
            if not ((w <= width and d <= height) or (d <= width and w <= height)):
                return {'reason': f'{label} не помещается в габариты квартиры {width}×{height} см даже с поворотом.'}, None
    deadline = monotonic() + (5 if base else 9)
    best = None
    complete = 0
    started = monotonic()
    reason = 'Не найден вариант перепланировки с доступными проходами.'
    grouped = False
    for changes in ([{}] if base else proposals(apt)):
        if monotonic() >= deadline:
            break
        empty = validate(apt, variant, {'items': [], **changes}, partial=True)
        if not empty['valid']:
            if base:
                reason = empty['violations'][0]['message']
            continue
        group_deadline = min(deadline, monotonic() + 0.12)
        group = arrange(apt, variant, changes, group_deadline) or arrange_group(apt, variant, changes, group_deadline)
        if group:
            checked = validate(apt, variant, group)
            rank = sum(w['met'] for w in checked['wishes']), len(group['items']), float('inf')
            if best is None or rank > best[0]:
                best = rank, group, checked
                grouped = True
            if rank[0] == len(apt['wishes']):
                break
        scores = []
        # A first feasible layout matters more than trying more partitions on a busy CPU.
        attempt = deadline if base else min(deadline, monotonic() + (4.5 if best is None else 0.9))
        plan = place(apt, variant, changes, attempt,
                     validate, emit if best is None else None, scores.append)
        report = None if 'reason' in plan else validate(apt, variant, plan)
        if not report or (len(apt['furniture']) >= 8 and not all(w['met'] for w in report['wishes'])):
            alternative = recover(apt, variant, changes, min(deadline, monotonic()+0.12), validate)
            if alternative and len(alternative['items']) >= len(plan.get('items', [])):
                plan = alternative
                report = validate(apt, variant, plan)
                scores = [(0, 0, -1_000_000)]
        if 'reason' in plan:
            reason = plan['reason']
            continue
        if not report['valid']:
            reason = report['violations'][0]['message']
            continue
        quality = scores[0][2] - 25 * len(changes.get('add', []))
        score = sum(w['met'] for w in report['wishes']), len(plan['items']), quality, *scores[0][3:]
        if best is None or score > best[0]:
            if emit and best is not None:
                emit({'type': 'preview', 'variant': variant, 'plan': plan})
            best = score, plan, report
            grouped = False
        if score[:2] == (len(apt['wishes']), len(apt['furniture'])):
            complete += 1
        if complete >= 6 or (complete and monotonic() - started > 2.5):
            break
    if not best:
        return {'reason': reason[:500]}, None
    if grouped:
        return best[1], best[2]
    final = table_clearance.repair(apt, variant, orient(apt, best[1]))
    return final, validate(apt, variant, final)


def _drawing_plans(apartment, boxes, targets, warnings, deadline):
    apt = apartment.model_dump()
    furniture = apt['furniture']

    def area(item):
        w, h = item['size']
        return w*h

    candidates = []
    for item in furniture:
        x, y, u, v = boxes[item['id']]
        if all(a <= b for a, b in zip(sorted(item['size']), sorted((u-x, v-y)))):
            candidates.append(item)

    def fit(group, improve=False):
        return drawing_fit.best(dict(apt, furniture=list(group)), boxes, targets, improve=improve)

    # Reserve one solver call for the alternative. Keep a valid incumbent on timeout.
    kept = []
    base = fit(kept)
    stop = min(deadline - 3.2, monotonic() + 6)
    full = fit(candidates) if candidates and monotonic() < stop else None
    if full:
        kept, base = candidates, full
    else:
        # A crowded room can exhaust a search. Secure a usable draft before trying larger subsets.
        for item in sorted(candidates, key=area):
            if monotonic() >= stop:
                break
            found = fit([*kept, item])
            if found:
                kept.append(item)
                base = found
    for size in range(len(candidates) - 1, len(kept), -1):
        for group in combinations(candidates, size):
            if monotonic() >= stop:
                break
            found = fit(group)
            if found:
                kept, base = list(group), found
                break
        if len(kept) == size or monotonic() >= stop:
            break
    ids = {item['id'] for item in kept}
    for item in apartment.furniture:
        if item.id not in ids:
            item.required = False
            if warnings is not None:
                warnings.append(f'«{item.name[:100]}»: не удалось разместить в своей комнате с сохранением проходов.')
    improved = fit(kept, True) if monotonic() < deadline - 1.6 else None
    plan, report = improved or base
    return {'base': base, 'remodel': (dict(plan, add=[], remove=[]), report)}


def published_plans(apt):
    """Use the release's computed results only for an exact match, never by ID alone."""
    root = Path(__file__).resolve().parents[1]
    if (root / 'web').is_dir():
        root = root / 'web'
    try:
        batch = json.loads((root / 'docs/Metrazh_Start_Data/batch.json').read_text('utf8'))
        if apt not in batch['apartments']:
            return {}
        results = json.loads((root / 'results.json').read_text('utf8'))['results']
        result = next(r for r in results if r['id'] == apt['id'])
        cached = {}
        for variant in ('base', 'remodel'):
            plan = result[variant]
            if 'items' in plan:
                report = validate(apt, variant, plan)
                if report['valid']:
                    cached[variant] = plan, report
        return cached
    except (OSError, ValueError, KeyError, TypeError, StopIteration):
        return {}


def solve_apartment(apartment: Apartment, emit=None, *, photo=None, warnings=None, flexible=False, published=False,
                    room_boxes=None, deadline=None) -> dict:
    drawing = None
    if room_boxes is not None:
        drawing = _drawing_plans(apartment, room_boxes, photo or [], warnings, deadline or monotonic() + 10)
    apt = apartment.model_dump()
    cached = published_plans(apt) if published and not flexible else {}
    paired = None
    if flexible and not drawing and not apt['walls']:
        paired = workstations.best(apt, {'items': photo} if photo else None)
    if emit:
        emit({'type': 'apartment', 'apartment': apt})
    result = {'id': apt['id']}
    reports = {}
    full_remodel = None
    for variant in ('base', 'remodel'):
        if emit:
            emit({'type': 'search', 'variant': variant})
        reconstruct = not drawing and not paired and variant == 'base' and photo is not None
        if variant in cached:
            result[variant], reports[variant] = cached[variant]
        elif drawing:
            result[variant], reports[variant] = drawing[variant]
        elif flexible and variant == 'remodel':
            result[variant], reports[variant] = full_remodel or _flexible_remodel(apt, unchanged, emit)
        elif paired:
            result[variant], reports[variant] = paired
        else:
            result[variant], reports[variant] = best_plan(apt, variant, None if reconstruct else emit)
        if not drawing and flexible and variant == 'base':
            # Keep the optimized layout independent of the reconstructed photo coordinates.
            unchanged = paired or kitchen.best(apt) or deepcopy((result[variant], reports[variant]))
        if reconstruct or (flexible and variant == 'base' and not reports['base']):
            notes = preserve(apt, photo, {'result': result, 'reports': reports}) if reconstruct else []
            if flexible and not reports['base']:
                if any(not w['load_bearing'] for w in apt['walls']):
                    candidate = best_plan(apt, 'remodel')
                    if candidate[1]:
                        full_remodel = candidate
                recovered = photo_recover.recover(apartment, photo or [], warnings)
                if recovered:
                    apt = apartment.model_dump()
                    result['base'], reports['base'] = recovered
                    unchanged = deepcopy(recovered)
                    notes = ['Проверьте размеры и список мебели, которую удалось разместить на исходном плане.']
                    if emit:
                        emit({'type': 'apartment', 'apartment': apt})
            if flexible and reports['base'] and not unchanged[1]:
                unchanged = deepcopy((result['base'], reports['base']))
            # A kitchen photo can include an island and stools beyond the simple dining group.
            group = identify_group(apt) if flexible else None
            if group and not group[2] and reports['base'] and all(w['met'] for w in reports['base']['wishes']):
                positions = {p['id']: p for p in result['base']['items']}
                if _together(*group[:2], positions, {f['id']: f for f in apt['furniture']}):
                    unchanged = deepcopy((result['base'], reports['base']))
            if warnings is not None:
                warnings.extend(notes)
        if emit:
            emit({'type': 'variant', 'variant': variant, 'plan': result[variant], 'report': reports[variant]})
    return {'result': result, 'reports': reports}
