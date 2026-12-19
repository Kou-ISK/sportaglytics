import base64
import json
import subprocess
import sys
import tempfile
import plistlib
import runpy
import unittest
from pathlib import Path
from unittest.mock import patch
import zlib

subject = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'inspect-sportscode-window.py'))
inspect_window, Unsupported = subject['inspect_window'], subject['Unsupported']
uid = plistlib.UID
PAYLOAD = '973rbp[ag'
SCRIPT = '$s = BUTTON NAME "anchor"\nSHOW $s'


def plist(top, objects):
    return plistlib.dumps({'$top': top, '$archiver': 'NSKeyedArchiver', '$version': 100000,
                           '$objects': objects}, fmt=plistlib.FMT_BINARY)


def fixture(*, zipped=False, mutate=None, wrap=None, suffix=b''):
    # Archive indexes and script IDs intentionally differ. The second button
    # is linked by object reference even though it has no script identifier.
    top = {'m_codeButtons': uid(1), 'm_codeButtonLinks': uid(2)}
    objects = ['$null', {'NS.objects': [uid(3), uid(4)]}, {'NS.objects': [uid(5)]},
               {'m_primaryName': uid(6), 'm_identifier': uid(7), 'm_codeButtonType': 0},
               {'m_primaryName': uid(6), 'm_scriptData': uid(8), 'm_codeButtonType': 2},
               {'m_fromButton': uid(3), 'm_toButton': uid(4), 'm_type': uid(9)},
               'Same name', 'anchor', {'script_code': uid(10)}, 2, SCRIPT]
    if mutate:
        mutate(objects)
    inner = plist(top, objects)
    wrapper = {'root': uid(1)}
    outer = ['$null', {PAYLOAD: uid(2), "a8p73;'mfv;": False},
             (zlib.compress(inner) if zipped else inner) + suffix]
    if wrap:
        wrap(outer)
    return plist(wrapper, outer)


def timer_fixture(edge=None, *, shifted=False, change=None):
    top = {'m_codeButtons': uid(1), 'm_codeButtonLinks': uid(2)}
    objects = ['$null', {'NS.objects': []}, {'NS.objects': []}]

    def add(value):
        objects.append(value)
        return uid(len(objects) - 1)

    if shifted:
        add('private padding')
    title = add('private same display name')
    key = add({'NSKeys': add('private shortcut')})
    buttons, refs = {}, {}
    # Intentionally unrelated synthetic numbers. All four names coincide.
    for name, kind, before in [('C1', 38, None), ('C2', 38, False),
                               ('T1', 571, True), ('T2', 571, False)]:
        button = {'m_primaryName': title, 'm_identifier': add(name),
                  'm_codeButtonType': kind, 'm_hotkey': key}
        if before is not None:
            button['m_applyLabelBeforeDeactivations'] = before
        buttons[name] = button
        refs[name] = add(button)
        objects[1]['NS.objects'].append(refs[name])
    link = {}
    if edge:
        start, end, code = edge
        link.update(m_fromButton=refs[start], m_toButton=refs[end], m_type=add(code))
        objects[2]['NS.objects'].append(add(link))
    if change:
        change(objects, buttons, link, add)
    inner = plist(top, objects)
    return plist({'root': uid(1)}, ['$null', {PAYLOAD: uid(2), "a8p73;'mfv;": False},
                                   zlib.compress(inner) if shifted else inner])


TIMER_FIXTURES = Path(__file__).resolve().parents[2] / 'electron/src/testing/timer-controls.synthetic.json'
TIMER_EDGES = {'baseline': None, 'codes': ('C1', 'C2', 400), 'first': ('T1', 'C2', 400),
               'second': ('T2', 'C2', 81), 'reversed': ('C2', 'T2', 81)}


