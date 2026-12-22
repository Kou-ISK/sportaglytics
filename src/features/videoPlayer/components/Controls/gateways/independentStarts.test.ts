import { expect, it } from 'vitest';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

const doc: CodeWindowLayout = {
  id: 'd',
  name: 'Fixture',
  canvasWidth: 360,
  canvasHeight: 150,
  buttons: ['A', 'B', 'L'].map((id, i) => ({
    id,
    name: id,
    x: i * 100,
    y: 20,
    width: 85,
    height: 40,
    scriptIdentifier: id,
    ...(i !== 2
      ? { type: 'action' as const }
      : {
          type: 'label' as const,
          labelValue: 'original',
          scriptSource:
            'IF (BUTTON #"B" STATE = 1, RENAME "Live", RENAME "Quiet")',
        }),
  })),
  buttonLinks: [{ id: 'e', fromButtonId: 'A', toButtonId: 'B', type: 'start' }],
};
it('persists explicit starts with no stale state, rejects old version claims and missing receivers', () => {
  const file = JSON.parse(JSON.stringify(createCodeWindowFilePayload(doc)));
  expect(file.version).toBe(7);
  expect(isCodeWindowFilePayload(file)).toBe(true);
  for (const version of [1, 2, 3, 4, 5, 6])
    expect(isCodeWindowFilePayload({ ...file, version })).toBe(false);
  const view = (ids: string[]) =>
    resolveRecordingLayout(file.layout, ids).layout?.buttons[2].labelValue;
  expect(view([])).toBe('Quiet');
  expect(view(['B'])).toBe('Live');
  expect(view(['A'])).toBe('Quiet');
  expect(file.layout.buttons[2].labelValue).toBe('original');
  file.layout.buttonLinks[0].fromButtonId = 'absent';
  expect(isCodeWindowFilePayload(file)).toBe(false);
  expect(resolveRecordingLayout(file.layout, ['B']).unavailable.has('L')).toBe(
    true,
  );
});
it('never turns a legacy copy edge into a readable linked state', () => {
  const legacy = {
    ...doc,
    buttonLinks: doc.buttonLinks?.map((l) => ({
      ...l,
      type: 'activate' as const,
    })),
  };
  expect(createCodeWindowFilePayload(legacy).version).toBe(3);
  expect(resolveRecordingLayout(legacy, ['B']).unavailable.has('L')).toBe(true);
});
it('rejects unknown, incomplete and invalid timing on a v7 endpoint', () => {
  for (const bad of [
    { recordingMode: 'future' },
    { recordingMode: 'single-click' },
    { lagTimeSeconds: -1 },
    { leadTimeSeconds: '2' },
  ]) {
    const file = createCodeWindowFilePayload(doc);
    Object.assign(file.layout.buttons[1], bad);
    expect(isCodeWindowFilePayload(file)).toBe(false);
  }
});
