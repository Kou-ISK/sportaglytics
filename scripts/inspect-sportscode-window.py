#!/usr/bin/env python3
"""Read-only inspection of the observed Sportscode CWcode2SC archive format."""
import argparse
import hashlib
import json
from pathlib import Path
import plistlib
import re
import sys
import zlib

# This is NOT NSKeyedUnarchiver. Class names and archived scripts are only data.
FILE_LIMIT = 8 * 1024 * 1024
INNER_LIMIT = 32 * 1024 * 1024
OBJECT_LIMIT = 120_000
MAX_BUTTONS = 2048
MAX_LINKS = 10_240


class Unsupported(ValueError):
    """Unknown, corrupt or oversized input. Never partially import it."""


def require(condition, message):
    if not condition:
        raise Unsupported(message)


def archive(data):
    require(len(data) >= 40 and data.startswith(b'bplist00'), 'expected a binary plist')
    # Limit the physical plist table before allowing plistlib to decode it.
    count = int.from_bytes(data[-24:-16], 'big')
    width, ref_width = data[-26], data[-25]
    table = int.from_bytes(data[-8:], 'big')
    require(0 < count <= OBJECT_LIMIT and width in (1, 2, 4, 8) and ref_width in (1, 2, 4, 8),
            'plist object table limit')
    require(8 <= table and table + count * width == len(data) - 32, 'invalid plist offset table')
    value = plistlib.loads(data)
    require(isinstance(value, dict) and value.get('$archiver') == 'NSKeyedArchiver',
            'unsupported archive type')
    objs = value.get('$objects')
    require(isinstance(objs, list) and 0 < len(objs) <= OBJECT_LIMIT, 'invalid archive objects')
    top = value.get('$top')
    require(isinstance(top, dict), 'invalid archive root')
    return top, objs


def ref_id(value, objects):
    require(isinstance(value, plistlib.UID) and 0 < value.data < len(objects),
            'invalid object reference')
    return value.data


def obj(value, objects, expected):
    value = objects[ref_id(value, objects)]
    require(type(value) is expected, 'unexpected referenced object type')
    return value


def collection(value, objects, limit):
    entries = obj(value, objects, dict).get('NS.objects')
    require(isinstance(entries, list) and len(entries) <= limit, 'invalid collection')
    return entries


def text_field(record, key, objects, *, required=False):
    if key not in record and not required:
        return None
    return obj(record.get(key), objects, str)


# A deliberately small structural aid, not a general parser. Only report
# standalone source lines in the exact observed literal-assignment forms.
NAME_LINE = re.compile(r'^\s*\$[A-Za-z_][A-Za-z_0-9]*\s*=\s*'
                       r'(?:BUTTON[ \t]+NAME[ \t]+|#[ \t]*)"([^"\r\n]+)"\s*$',
                       flags=re.IGNORECASE | re.ASCII)


def literal_name_references(buttons, ids):
    observations = []
    for button in buttons:
        for line_no, line in enumerate(button.get('scriptSource', '').splitlines(), 1):
            match = NAME_LINE.fullmatch(line)
            if not match:
                continue
            target_id = match.group(1)
            choices = ids.get(target_id, [])
            status = ('unique-exact-id' if len(choices) == 1 else
                      'multiple-exact-ids' if choices else 'no-exact-id')
            item = {'sourceObjectKey': button['objectKey'], 'line': line_no,
                    'literalId': target_id, 'match': status}
            if len(choices) == 1:
                item['targetObjectKey'] = choices[0]
            observations.append(item)
            require(len(observations) <= MAX_LINKS, 'literal reference limit')
    return observations


def open_window_archive(data):
    require(len(data) <= FILE_LIMIT, 'input exceeds size limit')
    top, outer = archive(data)
    wrapper = obj(top.get('root'), outer, dict)
    # This exact envelope was observed in Hudl examples, not specified as a
    # universal format. Do not guess a payload by scanning arbitrary data.
    require(wrapper.get("a8p73;'mfv;") is False, 'unsupported wrapper variant')
    packed = obj(wrapper.get('973rbp[ag'), outer, bytes)
    if packed.startswith(b'bplist00'):
        inner = packed
    else:
        decoder = zlib.decompressobj()
        inner = decoder.decompress(packed, INNER_LIMIT + 1)
        require(len(inner) <= INNER_LIMIT and decoder.eof and not decoder.unused_data,
                'oversized, truncated or trailing compressed data')
    return archive(inner)


