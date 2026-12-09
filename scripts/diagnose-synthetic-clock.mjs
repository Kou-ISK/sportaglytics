import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function measureStandaloneClocks(app, root) {
  const html = join(root, 'local-clock-comparison.html');
  await writeFile(html, '<button>Start</button><video src="primary.mp4"></video><video src="secondary.mp4"></video>');
  const opened = app.waitForEvent('window');
  await app.evaluate(async ({ BrowserWindow }, file) => {
    const window = new BrowserWindow({ show: true, webPreferences: { sandbox: true, contextIsolation: true } });
    await window.loadFile(file);
  }, html);
  const page = await opened;
  await page.locator('button').click();
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every(v => v.readyState >= 3));
  const policies = [
    { rate: 1, muted: true, pitch: true },
    { rate: 1.125, muted: true, pitch: true },
    { rate: 1.125, muted: true, pitch: false },
    { rate: 1.125, muted: false, silentVolume: true, pitch: true },
    { rate: 1, muted: true, pitch: true, disableTrack: true },
    { rate: 1.5, muted: true, pitch: false },
  ];
  for (const policy of policies) {
    const result = await page.evaluate(async (policy) => {
      const [a,b] = document.querySelectorAll('video');
      a.pause(); b.pause();
      if (policy.disableTrack && !b.audioTracks?.length) return {trackUnavailable: true};
      if (b.audioTracks?.length) b.audioTracks[0].enabled = !policy.disableTrack;
      a.muted = false; b.muted = policy.muted;
      b.volume = policy.silentVolume ? 0 : 1;
      b.preservesPitch = policy.pitch;
      a.playbackRate = 1; b.playbackRate = policy.rate;
      await Promise.all([a,b].map(v => new Promise(resolve => {
        v.addEventListener('seeked', resolve, {once:true}); v.currentTime = 2;
      })));
      await Promise.all([a.play(), b.play()]);
      const snapshot = () => [performance.now()/1000,a.currentTime,b.currentTime,
        a.getVideoPlaybackQuality().totalVideoFrames,b.getVideoPlaybackQuality().totalVideoFrames];
      const samples = [snapshot()];
      for(let i = 0; i < 6; i++) {
        await new Promise(r => setTimeout(r, 400));
        samples.push(snapshot());
      }
      const beginning = samples[1], end = samples.at(-1), elapsed = end[0]-beginning[0];
      a.pause(); b.pause();
      return {primarySpeed:(end[1]-beginning[1])/elapsed, secondarySpeed:(end[2]-beginning[2])/elapsed,
        primaryFrames:end[3]-beginning[3], secondaryFrames:end[4]-beginning[4], samples};
    },policy);
    console.log('Standalone actual-clock measurements',JSON.stringify({policy,result}));
  }
  await page.close();
}
