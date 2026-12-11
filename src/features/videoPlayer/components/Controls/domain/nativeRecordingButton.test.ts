import { describe, expect, it } from 'vitest';
import { nativeRecordingTiming } from './nativeRecordingButton';

const fixed = {
  customLeadEnabled: true,
  customLeadSeconds: 1.25,
  lagEnabled: true,
  lagSeconds: 1.5,
  lagReactive: false,
};
describe('native code button timing', () => {
  it('uses the existing media-time recording mode', () => {
    expect(nativeRecordingTiming(fixed)).toEqual({
      leadTimeSeconds: 1.25,
      lagTimeSeconds: 1.5,
      recordingMode: 'single-click',
      extendOnRepeat: false,
    });
    expect(nativeRecordingTiming({ ...fixed, lagEnabled: false })).toEqual({
      leadTimeSeconds: 1.25,
    });
    expect(
      nativeRecordingTiming({ ...fixed, customLeadEnabled: false }),
    ).toBeNull();
    expect(
      nativeRecordingTiming({
        ...fixed,
        lagEnabled: false,
        customLeadEnabled: false,
      }),
    ).toEqual({});
  });
  it.each([
    { lagReactive: true },
    { lagReactive: undefined },
    { lagSeconds: undefined },
    { lagSeconds: 0 },
    { lagSeconds: -1 },
    { lagSeconds: Infinity },
    { customLeadSeconds: -1 },
    { customLeadEnabled: undefined },
  ])('keeps unsupported timing inactive', (overrides) => {
    expect(nativeRecordingTiming({ ...fixed, ...overrides })).toBeNull();
  });
});
