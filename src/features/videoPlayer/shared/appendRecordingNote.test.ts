import { expect, it } from 'vitest';
import { appendRecordingNote } from './appendRecordingNote';
import { appendRecording } from './appendRecording';

it('appends to a unique merge survivor, retaining prior notes and rejecting stale, renamed and ambiguous targets', () => {
  const entry = {
    id: 'prior',
    actionName: 'Run',
    memo: 'existing',
    startTime: 5,
    endTime: 9,
  };
  const later = { ...entry, id: 'later', startTime: 10, endTime: 12 };
  const { id, instances } = appendRecording(
    [entry, later],
    { ...entry, id: 'new', memo: '', startTime: 3, endTime: 6 },
    true,
  );
  expect(id).toBe('prior');
  const result = appendRecordingNote(instances, id, 'Run', 'added');
  expect(result).toEqual([
    { ...entry, startTime: 3, memo: 'existing\n\nadded' },
    later,
  ]);
  expect(appendRecordingNote(instances, 'new', 'Run', 'wrong')).toBeUndefined();
  expect(
    appendRecordingNote(instances, id, 'Changed', 'wrong'),
  ).toBeUndefined();
  expect(
    appendRecordingNote([...instances, entry], id, 'Run', 'wrong'),
  ).toBeUndefined();
  expect(instances[0].memo).toBe('existing');
});
