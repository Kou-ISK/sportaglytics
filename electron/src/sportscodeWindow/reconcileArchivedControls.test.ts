import { deepStrictEqual as equal, throws } from 'node:assert';
import { it } from 'vitest';
import type { CodeWindowLayout } from '../../../src/types/settings/coreTypes';
import { NativeLinkConflict, reconcileNativeDraft } from './reconcileNativeDraft';

function original(): CodeWindowLayout {
  return {
    id: 'native-example', name: 'Example', canvasWidth: 200, canvasHeight: 100,
    buttons: [{
      id: 'native-ref-7', name: 'Original', type: 'native',
      x: 0, y: 0, width: 80, height: 30,
      nativeOrigin: {
        ref: 7, kind: 0, role: 'code',
        shortcut: { keys: 'j', unmodifiedKeys: 'j', keyCode: 38, modifierFlags: 0 },
        sourceTiming: {
          customLeadEnabled: true, customLeadSeconds: 0.5,
          lagEnabled: false, lagReactive: false,
        },
        applyLabelBeforeDeactivations: false,
      },
    }],
    nativeDraft: {
      format: 'sportscode-edit-only-v1', links: [], defaultLeadSeconds: 0,
      offsetX: 0, offsetY: 0, fallbackRefs: [],
      omittedScriptFields: [], omittedWindowFields: [],
      omittedLinkFields: [], omittedButtonFields: [],
      archiveProfile: {
        schema: 1, envelope: 'unclassified', payload: 'raw',
        outerVersion: null, innerVersion: null, shapes: [], issues: [],
      },
    },
  };
}

function reopen(source: CodeWindowLayout, saved: CodeWindowLayout) {
  const result = reconcileNativeDraft(source, { version: 4, layout: saved });
  return JSON.parse(JSON.stringify(result)).layout as CodeWindowLayout;
}

it('recovers missing observations without replacing edits or mutating either input', () => {
  const source = original();
  const saved = original();
  const button = saved.buttons[0];
  button.name = 'Edited';
  button.x = 35;
  button.scriptSource = 'SHOW 3';
  button.nativeOrigin = { ref: 7, kind: 0, role: 'code' };
  const before = structuredClone(saved);
  const result = reopen(source, saved);
  equal(result.buttons[0], { ...button, nativeOrigin: source.buttons[0].nativeOrigin });
  equal(reopen(source, result), result);
  equal(saved, before);
  equal(source, original());
});

it('replaces stale fixed lag and removes a stale key even when the raw key is unreadable', () => {
  const source = original();
  const raw = source.buttons[0].nativeOrigin!;
  delete raw.shortcut;
  raw.shortcutReadStatus = 'unreadable';
  const saved = original();
  saved.buttons[0].nativeOrigin!.sourceTiming = { lagEnabled: true, lagSeconds: 4 };
  equal(reopen(source, saved).buttons, source.buttons);
  delete raw.shortcutReadStatus;
  delete raw.sourceTiming;
  equal(reopen(source, saved).buttons, source.buttons);
});

it('does not transfer a key or timing by matching the title or archive ref alone', () => {
  const saved = original();
  saved.buttons[0].id = 'replacement';
  saved.buttons[0].nativeOrigin = { ref: 7, kind: 0, role: 'code' };
  const origin = reopen(original(), saved).buttons[0].nativeOrigin!;
  equal(origin.shortcut, undefined);
  equal(origin.sourceTiming, undefined);
  equal(origin.scriptRegularExpression, 'unreadable');
});

it('retains the existing conflict check for changed order flags at a linked endpoint', () => {
  const source = original();
  source.nativeDraft!.links.push({ ref: 9, from: 7, to: 8, kind: 99, unresolved: true });
  const saved = structuredClone(source);
  saved.buttons[0].nativeOrigin!.applyLabelBeforeDeactivations = true;
  throws(() => reopen(source, saved), NativeLinkConflict);
});
