import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const original=readFileSync('scripts/e2e-new-package-audio-sync.mjs','utf8');
const output='scripts/.observe-pair-drift.mjs';
const start='  await timeline.keyboard.press("Space");';
const stop='  const reopened = await analyze(app, page);';
let txt=original.replace(start,`  await page.evaluate(()=>{
    const a=document.querySelector('#video_0 video'),b=document.querySelector('#video_1 video');
    const started=performance.now(), rows=[];
    const n=x=>Math.round(x*1000)/1000;
    function sample(kind){
      const row=[n((performance.now()-started)/1000),kind,n(a.currentTime),n(b.currentTime),n(a.playbackRate),n(b.playbackRate),b.muted,a.paused,b.paused,a.readyState,b.readyState];
      rows.push(row);
      if(rows.length>220) rows.splice(30,1);
    }
    for (const v of [a,b])
      for(const e of ['pause','play','seeking','seeked','ratechange','waiting']) v.addEventListener(e,()=>sample(v.id+':'+e));
    const timer=setInterval(()=>sample('tick'),140);
    window.__pairRead=()=>{clearInterval(timer);sample('final');return rows;};
    sample('start');
  });
`+start).replace(stop,`  let reopened;
  try {reopened=await analyze(app,page);}
  finally {console.log('PAIR SNAPSHOTS',JSON.stringify(await page.evaluate(()=>window.__pairRead())));}`);
if(txt===original)throw Error('No patch');
writeFileSync(output,txt,{flag:'wx'});
try {
 const p=spawnSync(process.execPath,[output,...process.argv.slice(2)],{stdio:'inherit',timeout:100000});
 process.exitCode=p.status??1;
}finally{unlinkSync(output);}
