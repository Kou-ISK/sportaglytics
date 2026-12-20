import fs from 'node:fs/promises';

export interface EditSpan {
  timelineStartSeconds: number;
  durationSeconds: number;
  mediaStartSeconds: number;
  frames: number;
}

const invalid = (): never => {
  throw new Error('映像内の空白区間を安全に配置できません。編集リストの時間、トラックとフレーム境界を確認してください。');
};

// Read top-level headers and the bounded movie metadata only. Never scan mdat
// for atom names or follow stored data references.
async function movieHeader(file: string): Promise<Buffer | null> {
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    if (!Number.isSafeInteger(size)) return null;
    let at = 0;
    let header: Buffer | null = null;
    const prefix = Buffer.alloc(16);
    for (let n = 0; at < size && n < 256; n++) {
      if ((await handle.read(prefix, 0, 8, at)).bytesRead !== 8) return null;
      const type = prefix.toString('latin1', 4, 8);
      let length = prefix.readUInt32BE(0) || size - at;
      const start = length === 1 ? 16 : 8;
      if (length === 1) {
        if ((await handle.read(prefix, 8, 8, at + 8)).bytesRead !== 8) return null;
        length = Number(prefix.readBigUInt64BE(8));
      }
      if (length < start || length > size - at || type === 'moof') return null;
      if (type === 'moov') {
        if (header || length > 16 * 1024 * 1024) return null;
        header = Buffer.alloc(length - start);
        if ((await handle.read(header, 0, header.length, at + start)).bytesRead !== header.length)
          return invalid();
      }
      at += length;
    }
    return at === size ? header : null;
  } finally {
    await handle.close();
  }
}

function children(data: Buffer, type: string): Buffer[] {
  const matches: Buffer[] = [];
  let pos = 0;
  for (let n = 0; pos + 8 <= data.length && n < 512; n++) {
    const length = data.readUInt32BE(pos);
    if (length < 8 || length > data.length - pos) return [];
    if (data.toString('latin1', pos + 4, pos + 8) === type)
      matches.push(data.subarray(pos + 8, pos + length));
    pos += length;
  }
  return pos === data.length ? matches : [];
}

function one(parent: Buffer, type: string): Buffer {
  const boxes = children(parent, type);
  if (boxes.length !== 1) return invalid();
  return boxes[0];
}

function clock(data: Buffer) {
  if (data.length < 20 || data[0] !== 0) return invalid();
  const scale = data.readUInt32BE(12);
  const length = data.readUInt32BE(16);
  if (!scale || !length || length === 0xffffffff) return invalid();
  return { scale, length };
}

// Only a full pass through the original video, separated by explicit empty
// edits. No cuts, dwell, repeats, resampling, composition offsets or audio loss.
export function movieGapPlan(moov: Buffer): EditSpan[] | null {
  const tracks = children(moov, 'trak');
  const video = tracks.find(track => {
    const mdia = children(track, 'mdia')[0];
    return mdia && children(mdia, 'hdlr')[0]?.toString('latin1', 8, 12) === 'vide';
  });
  if (!video) return null;
  const edits = children(video, 'edts');
  if (!edits.length) return null;
  const elst = children(edits[0], 'elst')[0];
  if (!elst || elst.length < 8 || elst.readUInt32BE(4) < 2) return null;
  const count = elst.readUInt32BE(4);
  if (elst[0] !== 0) return null;
  if (count > 32 || elst.length !== 8 + 12 * count) return invalid();
  const entries = Array.from({ length: count }, (_, index) => ({
    duration: elst.readUInt32BE(8 + 12 * index),
    start: elst.readInt32BE(12 + 12 * index),
    rate: elst.readInt32BE(16 + 12 * index),
  }));
  if (!entries.some(entry => entry.start === -1)) return null;
  if (tracks.length !== 1 || edits.length !== 1 || children(moov, 'mvex').length ||
      elst.readUInt32BE(0) !== 0 || entries[count - 1].start === -1) return invalid();
  one(edits[0], 'elst');
  const movie = clock(one(moov, 'mvhd'));
  const track = one(video, 'tkhd');
  if (track.length < 24 || track[0] !== 0 || track.readUInt32BE(20) !== movie.length ||
      movie.length > 86400 * movie.scale) return invalid();
  const mdia = one(video, 'mdia');
  const media = clock(one(mdia, 'mdhd'));
  const table = one(one(mdia, 'minf'), 'stbl');
  const codec = one(table, 'stsd');
  const times = one(table, 'stts');
  const keys = children(table, 'stss');
  if (codec.length < 16 || codec.readUInt32BE(4) !== 1 ||
      codec.toString('latin1',12,16) !== 'avc1' ||
      children(table,'ctts').length || times.length !== 16 || times.readUInt32BE(4) !== 1 ||
      keys.length > 1) return invalid();
  const delta = times.readUInt32BE(12);
  if (!delta || times.readUInt32BE(8) * delta !== media.length) return invalid();
  const sync = keys[0];
  if (sync && (sync.length < 8 || sync.length !== 8 + 4 * sync.readUInt32BE(4))) return invalid();
  const spans: EditSpan[] = [];
  let ticks = 0;
  let consumed = 0;
  for (const entry of entries) {
    if (!entry.duration || entry.rate !== 65536) return invalid();
    if (entry.start !== -1) {
      const product = entry.duration * media.scale;
      if (!Number.isSafeInteger(product) || product % movie.scale || entry.start !== consumed ||
          consumed % delta || (product / movie.scale) % delta) return invalid();
      const frame = consumed / delta + 1;
      if (sync) {
        let found = false;
        for (let i = 8; i < sync.length; i += 4) {
          if (sync.readUInt32BE(i) === frame) { found = true; break; }
        }
        if (!found) return invalid();
      }
      const durationSeconds = entry.duration / movie.scale;
      // The package duration probe uses microseconds.
      if (entry.duration * 1000000 % movie.scale) return invalid();
      spans.push({
        timelineStartSeconds: ticks / movie.scale,
        durationSeconds,
        mediaStartSeconds: consumed / media.scale,
        frames: product / movie.scale / delta,
      });
      consumed += product / movie.scale;
    }
    ticks += entry.duration;
  }
  if (!spans.length || spans.length > 16 || ticks !== movie.length || consumed !== media.length)
    return invalid();
  return spans;
}

export async function inspectMovieGaps(file: string): Promise<EditSpan[] | null> {
  if (!/\.(?:mov|mp4|m4v)$/i.test(file)) return null;
  const header = await movieHeader(file);
  return header ? movieGapPlan(header) : null;
}
