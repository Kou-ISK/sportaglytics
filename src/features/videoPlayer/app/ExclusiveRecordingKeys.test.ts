// @vitest-environment jsdom
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { renderHook, act } from '@testing-library/react';
import { expect, it } from 'vitest';
import { readFamily } from '../../../../electron/src/sportscodeWindow/recordingProfile';
import { useCodeWindowRecordingKeys } from './useCodeWindowRecordingKeys';
import {
  bindDirect,
  planDirect,
  presentDirect,
  withChanges,
  type Plan,
} from '../components/Controls/domain/nativeLinks/direct';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';

it('uses the assigned recording key once per interval, including a lag extension and a working shortcut override', () => {
  const folder = mkdtempSync(join(tmpdir(), 'cw-keys-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B',
      'scripts/tests/synthetic-links.py',
      folder,
    ]);
    const original = readFamily(
      readFileSync(join(folder, 'ownLag')),
      'Key test',
    );
    const copy = structuredClone(original);
    copy.buttons[0].workingShortcut = { key: 'Shift+U', show: true };
    const direct = bindDirect(original, copy)!;
    let time = 5;
    let sessions: Plan['opening'] = {};
    const events: Plan[] = [];
    const hook = renderHook(() => {
      const active = Object.values(sessions).map((s) => s.source!.buttonId);
      const projection = presentDirect(
        resolveRecordingLayout(copy, active, undefined, [], [], direct),
        direct,
        active,
        sessions,
      );
      return useCodeWindowRecordingKeys(
        projection.layout?.buttons.filter(
          (b) => !projection.unavailable.has(b.id),
        ),
        [],
        (button) => {
          const plan = planDirect(
            direct.session,
            { time, scope: 'owner', id: button.id, sessions, labels: {} },
            new Map(),
          )!;
          events.push(plan);
          sessions = withChanges(sessions, plan.prior);
          for (const row of plan.prior)
            if (row.end !== undefined) delete sessions[row.name];
          sessions = withChanges(sessions, plan.added, plan.opening);
        },
        false,
      );
    });
    try {
      const press = (key: string, shiftKey = false) => {
        act(() => {
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              key,
              code: 'Key' + key.toUpperCase(),
              shiftKey,
              cancelable: true,
            }),
          );
        });
        hook.rerender();
      };
      press('a');
      expect(events).toHaveLength(0);
      press('U', true);
      expect(sessions.A.automatic?.deadline).toBe(8);

      const originalNote = sessions.A.liveNote;
      expect(sessions.A.trackedLabels?.map((l) => l.name)).toEqual(['Unit 0']);
      time = 7;
      press('U', true);
      expect(events.at(-1)?.added).toEqual([]);
      expect(sessions.A.automatic?.deadline).toBe(10);
      expect(sessions.A.liveNote?.id).toBe(originalNote?.id);
      expect(sessions.A.trackedLabels).toHaveLength(1);
      time = 11;
      press('U', true);
      expect(events.at(-1)?.prior[0].end).toBe(10);
      expect(sessions.A.liveNote?.id).not.toBe(originalNote?.id);
      expect(sessions.A.trackedLabels?.map((l) => l.name)).toEqual(['Unit 0']);
      time = 12;
      press('b');
      expect(sessions.A).toBeUndefined();
      expect(sessions.B.trackedLabels?.map((l) => l.name)).toEqual(['Unit 1']);
    } finally {
      hook.unmount();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
