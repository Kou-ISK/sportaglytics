// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { decodedFrameCoversTime } from './decodedFrameCoversTime';

afterEach(() => vi.unstubAllGlobals());

it.each([
  [25.062499999999996, true],
  [25.0625, false],
  [25.062500000000004, false],
])(
  'checks the sub-microsecond seek against the exclusive 16 fps frame end at %s',
  (target, expected) => {
    vi.stubGlobal(
      'VideoFrame',
      class {
        timestamp = 25_000_000;
        duration = 62_500;
        close() {}
      },
    );
    expect(
      decodedFrameCoversTime(document.createElement('video'), 25, target),
    ).toBe(expected);
  },
);
