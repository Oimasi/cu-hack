from math import sqrt

from geometry import validate


DRAWING_PROMPT = '''
ТОЛЬКО если виден чертёж квартиры сверху, вместо всех предыдущих форматов верни один JSON:
{"name":"Квартира","area":48,"aspect":1.25,"drawing":["x",40,70,["y",55,50,"a","b"],"c"],
"entry":["left",75],"windows":[["right",35,150]],"furniture":[["c","Диван",200,90,50,85,0]],"warnings":[]}
Не копируй пример. Не поворачивай и не зеркаль рисунок, игнорируй компас, рамки и поля.
area — общая площадь в м² из подписи, иначе сумма площадей комнат, иначе оцени по кровати/ванной.
aspect — ширина габарита квартиры / высота по изображению. Не путай номера комнат с площадями.
drawing — дерево разрезов: строка с уникальным ID комнаты либо [ось,доля,дверь,первая,вторая].
Разрезай сначала по длинным перегородкам. x — вертикальная стена, первая слева, вторая справа;
y — горизонтальная, первая сверху, вторая снизу. Обе части могут снова делиться. Доля = % ширины
или высоты ТЕКУЩЕЙ части, занятый первой. Дверь = центр прохода в % длины разреза от верха для x,
от левого края для y, предпочтительно к коридору. Учитывай санузлы, холл и гардеробные. До 13 комнат.
Один отсутствующий прямоугольный угол можно обозначить листом "void". Скругления выпрями.
entry — вход снаружи по дуге двери [сторона,центр]. windows — каждое окно [сторона,центр,ширина см].
Сторона left/right/top/bottom. Центры на фасадах — % от ВЕРХА или СЛЕВА всего габарита.
furniture — до 14 главных видимых предметов, объединяй встроенные секции, не добавляй невидимое.
Пропускай мелочи меньше 60 см по обеим сторонам. Оставляй проход 60 см к предмету и двери.
Каждый [ID комнаты,название,ширина см,глубина см,центр X %,центр Y %,угол]. Центры от ЛЕВОГО ВЕРХНЕГО
угла СВОЕЙ комнаты. Угол фасада 0 вверх,90 влево,180 вниз,270 вправо; размеры до поворота.
Все проценты числа 0..100. Не возвращай outline, walls, placements. Для перспективных фото используй прежний формат.'''


def _number(value, low=0, high=100):
    if type(value) not in (int, float) or not low <= value <= high:
        raise ValueError('Некорректный размер или доля на чертеже')
    return value


def _snap(value):
    return round(value / 10) * 10


def _split(tree):
    rooms, cuts = {}, []

    def visit(node, box):
        if isinstance(node, str) and node.strip() and len(node) <= 100 and node not in rooms:
            rooms[node] = box
            return
        if not isinstance(node, list) or len(node) != 5 or node[0] not in ('x', 'y') or len(cuts) >= 13:
            raise ValueError('Неверное дерево комнат')
        axis, ratio, door, first, second = node
        x, y, u, v = box
        t = _number(ratio, 1, 99) / 100
        if axis == 'x':
            k = x + (u-x)*t
            a, b = [x,y,k,v], [k,y,u,v]
            line = [k,y,k,v]
        else:
            k = v - (v-y)*t
            a, b = [x,k,u,v], [x,y,u,k]
            line = [x,k,u,k]
        cuts.append((line, _number(door)))
        visit(first, a)
        visit(second, b)

    visit(tree, [0,0,1,1])
    if len(rooms) - ('void' in rooms) not in range(1, 14):
        raise ValueError('Нужно от 1 до 13 комнат')
    return rooms, cuts


def _outline(w, h, hole):
    points = [[0,0], [w,0], [w,h], [0,h]]
    if hole:
        x,y,u,v = hole
        if (x == 0) == (u == w) or (y == 0) == (v == h):
            raise ValueError('Вырез должен занимать один угол')
        a,b = (0 if x == 0 else w), (0 if y == 0 else h)
        i = points.index([a,b])
        c,d = x+u-a, y+v-b
        notch = [[c,b], [c,d], [a,d]]
        points[i:i+1] = notch if i % 2 else notch[::-1]
    return points


def _opening(line, percent, width, blockers, minimum=60):
    # Work in one dimension. Keep a grid step clear on both sides of each T junction.
    x,y,u,v = line
    vertical = x == u
    lo, hi = (y,v) if vertical else (x,u)
    center = lo + (hi-lo) * ((100-percent) if vertical else percent) / 100
    free = [(lo, hi)]
    for a,b,c,d in blockers:
        if not (a <= x <= c if vertical else b <= y <= d):
            continue
        start, end = (b,d) if vertical else (a,c)
        free = [(p,q) for l,r in free for p,q in ((l,min(r,start)), (max(l,end),r))
                if q-p >= minimum+20]
    options = []
    for l,r in free:
        size = min(width, r-l-20)
        if size < minimum:
            continue
        pos = max(l+10, min(r-10-size, _snap(center-size/2)))
        score = abs(pos+size/2-center) + (width-size)*.25
        options.append((score, [x,pos,x,pos+size] if vertical else [pos,y,pos+size,y]))
    if not options:
        raise ValueError('На стене не помещается проём')
    return min(options)[1]


