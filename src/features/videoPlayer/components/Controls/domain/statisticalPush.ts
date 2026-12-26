import type {CodeWindowButton,CodeWindowLayout} from '../../../../../types/settings/coreTypes';

// Hudl PUSH BUTTON is a statistical-window command. It must never run
// automatically in the Code input window. These are literal arguments.
export function statisticalPush(text:string){
 if(text.length>4096 || /[\\\x00-\x1f]/.test(text))return;
 const m=/^PUSH +BUTTON +"([^"]+)" +(UP|DOWN)(?: +IN +WINDOW +"([^"]+)")?$/i.exec(text.trim());
 if(!m||!m[1].trim()||m[1].trim()!==m[1]||(m[3]!==undefined&&(!m[3].trim()||m[3].trim()!==m[3])))return;
 return {name:m[1],down:m[2].toUpperCase()==='DOWN',window:m[3] || undefined};
}
export type StatPush = NonNullable<ReturnType<typeof statisticalPush>>;

export function reportCommands(layout:CodeWindowLayout){
 if(layout.nativeDraft||layout.splitByTeam||layout.buttons.some(b=>b.nativeOrigin)||
    new Set(layout.buttons.map(b=>b.id)).size!==layout.buttons.length)return [];
 const values=layout.buttons.flatMap(b=>{
    if(b.type!=='inactive'||!b.scriptSource||!b.id||b.hotkey||b.workingShortcut||
       b.copiedRecordingKey||b.copiedShortcutEvent||layout.buttonLinks?.some(
        edge=>edge.fromButtonId===b.id||edge.toButtonId===b.id))return [];
    const op=statisticalPush(b.scriptSource);
    return op && op.window!==layout.name?[{op,id:b.id}]:[];
 });
 return values.length<=64?values:[];
}

export function pushRecipient(
 op:StatPush, source:CodeWindowLayout, projection:CodeWindowLayout,
 active:readonly string[], blocked:ReadonlySet<string>,
):CodeWindowButton|undefined{
 if(source.name!==op.window||source.splitByTeam||source.nativeDraft?.links.length||
   source.buttonLinks?.length||source.buttons.some(b=>b.scriptSource?.trim()))return;
 const same=source.buttons.filter(b=>b.name===op.name);
 if(same.length!==1)return;
 const id=same[0].id;
 const projected=projection.buttons.filter(b=>b.id===id);
 if(!id||projected.length!==1||blocked.has(id))return;
 const b=projected[0];
 if(b.type==='label')return op.down && active.length?b:undefined;
 // An idempotent press must not flip a Code, extend a fixed interval or
 // touch a different button with the same title.
 if(b.type!=='action'||b.name!==op.name||b.recordingMode==='single-click'||
    b.lagTimeSeconds||active.includes(id)===op.down)return;
 return b;
}