def inspect_window(data):
    top, objects = open_window_archive(data)
    buttons, links, issues = [], [], []
    by_object, ids = set(), {}
    text_size = 0
    for button_ref in collection(top.get('m_codeButtons'), objects, MAX_BUTTONS):
        ident = ref_id(button_ref, objects)
        require(ident not in by_object, 'duplicate button object')
        by_object.add(ident)
        record = obj(button_ref, objects, dict)
        kind = record.get('m_codeButtonType')
        require(type(kind) is int, 'invalid button kind')
        result = {'objectKey': str(ident), 'name': text_field(record, 'm_primaryName', objects, required=True),
                  'kindCode': kind}
        script_id = text_field(record, 'm_identifier', objects)
        if script_id is not None:
            result['scriptIdentifier'] = script_id
            if script_id:
                ids.setdefault(script_id, []).append(str(ident))
        if 'm_scriptData' in record:
            script = obj(record['m_scriptData'], objects, dict)
            source = text_field(script, 'script_code', objects)
            if source is not None:
                result['scriptSource'] = source
        for field in ('name', 'scriptIdentifier', 'scriptSource'):
            text = result.get(field, '')
            require(len(text) <= (1_048_576 if field == 'scriptSource' else 4096),
                    'field size limit')
            text_size += len(text)
        require(text_size <= 4_194_304, 'combined text size limit')
        buttons.append(result)
    for key, values in ids.items():
        if len(values) > 1:
            issues.append({'code': 'duplicate-script-id', 'scriptIdentifier': key, 'objects': values})
    for link_ref in collection(top.get('m_codeButtonLinks'), objects, MAX_LINKS):
        record = obj(link_ref, objects, dict)
        origin = ref_id(record.get('m_fromButton'), objects)
        dest = ref_id(record.get('m_toButton'), objects)
        kind = obj(record.get('m_type'), objects, int)
        link = {'fromObjectKey': str(origin), 'toObjectKey': str(dest), 'kindCode': kind}
        links.append(link)
        if origin not in by_object or dest not in by_object:
            issues.append({'code': 'unresolved-link', 'link': dict(link)})
    return {'mode': 'inspection-only', 'buttons': buttons, 'links': links, 'issues': issues,
            'literalNameReferenceLines': literal_name_references(buttons, ids)}


def button_field_signatures(data, identifier):
    """Compare data by value. Object table indexes are local to each save."""
    top, objects = open_window_archive(data)
    candidates = []
    for ref in collection(top.get('m_codeButtons'), objects, MAX_BUTTONS):
        fields = obj(ref, objects, dict)
        if text_field(fields, 'm_identifier', objects) == identifier:
            candidates.append(fields)
    require(len(candidates) == 1, 'expected one matching button identifier')
    fields = candidates[0]
    require(len(fields) <= 512, 'too many fields on button')
    cache = {}
    remaining = 20000

    def digest(value, active, depth=0):
        nonlocal remaining
        remaining -= 1
        if depth > 40 or remaining < 0:
            raise Unsupported('field traversal limit')
        if isinstance(value, plistlib.UID):
            idx = value.data
            if idx == 0:
                return hashlib.sha256(b'null').digest()
            require(0 < idx < len(objects) and idx not in active, 'cycle or invalid reference')
            if idx not in cache:
                cache[idx] = digest(objects[idx], active | {idx}, depth + 1)
            return cache[idx]
        signature = hashlib.sha256(type(value).__name__.encode('ascii') + b':')
        if isinstance(value, dict):
            require(len(value) <= 512, 'dictionary limit')
            for key in sorted(value):
                signature.update(digest(key, active, depth + 1))
                signature.update(digest(value[key], active, depth + 1))
        elif isinstance(value, list):
            require(len(value) <= 2048, 'array limit')
            for child in value:
                signature.update(digest(child, active, depth + 1))
        elif isinstance(value, (str, bytes, int, float, bool)):
            signature.update(value if isinstance(value, bytes) else str(value).encode('utf-8'))
        else:
            raise Unsupported('unsupported field type')
        return signature.digest()

    signatures = {}
    for field, value in sorted(fields.items()):
        # Only schema keys are suitable as report labels. Never emit button
        # names, scripts, property values, raw bytes or their fingerprints.
        require(re.fullmatch(r'(?:m_[A-Za-z0-9_.]{1,100}|\$class)', field),
                'button contains a non-schema field name')
        try:
            signatures[field] = digest(value, set())
        except Unsupported:
            signatures[field] = None
    return signatures


def compare_button(before, after, identifier):
    old = button_field_signatures(before, identifier)
    new = button_field_signatures(after, identifier)
    shared = sorted(old.keys() & new.keys())
    return {
        'addedFields': sorted(new.keys() - old.keys()),
        'removedFields': sorted(old.keys() - new.keys()),
        'changedFields': [key for key in shared if old[key] and new[key] and old[key] != new[key]],
        'uncomparedFields': [key for key in shared if old[key] is None or new[key] is None],
    }


