import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const original='scripts/e2e-new-package-audio-sync.mjs';
const marker='  const reopened = await analyze(app, page);';
const test=readFileSync(original,'utf8');
assert.equal(test.split(marker).length,2);
const file='scripts/.observe-decoded-clock.mjs';
const pulse=`  await page.evaluate(async () => {
    const pair=[document.querySelector('#video_0 video'),document.querySelector('#video_1 video')];
    if(pair.some(v=>v.paused||v.seeking||v.readyState<3||v.playbackRate!==1))throw Error('Expected two ready running decoders');
    const writes=window.__masterWrites=[];
    const d=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime');
    Object.defineProperty(pair[0],'currentTime',{configurable:true,get(){return d.get.call(this);},set(next){writes.push({before:d.get.call(this),next});return d.set.call(this,next);}});
    const start=performance.now(), clock=pair[0].currentTime;
    // Reproduce decoded media temporarily advancing more slowly than wall time.
    // Both transports keep playing, both tracks stay buffered and no seek is injected.
    pair.forEach(v=>v.playbackRate=0.60);
    await new Promise(resolve=>setTimeout(resolve,800));
    window.__clockPulse={wall:(performance.now()-start)/1000,media:pair[0].currentTime-clock};
    pair.forEach(v=>v.playbackRate=1);
  });
  console.log('Measured decoder pulse',JSON.stringify(await page.evaluate(()=>({pulse:window.__clockPulse,writes:window.__masterWrites}))));
  const reopened = await analyze(app, page);
  console.log('Master writes through reanalysis',JSON.stringify(await page.evaluate(()=>window.__masterWrites))); `;
writeFileSync(file,test.replace(marker,pulse),{flag:'wx'});
try {
 const p=spawnSync(process.execPath,[file],{encoding:'utf8',timeout:100000,maxBuffer:8*1024*1024});
 const out=(p.stdout??'')+'\n'+(p.stderr??'');
 const result=out.match(/^Measured decoder pulse (.+)$/m);
 for(const line of out.split(/\r?\n/))if(/Measured decoder pulse|Master writes through reanalysis|Audio reanalysis:|AssertionError|Error:|TimeoutError/.test(line)) console.log(line.slice(0,760));
 assert.ok(result,'The real primary decoder must be observed');
 const {pulse:sample,writes}=JSON.parse(result[1]);
 if(process.argv[2]==='before') {
   assert.ok(writes.some(w=>Math.abs(w.next-w.before)>.15),'Require reproduction of a running master correction');
   assert.notEqual(p.status,0);
 } else {
   assert.ok(sample.wall-sample.media>0.15,'Require measured decoder delay');
   assert.equal(writes.length,0);
   assert.equal(p.status,0);
   assert.match(out,/Master writes through reanalysis \[\]/);
 }
} finally{unlinkSync(file);}
