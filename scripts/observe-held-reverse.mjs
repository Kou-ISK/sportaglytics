import {readFileSync, writeFileSync} from 'node:fs';
const path='scripts/e2e-held-reverse.mjs';
let s=readFileSync(path,'utf8');
const original="} finally {\n  await app?.close();";
if(s.split(original).length!==2)throw Error('Unexpected harness');
s=s.replace(original,`} catch (error) {
  const frames = [...String(error.stack).matchAll(/e2e-held-reverse\\.mjs:(\\d+):(\\d+)/g)].map(x=>x[1]+':'+x[2]);
  console.log('DIAG stack',frames.join(','),error.name === 'TimeoutError' ? 'timeout' : error.code === 'ERR_ASSERTION' ? 'assertion' : 'other');
  for (const win of app?.windows() ?? []) {
    const state = await win.evaluate(() => {
      const v=document.querySelector('video'), n=document.querySelector('#video_0-native-surface');
      const slider=document.querySelector('[aria-label="タイムラインの再生位置"]');
      const st=window.reverseStarts ?? [];
      return {timeline:!!slider, slider:slider?Number(slider.getAttribute('aria-valuenow')):null, video:!!v,
        paused:v?.paused, ready:v?.readyState, time:v?.currentTime, rate:v?.playbackRate,
        nativeVisible:n?getComputedStyle(n).visibility==='visible':false,
        recentRequest:st.at(-1)?.requested ?? null, beforeRequest:st.at(-1)?.visible ?? null,
        fastImages:window.fastFrames?.length,reverseImages:window.reverseFrames?.slice(-8),
        playlistImages:window.playlistFrames?.slice(-8), trace:window.scrubObservation, reverseError:[...document.querySelectorAll('[role="alert"]')].some(e=>e.offsetWidth&&e.textContent.includes('逆再生')),
      };
    }).catch(()=>({unavailable:true}));
    console.log('DIAG scene', JSON.stringify(state));
  }
  throw error;
`+original);
writeFileSync(path,s);

const modulePath='src/shared/media/waitForVideoPresentation.ts';
let module=readFileSync(modulePath,'utf8');
function insert(needle, addition) {
  if(module.split(needle).length!==2) throw Error('unexpected observation site '+needle);
  module=module.replace(needle,addition+'\n'+needle);
}
insert('    let frame = 0;', `    const trace = (event: string, ...details: unknown[]) => {
      if (!exactScrub) return;
      const win = window as Window & {scrubObservation?: unknown[][]};
      const values = win.scrubObservation ??= [];
      values.push([event, performance.now(), targets[0]?.time, ...details]);
      if(values.length > 40) values.shift();
    };
    trace('enter');`);
insert('      cleanup();', "      trace('finish', error?.message, fenced);");
insert('          if (\n            (!exactScrub', "          trace('image', metadata.mediaTime, video.currentTime, metadata.presentationTime, submitted, requestBeganAt, video.paused, video.seeking, seekStarted.has(video), early, orderedImage, video.currentSrc === source);");
insert('          if (fromDistant) distant.add(video);', "          trace('assign', previous, beganAt, submittedAfter.get(video), video.currentTime, fromDistant);");
insert('          const prior = displayed.get(video);', "          trace('seeking', video.currentTime, earlyImage.has(video), displayed.get(video)?.pts);");
writeFileSync(modulePath,module);
