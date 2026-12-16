"""Recheck the public Hudl diagrams against exact archives; never run scripts."""
import argparse
from hashlib import sha256
from pathlib import Path
import runpy

reader = runpy.run_path(str(Path(__file__).with_name('inspect-sportscode-window.py')))
require = reader['require']

# Only this offline evidence check is sample-specific. No app imports it.
SAMPLES = {
    'basicplaytype': ('0758d9185d341b60722bc6f34a991eb9665f28a3e342388b1b0dcced3e89cb67', 15, 0, 9),
    'Passing_Matrix': ('91d96f90f2a2906f1fd41c47e8760c7202e05070000d05b0fa811fa5a32f8178', 10, 5, 11),
    'Basic-Pick-and-Roll': ('9a9a90c095981214b9727b41ab56574058284a45044ce48958596df5018e4f90', 5, 1, 0),
    'Synergy-Pick-and-Rolls': ('57fb6b4b3ede9e9d8d03358028009ae78899eea3acfb73c080145d61c286c33b', 45, 40, 0),
}
FIGURES = {
    'sportscode-building-blocks-image-1.jpg': 'e933759c52578217b7c9b95678f88efdbd6d27f6455a0b8f89ba5ef1502da244',
    'codewindow.png': 'c70ddf6b6a296f2565ec30e83e62a65a1dc903fce0149002753cd1841302ee8a',
}


def pinned(path, digest):
    with path.open('rb') as stream:
        data = stream.read(reader['FILE_LIMIT'] + 1)
    require(sha256(data).hexdigest() == digest, f'unrecognized bytes: {path.name}')
    return data


def position(button, objects):
    frame = reader['obj'](button['m_frame.cg'], objects, dict)
    rect = {objects[k.data]: objects[v.data]
            for k, v in zip(frame['NS.keys'], frame['NS.objects'])}
    return rect['X'], rect['Y']


def diagram(sample):
    # Manually transcribed by row and column, not by the repeated captions.
    # Coordinates are archive frame origins, not screenshot pixels.
    if sample == 'basicplaytype':
        for x, base in [(25, 25), (285, 285), (545, 544)]:
            for offset in (0, 59, 118):
                yield (base + offset, 282), (x, 168), 1, 'green-up', False
    elif sample == 'Passing_Matrix':
        columns = (14, 166, 320, 474)
        for x in columns:
            yield (x, 68), (x, 15), 1, 'green-up', True
            yield (x, 68), (166, 124), 1, 'green-down', False
        for left, right in zip(columns, columns[1:]):
            # The order here checks the raw record only. No visible arrowhead.
            yield (left, 68), (right, 68), 0, 'purple-no-arrow', False


def compare(sample, data, counts):
    window = reader['inspect_window'](data)
    top, objects = reader['open_window_archive'](data)
    buttons = window['buttons']
    scripts = sum(bool(b.get('scriptSource')) for b in buttons)
    require(not window['issues'] and (len(buttons), scripts, len(window['links'])) == counts,
            f'{sample}: unexpected structure')
    rows = [f'{sample}: {len(buttons)} buttons, {scripts} scripts, {len(window["links"])} edges']
    if not window['links']:
        return rows

    by_position = {}
    for button in buttons:
        uid = int(button['objectKey'])
        xy = position(objects[uid], objects)
        require(xy not in by_position, 'ambiguous frame')
        by_position[xy] = uid

    refs = reader['collection'](top['m_codeButtonLinks'], objects, reader['MAX_LINKS'])
    pending = {ref.data: (int(edge['fromObjectKey']), int(edge['toObjectKey']), edge['kindCode'])
               for ref, edge in zip(refs, window['links'])}
    require(len(pending) == len(refs), 'duplicate link record')
    for start, end, kind, visual, before in diagram(sample):
        src, dst = by_position[start], by_position[end]
        matches = [key for key, edge in pending.items() if edge == (src, dst, kind)]
        require(len(matches) == 1, f'{sample}: mismatch at {start} to {end}')
        key = matches[0]
        del pending[key]
        source, target = objects[src], objects[dst]
        require(source['m_applyLabelBeforeDeactivations'] is False and
                target['m_applyLabelBeforeDeactivations'] is before, 'order flag mismatch')
        rows.append(f'  link={key} raw={src}{start} -> {dst}{end} '
                    f'kinds={source["m_codeButtonType"]}/{kind}/{target["m_codeButtonType"]} '
                    f'figure={visual} targetBefore={before}')
    require(not pending, 'extra edges')
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    root = parser.parse_args().directory
    rows = []
    for name, digest in FIGURES.items():
        pinned(root / name, digest)
    for sample, (digest, buttons, scripts, links) in SAMPLES.items():
        data = pinned(root / (sample + '.CWcode2SC'), digest)
        rows.extend(compare(sample, data, (buttons, scripts, links)))
    print(*rows, sep='\n')
    print('Manual diagram reference only; save version unknown; behavior not verified.')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError) as error:
        raise SystemExit(str(error)) from None
