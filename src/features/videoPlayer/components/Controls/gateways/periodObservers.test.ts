import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { applyPassiveLabels } from '../domain/passiveLabels';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

function session(buttonId: string, scope = 'own'): ActiveRecordingSession {
  return {
    source: { buttonId, scope }, teamName: '', startTime: 1,
    leadTimeSeconds: 0, lagTimeSeconds: 0, activateTargets: [], activateTargetColors: {},
  };
}

it('requires independent witnesses and reads the switch and Code together after a cold read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'guarded-labels-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3',
      ['-B', 'scripts/tests/synthetic-links.py', dir]);
    const read = (file: string) => makeNativeDraft(readFileSync(join(dir, file)), 'Synthetic').layout;
    const layout = read('joinedPeriods');
    const wire: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
    if (!isCodeWindowFilePayload(wire)) throw Error('expected working copy');
    for (const doc of [layout, wire.layout]) {
      const id = (key: string) => doc.buttons.find(b => b.scriptIdentifier === key)!.id;
      const code = id('source'), toggle = id('p1'), other = doc.buttons[1].id;
      expect(resolveRecordingLayout(doc).passive).toBeUndefined();
      const view = resolveRecordingLayout(doc, [], undefined, [], [], true);
      expect(view.actions?.switches.has(toggle)).toBe(true);
      expect(view.passive?.programs.has(id('stage'))).toBe(true);
      expect(view.unavailable.has(id('stage'))).toBe(true);
      const apply = (rows: Record<string, ActiveRecordingSession>, held: string[]) =>
        applyPassiveLabels(view.passive, rows, 'own', 3, held, view.unavailable);
      const base = {
        b: session(other), foreign: session(code, 'elsewhere'),
        blocked: { ...session(other), labelGate: 'blocked' as const },
        expired: { ...session(code), automatic: { deadline: 3, duration: 2, extendOnRepeat: false } },
      };
      const both = { ...base, a: session(code) };
      const activeOnly = apply(both, []);
      expect(activeOnly.a.trackedLabels?.map(t => t.name)).toEqual(['Yes']);
      const early = apply(base, [toggle, code]);
      expect(early.b.trackedLabels?.map(t => t.name)).toEqual(['Early']);
      const switchedFirst = apply({ ...early, a: session(code) }, [toggle]);
      const codeFirst = apply(activeOnly, [toggle]);
      for (const result of [switchedFirst, codeFirst]) {
        for (const key of ['a', 'b']) {
          expect(result[key].trackedLabels?.map(t => t.name).sort()).toEqual(['Early', 'Match', 'Yes']);
        }
        for (const key of ['blocked', 'expired', 'foreign'])
          expect(result[key].trackedLabels).toBeUndefined();
        expect(apply(result, [toggle])).toEqual(result);
      }
    }
    const missing = resolveRecordingLayout(read('unboundPeriods'), [], undefined, [], [], true);
    expect(missing.passive).toBeUndefined();
    expect(missing.actions?.switches.size ?? 0).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('reopens a grouped observer without using a branch to infer a missing switch',()=>{
 const dir=mkdtempSync(join(tmpdir(),'grouped-'));
 try{
   execFileSync(process.platform==='win32'?'python':'python3',['-B','scripts/tests/synthetic-links.py',dir]);
   const raw=(file:string)=>makeNativeDraft(readFileSync(join(dir,file)),'Group').layout;
   const layout=raw('eitherPeriod');
   const copy:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
   if(!isCodeWindowFilePayload(copy))throw Error('reopen');
   for(const current of [layout,copy.layout]){
     const id=(label:string)=>current.buttons.find(b=>b.scriptIdentifier===label)!.id;
     for(let bits=0;bits<8;bits++){
       const held=['p1','p2'].filter((_,i)=>bits&(1<<i)).map(id);
       const view=resolveRecordingLayout(current,held,undefined,[],[],true);
       expect(view.passive?.toggles?.size).toBe(2);
       const rows={other:session(current.buttons[1].id),...((bits&4)?{trigger:session(id('source'))}:{})};
       const next=applyPassiveLabels(view.passive,rows,'own',2,held,view.unavailable);
       const matches=next.other.trackedLabels?.filter(t=>t.trackingId==='match')??[];
       expect(matches).toHaveLength((bits&4)&&(bits&3)?1:0);
       expect(applyPassiveLabels(view.passive,next,'own',3,held,view.unavailable)).toEqual(next);
     }
   }
   for (const order of ['codeFirst', 'codeLast']) {
     const doc = raw(order);
     const id = (key:string)=>doc.buttons.find(b=>b.scriptIdentifier===key)!.id;
     for(let bits=0;bits<4;bits++){
       const held=bits&1?[id('p1')]:[];
       const view=resolveRecordingLayout(doc,held,undefined,[],[],true);
       expect(view.passive?.toggles?.size).toBe(2);
       const rows={trigger:session(id('source')),...((bits&2)?{other:session(id('second'))}:{})};
       const next=applyPassiveLabels(view.passive,rows,'own',2,held,view.unavailable);
       expect(next.trigger.trackedLabels?.filter(t=>t.trackingId==='match')).toHaveLength(bits?1:0);
     }
   }
   const missing=resolveRecordingLayout(raw('missingPeriod'),[],undefined,[],[],true);
   expect(missing.passive).toBeUndefined();
   expect(missing.actions?.switches.size??0).toBe(0);
 }finally{
   rmSync(dir,{force:true,recursive:true});
 }
});
