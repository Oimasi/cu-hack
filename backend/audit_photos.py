"""Ручная проверка с реальным запросом: python audit_photos.py DIR [1] --run before."""

import argparse
import base64
import json
from pathlib import Path
from time import strftime


def checks(placements, result):
    items = result['result']['base'].get('items', [])
    return {
        'raw_count': len(placements),
        'base_count': len(items),
        'unchanged_ids': [item['id'] for item in items if item in placements],
        'valid': {key: report and report['valid'] for key, report in result['reports'].items()},
    }


def audit(path, output, reference):
    import main

    record = {'file': path.name, 'reference': reference}
    extract = main.extract_with_warnings

    # Перехватываем ответ до решателя, не отправляя фото второй раз.
    def capture(source):
        extracted = extract(source)
        record['raw'] = extracted.model_dump()
        return extracted

    try:
        if path.stat().st_size > 650_000:
            raise ValueError('JPEG > 650 KB')
        data = base64.b64encode(path.read_bytes()).decode('ascii')
        source = main.Description(image='data:image/jpeg;base64,' + data)
        main.extract_with_warnings = capture
        record['response'] = main.interpret(source).model_dump()
        record['checks'] = checks(record['raw']['placements'], record['response'])
    except Exception as exc:
        record['error'] = {'type': type(exc).__name__, 'status': getattr(exc, 'status_code', None)}
    finally:
        main.extract_with_warnings = extract
    output.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding='utf-8')
    print(output, record.get('checks') or record.get('error'), flush=True)
    return 'error' not in record


def cli():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('number', type=int, nargs='?', help='номер перед дефисом; без номера — все JPEG')
    parser.add_argument('--run', default=strftime('%Y%m%d-%H%M%S'))
    args = parser.parse_args()
    if Path(args.run).name != args.run or args.run in ('', '.', '..'):
        parser.error('Укажите имя запуска без пути')
    pattern = '*.jpg' if args.number is None else f'{args.number}-*.jpg'
    paths = sorted(args.folder.glob(pattern))
    if not paths or (args.number is not None and len(paths) != 1):
        parser.error('Проверьте папку и номер JPEG')
    manifest = args.folder / 'manifest.json'
    refs = json.loads(manifest.read_text(encoding='utf-8')) if manifest.exists() else {}
    out = args.folder / args.run
    out.mkdir(exist_ok=True)
    if any((out / f'{path.stem}.json').exists() for path in paths):
        parser.error('Результат уже существует, выберите другое имя --run')
    success = True
    for path in paths:
        success &= audit(path, out / f'{path.stem}.json', refs.get(path.name))
    return 0 if success else 1


if __name__ == '__main__':
    raise SystemExit(cli())
