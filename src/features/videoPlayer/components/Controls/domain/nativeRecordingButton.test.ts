import { describe, expect, it } from 'vitest';
import {
  nativeRecordingTiming,
  nativeTimingHint,
  projectNativeRecordingButton,
} from './nativeRecordingButton';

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
  it('restarts the explicit lag on a second activation only for an enabled lag', () => {
    expect(nativeRecordingTiming({ ...fixed, lagReactive: true })).toEqual({
      leadTimeSeconds: 1.25,
      lagTimeSeconds: 1.5,
      recordingMode: 'single-click',
      extendOnRepeat: true,
    });
  });
  it('keeps a dormant repeat flag but never creates a deadline or extends a manual interval', () => {
    const timing = { ...fixed, lagReactive: true, lagEnabled: false };
    expect(nativeRecordingTiming(timing)).toEqual({ leadTimeSeconds: 1.25 });
    expect(nativeRecordingTiming({ ...timing, customLeadEnabled: false })).toStrictEqual({});
    expect(nativeRecordingTiming({ ...timing, customLeadSeconds: 0 })).toStrictEqual({ leadTimeSeconds: 0 });
    expect(nativeRecordingTiming({ ...timing, lagEnabled: undefined })).toBeNull();
    expect(nativeRecordingTiming({ ...timing, customLeadEnabled: undefined })).toBeNull();
    expect(nativeRecordingTiming({ lagReactive: true, lagEnabled: false })).toBeNull();
    expect(nativeRecordingTiming({ lagReactive: true })).toBeNull();
  });
  it.each([
    { lagReactive: true, customLeadEnabled: false },
    { lagReactive: true, lagSeconds: 0 },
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

describe('timing declarations in a working document', () => {
  it.each([
    { lagSeconds: 1.5 },
    { lagSeconds: 0, lagReactive: false },
    { customLeadEnabled: false, lagSeconds: 1.5 },
    { customLeadSeconds: 2, lagEnabled: false },
    { customLeadEnabled: true, customLeadSeconds: 0, lagSeconds: 3 },
  ])(
    'does not silently turn an unclassified time into a manual code %j',
    (timing) => {
      expect(nativeRecordingTiming(timing)).toBeNull();
    },
  );

  it('keeps explicitly disabled values and legacy buttons manual', () => {
    expect(nativeRecordingTiming()).toEqual({});
    expect(
      nativeRecordingTiming({
        customLeadEnabled: false,
        customLeadSeconds: 8,
        lagEnabled: false,
        lagSeconds: 6,
      }),
    ).toEqual({});
  });

  it('distinguishes a declared zero lead from an unspecified lead in the runtime hint', () => {
    const projected = projectNativeRecordingButton(
      {
        id: 'a',
        name: 'Phase',
        type: 'native',
        x: 0,
        y: 0,
        width: 90,
        height: 40,
        leadTimeSeconds: 3,
        lagTimeSeconds: 5,
        recordingMode: 'single-click',
        nativeOrigin: {
          ref: 2,
          kind: 0,
          role: 'code',
          sourceTiming: {
            customLeadEnabled: true,
            customLeadSeconds: 0,
            lagEnabled: false,
          },
        },
      },
      new Set(),
      false,
    );
    if (typeof projected === 'string') throw new Error(projected);
    expect(nativeTimingHint(projected)).toBe('開始前 0 秒、再押下で終了');
    expect(projected.lagTimeSeconds).toBeUndefined();
  });
});
