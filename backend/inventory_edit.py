from time import monotonic
from typing import Annotated, Literal

from pydantic import Field

from geometry import validate_edit as validate
from models import Model, Size
from solver import FRONT_DEPTH, STEP, _Floor, _role, place


PROMPT = '''
Если меняется состав или размер мебели, выбирай только inventory, даже если также просят освободить место
или изменить расстановку. Последняя просьба важнее wishes, required и прежних реплик.
Позиции подберёт редактор автоматически: не спрашивай куда поставить, не указывай координаты.
Можно удалить или изменить размер даже у предмета без x,y. Для копии бери имя и size из furniture.
Формат: {"action":"inventory","remove":[2],"add":[{"name":"Витрина","size":[80,60],"count":2}],
"resize":[{"item":3,"size":[120,70]}]}. Включай только запрошенные операции, можно сочетать все три.
remove и item — номера из текущего furniture ДО правок. Удаляй даже required, если этого просит
пользователь: прежние пожелания не запрещают замену. При замене или разделении вещи на несколько
удали оригинал и добавь все новые предметы одним действием. Не заменяй удаление перемещением.
Например, если стол №1, «убери стол и добавь парты» или «раздели стол на две парты» →
{"action":"inventory","remove":[1],"add":[{"name":"Парта","size":[90,60],"count":2}]}.
«Раздели длинный стол на два» для рабочего стола №1 размером 320×80 →
{"action":"inventory","remove":[1],"add":[{"name":"Рабочий стол","size":[160,80],"count":2}]}.
Не добавляй старый стол обратно. Если меняют размер и добавляют мебель, верни resize и add вместе.
Для добавления подойдёт любое название, не только
из каталога. count — количество новых предметов, для множественного числа без числа выбери два.
Размеры [ширина,глубина] в см с шагом 10. Учитывай заданные размеры; без них выбери типичные,
хотя бы одна сторона от 60 см для подхода. Лимит 14 предметов считается после удаления.
«Да» после предложения о замене в history подтверждает всю замену, включая удаление оригинала.
Не удаляй ничего без просьбы или подтверждения. Не включай в remove стены.'''

Number = Annotated[int, Field(ge=1, le=14)]


class Addition(Model):
    name: str = Field(pattern=r'^[^\x00-\x1f]{1,80}$')
    size: Size
    count: Number = 1


class Resize(Model):
    item: Number
    size: Size


class Inventory(Model):
    action: Literal['inventory']
    remove: list[Number] = Field(default_factory=list, max_length=14)
    add: list[Addition] = Field(default_factory=list, max_length=14)
    resize: list[Resize] = Field(default_factory=list, max_length=14)


