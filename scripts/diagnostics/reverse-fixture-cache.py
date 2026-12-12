"""Set and measure the residency of only the generated Linux video fixture."""
import ctypes
import mmap
import os
from pathlib import Path
import sys

root = Path(os.environ['RUNNER_TEMP']).resolve()
fixture = root / 'synthetic-reverse-cache' / '150min.mp4'
mode = sys.argv[1]
assert sys.platform == 'linux' and fixture.resolve() == fixture
assert mode in ('cold', 'warm', 'observe')
with fixture.open('rb') as stream:
    if mode == 'cold':
        os.fsync(stream.fileno())
        os.posix_fadvise(stream.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
    if mode == 'warm':
        while stream.read(8 * 1024 * 1024):
            pass
    with mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_COPY) as region:
        pages = (len(region) + mmap.PAGESIZE - 1) // mmap.PAGESIZE
        vector = (ctypes.c_ubyte * pages)()
        address = ctypes.addressof(ctypes.c_char.from_buffer(region))
        kernel = ctypes.CDLL(None, use_errno=True)
        if kernel.mincore(ctypes.c_void_p(address), ctypes.c_size_t(len(region)), vector):
            raise OSError(ctypes.get_errno(), 'mincore')
        resident = sum(byte & 1 for byte in vector)
        print(f'RESIDENCY {mode} {resident}/{pages} pages', flush=True)
        if mode == 'cold' and resident != 0:
            raise RuntimeError('cold fixture has resident pages before launch')
        if mode == 'warm' and resident != pages:
            raise RuntimeError('warm fixture has missing pages before launch')
