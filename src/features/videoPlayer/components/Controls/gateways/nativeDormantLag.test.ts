import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { nativeTimingHint } from '../domain/nativeRecordingButton';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

it.each(['dormant-lag', 'unread-lead'])(
  'keeps dormant Lag distinct from a missing flag or inherited lead across reopen: %s',
  (name) => {
    const bytes = Buffer.from(readFileSync(resolve(
      'electron/src/sportscodeWindow', name + '.synthetic.b64',
    ), 'utf8'), 'base64');
    const source = Buffer.from(bytes);
    const draft = makeNativeDraft(bytes, 'Any title');
    const first = draft.layout.buttons[0];
    expect(first.nativeOrigin?.sourceTiming).toEqual({
      customLeadEnabled: false, customLeadSeconds: 0,
      lagEnabled: false, lagSeconds: 1, lagReactive: true,
    });
    expect(first.nativeOrigin?.scriptRegularExpression).toBeUndefined();
    const unknown = name === 'unread-lead';
    expect(draft.layout.nativeDraft?.omittedWindowFields).toEqual(unknown ? ['m_defaultLeadTime'] : []);
    const original = structuredClone(draft);
    const persisted = JSON.parse(JSON.stringify(createCodeWindowFilePayload(draft.layout)));
    if (!isCodeWindowFilePayload(persisted)) throw new Error('Invalid working copy');
    for (const layout of [draft.layout, persisted.layout]) {
      const view = resolveRecordingLayout(layout);
      const projected = view.layout!.buttons;
      expect(projected.map(b => view.unavailable.has(b.id))).toEqual([
        unknown, false, false, true, true, false, false,
      ]);
      if (unknown) {
        expect(view.nativeIssues.get(first.id)).toContain('ウィンドウの開始前時間');
      } else {
        expect(nativeTimingHint(projected[0])).toContain('既定の開始前時間は不明');
        expect(projected[0].leadTimeSeconds).toBeUndefined();
      }
      expect(projected[1].leadTimeSeconds).toBe(.5);
      expect(projected[2].leadTimeSeconds).toBe(0);
      for (const b of projected.slice(unknown ? 1 : 0, 3)) {
        expect(b.type).toBe('action');
        expect(b.extendOnRepeat).toBeUndefined();
        expect(b.lagTimeSeconds).toBeUndefined();
        expect(b.recordingMode).toBeUndefined();
      }
      expect(view.nativeIssues.get(projected[3].id)).toContain('自動終了の有効・無効が不明');
      expect(projected[5]).toMatchObject({ type: 'label', name: 'Zone', labelValue: 'Inside' });
      expect(layout.buttons.map(b => b.nativeOrigin?.sourceTiming))
        .toEqual(original.layout.buttons.map(b => b.nativeOrigin?.sourceTiming));
    }
    expect(draft).toEqual(original);
    expect(bytes).toEqual(source);
  },
);
