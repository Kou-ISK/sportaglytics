import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';

const source='scripts/e2e-new-package-audio-sync.mjs';
assert.equal(execFileSync('git',['hash-object',source],{encoding:'utf8'}).trim(),'ce084b710cbb8f44c81fea8749990ea61d1b40b2');
const file='scripts/.observe-local-startup.mjs';
let test=readFileSync(source,'utf8');
function replaceOnce(from,to) {
  assert.equal(test.split(from).length,2);
  test=test.replace(from,to);
}
// Release the delayed play request at the measured primary position. The two
// file decoders, existing 540 ms paint delay and all original checks run normally.
replaceOnce('      for (const video of secondaryOnly ? videos.slice(1) : videos) {',`      const primary = videos[0];
      const initial = primary.currentTime;
      for (const video of secondaryOnly ? videos.slice(1) : videos) {`);
replaceOnce('            starting = new Promise((resolve, reject) => setTimeout(() => {\n              delete video.play;\n              video.play().then(resolve, reject);\n            }, 230));',`            starting = new Promise((resolve,reject) => {
              const deadline=performance.now()+8000;
              const timer=setInterval(() => {
                if(primary.currentTime-initial < 0.386 && performance.now()<deadline) return;
                clearInterval(timer);
                if(primary.currentTime-initial < 0.386) { reject(Error("Primary failed to advance to measured skew")); return; }
                window.__observedSkew=primary.currentTime-initial;
                delete video.play;
                video.play().then(resolve,reject);
              },8);
            });`);
replaceOnce('  await timeline.keyboard.press("Space");',`  await page.evaluate(() => {
    window.__startupWrites=[]; window.__startPlacements=[];
    const d=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime');
    Object.defineProperty(HTMLMediaElement.prototype,'currentTime',{...d,set(next) {
      if(this.id==='video_1_html5_api' && this.paused && window.__startPlacements.length<60)
        window.__startPlacements.push({before:d.get.call(this),target:next,master:document.querySelector('#video_0 video').currentTime});
      if(this.id==='video_1_html5_api' && !this.paused && window.__startupWrites.length<60)
        window.__startupWrites.push(next-d.get.call(this));
      return d.set.call(this,next);
    }});
  });
  await timeline.keyboard.press("Space");`);
replaceOnce('  const reopened = await analyze(app, page);',`  await page.waitForFunction(()=>Number.isFinite(window.__observedSkew));
    const skew=await page.evaluate(()=>window.__observedSkew);
    console.log('Observed start skew',skew);
    if(skew<0.386) throw Error('Insufficient start skew');
  let reopened;
  try { reopened=await analyze(app,page); }
  finally { console.log('Observed secondary pending placements', JSON.stringify(await page.evaluate(()=>window.__startPlacements))); console.log('Observed secondary running seek deltas', JSON.stringify(await page.evaluate(()=>window.__startupWrites))); }`);
replaceOnce('  console.log("Audio sync maintained playback in both reopened angles");',`  const writes=await page.evaluate(()=>window.__startupWrites);
  assert.ok(writes.every(delta=>delta>=0.149 && delta<=0.30), "Observed startup must not issue large or reverse running seeks");
  console.log("Audio sync maintained playback in both reopened angles");`);
writeFileSync(file,test,{flag:'wx'});
try {
  const result=spawnSync(process.execPath,[file,'--delay-first-paint','--delay-secondary-start'],{encoding:'utf8',timeout:150000,maxBuffer:8*1024*1024});
  const log=(result.stdout??'')+'\n'+(result.stderr??'');
  for(const line of log.split('\n')) if(/^(Observed |Audio reanalysis:|Audio sync maintained|Synthetic audio delay, fresh)/.test(line)) console.log(line);
  if(result.status!==0) {
    const reason=log.match(/Angles did not reach their expected placement|unchanged alignment must not reposition|audio sync preserves transport|Observed startup must not issue|Primary failed to advance to measured skew|unchanged alignment must not interrupt transport|reanalysis must not pause and resume playback|audio sync must preserve the existing transport|audio sync must not (?:pause|resume)|transport must remain/i)?.[0];
    console.log('Mixed comparison failed:',reason??'other assertion', 'status',result.status);
    if(!reason) console.error(log.slice(-3600));
    if(process.argv[2]!=='before' || !reason || !log.includes('Observed start skew')) process.exitCode=1;
  } else console.log('Mixed comparison passed:',process.argv[2]);
} finally {unlinkSync(file);}
