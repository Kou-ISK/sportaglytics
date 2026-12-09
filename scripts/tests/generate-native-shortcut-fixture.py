"""Generate a synthetic display-only shortcut case from the public appearance fixture."""
import base64
import json
from pathlib import Path
import plistlib
import zlib

root = Path(__file__).resolve().parents[2]
fixture = root / 'electron/src/testing/native-frame-cases.json'
outer = plistlib.loads(base64.b64decode(json.loads(fixture.read_text())['appearance-overlap']))
outer_objects = outer['$objects']
payload = outer_objects[outer['$top']['root'].data]['973rbp[ag'].data
packed = outer_objects[payload]
inner = plistlib.loads(packed if packed.startswith(b'bplist') else zlib.decompress(packed))
objects = inner['$objects']


def add(value):
    objects.append(value)
    return plistlib.UID(len(objects) - 1)


def assignment(keys, flags):
    event = add({'NSKeys': add(keys), 'NSUnmodKeys': add('c'), 'NSKeyCode': 8, 'NSModifierFlags': flags})
    return add({'m_keyEvent': event})


first, second = objects[3:5]
first.update(m_showHotkey=True, m_hotkey=assignment('C', 1 << 17))
first['m_hotkeyStringAttributes.cw'] = first['m_nameStringAttributes.cw']
second.update(m_showHotkey=False, m_hotkey=assignment('c', 0))
second['m_frame.cg'] = add({
    'NS.keys': [add(key) for key in ('X', 'Y', 'Width', 'Height')],
    'NS.objects': [add(value) for value in (200, 68, 131, 32)],
})
unassigned = add({'m_primaryName': add('Unassigned'), 'm_codeButtonType': 1, 'm_showHotkey': True})
objects[inner['$top']['m_codeButtons'].data]['NS.objects'].append(unassigned)
outer_objects[payload] = plistlib.dumps(inner, fmt=plistlib.FMT_BINARY)
data = plistlib.dumps(outer, fmt=plistlib.FMT_BINARY)
(root / 'electron/src/testing/native-shortcuts.synthetic.b64').write_text(base64.b64encode(data).decode() + '\n')
