"""Offline .SCVideo evidence only. No decode, import, alignment or external tools."""
from collections import Counter
from pathlib import Path
import json
import math
import struct
import sys


def check(ok):
    if not ok:
        raise ValueError('unsupported layout')


def read(f, offset, count, end):
    check(0 <= count <= 65536 and offset + count <= end)
    f.seek(offset)
    data = f.read(count)
    check(len(data) == count)
    return data


def atoms(f, region):
    pos, end = region
    result = {}
    for _ in range(4096):
        if pos == end:
            return result
        size, kind = struct.unpack('>I4s', read(f, pos, 8, end))
        header = 8
        if size == 1:
            size, = struct.unpack('>Q', read(f, pos + 8, 8, end))
            header = 16
        elif size == 0:
            size = end - pos
        check(header <= size <= end - pos)
        result.setdefault(kind, []).append((pos + header, pos + size))
        pos += size
    raise ValueError('atom limit')


def one(boxes, key):
    item, = boxes[key]
    return item


def movie(path):
    before = path.stat()
    with path.open('rb') as f:
        root = atoms(f, (0, before.st_size))
        check(b'moof' not in root)
        moov = atoms(f, one(root, b'moov'))
        check(b'mvex' not in moov)
        pos, end = one(moov, b'mvhd')
        version = read(f, pos, 1, end)[0]
        check(version in (0, 1))
        fmt = '>QQIQ' if version else '>IIII'
        created, _, scale, ticks = struct.unpack(fmt, read(f, pos + 4, struct.calcsize(fmt), end))
        check(scale and 0 < ticks < (1 << (64 if version else 32)) - 1)
        counts = Counter()
        check(len(moov[b'trak']) <= 32)
        for region in moov[b'trak']:
            track = atoms(f, region)
            media = atoms(f, one(track, b'mdia'))
            start, stop = one(media, b'hdlr')
            handler = read(f, start + 8, 4, stop)
            if handler == b'tmcd':
                counts['timecodeTracks'] += 1
            if handler != b'vide':
                continue
            counts['videoTracks'] += 1
            if b'edts' not in track:
                continue
            edits = atoms(f, one(track, b'edts'))
            p, e = one(edits, b'elst')
            ver, count = struct.unpack('>B3xI', read(f, p, 8, e))
            check(ver in (0, 1) and 0 < count <= 1024)
            layout = '>Qqi' if ver else '>Iii'
            data = read(f, p + 8, count * struct.calcsize(layout), e)
            check(p + 8 + len(data) == e)
            counts['videoEditLists'] += 1
            for i, (duration, media_time, rate) in enumerate(struct.iter_unpack(layout, data)):
                check(media_time >= -1)
                if duration and media_time == -1:
                    key = 'leadingEmpty' if i == 0 else 'trailingEmpty' if i == count - 1 else 'innerEmpty'
                    counts[key] += 1
                if rate != 65536:
                    counts['nonUnitRate'] += 1
        check(counts['videoTracks'] == 1)
    after = path.stat()
    check((before.st_ino, before.st_size, before.st_mtime_ns) ==
          (after.st_ino, after.st_size, after.st_mtime_ns))
    return created, ticks / scale, counts


def inspect(root):
    # Only regular local descendants of the explicitly selected folder.
    root = root.absolute()
    video = root / 'Video'
    check(root.suffix.lower() == '.scvideo' and video.resolve(strict=True) == video)
    folders = sorted(video.glob('Stream[0-9][0-9][0-9][0-9]'))
    check(1 <= len(folders) <= 8)
    totals = Counter(streams=len(folders))
    tracks = []
    for folder in folders:
        manifest = folder / 'stream.json'
        check(manifest.resolve(strict=True) == manifest and manifest.is_file())
        check(manifest.stat().st_size <= 1048576)
        raw = manifest.read_bytes()
        segments = json.loads(raw)['segments']
        check(isinstance(segments, list) and 1 <= len(segments) <= 128)
        parts = []
        for segment in segments:
            name, offset = segment['fileName'], segment['offset']
            check(isinstance(name, str) and name and name not in ('.', '..')
                  and '/' not in name and '\\' not in name and ':' not in name)
            check(type(offset) in (int, float) and math.isfinite(offset))
            path = folder / name
            check(path.resolve(strict=True) == path and path.is_file())
            created, duration, counts = movie(path)
            totals.update(counts)
            totals['segments'] += 1
            parts.append((created, duration, offset))
        check(raw == manifest.read_bytes())
        tracks.append(parts)
    # Creation time has whole-second precision. A match is only a necessary
    # consistency check under a hypothesis, never proof of recording time.
    for track in tracks:
        for i, (prev, current) in enumerate(zip(track, track[1:])):
            totals['boundaries'] += 1
            if not prev[0] or not current[0]:
                totals['missingCreation'] += 1
                continue
            elapsed = current[0] - prev[0]
            if elapsed <= 0:
                totals['nonAdvancingCreation'] += 1
            if abs(elapsed - prev[1]) <= 1:
                totals['contiguousConsistent'] += 1
            if current[2] >= 0 and abs(elapsed - prev[1] - current[2]) <= 1:
                totals['gapBeforeConsistent'] += 1
            if all(len(row) == len(track) for row in tracks):
                totals['parallelComparisons'] += 1
                longest = max(row[i][1] + row[i][2] for row in tracks)
                if abs(elapsed - (longest - prev[2] + current[2])) <= 1:
                    totals['stageDelayConsistent'] += 1
    return dict(totals)


if __name__ == '__main__':
    try:
        check(len(sys.argv) == 2)
        print(json.dumps(inspect(Path(sys.argv[1])), sort_keys=True))
    except (OSError, ValueError, KeyError, TypeError, OverflowError, RecursionError, RuntimeError, struct.error):
        raise SystemExit('SEGMENT_AUDIT_REJECTED') from None
