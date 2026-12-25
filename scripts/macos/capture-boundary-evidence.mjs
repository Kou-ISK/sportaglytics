import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ms = (seconds) =>
  Number.isFinite(seconds) ? Math.round(seconds * 1e6) / 1000 : null;
const delta = (a, b) =>
  Number.isFinite(a) && Number.isFinite(b) ? ms(a - b) : null;

// Do not sum packet durations: a VFR stream can report nominal durations
// throughout. Compare both the final packet end and the declared stream end.
export function trackBoundary(before, after, type, separation) {
  const samples = (probe) => {
    const stream = probe.streams.find((s) => s.codec_type === type);
    if (!stream) return null;
    const packets = probe.packets
      .filter(
        (p) =>
          p.stream_index === stream.index &&
          Number.isFinite(Number(p.pts_time)),
      )
      .sort((a, b) => Number(a.pts_time) - Number(b.pts_time));
    const first = packets[0];
    const last = packets.at(-1);
    if (!first) return null;
    return {
      first: Number(first.pts_time),
      last: Number(last.pts_time),
      previous: Number(packets.at(-2)?.pts_time),
      duration: Number(last.duration_time),
      streamEnd: Number(stream.start_time) + Number(stream.duration),
      key: first.flags?.includes('K') === true,
    };
  };
  const left = samples(before);
  const right = samples(after);
  if (!left || !right) return null;
  const next = separation + right.first;
  return {
    lastPtsMs: ms(left.last),
    previousStepMs: delta(left.last, left.previous),
    lastDurationMs: ms(left.duration),
    nextPtsMs: ms(right.first),
    nextKey: right.key,
    packetGapMs: delta(next, left.last + left.duration),
    streamGapMs: delta(next, left.streamEnd),
  };
}

// Inspect only finalized primary segments of this synthetic recording. Positive
// gaps are holes, negative gaps are overlap. Never compare across reconnects.
export function packetEvidence(ffprobe, pkg, clips, mediaSeconds) {
  const pairs = clips
    .slice(1)
    .flatMap((clip, i) => {
      const previous = clips[i];
      if (path.dirname(previous.source) !== path.dirname(clip.source))
        return [];
      return [
        {
          previous,
          clip,
          distance: Math.abs(clip.timelineStartSeconds - mediaSeconds),
        },
      ];
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 2);
  const cache = new Map();
  const probe = (file) => {
    const name = path.relative(pkg, file).split(path.sep).join('/');
    if (!/^media\/[\w-]+\/take-\d+\/segment-\d{6}\.mp4$/.test(name))
      throw new Error('Unexpected synthetic capture segment');
    if (!cache.has(file))
      cache.set(
        file,
        JSON.parse(
          execFileSync(
            ffprobe,
            [
              '-v',
              'error',
              '-protocol_whitelist',
              'file',
              '-show_entries',
              'stream=index,codec_type,start_time,duration:packet=stream_index,pts_time,duration_time,flags',
              '-of',
              'json',
              file,
            ],
            {
              encoding: 'utf8',
              timeout: 3000,
              maxBuffer: 512 * 1024,
              stdio: ['ignore', 'pipe', 'ignore'],
            },
          ),
        ),
      );
    return cache.get(file);
  };
  return pairs.map(({ previous, clip }) => {
    const before = probe(previous.source);
    const after = probe(clip.source);
    const separation =
      clip.timelineStartSeconds - previous.timelineStartSeconds;
    return {
      boundaryMs: ms(clip.timelineStartSeconds),
      separationMs: ms(separation),
      video: trackBoundary(before, after, 'video', separation),
      audio: trackBoundary(before, after, 'audio', separation),
    };
  });
}

export function bufferingEvents(value) {
  const states = [];
  for (const track of ['pipeline', 'audio', 'video']) {
    const item = value?.[track + '_buffering_state'];
    if (
      !['BUFFERING_HAVE_NOTHING', 'BUFFERING_HAVE_ENOUGH'].includes(item?.state)
    )
      continue;
    const reason = [
      'DEMUXER_UNDERFLOW',
      'DECODER_UNDERFLOW',
      'REMOTING_NETWORK_CONGESTION',
      'BUFFERING_CHANGE_REASON_UNKNOWN',
      'UNKNOWN',
    ].includes(item.reason)
      ? item.reason
      : 'unknown';
    states.push({ track, state: item.state, reason });
  }
  return states;
}

// CDP batches historical events. Receipt time is NOT event time. Report only
// relative event times per player. Attribute the primary only on an exact URL.
export async function observeMedia(page) {
  let session;
  try {
    const src = await page.evaluate(() => globalThis.initialCaptureSource);
    session = await page.context().newCDPSession(page);
    const players = new Map();
    // Chromium emits Media event timestamps in monotonic seconds.
    // NavigationStart shares that clock with renderer performance.now().
    let navigation;
    try {
      await session.send('Performance.enable');
      const { metrics } = await session.send('Performance.getMetrics');
      navigation = metrics.find((m) => m.name === 'NavigationStart')?.value;
      await session.send('Performance.disable');
    } catch {
      /* Relative event times remain available. */
    }
    session.on('Media.playerEventsAdded', ({ playerId, events }) => {
      if (!players.has(playerId) && players.size >= 8) return;
      const player = players.get(playerId) ?? { primary: false, events: [] };
      players.set(playerId, player);
      for (const event of events) {
        if (!Number.isFinite(event.timestamp)) continue;
        player.first ??= event.timestamp;
        let value;
        try {
          value = JSON.parse(event.value);
        } catch {
          continue;
        }
        if (src && value?.url === src) player.primary = true;
        for (const state of bufferingEvents(value)) {
          if (player.events.length === 128) player.events.shift();
          player.events.push({
            ...state,
            rendererMs: delta(event.timestamp, navigation),
            sinceFirstEventMs: delta(event.timestamp, player.first),
          });
        }
      }
    });
    await session.send('Media.enable');
    return async (waitMs) => {
      await session.detach().catch(() => {});
      const active = [...players.values()].filter((p) => p.events.length);
      const primary = active.filter((p) => p.primary);
      const instants = [waitMs].flat().filter(Number.isFinite).slice(0, 8);
      const nearby = ({ events }) => {
        if (!instants.length) return events.slice(-12);
        // The per-player ring already bounds the output to 128 states.
        return events.filter(e => Number.isFinite(e.rendererMs) &&
          instants.some(at => Math.abs(e.rendererMs - at) <= 1000))
          .sort((a, b) => a.rendererMs - b.rendererMs);
      };
      return primary.length === 1
        ? { source: 'primary', events: nearby(primary[0]) }
        : {
            source: 'unattributed',
            groups: active.slice(0, 3).map(nearby),
          };
    };
  } catch {
    await session?.detach().catch(() => {});
    return async () => ({ source: 'unavailable' });
  }
}
