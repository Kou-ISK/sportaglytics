import { expect, it } from 'vitest';
import type { RecordingChord } from '../../../types/settings/archivedRecordingShortcut';
import { reservedRecordingKey } from './recordingKeyOwnership';

const chord = (
  code: string,
  changes: Partial<RecordingChord> = {},
): RecordingChord => ({
  code,
  key: 'j',
  ctrlKey: false,
  shiftKey: false,
  metaKey: false,
  altKey: false,
  ...changes,
});

it('leaves focus traversal, menu and OS input with the current owner', () => {
  for (const platform of ['MacIntel', 'Win32']) {
    expect(reservedRecordingKey(chord('Tab'), platform)).toBeDefined();
    expect(
      reservedRecordingKey(chord('Tab', { shiftKey: true }), platform),
    ).toBeDefined();
    expect(reservedRecordingKey(chord('KeyJ'), platform)).toBeUndefined();
    expect(reservedRecordingKey(chord('F8'), platform)).toBeUndefined();
  }
  for (const key of [
    chord('KeyS', { metaKey: true }),
    chord('Digit4', { metaKey: true, shiftKey: true }),
    chord('Space', { ctrlKey: true }),
  ])
    expect(reservedRecordingKey(key, 'MacIntel')).toBeDefined();
  for (const key of [
    chord('KeyS', { ctrlKey: true }),
    chord('KeyJ', { metaKey: true }),
    chord('F4', { altKey: true }),
  ])
    expect(reservedRecordingKey(key, 'Win32')).toBeDefined();
  expect(
    reservedRecordingKey(chord('KeyJ', { metaKey: true }), 'MacIntel'),
  ).toBeUndefined();
  expect(
    reservedRecordingKey(chord('KeyS', { ctrlKey: true }), 'MacIntel'),
  ).toBeUndefined();
});
