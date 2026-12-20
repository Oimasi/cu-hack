"""Translate observed wall relationships into plan coordinates before photo.preserve."""

SCENE_PROMPT = '''
Добавь на верхнем уровне "view":"plan" только для ортогонального плана сверху (включая фото чертежа),
иначе "view":"perspective" для фото интерьера, косого вида, рендера. Если есть план, бери геометрию
и ориентацию с него. Явные размеры и указания человека важнее оценок. Для плана не меняй оси и позиции.
Для перспективы:
• Несколько фото/коллаж — разные ракурсы одного пространства. Совмести их по окнам, дверям и углам.
Один физический предмет = один id, не суммируй повторные виды, отражения и соседние комнаты за стеклом.
Учитывай только самостоятельную мебель и явно запрошенные предметы. Не добавляй мелкий декор, ковры,
подушки, мониторы, настенные и настольные вещи как отдельные препятствия на полу.
• Если оси не заданы, дальняя стена первого вида — верх плана, камера снизу. Оцени след на полу,
а не рамку в пикселях. Слева значит x мал, не y; дальний левый угол — x=0, y=высота комнаты минус
глубина следа. Снизу слева x=y=0. Проверь масштаб по известным размерам и проходам, а не перспективе.
size всегда ДО поворота: вдоль фасада × глубина, у кровати ширина × длина от изголовья к ногам.
Фасад — двери шкафа, направление взгляда сидящего на диване/стуле, ноги кровати, сторона стола для работы.
• Для прямоугольной комнаты без перегородок добавь внутри каждой позиции placements поле back:
"top"/"bottom"/"left"/"right" — к какой стене вплотную обращена задняя сторона (спинка, изголовье),
не боковина! Тогда добавь offset в см от ЛЕВОГО края комнаты до левого края следа для top/bottom,
от НИЖНЕГО до нижнего для left/right. Не от центра. Угол соответственно 180/0/270/90.
Если стоит отдельно или касается лишь боком — back:"free", если не видно — "unknown"; не придумывай
привязку. Сохрани группы и порядок вдоль стен. Сверь габариты после поворота, вход и отсутствие наложений.
Назови конкретные допущения по масштабу, невидимым границам и проёмам в warnings.'''

_ANGLES = {'top': 180, 'bottom': 0, 'left': 270, 'right': 90}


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
    notes = ['План по перспективному фото приблизительный. Проверьте масштаб и положение мебели.']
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
            corrected |= any(p.get(k) != v for k, v in pos.items())
            positions[key] = pos
    if len({(p['x'], p['y']) for p in positions.values()}) < len(positions):
        return [], notes + ['У разных предметов совпали координаты. Запрошена автоматическая расстановка.']
    if corrected:
        notes.append('Положение и поворот уточнены по предполагаемым привязкам к стенам.')
    if not positions:
        notes.append('Надёжных координат нет. Запрошена автоматическая расстановка.')
    return list(positions.values()), notes
