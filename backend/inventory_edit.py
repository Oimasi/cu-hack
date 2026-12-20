from time import monotonic
from typing import Annotated, Literal

from pydantic import Field

from geometry import validate_edit as validate
from models import Model, Size
from solver import STEP, _Floor, _role, place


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


def _insert(apt, variant, plan, pending):
    deadline = monotonic() + 1.5
    floor = _Floor(apt, plan)
    for f in sorted(pending, key=lambda f: -f['size'][0] * f['size'][1]):
        options = floor.candidates(tuple(f['size']), False, _role(f), deadline)
        for c in sorted(options, key=lambda c: -c.contact):
            if monotonic() >= deadline:
                return False
            plan['items'].append(dict(id=f['id'], x=c.x*STEP+floor.x0, y=c.y*STEP+floor.y0, angle=c.angle))
            if validate(apt, variant, plan, partial=True)['valid']:
                break
            plan['items'].pop()
        else:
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
    plan['items'] = [p for p in plan['items'] if p['id'] not in removed]
    visible = {p['id'] for p in plan['items']}
    wanted = visible | sizes.keys() | {f['id'] for f in added} | {f['id'] for f in apt['furniture'] if f['required']}
    pending = [f for f in apt['furniture'] if f['id'] in wanted - visible]
    if not validate(apt, variant, plan, partial=True)['valid']:
        plan['items'] = [p for p in plan['items'] if p['id'] not in sizes]
        pending.extend(f for f in apt['furniture'] if f['id'] in sizes and f['id'] in visible)

    if pending and not _insert(apt, variant, plan, pending):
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
