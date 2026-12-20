"""Translate observed wall relationships into plan coordinates before photo.preserve."""

from geometry import validate

SCENE_PROMPT = '''
В корне "view":"plan" для плана сверху (включая фото чертежа): сохрани его оси, геометрию и позиции.
Иначе "view":"perspective". Указания и размеры пользователя приоритетны. Только для перспективы:
Сначала совмести ракурсы по окнам, дверям и углам. Исключи отражения, дубли и соседние комнаты.
Если оси не заданы, камера первого вида снизу, глубина по +Y, справа +X. Сохрани эти оси для всех кадров.
Восстанови вид сверху по точкам опоры и сходящимся линиям пола и столешниц, не по ширине в пикселях:
дальние одинаковые стулья не меньше ближних. Масштаб по замеру, иначе сверь два ориентира: место сидящего
около 60×60 см, шаг соседних мест 60–80 см, дверь 80–90 см. Оцени контур по рядам мебели и проходам,
не считай край кадра стеной. В warnings укажи ориентир масштаба и оценку ширины × глубины в см.
В walls только подтверждённые внутренние перегородки с дверью. Остекление по периметру, граница зон,
край шкафа, проём в соседнюю комнату не основание делить помещение. При сомнении walls:[].
В корне known_openings — список id стен с заданными пользователем проёмами и "entry" для заданного входа.
Для оценочных проёмов оставь ширину 80–90 см и свободный прямой проход 60 см с обеих сторон.
Только напольная мебель и явно запрошенные вещи. Без декора, торшеров, ковров. Высокие закрытые фасады —
шкаф, не кухня без рабочей поверхности и признаков готовки (мойка, плита). Не принимай тёмную дверцу
за экран. ТВ или монитор на тумбе или столе не занимает отдельного места на полу; сохрани саму опору.
Сосчитай отдельные столешницы: шов общего стола не новый стол, остров и обеденный стол — разные группы.
Для каждой группы пересчитай стулья по сторонам и отдельно у стен, включая занятые и частично видимые
по спинке или сиденью. Не удваивай по ножкам, не достраивай по симметрии. Сверь сумму с id в furniture
и placements. Сохрани ряды, отставленные стулья и порядок, не рассеивай места по комнате.
size до поворота: фасад × глубина. Фасад — двери шкафа, взгляд сидящего, ноги кровати, рабочая сторона
стола. Стол длинной осью в глубину: size [ширина,длина], angle 0. Для сидящих лицом к столу слева от него
angle 270, справа 90, снизу 0, сверху 180. Проверь, что места вдоль края стола не пересекаются с ним
и друг с другом, а для подхода остаётся свободный участок 60 см.
В прямоугольнике без перегородок для спинки/изголовья вплотную к стене вместо x,y,angle дай в placements
back:top/bottom/left/right и offset от левого края комнаты до левого края следа (top/bottom),
от нижнего до нижнего (left/right), см. Для отдельно стоящих или касания боком — back:free и x,y,angle.
Компактный JSON. В warnings кратко назови только конкретные допущения о границах, масштабе и проёмах.'''

_ANGLES = {'top': 180, 'bottom': 0, 'left': 270, 'right': 90}


