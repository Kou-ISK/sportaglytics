import {useMemo,useSyncExternalStore} from 'react';
import {reportCommands} from '../domain/statisticalPush';
import type {CodeWindowLayout} from '../../../../../types/settings/coreTypes';
import type {WriterGroup} from './useWriterReferences';
const none=()=>undefined;
const idle=()=>none;

// Only the Report owner receives the list of allowed operations. A click
// carries a one-use token, never a script or target chosen by the renderer.
export function useStatisticalPush(layout:CodeWindowLayout|null, revision:number, group?:WriterGroup){
 const commands=useMemo(()=>layout?reportCommands(layout):[],[layout]);
 const watch=commands.length?group:undefined;
 const read=useMemo(()=>{
  if(!watch)return none;
  let previous=new Map(watch.read());
  previous.delete('main');
  return ()=>{
    const fresh=new Map(watch.read());
    fresh.delete('main');
    if(fresh.size!==previous.size||[...fresh].some(([k,v])=>previous.get(k)!==v))previous=fresh;
    return previous;
  };
 },[watch]);
 const writers=useSyncExternalStore(watch?.subscribe??idle,read);
 return useMemo(()=>{
  if(!writers||!commands.length)return;
  const tickets=new Map<string,()=>boolean>();
  const actions=commands.map(({id,op})=>{
    const matches=[...writers.values()].filter(w=>w.revision===revision&&w.layout.name===op.window);
    const writer=matches.length===1?matches[0]:undefined;
    if(!writer?.push?.(op,false))return {id,...op,ticket:undefined};
    const ticket=crypto.randomUUID();
    tickets.set(ticket,()=>read()===writers && writer.current() && !!writer.push?.(op,true));
    return {id,...op,ticket};
  });
  return {actions, run(ticket:string){
    const run=tickets.get(ticket);
    if (!run?.()) return false;
    tickets.delete(ticket);
    return true;
  }};
 },[commands,writers,read,revision]);
}
