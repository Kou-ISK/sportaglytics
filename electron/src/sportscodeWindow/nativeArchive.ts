import { inflateSync } from 'node:zlib';
import { BinaryPropertyList, demand, UnsupportedWindow } from './binaryPropertyList';
type Fields = Map<string, number>;
export function field(record: Fields, name: string): number {
  const value = record.get(name);
  demand(value !== undefined, '必要なフィールドがありません。');
  return value;
}
export class Archive {
  readonly header: Fields;
  readonly top: Fields;
  readonly plist: BinaryPropertyList;
  private readonly objects: number[];
  constructor(data: Buffer) {
    const p = (this.plist = new BinaryPropertyList(data));
    const root = (this.header = p.dict(p.root));
    demand(
      p.text(field(root, '$archiver'), 32) === 'NSKeyedArchiver',
      '未対応のアーカイブです。',
    );
    this.top = p.dict(field(root, '$top'));
    this.objects = p.array(field(root, '$objects'), 120_000);
  }
  object(id: number): number {
    demand(id > 0 && id < this.objects.length, '原本の参照先が不正です。');
    return this.objects[id];
  }
  deref(ref: number): number {
    return this.object(this.plist.uid(ref));
  }
  group(key: string, max: number): number[] {
    return this.plist
      .array(
        field(this.plist.dict(this.deref(field(this.top, key))), 'NS.objects'),
        max,
      )
      .map((ref) => this.plist.uid(ref));
  }
}
const MAX_FILE = 8 * 1024 * 1024,
  MAX_INNER = 32 * 1024 * 1024;
export const MAX_CODE_WINDOW_BYTES = MAX_FILE;
export function openNativeEnvelope(data: Buffer) {
  demand(data.length <= MAX_FILE, '8 MiBを超える原本は検査できません。');
  const outer = new Archive(data),
    o = outer.plist;
  const wrap = o.dict(outer.deref(field(outer.top, 'root')));
  demand(o.isFalse(field(wrap, "a8p73;'mfv;")), '未対応のラッパー形式です。');
  const raw = o.bytes(outer.deref(field(wrap, '973rbp[ag')));
  let content = raw;
  if (raw.subarray(0, 8).toString() !== 'bplist00') {
    // info exposes consumed input, so do not accept concatenated/trailing payloads.
    const decoded = inflateSync(raw, {
      maxOutputLength: MAX_INNER,
      info: true,
    });
    // Node's @types declares only Buffer for inflateSync (even with info:true).
    demand(
      'buffer' in decoded &&
        'engine' in decoded &&
        Buffer.isBuffer(decoded.buffer) &&
        typeof decoded.engine === 'object' &&
        decoded.engine !== null &&
        'bytesWritten' in decoded.engine &&
        decoded.engine.bytesWritten === raw.length,
      '未対応の圧縮データです。',
    );
    content = decoded.buffer;
  }
  return {
    outer,
    wrap,
    inner: new Archive(content),
    compressed: content !== raw,
  };
}

export function openNativeArchive(data: Buffer): Archive {
  return openNativeEnvelope(data).inner;
}

// These are direct scalar settings of the *inner* archive. Never follow a
// UID, interpret a numeric flag as a boolean, or fill in an absent default.
export function readWindowSettings(inner: Archive): {
  defaultLeadSeconds?: number;
  mergeInstancesDuringCoding?: boolean;
  isReadOnly?: boolean | 'unreadable';
  windowOpacityRaw?: number;
  linkVisibilityModeRaw?: number;
  backgroundImageFillTypeRaw?: number;
  showIPadGuidesRaw?: boolean;
  omittedWindowFields: Set<string>;
} {
  const omittedWindowFields = new Set(inner.top.keys());
  for (const name of ['m_codeButtons', 'm_codeButtonLinks', 'm_backgroundColor'])
    omittedWindowFields.delete(name);
  function read<T>(key: string, decode: (ref: number) => T): T | undefined {
    const ref = inner.top.get(key);
    if (ref === undefined) return;
    try {
      return decode(ref);
    } catch (error) {
      if (!(error instanceof UnsupportedWindow)) throw error;
    }
  }
  const flag = (key: string): boolean | undefined => {
    const value = read(key, ref => inner.plist.boolean(ref));
    if (value !== undefined) omittedWindowFields.delete(key);
    return value;
  };
  const lead = read('m_defaultLeadTime', ref => inner.plist.coordinate(ref));
  const defaultLeadSeconds = lead !== undefined && lead >= 0 ? lead : undefined;
  if (defaultLeadSeconds !== undefined) omittedWindowFields.delete('m_defaultLeadTime');
  const isReadOnly = flag('m_isReadOnly');
  return {
    defaultLeadSeconds,
    mergeInstancesDuringCoding: flag('m_mergeInstancesDuringCoding'),
    isReadOnly: isReadOnly ?? (inner.top.has('m_isReadOnly') ? 'unreadable' : undefined),
    // Preserve the value AND the unresolved marker. The scale is unverified.
    windowOpacityRaw: read('m_windowOpacity', ref => inner.plist.coordinate(ref)),
    // Only direct primitives. No mapping from these display settings to link execution.
    linkVisibilityModeRaw: read('m_linkVisibilityMode', ref => inner.plist.integer(ref)),
    backgroundImageFillTypeRaw: read('m_backgroundImageFillType', ref => inner.plist.integer(ref)),
    showIPadGuidesRaw: read('m_showIPadGuides', ref => inner.plist.boolean(ref)),
    omittedWindowFields,
  };
}