def snap_scene(obj, placements):
    changed = False

    def rounded(value):
        nonlocal changed
        result = int((value + 5) // 10) * 10
        changed |= result != value
        return result

    def snap(values, limit=2000):
        if not isinstance(values, list):
            raise ValueError
        for i, value in enumerate(values):
            if type(value) not in (int, float) or not 0 <= value <= limit:
                raise ValueError
            values[i] = rounded(value)

    snap(obj.get('entry'))
    for line in obj.get('outline', []) + obj.get('windows', []):
        snap(line)
    for wall in obj.get('walls', []):
        snap(wall['line'])
        snap(wall['door'])
    for item in obj.get('furniture', []):
        snap(item['size'], 10000)
    if isinstance(placements, list) and len(placements) <= 14:
        for p in placements:
            if not isinstance(p, dict):
                continue
            for key in ('x', 'y', 'offset'):
                value = p.get(key)
                if type(value) in (int, float) and 0 <= value <= 2000:
                    p[key] = rounded(value)
    return changed


def _nearby(line, opening):
    axis = int(line[0] == line[2])
    start, end = opening[axis::2]
    for width in (80, 90):
        for pos in range(line[axis], line[axis + 2] - width + 1, 10):
            trial = opening.copy()
            trial[axis::2] = [pos, pos + width]
            cost = max(abs(pos - start), abs(pos + width - end))
            yield (cost, abs(width - (end - start)), abs(pos - start)), trial


def repair_openings(apartment, source, known):
    apt = apartment.model_dump()

    def errors():
        return validate(apt, 'base', {'items': []}, partial=True)['violations']

    issues = errors()
    if not issues or not isinstance(known, list):
        return []
    request = ' '.join([source.text, *(f'{a.question} {a.answer}' for a in source.answers)]).casefold()
    # Older responses have no provenance: don't guess which measured door was meant.
    if not known and any(s in request for s in ('двер', 'проём', 'проем', 'вход', 'door', 'entry')):
        return []

    options = []
    for i, wall in enumerate(apt['walls'], 1):
        if wall['id'] not in known:
            options.append((f'проём {i}', wall['line'], wall['door'], apartment.walls[i-1].door))
    if 'entry' not in known and issues[0]['code'] in ('entry_unreachable', 'wall_opening'):
        points = apt['outline']
        for a, b in zip(points, points[1:] + points[:1]):
            lo, hi = sorted((a, b))
            if all(l <= v <= h for l, v, h in zip(lo * 2, apt['entry'], hi * 2)):
                options.append(('вход', lo + hi, apt['entry'], apartment.entry))
                break

    changes = []
    while issues and options:
        code = issues[0]['code']
        if code not in ('entry_unreachable', 'door_unreachable', 'wall_opening'):
            return []
        # A blocked upstream door can make every subsequent door unreachable.
        trials = sorted((key, i, trial) for i, (_, line, door, _) in enumerate(options)
                        for key, trial in _nearby(line, door) if trial != door)
        for _, i, trial in trials:
            label, line, door, original = options[i]
            if door is apt['entry'] and any(max(trial[:2], w[:2]) < min(trial[2:], w[2:])
                                            and (trial[0] == trial[2] == w[0] == w[2] or
                                                 trial[1] == trial[3] == w[1] == w[3]) for w in apt['windows']):
                continue
            door[:] = trial
            after = errors()
            if not after or (after[0]['code'] == 'door_unreachable' and
                             (code != 'door_unreachable' or len(after) < len(issues))):
                changes.append(options.pop(i))
                issues = after
                break
            door[:] = original
        else:
            return []
    if issues:
        return []

    notes = []
    for label, line, door, original in changes:
        axis = int(line[0] == line[2])
        a, b = original[axis::2]
        c, d = door[axis::2]
        notes.append(f'По фото уточнён {label} для прохода 60 см: по оси {"XY"[axis]} '
                     f'{a}–{b} → {c}–{d} см, ширина {b-a} → {d-c} см.')
        original[:] = door
    return notes


def omit_decor(apartment, source):
    request = ' '.join([source.text, *(f'{a.question} {a.answer}' for a in source.answers)]).casefold()
    if any(word in request for word in ('декор', 'всё', 'все ', 'ничего не убира', 'everything', 'keep all')):
        return []
    protected = {key for wish in apartment.wishes for key in wish.items}
    decor = set()
    if not any(s in request for s in ('торшер', 'ламп', 'свет', 'lamp', 'light')):
        decor.update(('торшер', 'напольная лампа', 'напольный светильник', 'floor lamp'))
    if not any(s in request for s in ('ваз', 'vase')):
        decor.update(('ваза', 'vase'))
    if not any(s in request for s in ('растени', 'цвет', 'горш', 'plant')):
        decor.update(('растение', 'растение в горшке', 'plant'))
    removed = [f for f in apartment.furniture if f.id not in protected and max(f.size) < 60
               and f.name.strip().casefold() in decor]
    if not removed:
        return []
    apartment.furniture = [f for f in apartment.furniture if f not in removed]
    return ['Мелкий декор не учтён в проходах: ' + ', '.join(dict.fromkeys(f.name.strip() for f in removed)) + '.']


def _position(item, p, bounds):
    x, y, angle = p.get('x'), p.get('y'), p.get('angle')
    back = p.get('back', 'unknown')
    if not isinstance(back, str) or back not in (*_ANGLES, 'free', 'unknown'):
        return None
    if bounds and back in _ANGLES:
        angle = _ANGLES[back]
    if type(angle) is not int or angle not in _ANGLES.values():
        return None
    w, h = item.size if angle % 180 == 0 else reversed(item.size)
    if bounds:
        left, bottom, right, top = bounds
        if back in _ANGLES:
            offset = p.get('offset')
            if 'offset' not in p and type(x) is int and type(y) is int:
                offset = y - bottom if angle % 180 else x - left
            if type(offset) not in (int, float) or not 0 <= offset <= 2000:
                return None
            if angle % 180:
                x, y = (left if back == 'left' else right - w), bottom + offset
            else:
                x, y = left + offset, (bottom if back == 'bottom' else top - h)
    if not all(type(v) in (int, float) and -100 <= v <= 2100 for v in (x, y)):
        return None
    if bounds:
        # Clearance in the four possible front directions, indexed by angle / 90.
        gaps = (top - y - h, x - left, y - bottom, right - x - w)
        if min(gaps) < -20:
            return None
        name = item.name.casefold()
        if any(s in name for s in ('шкаф', 'диван', 'комод', 'стеллаж', 'кровать', 'рабочий стол',
                                   'wardrobe', 'sofa', 'dresser', 'desk', 'bed ', 'shelving')) or name == 'bed':
            if gaps[angle // 90] < 30 or (back == 'unknown' and min(gaps) > 40):
                return None
    return dict(id=item.id, x=x, y=y, angle=angle)


def perspective(apartment, placements):
    notes = ['План по фото приблизительный. Для точности укажите известный размер и добавьте второй ракурс.']
    bounds = None
    if len(apartment.outline) == 4 and not apartment.walls:
        xs, ys = zip(*apartment.outline)
        bounds = min(xs), min(ys), max(xs), max(ys)
    catalog = {item.id: item for item in apartment.furniture}
    positions = {}
    corrected = False
    if isinstance(placements, list) and len(placements) <= 14:
        for p in placements:
            if not isinstance(p, dict) or not isinstance(p.get('id'), str) or p['id'] not in catalog:
                continue
            key = p['id']
            pos = _position(catalog[key], p, bounds)
            if not pos or (key in positions and positions[key] != pos):
                return [], notes + [f'Неясно, где стоит «{catalog[key].name[:80]}». Запрошена автоматическая расстановка.']
            corrected |= any(k in p and p[k] != v for k, v in pos.items())
            positions[key] = pos
    if len({(p['x'], p['y']) for p in positions.values()}) < len(positions):
        return [], notes + ['У разных предметов совпали координаты. Запрошена автоматическая расстановка.']
    if corrected:
        notes.append('Положение и поворот уточнены по предполагаемым привязкам к стенам.')
    if not positions:
        notes.append('Надёжных координат нет. Запрошена автоматическая расстановка.')
    return list(positions.values()), notes