def runtime_timer_controls():
    """Shared with the renderer test. 571 is an opaque synthetic kind, not a Toggle mapping."""
    def configure(objects, buttons, link, add):
        title = add('Same row')
        for name, key, position in [('C1', 'c', 8), ('C2', 'd', 2), ('T1', 'b', 11), ('T2', 'v', 9)]:
            event = add({'NSKeys': add(key), 'NSUnmodKeys': add(key),
                         'NSKeyCode': position, 'NSModifierFlags': 0})
            buttons[name].update(m_primaryName=title, m_hotkey=add({'m_keyEvent': event}),
                                 m_codeButtonType=0 if name.startswith('C') else 571)
    def with_label(objects, buttons, link, add):
        configure(objects, buttons, link, add)
        event = add({'NSKeys': add('g'), 'NSUnmodKeys': add('g'),
                     'NSKeyCode': 5, 'NSModifierFlags': 0})
        script = "if (button #'C1' state = 1, button opacity 100, button opacity 40)"
        label = {'m_primaryName': add('Pass'), 'm_secondaryName': add('Play'),
                 'm_identifier': add('L'), 'm_codeButtonType': 1,
                 'm_hotkey': add({'m_keyEvent': event}),
                 'm_scriptData': add({'script_code': add(script)})}
        objects[1]['NS.objects'].append(add(label))
    return {'opacity': timer_fixture(change=with_label),
            **{name: timer_fixture(edge, shifted=bool(edge), change=configure)
            for name, edge in TIMER_EDGES.items()}}


class TimerControlTest(unittest.TestCase):
    def probe(self, baseline, compared, version='12.95.0', extra=()):
        with tempfile.TemporaryDirectory() as tmp:
            entry = Path(__file__).resolve().parents[1] / 'inspect-sportscode-window.py'
            first, second = [Path(tmp) / ('private-' + name + '.CWcode2SC')
                             for name in ('baseline', 'added')]
            first.write_bytes(baseline)
            second.write_bytes(compared)
            result = subprocess.run([sys.executable, str(entry), str(first),
                                     '--compare-with', str(second), '--probe-timer-link',
                                     version, *extra], capture_output=True, text=True)
            self.assertEqual(first.read_bytes(), baseline)
            self.assertEqual(second.read_bytes(), compared)
            for token in (tmp, 'private', 'm_hotkey', 'm_primaryName', 'SHOW', 'script_code'):
                self.assertNotIn(token, result.stdout + result.stderr)
            if result.returncode:
                self.assertEqual(result.stdout, '')
            return result

    def test_shared_runtime_controls_match_the_zero_edge_archive(self):
        stored = {k: base64.b64decode(v, validate=True)
                  for k, v in json.loads(TIMER_FIXTURES.read_text()).items()}
        self.assertEqual(set(stored), set(TIMER_EDGES) | {'opacity'})
        for key, generated in runtime_timer_controls().items():
            # Compressed bytes can differ between zlib implementations.
            self.assertEqual(subject['open_window_archive'](stored[key]),
                             subject['open_window_archive'](generated))
            if key not in ('baseline', 'opacity'):
                report = subject['inspect_timer_link'](stored['baseline'], stored[key], '0.0.0')
                self.assertFalse(report['behaviorVerified'])
                self.assertEqual(report['storedEdge'],
                                 dict(zip(('from', 'to', 'linkCode'), TIMER_EDGES[key])))

    def test_cli_matches_ids_across_refs_and_preserves_raw_direction(self):
        baseline = timer_fixture()
        for edge in [('C1', 'C2', 400), ('T1', 'C2', 400), ('T2', 'C2', 81),
                     ('C2', 'T2', 81)]:
            with self.subTest(edge=edge):
                result = self.probe(baseline, timer_fixture(edge, shifted=True))
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(json.loads(result.stdout), {
                    'mode': 'synthetic-timer-inspection-only',
                    'declaredSaveVersion': '12.95.0', 'behaviorVerified': False,
                    'buttonCodes': {'C1': 38, 'C2': 38, 'T1': 571, 'T2': 571},
                    'applyBefore': {'C1': None, 'C2': False, 'T1': True, 'T2': False},
                    'baselineLinks': 0, 'comparedLinks': 1,
                    'storedEdge': dict(zip(('from', 'to', 'linkCode'), edge)),
                })

    def test_cli_distinguishes_confounders_without_revealing_fields_or_values(self):
        for reason, change in [
            ('button-code-changed', lambda o, b, e, a: b['T1'].update(m_codeButtonType=0)),
            ('apply-before-changed', lambda o, b, e, a: b['C2'].pop('m_applyLabelBeforeDeactivations')),
            ('apply-before-changed', lambda o, b, e, a: b['C1'].update(m_applyLabelBeforeDeactivations=False)),
            ('button-fields-changed', lambda o, b, e, a: b['T2'].update(m_primaryName=a('private edit'))),
            ('button-fields-changed', lambda o, b, e, a: b['C2'].update(m_hotkey=a({'NSKeys': a('private')}))),
            ('button-fields-changed', lambda o, b, e, a: b['C1'].update(m_lagTime=0)),
            ('button-field-uncomparable', lambda o, b, e, a: b['T1'].update(m_hotkey=e['m_fromButton'])),
        ]:
            with self.subTest(reason=reason):
                result = self.probe(timer_fixture(), timer_fixture(('T1', 'C2', 702), change=change))
                self.assertEqual(result.returncode, 1)
                self.assertEqual(result.stderr.strip(), 'Confounded timer control: ' + reason)

    def test_rejects_invalid_controls_including_scripted_baseline(self):
        edge = ('T1', 'C2', 123)
        bad = [
            lambda o, b, e, a: b['T2'].update(m_identifier=b['C1']['m_identifier']),
            lambda o, b, e, a: b['C1'].pop('m_identifier'),
            lambda o, b, e, a: b['C2'].update(m_applyLabelBeforeDeactivations=0),
            lambda o, b, e, a: b['T2'].update(m_codeButtonType=True),
            lambda o, b, e, a: b['C2'].update(m_scriptData=a({'script_code': a('SHOW "private"')})),
            lambda o, b, e, a: o[1]['NS.objects'].append(e['m_toButton']),
            lambda o, b, e, a: o[2]['NS.objects'].append(o[2]['NS.objects'][0]),
            lambda o, b, e, a: e.update(m_toButton=a({})),
            lambda o, b, e, a: e.update(m_fromButton=uid(9999)),
            lambda o, b, e, a: e.update(m_type=a(False)),
            lambda o, b, e, a: e.pop('m_type'),
            lambda o, b, e, a: e.update(m_private=True),
        ]
        baseline = timer_fixture()
        for data in [baseline, timer_fixture(('C2', 'C2', 0)), b'private',
                     *(timer_fixture(edge, change=f) for f in bad)]:
            result = self.probe(baseline, data)
            self.assertEqual(result.returncode, 1)
            self.assertEqual(result.stderr.strip(), 'Invalid or unsupported synthetic timer control')
        single = timer_fixture(edge)
        self.assertEqual(self.probe(timer_fixture(change=bad[4]), single).returncode, 1)
        self.assertEqual(self.probe(single, single).returncode, 1)
        self.assertEqual(self.probe(baseline, single, 'private').returncode, 1)
        self.assertEqual(self.probe(baseline, single, extra=['--link-structure']).returncode, 2)
        self.assertEqual(self.probe(baseline, single, extra=['private.CWcode2SC']).returncode, 2)