def _insert(apt, variant, plan, pending, added, origins):
    deadline = monotonic() + 1.5
    floor = _Floor(apt, plan)
    sizes = {f['id']: f['size'] for f in apt['furniture']}
    for p in plan['items']:
        size = sizes[p['id']]
        w, h = (n // STEP for n in (size[::-1] if p['angle'] % 180 else size))
        floor.furnishable &= ~floor.box((p['x']-floor.x0)//STEP, (p['y']-floor.y0)//STEP, w, h)
    anchors = [((p['x']-floor.x0)//STEP, (p['y']-floor.y0)//STEP) for p in origins]
    rooms = {i for i, cells in enumerate(floor.rooms, 1) if any(cells & floor.box(x, y, 1, 1) for x, y in anchors)}
    reserved = 0

    def insert(group):
        nonlocal reserved
        f = group[0]
        width, depth = f['size']
        role = 'desk' if len(group) > 1 else _role(f)
        near = anchors if f in added else []

        def rank(c):
            clear = (role not in FRONT_DEPTH or c.clearance and not c.clearance & ~floor.furnishable)
            distance = min((abs(c.x-x)+abs(c.y-y) for x, y in near), default=0)
            return (bool(near) and c.room not in rooms, bool(c.occupied & reserved) or not clear,
                    distance, -c.contact)

        options = floor.candidates((width*len(group), depth), False, role, deadline)
        for c in sorted(options, key=rank):
            if monotonic() >= deadline:
                return False
            if len(group) > 1 and (c.room not in rooms or not c.clearance or c.clearance & ~floor.furnishable):
                continue
            for i, item in enumerate(group):
                dx, dy = (0, i*width) if c.angle % 180 else (i*width, 0)
                plan['items'].append(dict(id=item['id'], x=c.x*STEP+floor.x0+dx,
                                          y=c.y*STEP+floor.y0+dy, angle=c.angle))
            if validate(apt, variant, plan, partial=True)['valid']:
                floor.furnishable &= ~c.occupied
                reserved |= c.clearance
                return True
            del plan['items'][-len(group):]
        return False

    # Try a common worktop first; validate both individual access paths before accepting it.
    if (rooms and len(added) == 2 and added[0]['size'] == added[1]['size']
            and all(_role(f) == 'desk' or (not _role(f) and 'стол' in f['name'].casefold()) for f in added)
            and insert(added)):
        pending = [f for f in pending if f not in added]
    for f in sorted(pending, key=lambda f: -f['size'][0] * f['size'][1]):
        if not insert([f]):
            return False
    return True


def apply_inventory(source, obj, *, required=True):
    if not source.plan:
        return dict(message='Сначала выберите рассчитанный план.')
    apt, variant, plan = source.apartment.model_dump(), source.variant, source.plan.model_dump()
    catalog = apt['furniture']
    ids = {i: f['id'] for i, f in enumerate(catalog, 1)}
    try:
        edit = Inventory(**obj)
        removed = {ids[i] for i in edit.remove}
        sizes = {ids[r.item]: r.size for r in edit.resize}
        if (len(removed | sizes.keys()) != len(edit.remove) + len(edit.resize)
                or not (removed or sizes or edit.add) or any(not a.name.strip() for a in edit.add)):
            raise ValueError
    except (ValueError, KeyError, TypeError):
        return dict(message='План не изменён. Проверьте номера, количество и размеры предметов с шагом 10 см.')

    count = sum(a.count for a in edit.add)
    total = len(catalog) - len(removed) + count
    if total > 14:
        return dict(message=f'После замены получится {total} предметов при лимите 14. План не изменён.')
    before = validate(apt, variant, plan, partial=True)
    if not before['valid']:
        return dict(message=before['violations'][0]['message'])

    apt['furniture'] = [f for f in catalog if f['id'] not in removed]
    for f in apt['furniture']:
        if f['id'] in sizes:
            f['size'] = sizes[f['id']]
    for wish in apt['wishes']:
        if wish['type'] == 'exclusive_room':
            wish['items'] = [key for key in wish['items'] if key not in removed]
    apt['wishes'] = [w for w in apt['wishes'] if w['items'] and removed.isdisjoint(w['items'])]

    # Never recycle a removed ID: the comparison view still knows the old object.
    keys = (f'added-{n}' for n in range(1, len(catalog) + count + 1) if f'added-{n}' not in ids.values())
    added = [dict(id=next(keys), name=a.name.strip(), size=a.size, required=required)
             for a in edit.add for _ in range(a.count)]
    apt['furniture'].extend(added)
    origins = [p for p in plan['items'] if p['id'] in removed]
    plan['items'] = [p for p in plan['items'] if p['id'] not in removed]
    visible = {p['id'] for p in plan['items']}
    wanted = visible | sizes.keys() | {f['id'] for f in added} | {f['id'] for f in apt['furniture'] if f['required']}
    pending = [f for f in apt['furniture'] if f['id'] in wanted - visible]
    if not validate(apt, variant, plan, partial=True)['valid']:
        plan['items'] = [p for p in plan['items'] if p['id'] not in sizes]
        pending.extend(f for f in apt['furniture'] if f['id'] in sizes and f['id'] in visible)

    if pending and not _insert(apt, variant, plan, pending, added, origins):
        search = dict(apt, furniture=[dict(f, required=True) for f in apt['furniture'] if f['id'] in wanted],
                      wishes=[w for w in apt['wishes'] if wanted.issuperset(w['items'])])
        plan = place(search, variant, plan, monotonic()+3, validate)
        if 'reason' in plan:
            return dict(message='План не изменён. ' + plan['reason'])
    if {p['id'] for p in plan['items']} != wanted:
        return dict(message='Не удалось разместить все предметы с проходами 60 см. План не изменён.')
    report = validate(apt, variant, plan)
    if not report['valid']:
        return dict(message='План не изменён. ' + report['violations'][0]['message'])
    summary = [f'{label}: {n}' for label, n in [('Убрано', len(removed)), ('Добавлено', count),
                                               ('Изменены размеры', len(sizes))] if n]
    return dict(apartment=apt, plan=plan, report=report, message='. '.join(summary) + '. Проходы проверены.')