def _build(obj):
    rooms, cuts = _split(obj['drawing'])
    area = _number(obj['area'], 1, 400)
    aspect = _number(obj['aspect'], .1, 10)
    missing = rooms.pop('void', None)
    if missing:
        x,y,u,v = missing
        area /= 1-(u-x)*(v-y)
    w, h = _snap(100*sqrt(area*aspect)), _snap(100*sqrt(area/aspect))
    if min(w,h) < 80 or max(w,h) > 2000:
        raise ValueError('Габариты вне сетки плана')

    def scale(box):
        return [_snap(t*s) for t,s in zip(box, (w,h,w,h))]

    boxes = {key: scale(box) for key,box in rooms.items()}
    if any(min(u-x,v-y) < 60 for x,y,u,v in boxes.values()):
        raise ValueError('Слишком узкая комната')
    hole = scale(missing) if missing else None
    outline = _outline(w,h,hole)
    lines, doors = [], []
    for cut, door in cuts:
        x,y,u,v = scale(cut)
        center = y + (v-y)*(100-door)/100 if x == u else x + (u-x)*door/100
        if hole:
            a,b,c,d = hole
            if x == u and a <= x <= c:
                y,v = (max(y,d),v) if not b else (y,min(v,b))
            elif y == v and b <= y <= d:
                x,u = (max(x,c),u) if not a else (x,min(u,a))
        if x < u or y < v:
            lines.append([x,y,u,v])
            doors.append(100*(v-center)/(v-y) if x == u else 100*(center-x)/(u-x))
    walls = [dict(id=f'W{i+1}', line=line, load_bearing=False,
                  door=_opening(line, doors[i], 80, lines[:i]+lines[i+1:]))
             for i,line in enumerate(lines)]

    def facade(side, percent):
        x,y,u,v = hole or (0,0,w,h)
        if side in ('left','right'):
            k = 0 if side == 'left' else w
            if hole and k in (x,u):
                if y <= h*(100-percent)/100 <= v:
                    return [x+u-k,y,x+u-k,v]
                return [k,v,k,h] if not y else [k,0,k,y]
            return [k,0,k,h]
        if side in ('top','bottom'):
            k = h if side == 'top' else 0
            if hole and k in (y,v):
                if x <= w*percent/100 <= u:
                    return [x,y+v-k,u,y+v-k]
                return [u,k,w,k] if not x else [0,k,x,k]
            return [0,k,w,k]
        raise ValueError('Неизвестная сторона плана')

    def outside(side, percent, width, blockers, minimum):
        line = facade(side, _number(percent))
        x,y,u,v = line
        local = ((h*percent-100*(h-v))/(v-y) if x == u else (w*percent-100*x)/(u-x))
        return _opening(line, local, width, blockers, minimum)

    side, percent = obj['entry']
    entry = outside(side, percent, 90, lines, 60)
    windows = []
    warnings = ['Размеры и проёмы восстановлены приблизительно. Проверьте двери и несущие стены.']
    for side, percent, size in obj.get('windows', [])[:24]:
        try:
            windows.append(outside(side, percent, _snap(_number(size, 20, 2000)), [*lines,entry,*windows], 20))
        except ValueError:
            warnings.append('Не удалось разместить окно на указанной грани.')

    furniture, placements, room_boxes = [], [], {}
    for room, name, width, depth, cx, cy, angle in obj.get('furniture', [])[:14]:
        if not isinstance(name, str) or not name.strip() or angle not in (0,90,180,270):
            raise ValueError('Неверное описание мебели')
        x,y,u,v = boxes[room]
        key = f'F{len(furniture)+1}'
        size = [_snap(_number(s, 10, 2000)) for s in (width,depth)]
        if max(size) < 60:
            warnings.append(f'Мелкий предмет «{name[:80]}» пропущен: нет стороны для подхода 60 см.')
            continue
        dx,dy = size[::-1] if angle % 180 else size
        left = _snap(x+(u-x)*_number(cx)/100-dx/2)
        bottom = _snap(v-(v-y)*_number(cy)/100-dy/2)
        furniture.append(dict(id=key, name=name[:500], size=size, required=True))
        placements.append(dict(id=key, x=max(x,min(u-dx,left)), y=max(y,min(v-dy,bottom)), angle=int(angle)))
        room_boxes[key] = boxes[room]

    name = obj.get('name') or 'Квартира по чертежу'
    if not isinstance(name, str):
        raise ValueError('Неверное название плана')
    warnings.extend(s[:240] for s in obj.get('warnings', [])[:6] if isinstance(s,str) and s.strip())
    result = dict(name=name[:500], outline=outline, entry=entry, windows=windows, walls=walls,
                  furniture=furniture, wishes=[], warnings=warnings[:28], placements=placements, room_boxes=room_boxes)
    report = validate(result, 'base', {'items': []}, partial=True)
    if not report['valid']:
        raise ValueError(report['violations'][0]['message'])
    return result


def build(obj: dict) -> dict:
    try:
        return _build(obj)
    except (KeyError, TypeError, AttributeError, ZeroDivisionError) as error:
        raise ValueError('Неверный формат чертежа') from error
