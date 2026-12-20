"""Functional footprints for estimated seats in perspective photos only."""

import re


def seat_access(apartment, source):
    # There is no per-item provenance: don't override potentially measured sizes.
    request = ' '.join([source.text, *(f'{a.question} {a.answer}' for a in source.answers)]).casefold()
    if not source.image or re.search(
        r'\d|обмер|замер|чертеж|чертёж|\bтз\b|технич\w* задан|размер|габарит|ширин|глубин|сантиметр|'
        r'\b(?:см|мм)\b|точн|не меня|не измен|измер|measure|dimension|exact|specification|width|depth', request
    ):
        return []

    changed = 0
    for item in apartment.furniture:
        if max(item.size) < 60 and re.search(r'\b(?:табурет(?:ка)?|стул|stool|chair)\b', item.name.casefold()):
            # Width before rotation: allow room for the seated person along the counter.
            item.size[0] = 60
            changed += 1
    if not changed:
        return []
    return [f'Для сидений ({changed} шт.) увеличили расчётную ширину до 60 см, чтобы учесть место для человека '
            'и подход. Это зона использования, а не измеренный размер мебели.']
