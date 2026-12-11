import { readFileSync, writeFileSync } from 'node:fs';
const insert = (file, anchor, value) => {
  const text = readFileSync(file, 'utf8');
  if(text.split(anchor).length !== 2) throw Error('Unexpected source: '+file);
  writeFileSync(file,text.replace(anchor,anchor+'\n'+value));
};
const hook='src/features/videoPlayer/app/hooks/useFastForwardFrame.ts';
const source = readFileSync(hook, 'utf8');
const eligibility = source.includes('const canObserve =') ? 'canObserve()' : 'current()';
const extra = source.includes('let settledClock')
  ? ',settledClock,count:frame?.displayed,currentCount:decodedVideoFrames(video),interval:frame?.interval,presented:frame?.presented' : '';
insert(hook,'    read.current = () => {',
  '      Object.assign(window,{directionOrigin:{at:performance.now(),pts:frame?.pts,age:frame && performance.now()-frame.at,eligible:'+eligibility+',rate:video.playbackRate,clock:video.currentTime'+extra+'}});');
insert('src/hooks/useContinuousReversePlayback.ts','      const rebase = rebaseAfterRelease.current;',
  '      Object.assign(window,{directionInput:{at:performance.now(),fromTime,rebase,packageTime:latest.current.currentTime,target:target.current,settled:queue.current?.settled}});');
const p='scripts/e2e-held-reverse.mjs';
let s=readFileSync(p,'utf8');
const change=(a,b)=>{if(!s.includes(a))throw Error('Missing scenario anchor');s=s.replace(a,b)};
change('    window.reverseFrames = [];',`    window.reverseFrames = [];
    window.observations = [];
    for(const name of ['seeking','seeked','pause','playing','ratechange']) v.addEventListener(name,()=>window.observations.push([name,performance.now(),v.playbackRate,v.currentTime,window.lastPresented]));`);
change('        window.reverseStarts.push({','        window.reverseStarts.push({\n          at:performance.now(), clock:v.currentTime, origin:window.directionOrigin, input:window.directionInput,');
change('      window.lastPresented = metadata.mediaTime;',`      window.lastPresented = metadata.mediaTime;
      window.observations.push(['frame',performance.now(),v.playbackRate,v.currentTime,metadata.mediaTime,metadata.presentedFrames]);`);
change('  for (const position of [0.7, 0.32]) {',`  for(let trial=0; trial<36; trial++){
    const position=trial%2 ? 0.32 : 0.7;`);
change('    const start = await video.evaluate((v) => {',`    await new Promise(r=>setTimeout(r,[0,125,45,225][trial%4]));
    const start=await video.evaluate((v)=>{`);
change('    assert(\n      first?.requested < first?.visible,',`    console.log('DIRECTION',JSON.stringify({trial,first,start,recent:await main.evaluate(({at})=>window.observations.filter(e=>e[1]>at-400&&e[1]<at+25).slice(-26),first)}));
    assert(
      first?.requested < first?.visible,`);
change("      : 'testsrc2=size=640x360:rate=60:duration=36'", "      : process.argv.includes('--sparse') ? 'testsrc2=size=640x360:rate=6:duration=36' : 'testsrc2=size=640x360:rate=60:duration=36'");
change(`        start,
        { timeout: 4500 },
      );`, `        start,
        { timeout: 4500 },
      ).catch(async error=>{
        console.log('DIRECTION_STALL', JSON.stringify(await main.evaluate(({start,trial})=>{
          const v=document.querySelector('#video_0 video');
          return {trial,start,clock:v.currentTime,paused:v.paused,seeking:v.seeking,ready:v.readyState,
            starts:window.reverseStarts.slice(0,4),tail:window.reverseStarts.slice(-2),
            frames:window.reverseFrames.slice(-10),events:window.observations.slice(-15)};
        },{start,trial})));throw error;
      });`);
s=s.slice(0,s.indexOf('  const playlist = path.join'))+`  console.log('PASS all 36 forward/reverse changes');
} finally {
  await app?.close();
  await fs.rm(dir,{recursive:true,force:true});
}
`;
change('    const before = await main.evaluate(() => {', `    const before = await main.evaluate(() => {
      window.reverseStarts.length = 0;`);
change('      assert(\n        first >= before - 0.65,', `      if (first < before - 0.65) {
        const record = await main.evaluate(() => ({
          requests: window.reverseStarts.slice(0, 8), frames: window.reverseFrames.slice(0, 10),
          recent: window.observations.slice(-24)
        }));
        console.log('RULER', JSON.stringify({position, before, first, ...record}));
      }
      assert(
        first >= before - 0.65,`);
writeFileSync('scripts/.stress-direction.mjs', s);
const end = s.lastIndexOf('  console.log', s.indexOf('Timeline: immediate reverse'));
if (end < 0) throw Error('Missing ruler endpoint');
const ruler = s.slice(0, end).replace('  for (const position of [0.78, 0.46]) {', `  for (let trial=0; trial<120; trial++) {
    const position = trial % 2 ? 0.46 : 0.78;`);
if (!ruler.includes('trial<120')) throw Error('Missing ruler loop');
writeFileSync('scripts/.stress-ruler-only.mjs', ruler + `  console.log('PASS all 120 displayed ruler origins');
} finally {
  await app?.close();
  await fs.rm(dir, {recursive:true, force:true});
}
`);
