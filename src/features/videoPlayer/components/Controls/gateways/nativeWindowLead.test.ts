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

function fixture(name: string): Buffer {
  return Buffer.from(readFileSync(resolve(
    'electron/src/sportscodeWindow', name + '.synthetic.b64',
  ), 'utf8'), 'base64');
}

it.each([['zero-lead', 0], ['window-lead', .75]] as const)(
  'retains the direct window default and keeps button overrides on disk: %s',
  (name, seconds) => {
    const bytes = fixture(name);
    const original = Buffer.from(bytes);
    const fresh = makeNativeDraft(bytes, 'Synthetic');
    const copy = JSON.parse(JSON.stringify(createCodeWindowFilePayload(fresh.layout)));
    expect(isCodeWindowFilePayload(copy)).toBe(true);
    for (const layout of [fresh.layout, copy.layout]) {
      expect(layout.nativeDraft.defaultLeadSeconds).toBe(seconds);
      expect(layout.nativeDraft.omittedWindowFields).toEqual([]);
      const result = resolveRecordingLayout(layout);
      const buttons = result.layout!.buttons;
      expect(buttons[0].leadTimeSeconds).toBe(seconds);
      expect(nativeTimingHint(buttons[0])).toContain('ウィンドウ既定の開始前 ' + seconds);
      expect(buttons.slice(5).map(b => b.type)).toEqual(['label', 'label']);
      if (seconds === 0) {
        expect(result.unavailable.size).toBe(0);
        for (const b of buttons.slice(0, 5)) {
          expect(b.type).toBe('action');
          expect(b.leadTimeSeconds).toBe(0);
          expect(b.lagTimeSeconds).toBeUndefined();
          expect(b.extendOnRepeat).toBeUndefined();
          expect(b.recordingMode).toBeUndefined();
          expect(b.nativeOrigin?.shortcut).toBeDefined();
        }
      } else {
        expect(buttons[1].leadTimeSeconds).toBe(.5);
        expect(buttons[2].leadTimeSeconds).toBe(0);
        expect(result.unavailable.has(buttons[3].id)).toBe(true);
        expect(buttons[4]).toMatchObject({
          leadTimeSeconds: .75, lagTimeSeconds: 1, recordingMode: 'single-click', extendOnRepeat: true,
        });
      }
    }
    expect(bytes).toEqual(original);
    expect(copy.layout.buttons[0].nativeOrigin.sourceTiming.customLeadSeconds).toBe(0);
    expect(copy.layout.buttons[0].leadTimeSeconds).toBeUndefined();
    for (const invalid of [-1, null, Infinity, NaN, false, '0']) {
      copy.layout.nativeDraft.defaultLeadSeconds = invalid;
      expect(isCodeWindowFilePayload(copy)).toBe(false);
    }
  },
);

it('keeps malformed direct scalars unparsed while honoring independent custom lead', () => {
  // Only the direct default in this synthetic archive uses this double.
  const encoded = Buffer.alloc(9);
  encoded[0] = 0x23;
  encoded.writeDoubleBE(.75, 1);
  for (const invalid of [-1, Infinity, NaN, false]) {
    const bytes = fixture('window-lead');
    const offset = bytes.indexOf(encoded);
    expect(offset).toBeGreaterThan(0);
    expect(bytes.lastIndexOf(encoded)).toBe(offset);
    if (typeof invalid === 'boolean') bytes[offset] = 8;
    else bytes.writeDoubleBE(invalid, offset + 1);
    const { layout } = makeNativeDraft(bytes, 'Synthetic');
    expect(layout.nativeDraft?.defaultLeadSeconds).toBeUndefined();
    expect(layout.nativeDraft?.omittedWindowFields).toContain('m_defaultLeadTime');
    const view = resolveRecordingLayout(layout);
    expect(layout.buttons.map(b => view.unavailable.has(b.id))).toEqual([
      true, false, false, true, true, false, false,
    ]);
  }
});

it('does not guess missing enable flags from either a duration or a window default', () => {
  const { layout } = makeNativeDraft(fixture('window-lead'), 'Synthetic');
  const [a, b] = layout.buttons;
  delete a.nativeOrigin!.sourceTiming!.customLeadEnabled;
  delete a.nativeOrigin!.sourceTiming!.customLeadSeconds;
  b.nativeOrigin!.sourceTiming = { customLeadEnabled: false };
  const view = resolveRecordingLayout(layout);
  expect(view.unavailable.has(a.id)).toBe(true);
  expect(view.unavailable.has(b.id)).toBe(true);
});
