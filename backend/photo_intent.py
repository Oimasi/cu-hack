"""Recover an explicit request for individual desks from an unchanged photo inventory."""

import re

from models import Furniture


def _individual(text):
    text = ' '.join(text.casefold().replace('ё', 'е').split())
    if re.search(r'\b(?:не|без|нельзя|остав\w*|сохран\w*)\b', text):
        return False
    separate = re.search(r'\b(?:отдельн|индивидуальн|персональн|кажд)', text)
    desk = re.search(r'\bстол(?:а|ы|ов|у|ик\w*)?\b', text)
    if separate and (re.search(r'\bрабоч\w* мест', text) or re.search(
            r'\b(?:по столу|столы|столики|столов|свой стол|каждому стол|отдельный стол каждому)\b', text)):
        return True
    return desk and re.search(r'\b(?:раздел|подел|разбей|разбить|замен|вместо)', text) and re.search(
        r'\b(?:маленьк|небольш|компактн|несколько|столик|столы\b|\d+ стол)', text)


def workstations(apartment, source, placements, seats):
    text = ' '.join([source.text, *(a.answer for a in source.answers)])
    if not _individual(text):
        return []
    items = apartment.furniture
    tables = [i for i in items if re.search(r'\b(?:стол|столик|desk|table)\b', i.name, re.I)]
    chairs = [i for i in items if re.search(r'\b(?:стул|кресло|chair)\b', i.name, re.I)]
    if not tables or len(chairs) < 2:
        return []
    count = re.search(r'\b([1-9]\d{0,3})\s+(?:(?:отдельн|рабоч|маленьк)\w* )*'
                      r'(?:мест|человек|сотрудник|стол(?:а|ов|ик))', text, re.I)
    requested = max(len(chairs), seats) if type(seats) is int and 0 < seats <= 9999 else len(chairs)
    if count:
        requested = int(count[1])
    pairs = min(len(tables), len(chairs))
    notes = []
    if len(tables) == 1:
        table = tables[0]
        others = [i for i in items if i is not table and i not in chairs]
        pairs = min(requested, (14 - len(others)) // 2)
        ids = {i.id for i in items}
        fresh = (f'work{i}' for i in range(1, 29) if f'work{i}' not in ids)
        desks = [Furniture(id=table.id if not i else next(fresh), name='Рабочий стол',
                           size=[100, 60], required=True) for i in range(pairs)]
        kept = chairs[:pairs]
        while len(kept) < pairs:
            kept.append(Furniture(id=next(fresh), name='Стул', size=[60, 60], required=True))
        apartment.furniture = others + desks + kept
        remaining = {i.id for i in apartment.furniture}
        wishes = [w for w in apartment.wishes if set(w.items) <= remaining]
        if len(wishes) != len(apartment.wishes):
            notes.append('Пожелания для исключённых стульев не учтены.')
        apartment.wishes = wishes
        if isinstance(placements, list):
            other_ids = [i.id for i in others]
            placements[:] = [p for p in placements if isinstance(p, dict) and p.get('id') in other_ids]
        notes.append(f'Вместо общего стола предусмотрены рабочие места ({pairs}) со столами 100×60 см и стульями.')
    if pairs < requested:
        notes.append(f'Учтено рабочих мест: {pairs} из {requested}. Не вошло: {requested - pairs}. Лимит — 14 предметов.')
    return notes
