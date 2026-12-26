// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {act,renderHook} from '@testing-library/react';
import {createWriterGroup} from './useWriterReferences';
import {useStatisticalPush} from './useStatisticalPush';
import {statisticalPush,pushRecipient} from '../domain/statisticalPush';
import type {CodeWindowLayout} from '../../../../../types/settings/coreTypes';

const frame={x:0,y:0,width:80,height:40};
const layout:CodeWindowLayout={name:'Record',id:'doc',canvasWidth:400,canvasHeight:200,
 buttons:[{...frame,type:'action',id:'go',name:'Attack'},{...frame,type:'label',id:'tag',name:'Won'}]};
const command='PUSH BUTTON "Attack" DOWN IN WINDOW "Record"';
const report:CodeWindowLayout={...layout,name:'Stats',buttons:[
 {...frame,type:'inactive',id:'inc',name:'Start',scriptSource:command}
]};

it('applies named DOWN and UP idempotently and never requests UP on labels',()=>{
 const read=(s:string,active:string[]=[])=>pushRecipient(statisticalPush(s)!,layout,layout,active,new Set());
 expect(read(command)?.id).toBe('go');
 expect(read(command,['go'])).toBeUndefined();
 const end=command.replace('DOWN','UP');
 expect(read(end,['go'])?.id).toBe('go');
 expect(read(end)).toBeUndefined();
 expect(read(end.replace('Attack','Won'),['go'])).toBeUndefined();
 expect(read(command.replace('Attack','Won'),['go'])?.id).toBe('tag');
 expect(statisticalPush(command+'\nEXIT')).toBeUndefined();
 expect(statisticalPush('PUSH BUTTON "Attack" DOWN')).toBeUndefined();
 const doubled={...layout,buttons:[...layout.buttons,{...layout.buttons[0],id:'alias'}]};
 expect(pushRecipient(statisticalPush(command)!,doubled,doubled,[],new Set())).toBeUndefined();
});

it('isolates duplicate names, recording epochs and replaced writers and never fires during render',()=>{
 const group=createWriterGroup();
 const fire=vi.fn();
 const pub={owner:'a',caption:'a',layout,revision:1,values:()=>undefined,current:()=>true,
  push:(_op:unknown,commit:boolean)=>{if(commit)fire();return true;}};
 group.publish('one',pub);
 const f=renderHook(()=>useStatisticalPush(report,1,group));
 const action=()=>f.result.current!;
 const first=action();
 expect(fire).not.toHaveBeenCalled();
 expect(first.run(first.actions[0].ticket!)).toBe(true);
 expect(first.run(first.actions[0].ticket!)).toBe(false);
 act(()=>group.publish('two',{...pub,owner:'b'}));
 expect(action().actions[0].ticket).toBeUndefined();
 act(()=>group.publish('one'));
 const old=action();
 act(()=>group.publish('two',{...pub,revision:2}));
 expect(old.run(old.actions[0].ticket!)).toBe(false);
 expect(action().actions[0].ticket).toBeUndefined();
 expect(fire).toHaveBeenCalledTimes(1);
 f.unmount();
});
