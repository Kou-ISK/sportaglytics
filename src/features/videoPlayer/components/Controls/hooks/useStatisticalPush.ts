import type { StatisticalOperation } from '../../../../../types/ipc/codingPanelWindow';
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
 const focus = commands.some(c => c.op.window === undefined) ? watch : undefined;
 const front = useSyncExternalStore(focus?.observeFocus ?? idle, focus?.foreground ?? none);
 return useMemo(()=>{
  if(!writers||!commands.length)return;
  const tickets=new Map<string,()=>boolean>();
  const actions = commands.map(({id, op}): StatisticalOperation => {
    const entry = {id,...op};
    const candidates = [...writers.entries()].filter(([key, writer]) =>
      writer.revision === revision && (op.window === undefined
        ? key === front?.key : writer.layout.name === op.window));
    const offer = ([, writer]: typeof candidates[number]) => {
      const resolved = { ...op, window: writer.layout.name };
      if (!resolved.window || resolved.window.length > 4096 ||
          !writer.push?.(resolved, false)) return;
      const ticket = crypto.randomUUID();
      tickets.set(ticket, () => read() === writers &&
        (op.window !== undefined || focus?.foreground() === front) &&
        writer.current() && !!writer.push?.(resolved, true));
      return ticket;
    };
    if (candidates.length === 1) {
      const writer = candidates[0][1];
      const destination = op.window === undefined
        ? writer.layout.name.slice(0,160) + ' · ' + writer.owner.slice(0,8)
        : undefined;
      return {...entry, destination, ticket: offer(candidates[0])};
    }
    if (candidates.length > 1 && op.window !== undefined) {
      // Never default to the first, or to the only enabled, namesake.
      const badges = candidates.map(([,w]) => w.owner.slice(0,8));
      if (badges.every(b => /^[a-f0-9]{8}$/.test(b)) && new Set(badges).size === badges.length) {
        return {...entry, choices: candidates.map((pair, i) =>
          ({ badge: badges[i], ticket: offer(pair) }))};
      }
    }
    return entry;
  });
  return {actions, run(ticket:string){
    const run=tickets.get(ticket);
    if (!run?.()) return false;
    tickets.delete(ticket);
    return true;
  }};
 },[commands,writers,read,revision,front,focus]);
}
