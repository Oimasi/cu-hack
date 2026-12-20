"""Translate observed wall relationships into plan coordinates before photo.preserve."""

SCENE_PROMPT = '''
В корне "view":"plan" для плана сверху (включая фото чертежа): сохрани его оси, геометрию и позиции.
Иначе "view":"perspective". Указания и размеры пользователя приоритетны. Только для перспективы:
Совмести ракурсы по окнам, дверям и углам. Не дублируй предметы, исключи отражения и соседние комнаты.
Только мебель на полу и явно запрошенные вещи. Без мелкого декора, торшеров, ковров, мониторов.
Если оси не заданы, дальняя стена первого вида сверху, камера снизу. Оцени след на полу по известным
размерам и проходам. size до поворота: фасад × глубина. Фасад — двери шкафа, взгляд сидящего,
ноги кровати, рабочая сторона стола. Сохрани группы, порядок, проверь вход и наложения.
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
