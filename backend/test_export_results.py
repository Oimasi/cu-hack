import json

import export_results


def apartment(id):
    return dict(id=id, name='Студия', outline=[[0, 0], [300, 0], [300, 300], [0, 300]],
                entry=[100, 0, 190, 0], windows=[], walls=[], wishes=[],
                furniture=[dict(id='D', name='Стол', size=[60, 60], required=True)])


def batch(tmp_path, *apartments):
    path = tmp_path / 'batch.json'
    path.write_text(json.dumps(dict(version=1, unit='cm', grid=10, apartments=apartments)),
                    encoding='utf-8')
    return path


def test_exports_plan_and_keeps_malformed_apartment_independent(tmp_path):
    apt = apartment('studio')
    source = batch(tmp_path, {'id': 'bad'}, apt)
    output = tmp_path / 'results.json'

    assert export_results.main([str(source), str(output)]) == 0
    result = json.loads(output.read_text(encoding='utf-8'))
    assert set(result) == {'results'}
    bad, studio = result['results']
    assert bad['id'] == 'bad' and bad['base']['reason'] and bad['remodel']['reason']
    assert set(studio) == {'id', 'base', 'remodel'} and studio['id'] == 'studio'
    assert export_results.validate(apt, 'base', studio['base'])['valid']


def test_invalid_plan_and_solver_exception_do_not_stop_export(tmp_path, monkeypatch, capsys):
    source = batch(tmp_path, apartment('crash'), apartment('invalid'))
    output = tmp_path / 'results.json'

    def solve(apt):
        if apt.id == 'crash':
            raise RuntimeError('solver crashed')
        return {'result': {'id': apt.id, 'base': {'items': []},
                           'remodel': {'reason': 'Нет подходящей перестройки'}},
                'reports': {'base': {'valid': True}}}

    monkeypatch.setattr(export_results, 'solve_apartment', solve)
    assert export_results.main([str(source), str(output)]) != 0
    crash, invalid = json.loads(output.read_text(encoding='utf-8'))['results']
    assert crash['base']['reason'] and crash['remodel']['reason']
    assert invalid['base']['reason']
    assert invalid['remodel'] == {'reason': 'Нет подходящей перестройки'}
    stderr = capsys.readouterr().err
    assert 'crash' in stderr and 'invalid/base' in stderr


def test_failed_replace_preserves_previous_output(tmp_path, monkeypatch):
    source = batch(tmp_path, {'id': 'bad'})
    output = tmp_path / 'results.json'
    output.write_text('previous', encoding='utf-8')

    def fail_replace(self, target):
        raise OSError('cannot replace file')

    monkeypatch.setattr(type(output), 'replace', fail_replace)
    assert export_results.main([str(source), str(output)]) != 0
    assert output.read_text(encoding='utf-8') == 'previous'
    assert set(tmp_path.iterdir()) == {source, output}
