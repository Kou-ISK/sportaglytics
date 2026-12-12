import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function observeDecoder(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const origin = metrics.find(metric => metric.name === 'NavigationStart').value;
  const players = new Map();
  const events = [];
  cdp.on('Media.playerEventsAdded', ({playerId, events: batch}) => {
    if (!players.has(playerId)) players.set(playerId, {n: players.size, url: ''});
    const player = players.get(playerId);
    for (const item of batch) {
      const data = JSON.parse(item.value);
      if (data.event === 'kLoad' && typeof data.url === 'string') player.url = data.url;
      const states = {};
      for (const [key, val] of Object.entries(data)) {
        if (!/buffering_state/i.test(key)) continue;
        if (typeof val === 'string') states[key] = val;
        else if (val && typeof val === 'object')
          states[key] = {state:val.state,reason:val.reason};
      }
      if (Object.keys(states).length || ['kPlay','kPause','kSeek','kBufferingStateChanged'].includes(data.event))
        events.push({player: player.n, ms: Math.round((item.timestamp-origin)*1000),
          event: data.event, ...states});
    }
  });
  await cdp.send('Media.enable');
  return async () => {
    const source = await page.evaluate(() => globalThis.initialCaptureSource);
    const matched = [...players.values()].filter(player => player.url === source).map(player=>player.n);
    console.log('Browser decoder states:',JSON.stringify({ matched, players: players.size, events: events.slice(-220) }));
    await cdp.detach();
  };
}

export async function capturePacketTiming(pkg, ffprobe) {
  const config = JSON.parse(await fs.readFile(path.join(pkg,'.metadata/config.json'),'utf8'));
  const clips = config.angles[0].clips;
  const tracks = [];
  for (const [i, clip] of clips.entries()) {
    const file = path.resolve(pkg,clip.relativePath);
    if (!file.startsWith(pkg+path.sep)) throw Error('Expected synthetic recording under its temporary package');
    const media = JSON.parse(execFileSync(ffprobe,['-v','error','-show_packets','-show_entries','packet=codec_type,pts_time,duration_time','-of','json',file],{encoding:'utf8'}));
    const measured = {};
    for(const type of ['audio','video']) {
      const packets=media.packets.filter(p=>p.codec_type===type && Number.isFinite(Number(p.pts_time))).sort((a,b)=>Number(a.pts_time)-Number(b.pts_time));
      if (!packets.length) continue;
      let end = Number(packets[0].pts_time), largestGap=0;
      for(const p of packets) {
        const t=Number(p.pts_time);
        largestGap=Math.max(largestGap,t-end);
        end=Math.max(end,t+Number(p.duration_time ?? 0));
      }
      measured[type]={count:packets.length, first:Number(packets[0].pts_time), end, largestGap};
    }
    tracks.push({i,start:clip.timelineStartSeconds,duration:clip.durationSeconds,...measured});
  }
  console.log('Primary encoded fragment timing:',JSON.stringify(tracks));
}
