import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const mode=process.argv[2];
if(mode==='install') {
  const file='src/features/videoPlayer/app/hooks/usePackagePlaybackClock.ts';
  const body=readFileSync(file,'utf8');
  const marker='      const enteringHold = buffering && !bufferingRef.current;';
  assert.equal(body.split(marker).length,2);
  writeFileSync(file,body.replace('      const buffering = isPackageMediaBuffering(', '      let buffering = isPackageMediaBuffering(')
      .replace(marker, `      if (!buffering && (window as Window & { replaySettledHold?: () => boolean }).replaySettledHold?.()) buffering = true;\n`+marker));
} else {
  const product='scripts/e2e-new-package-audio-sync.mjs';
  const file='scripts/.observe-settled-hold.mjs';
  const input=readFileSync(product,'utf8');
  const marker='  const reopened = await analyze(app, page);';
  assert.equal(input.split(marker).length,2);
  const source=input.replace(marker,`  await page.evaluate((control) => {
    const a=document.querySelector('#video_0 video'),b=document.querySelector('#video_1 video');
    const rows=window.__holdRows=[];
    const snap=(event)=>rows.push({event,ms:performance.now(),sources:[a,b].map(v=>({ready:v.readyState,seeking:v.seeking,paused:v.paused,t:v.currentTime}))});
    for(const v of [a,b]){
      const originalPause=v.pause.bind(v);
      v.pause=function(){snap('pause command '+v.id);return originalPause();};
    }
    if(control) return;
    // One bounded automatic correction of a real muted local decoder. Replay
    // its observed wait on the first group tick after both decoders recovered.
    let bounded=false, sawSeek=false, recovered=false, replayed=false;
    const d=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime');
    Object.defineProperty(b,'currentTime',{configurable:true,get(){return d.get.call(this);},set(value){
      const delta=value-d.get.call(this);
      if(!bounded && !this.paused && delta>=0.149 && delta<=0.30) {
        bounded=true; this.playbackRate=1; snap('bounded correction');
      }
      d.set.call(this,value);
    }});
    b.addEventListener('seeking',()=>{if(bounded && b.seeking){sawSeek=true;snap('real seeking');}});
    b.addEventListener('seeked',()=>{if(sawSeek) recovered=true;});
    window.replaySettledHold=()=>{
      if(replayed||!recovered||[a,b].some(v=>v.paused||v.seeking||v.readyState<3))return false;
      replayed=true; snap('replayed settled hold'); window.__didReplay=true;return true;
    };
    b.playbackRate=0.85;
  }, process.argv[2]==='observe');
  if(process.argv[2]!=='observe') await page.waitForFunction(()=>window.__didReplay,undefined,{timeout:8000});
  const reopened = await analyze(app, page);
  console.log('Local hold command evidence',JSON.stringify(await page.evaluate(()=>window.__holdRows))); `);
  writeFileSync(file,source,{flag:'wx'});
  try {
    const p=spawnSync(process.execPath,[file,mode],{encoding:'utf8',timeout:100000,maxBuffer:12*1024*1024});
    const out=(p.stdout??'')+'\n'+(p.stderr??'');
    const evidence=out.match(/^Local hold command evidence (.+)$/m);
    if(evidence)console.log('Local hold command evidence',evidence[1]);
    for(const line of out.split(/\r?\n/)) if(/Audio reanalysis:|Audio sync maintained|AssertionError|Error: |TimeoutError/.test(line)) console.log(line.slice(0,800));
    if(!evidence)console.log(out.slice(-2400));
    const rows=evidence?JSON.parse(evidence[1]):[];
    if(mode==='observe') assert.equal(p.status,0);
    else {
      assert.ok(rows.some(r=>r.event==='replayed settled hold'),'Require a real seek and an observed recovery');
      if(mode==='before') {
        assert.notEqual(p.status,0);
        assert.match(out,/audio sync must not send a transient transport command/);
        assert.ok(rows.some(r=>r.event.startsWith('pause command') && r.sources.every(v=>v.ready>=3 && !v.seeking)));
      } else {
        assert.equal(p.status,0);
        assert.ok(rows.every(r=>!r.event.startsWith('pause command')));
      }
    }
  } finally {unlinkSync(file);}
}
