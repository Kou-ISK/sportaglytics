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
        playlistImages:window.playlistFrames?.slice(-8), reverseError:[...document.querySelectorAll('[role="alert"]')].some(e=>e.offsetWidth&&e.textContent.includes('逆再生')),
      };
    }).catch(()=>({unavailable:true}));
    console.log('DIAG scene', JSON.stringify(state));
  }
  throw error;
`+original);
const bounds="  const bounds = await timeSlider.boundingBox();";
if(s.split(bounds).length!==2) throw Error('unexpected ruler harness');
s=s.replace(bounds,`  const initial = await timeSlider.boundingBox();
  const goal = Math.ceil(initial.width / 50) * 50;
  if (goal !== initial.width) {
    const window = await app.browserWindow(timeline);
    await window.evaluate((win, delta) => {
      const [w,h] = win.getContentSize();
      win.setContentSize(w + delta, h);
    }, goal - initial.width);
    await timeline.waitForFunction(w => document.querySelector('[data-testid="timeline-time-origin"]').getBoundingClientRect().width === w, goal, {timeout:3000});
  }
  console.log('DIAG ruler-width', goal);
`+bounds);
writeFileSync(path,s);
