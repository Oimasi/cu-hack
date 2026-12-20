from __future__ import annotations

import logging
from collections import Counter
from typing import TYPE_CHECKING

from models import RemodelPlan

if TYPE_CHECKING:
    from commands import Command, Reply


ACTIONS = frozenset({
    'common', 'window', 'rotate', 'near', 'away', 'wall', 'center', 'bedroom',
    'left', 'right', 'up', 'down', 'ask', 'studio', 'redesign', 'relocate',
    'add', 'color', 'estimate', 'space', 'scene', 'inventory', 'merge_rooms', 'seating',
})


def _walls(apartment, plan):
    removed = plan.remove if isinstance(plan, RemodelPlan) else ()
    walls = Counter((tuple(w.line), tuple(w.door)) for w in apartment.walls if w.id not in removed)
    if isinstance(plan, RemodelPlan):
        walls.update((tuple(w.line), tuple(w.door)) for w in plan.add)
    return walls


def _outcome(source, action, result):
    if (result.color or result.colors or result.commands
            or result.plan is not None and result.plan != source.plan
            or result.apartment is not None and result.apartment != source.apartment):
        return 'changed', '-'
    message = result.message.strip().lower()
    if (result.estimate or result.plan is not None or not message or 'совпадает с исходным' in message
            or 'совпали с исходными' in message or ' уже ' in message or message.startswith('уже ')):
        return 'unchanged', '-'
    if 'несущ' in message:
        return 'refused', 'load_bearing'
    if action == 'ask' or message.endswith('?') or 'уточните' in message or 'укажите' in message:
        return 'clarification', 'ambiguous'
    if 'неоднознач' in message or 'несколько' in message or 'проверьте номера' in message:
        return 'refused', 'ambiguous'
    return 'refused', 'geometry'


def record(source: Command, action: str, result: Reply, elapsed: float) -> None:
    safe = action if type(action) is str and action in ACTIONS else 'unknown'
    status, reason = _outcome(source, safe, result)
    apartment = result.apartment or source.apartment
    before = _walls(source.apartment, source.plan)
    after = _walls(apartment, result.plan or source.plan)
    old = {item.id for item in source.apartment.furniture}
    new = {item.id for item in apartment.furniture}
    logging.getLogger('uvicorn.error').info(
        'edit action=%s result=%s reason=%s walls=-%d/+%d items=-%d/+%d elapsed_ms=%.0f',
        safe, status, reason, (before - after).total(), (after - before).total(),
        len(old - new), len(new - old), elapsed * 1000,
    )