class InspectorTest(unittest.TestCase):
    def test_link_structure_keeps_false_missing_and_direction_separate(self):
        def modify(objects):
            objects[3]['m_applyLabelBeforeDeactivations'] = False
            objects[9] = 49
            objects.append(dict(objects[5], m_fromButton=uid(4), m_toButton=uid(3)))
            objects[2]['NS.objects'].append(uid(11))

        data = fixture(zipped=True, mutate=modify)
        result = subject['inspect_link_structure'](data)
        self.assertFalse(result['behaviorVerified'])
        self.assertEqual(result['links'], 2)
        self.assertEqual(result['groups'], [
            dict(fromKind=0, fromBefore=False, linkKind=49, toKind=2, toBefore=None,
                 self=False, count=1),
            dict(fromKind=2, fromBefore=None, linkKind=49, toKind=0, toBefore=False,
                 self=False, count=1)])
        with tempfile.TemporaryDirectory() as tmp:
            entry = Path(__file__).resolve().parents[1] / 'inspect-sportscode-window.py'
            source = Path(tmp) / 'private.CWcode2SC'
            bad = fixture(mutate=lambda o: o[3].update(m_applyLabelBeforeDeactivations=1))
            missing = fixture(mutate=lambda o: o[5].update(m_toButton=uid(7)))
            for raw, status in [(data, 0), (bad, 1), (missing, 1)]:
                source.write_bytes(raw)
                out = subprocess.run([sys.executable, str(entry), str(source), '--link-structure'],
                                     capture_output=True, text=True)
                self.assertEqual(out.returncode, status)
                self.assertEqual(source.read_bytes(), raw)
                for private in (str(source), 'Same name', 'anchor', 'SHOW'):
                    self.assertNotIn(private, out.stdout + out.stderr)
                if status:
                    self.assertEqual(out.stdout, '')
                else:
                    self.assertEqual(json.loads(out.stdout), result)


    def test_isolated_edge_uses_ids_not_names_and_never_infers_behavior(self):
        probe = subject['inspect_synthetic_link']

        def sample(origin=3, target=4, code=49, extra=lambda _: None):
            def modify(o):
                o[3]['m_identifier'] = uid(11)
                o[4].pop('m_scriptData')
                o[4]['m_identifier'] = uid(12)
                o[5].update(m_fromButton=uid(origin), m_toButton=uid(target))
                o[9] = code
                o.extend(['A', 'B', 'L', dict(o[3], m_identifier=uid(13))])
                o[1]['NS.objects'].append(uid(14))
                extra(o)
            return fixture(mutate=modify)

        for origin, target, code, pair in [
                (3, 4, 49, 'AB'), (4, 3, 50, 'BA'), (3, 4, 51, 'AB'), (14, 3, 52, 'LA')]:
            self.assertEqual(probe(sample(origin, target, code), '12.3.0'), {
                'mode': 'synthetic-inspection-only', 'declaredSaveVersion': '12.3.0',
                'buttonCodes': {'A': 0, 'B': 2, 'L': 0}, 'from': pair[0], 'to': pair[1],
                'linkCode': code, 'behaviorVerified': False})
        for invalid in [fixture(), sample(3, 3), sample(3, 8), sample(code=-1),
                        sample(extra=lambda o: o[4].update(m_scriptData=uid(8))),
                        sample(extra=lambda o: o[2]['NS.objects'].append(uid(5))),
                        sample(extra=lambda o: o.__setitem__(11, 'private'))]:
            with self.assertRaises(Unsupported):
                probe(invalid, '12.3.0')
        with self.assertRaises(Unsupported):
            probe(sample(), 'private')

        with tempfile.TemporaryDirectory() as tmp:
            entry = Path(__file__).resolve().parents[1] / 'inspect-sportscode-window.py'
            source = Path(tmp) / 'synthetic.CWcode2SC'
            for data, status in [(sample(), 0), (fixture(), 1)]:
                source.write_bytes(data)
                output = subprocess.run([sys.executable, str(entry), str(source),
                                         '--probe-single-link', '12.3.0'],
                                        capture_output=True, text=True)
                self.assertEqual(output.returncode, status)
                self.assertEqual(source.read_bytes(), data)
                self.assertNotIn('Same name', output.stdout + output.stderr)
                self.assertNotIn('anchor', output.stdout + output.stderr)
                self.assertNotIn(str(source), output.stdout + output.stderr)
                if not status:
                    self.assertEqual(json.loads(output.stdout), probe(data, '12.3.0'))
                else:
                    self.assertEqual(output.stdout, '')


    def test_uncompressed_and_compressed_keep_identity_and_source(self):
        result = inspect_window(fixture())
        self.assertEqual(result, inspect_window(fixture(zipped=True)))
        self.assertEqual(result['mode'], 'inspection-only')
        a, b = result['buttons']
        self.assertEqual(a['name'], b['name'])
        self.assertNotEqual(a['objectKey'], b['objectKey'])
        self.assertEqual(a['scriptIdentifier'], 'anchor')
        self.assertNotIn('scriptIdentifier', b)
        self.assertEqual(b['scriptSource'], SCRIPT)
        self.assertEqual(result['links'], [{'fromObjectKey': a['objectKey'],
                                            'toObjectKey': b['objectKey'], 'kindCode': 2}])
        self.assertEqual(result['issues'], [])

    def test_script_is_always_inert(self):
        source = 'arbitrary(unknown)\nRENAME "rewrite"'
        result = inspect_window(fixture(mutate=lambda o: o.__setitem__(10, source)))
        self.assertEqual(result['buttons'][1]['scriptSource'], source)
        self.assertEqual(result['buttons'][1]['name'], 'Same name')

    def test_reference_matches_archive_id_not_button_display(self):
        source = '\n'.join(['$n = button name "anchor"', '$n = #"anchor"', '$n = @"anchor"',
                             '$n = button name "Same name"', 'SHOW $n'])
        result = inspect_window(fixture(mutate=lambda o: o.__setitem__(10, source)))
        refs = result['literalNameReferenceLines']
        self.assertEqual([(r['line'], r['match']) for r in refs],
                         [(1, 'unique-exact-id'), (2, 'unique-exact-id'), (4, 'no-exact-id')])
        self.assertEqual(refs[0]['targetObjectKey'], result['buttons'][0]['objectKey'])
        self.assertNotIn('targetObjectKey', refs[2])

    def test_duplicate_script_id_and_missing_endpoint_remain_visible(self):
        def change(o):
            o[4]['m_identifier'] = uid(7)
            o[5]['m_toButton'] = uid(8)
        result = inspect_window(fixture(mutate=change))
        self.assertEqual([i['code'] for i in result['issues']], ['duplicate-script-id', 'unresolved-link'])
        self.assertEqual(result['literalNameReferenceLines'][0]['match'], 'multiple-exact-ids')
        self.assertNotIn('targetObjectKey', result['literalNameReferenceLines'][0])
        self.assertEqual(len(result['buttons']), 2)
        self.assertEqual(len(result['links']), 1)

    def test_compares_schema_fields_without_returning_private_values(self):
        compare = subject['compare_button']
        def with_value(text, padding):
            def mutate(objects):
                objects.extend(['unused'] * padding)
                leaf = len(objects)
                objects.extend([text, {'NS.objects': [uid(leaf)]}])
                objects[3]['m_demo'] = uid(leaf + 1)
            return fixture(mutate=mutate)
        one = with_value('synthetic base', 0)
        other = with_value('synthetic private value', 2)
        self.assertEqual(compare(one, with_value('synthetic base', 3), 'anchor')['changedFields'], [])
        result = compare(one, other, 'anchor')
        self.assertEqual(result, {'addedFields': [], 'removedFields': [],
                                  'changedFields': ['m_demo'], 'uncomparedFields': []})
        self.assertEqual(compare(fixture(), other, 'anchor')['addedFields'], ['m_demo'])
        self.assertEqual(compare(other, fixture(), 'anchor')['removedFields'], ['m_demo'])
        cyclic = fixture(mutate=lambda o: o[3].update(m_demo=uid(3)))
        self.assertEqual(compare(cyclic, other, 'anchor')['uncomparedFields'], ['m_demo'])
        with self.assertRaises(Unsupported):
            compare(one, fixture(mutate=lambda o: o[4].update(m_identifier=uid(7))), 'anchor')

    def test_unknown_envelope_and_null_or_out_of_range_refs_rejected(self):
        cases = [fixture(wrap=lambda o: o[1].update({"a8p73;'mfv;": True})),
                 fixture(mutate=lambda o: o[4].update(m_primaryName=uid(99))),
                 fixture(mutate=lambda o: o[3].update(m_primaryName=uid(0))),
                 fixture(mutate=lambda o: o[1]['NS.objects'].append(uid(3)))]
        for case in cases:
            with self.assertRaises(Unsupported):
                inspect_window(case)

    def test_truncated_and_trailing_streams_rejected(self):
        with self.assertRaises(Unsupported):
            inspect_window(fixture(zipped=True, suffix=b'extra'))
        with self.assertRaises(Unsupported):
            inspect_window(fixture(zipped=True, wrap=lambda o: o.__setitem__(2, o[2][:-4])))

    def test_budget_is_applied_during_inflation(self):
        with patch.dict(inspect_window.__globals__, INNER_LIMIT=60):
            with self.assertRaises(Unsupported):
                inspect_window(fixture(zipped=True))

    def test_unsupported_input(self):
        with self.assertRaises(Unsupported):
            inspect_window(b'not a plist')


if __name__ == '__main__':
    unittest.main()
