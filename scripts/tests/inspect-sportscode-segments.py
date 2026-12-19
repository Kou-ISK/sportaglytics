"""Two angles, different delays, a break, empty edits and no media decoding."""
from pathlib import Path
from struct import pack
import json
import runpy
import tempfile
import unittest

inspect = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'inspect-sportscode-segments.py'))['inspect']


def box(kind, data):
    return pack('>I4s', len(data) + 8, kind) + data


def track(role):
    return box(b'mdia', box(b'hdlr', bytes(8) + role))


def movie(version, time, length):
    mvhd = pack('>B3x', version) + pack('>QQIQ' if version else '>IIII', time, 0, 100, length * 100)
    entries = [(50, -1), (100, 0), (50, -1), (length * 100 - 200, 100)]
    elst = pack('>B3xI', version, len(entries)) + b''.join(
        pack('>Qqi' if version else '>Iii', d, t, 65536) for d, t in entries)
    video = track(b'vide') + box(b'edts', box(b'elst', elst))
    moov = box(b'mvhd', mvhd) + box(b'trak', video) + box(b'trak', track(b'tmcd'))
    return box(b'mdat', bytes(12)) + pack('>I4sQ', 1, b'moov', len(moov) + 16) + moov


class Audit(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / 'private.SCVideo'
        for n, start, duration, delay in [(0, 100, 10, 0), (1, 102, 4, 2)]:
            folder = self.root / 'Video' / ('Stream%04d' % n)
            folder.mkdir(parents=True)
            (folder / 'first.mov').write_bytes(movie(n, start, duration))
            (folder / 'second.mov').write_bytes(movie(n, 113, 5))
            (folder / 'stream.json').write_text(json.dumps({'segments': [
                {'fileName': 'first.mov', 'offset': delay},
                {'fileName': 'second.mov', 'offset': 3}]}))
        self.folder = folder

    def test_counts_not_alignment(self):
        before = {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        self.assertEqual(inspect(self.root), dict(
            streams=2, videoTracks=4, timecodeTracks=4, segments=4, videoEditLists=4,
            leadingEmpty=4, innerEmpty=4, boundaries=2, gapBeforeConsistent=1,
            parallelComparisons=2, stageDelayConsistent=2))
        self.assertEqual(before, {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()})

    def test_inconsistent_or_missing_clocks(self):
        (self.folder / 'second.mov').write_bytes(movie(1, 99, 5))
        self.assertEqual(inspect(self.root)['nonAdvancingCreation'], 1)
        self.assertEqual(inspect(self.root)['stageDelayConsistent'], 1)
        (self.folder / 'second.mov').write_bytes(movie(1, 0, 5))
        self.assertEqual(inspect(self.root)['missingCreation'], 1)

    def test_bad_atom(self):
        (self.folder / 'first.mov').write_bytes(pack('>I4s', 2, b'moov'))
        with self.assertRaises(ValueError):
            inspect(self.root)

    def test_escape(self):
        manifest = self.folder / 'stream.json'
        manifest.write_text(manifest.read_text().replace('first.mov', '../outside.mov'))
        with self.assertRaises(ValueError):
            inspect(self.root)


if __name__ == '__main__':
    unittest.main()