def inspect_link_structure(data):
    """Aggregate opaque edge codes and independently stored endpoint flags only."""
    top, objects = open_window_archive(data)
    buttons = {}
    for ref in collection(top.get('m_codeButtons'), objects, MAX_BUTTONS):
        key = ref_id(ref, objects)
        require(key not in buttons, 'duplicate button')
        fields = obj(ref, objects, dict)
        kind = fields.get('m_codeButtonType')
        require(type(kind) is int and 0 <= kind <= 65535, 'invalid button kind')
        flag = fields.get('m_applyLabelBeforeDeactivations')
        require(flag is None or type(flag) is bool, 'invalid order flag')
        buttons[key] = kind, flag

    counts = {}
    for ref in collection(top.get('m_codeButtonLinks'), objects, MAX_LINKS):
        fields = obj(ref, objects, dict)
        origin = ref_id(fields.get('m_fromButton'), objects)
        target = ref_id(fields.get('m_toButton'), objects)
        require(origin in buttons and target in buttons, 'unresolved endpoint')
        kind = obj(fields.get('m_type'), objects, int)
        require(0 <= kind <= 65535, 'invalid link kind')
        edge = (buttons[origin], kind, buttons[target], origin == target)
        counts[edge] = counts.get(edge, 0) + 1

    return {'mode': 'link-structure-only', 'behaviorVerified': False,
            'buttons': len(buttons), 'links': sum(counts.values()),
            'groups': [{'fromKind': source[0], 'fromBefore': source[1],
                        'linkKind': kind, 'toKind': target[0], 'toBefore': target[1],
                        'self': same, 'count': count}
                       for (source, kind, target, same), count in counts.items()]}


def inspect_synthetic_link(data, build):
    """Return only the saved direction and opaque codes of a controlled fixture."""
    require(re.fullmatch(r'[0-9]{1,5}(?:[.][0-9]{1,5}){2,3}', build), 'use a numeric version')
    window = inspect_window(data)
    buttons = window['buttons']
    require(not window['issues'] and len(buttons) == 3 and len(window['links']) == 1,
            'expected three synthetic buttons and one valid link')
    ids = {b['objectKey']: b.get('scriptIdentifier') for b in buttons}
    require(set(ids.values()) == {'A', 'B', 'L'}, 'expected synthetic identifiers A, B, L')
    require(not any(b.get('scriptSource') for b in buttons), 'use a fixture without scripts')
    link = window['links'][0]
    origin = ids[link['fromObjectKey']]
    target = ids[link['toObjectKey']]
    require(origin != target, 'self link is not a control')
    codes = {ids[b['objectKey']]: b['kindCode'] for b in buttons}
    require(all(type(n) is int and 0 <= n <= 65535
                for n in [*codes.values(), link['kindCode']]), 'unrecognized numeric field')
    return {'mode': 'synthetic-inspection-only', 'declaredSaveVersion': build,
            'buttonCodes': codes, 'from': origin, 'to': target,
            'linkCode': link['kindCode'], 'behaviorVerified': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('window', type=Path)
    parser.add_argument('--compare-with', type=Path, help='second locally saved synthetic window')
    parser.add_argument('--button-id', help='unique source button identifier for a field-name-only comparison')
    parser.add_argument('--probe-single-link', metavar='SAVE_VERSION',
                        help='inspect one synthetic A/B/L edge, without emitting names or scripts')
    parser.add_argument('--link-structure', action='store_true',
                        help='count directed links by endpoint kinds and order flags only')
    args = parser.parse_args()
    if args.link_structure and (args.probe_single_link is not None or args.compare_with or args.button_id):
        parser.error('link structure is a separate operation')
    if args.probe_single_link is not None and (args.compare_with or args.button_id):
        parser.error('probe and comparison are separate operations')
    if bool(args.compare_with) != bool(args.button_id):
        parser.error('--compare-with and --button-id must be supplied together')
    try:
        with args.window.open('rb') as handle:
            data = handle.read(FILE_LIMIT + 1)
        if args.link_structure:
            result = inspect_link_structure(data)
        elif args.probe_single_link is not None:
            result = inspect_synthetic_link(data, args.probe_single_link)
        elif args.compare_with:
            with args.compare_with.open('rb') as handle:
                result = compare_button(data, handle.read(FILE_LIMIT + 1), args.button_id)
        else:
            result = inspect_window(data)
    except (OSError, ValueError, RecursionError, OverflowError, plistlib.InvalidFileException,
            zlib.error) as exc:
        if args.link_structure:
            print('Invalid or unsupported link structure', file=sys.stderr)
            return 1
        if args.probe_single_link is not None:
            print('Invalid or unsupported synthetic single-link fixture', file=sys.stderr)
            return 1
        print(f'Could not inspect Code Window: {type(exc).__name__}: {exc}', file=sys.stderr)
        return 1
    # JSON escaping also keeps control characters in private script text inert.
    print(json.dumps(result, ensure_ascii=True))
    return 0


if __name__ == '__main__':
    sys.exit(main())
