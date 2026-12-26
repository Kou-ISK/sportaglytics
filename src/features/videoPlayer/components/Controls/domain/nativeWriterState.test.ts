import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { resolveRecordingLayout } from './nativeRecordingEdges';

const bytes = Buffer.from(readFileSync(
  'electron/src/sportscodeWindow/writer-state.synthetic.b64', 'utf8',
), 'base64');

function draft() {
  const file: unknown = JSON.parse(JSON.stringify(makeNativeDraft(bytes, 'Synthetic')));
  if (!isCodeWindowFilePayload(file)) throw Error('invalid working file');
  const { layout } = file;
  const get = (id: string) => layout.buttons.find(b => b.scriptIdentifier === id)!;
  const id = (key: string) => get(key).id;
  return { layout, get, id };
}

it('certifies each writer before exposing its state, independent of archive order', () => {
  const { layout, id } = draft();
  for (let order = 0; order < 2; order++) {
    layout.buttons.reverse();
    const snapshot = JSON.stringify(layout);
    const active = resolveRecordingLayout(layout, [id('origin_1'), id('reader')]);
    expect([...active.unavailable]).toEqual([]);
    expect(active.statuses.get(id('origin_1'))).toMatchObject({
      effects: { presentation: { color: 'rgb(0, 204, 102)', output: 'Open' },
        activationRules: [{ requires: [{buttonId:id('phase')}] }] },
    });
    expect(active.statuses.get(id('outcome'))).toMatchObject({
      effects: { activationRules: [{ requires: [
        {byName:true, buttonId:id('reader')}, {buttonId:id('origin_1')},
      ] }] },
    });
    expect(active.output.get(id('status'))).toBe('1');
    expect(resolveRecordingLayout(layout).output.get(id('status'))).toBe('0');
    expect(JSON.stringify(layout)).toBe(snapshot);
  }
});

it.each(['cycle','script','duplicate','alias','palette','timing','opaque','missing'])(
  'rejects a whole dependent chain including its negative STATE guard for %s', fault => {
    const { layout, get, id } = draft();
    const first = get('origin_1');
    if (fault === 'cycle') first.scriptSource = first.scriptSource!.replace('"phase"', '"reader"');
    if (fault === 'script') first.scriptSource += '\nUNKNOWN';
    if (fault === 'duplicate') get('green').name = first.name;
    if (fault === 'alias') first.scriptSource = first.scriptSource!.replace('($this_button)', '"Build up"');
    if (fault === 'palette') get('green').scriptSource = 'UNKNOWN';
    if (fault === 'timing') first.nativeOrigin!.sourceTiming = {lagEnabled:true,lagSeconds:1};
    if (fault === 'opaque') layout.nativeDraft!.links.push({
      from: first.nativeOrigin!.ref, to: get('green').nativeOrigin!.ref,
      ref: 1501, kind: 1, unresolved: false,
    });
    if (fault === 'missing') first.scriptSource = first.scriptSource!.replace('"phase"', '"absent"');
    for (const ids of [[], [first.id]]) {
      const view = resolveRecordingLayout(layout, ids);
      for (const key of ['origin_1','reader','outcome','status']) {
        expect(view.unavailable.has(id(key)), key).toBe(true);
        expect(view.statuses.get(id(key))).not.toHaveProperty('effects.activationRules');
      }
      expect(view.recordingRoutes?.has(id('restart'))).toBe(true);
    }
  },
);

it('rebinds a shared label only as a complete, unambiguous set of immediate DOWNs', () => {
  for (const fault of ['none','before','slot','stop','unknown','duplicate','delay','owner']) {
    const { layout, get, id } = draft();
    const common = get('common');
    if (fault === 'before') common.nativeOrigin!.applyLabelBeforeDeactivations = true;
    if (fault === 'slot') get('fast').nativeOrigin!.secondaryName = 'Kind';
    if (fault === 'stop') common.scriptSource = common.scriptSource!.replace('DOWN', 'UP');
    if (fault === 'unknown') common.scriptSource += '\nUNKNOWN';
    if (fault === 'duplicate') get('green').name = get('restart').name;
    if (fault === 'delay') common.scriptSource += ' WITH DELAY 1';
    if (fault === 'owner') get('restart').scriptSource = 'UNKNOWN';
    const view = resolveRecordingLayout(layout);
    const route = (key: string) => view.recordingRoutes?.get(id(key));
    if (fault === 'none') {
      expect(route('phase')).toMatchObject({ effect:'activate-label',targetId:common.id });
      expect(route('restart')).toMatchObject({
        effect:'activate-label',targetId:common.id, additionalTargetIds:[id('fast')],
      });
    } else {
      expect(view.unavailable.has(common.id), fault).toBe(true);
      expect(route('phase'), fault).toBeUndefined();
      const restart = route('restart');
      if (restart && 'targetId' in restart) expect(restart.targetId, fault).not.toBe(common.id);
    }
  }
});
