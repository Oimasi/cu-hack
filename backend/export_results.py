import argparse
import json
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile

from pydantic import ValidationError

from geometry import validate
from models import Apartment, BasePlan, Missing, RemodelPlan, Result
from planning import solve_apartment


def read_batch(source):
    batch = json.loads(source.read_text(encoding='utf-8'))
    if (not isinstance(batch, dict) or type(batch.get('version')) is not int
            or batch['version'] != 1 or batch.get('unit') != 'cm'
            or type(batch.get('grid')) is not int or batch['grid'] != 10):
        raise ValueError('Ожидается пакет version=1, unit=cm, grid=10')
    apartments = batch.get('apartments')
    if not isinstance(apartments, list) or not 1 <= len(apartments) <= 10:
        raise ValueError('Ожидается от 1 до 10 квартир')
    seen = set()
    for index, obj in enumerate(apartments, 1):
        id_ = obj.get('id') if isinstance(obj, dict) else None
        if not isinstance(id_, str) or not 1 <= len(id_) <= 500:
            raise ValueError(f'Некорректный id квартиры №{index}')
        if id_ in seen:
            raise ValueError(f'Повторяющийся id квартиры: {id_!r}')
        seen.add(id_)
    return apartments


def warn(context, error):
    print(f'Предупреждение: {context}: {type(error).__name__}: {error}', file=sys.stderr)


def export(apartments):
    results = []
    failed = False
    for obj in apartments:
        id_ = obj['id']
        try:
            try:
                apt = Apartment(**obj)
            except ValidationError as error:
                detail = error.errors(include_input=False)[0]
                field = '.'.join(map(str, detail['loc'])) or 'квартира'
                missing = Missing(reason=f"Некорректные данные ({field}): {detail['msg']}"[:500])
                results.append(Result(id=id_, base=missing, remodel=missing).model_dump())
                continue
            apt_dict = apt.model_dump()
            solved = solve_apartment(apt)['result']
            if solved['id'] != id_:
                raise ValueError('Решатель вернул результат для другого id')
        except Exception as error:
            warn(repr(id_), error)
            failed = True
            missing = Missing(reason='Непредвиденная ошибка расчёта квартиры.')
            results.append(Result(id=id_, base=missing, remodel=missing).model_dump())
            continue

        plans = {}
        for variant, schema in (('base', BasePlan), ('remodel', RemodelPlan)):
            try:
                candidate = solved[variant]
                if 'reason' in candidate:
                    plan = Missing(**candidate)
                    if not plan.reason.strip():
                        raise ValueError('Пустая причина отсутствия плана')
                else:
                    plan = schema(**candidate)
                    report = validate(apt_dict, variant, plan.model_dump())
                    if not report['valid']:
                        message = report['violations'][0]['message']
                        raise ValueError(message)
                plans[variant] = plan
            except Exception as error:
                warn(f'{id_}/{variant}', error)
                failed = True
                plans[variant] = Missing(reason='План не прошёл итоговую проверку.')
        results.append(Result(id=id_, **plans).model_dump())
    return {'results': results}, failed


def write_atomic(output, result):
    file = NamedTemporaryFile(dir=output.parent, delete=False, mode='w', encoding='utf-8')
    temporary = Path(file.name)
    try:
        with file:
            json.dump(result, file, ensure_ascii=False, allow_nan=False, indent=2)
            file.write('\n')
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description='Рассчитать и выгрузить планы квартир.')
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args(argv)
    try:
        result, failed = export(read_batch(args.source))
        write_atomic(args.output, result)
    except Exception as error:
        warn('экспорт не выполнен', error)
        return 1
    return int(failed)


if __name__ == '__main__':
    sys.exit(main())
