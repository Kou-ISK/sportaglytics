// An observation carried in the working file, never a capability. Even a
// perfectly shaped JSON value does not identify a Hudl release or a command.
const roles = [
  'outer',
  'wrapper',
  'inner',
  'window',
  'buttons',
  'links',
  'code',
  'label',
  'other',
  'script',
  'edge',
] as const;
export type ArchiveShape = {
  role: (typeof roles)[number];
  classes: string[];
  fields: string[];
  // Button/edge UIDs. For a script this is its owning button UID.
  refs: number[];
};
const problems = [
  'version',
  'envelope',
  'missing-class',
  'invalid-class',
  'field',
  'reference',
  'limit',
] as const;
export type ProfileIssue = (typeof problems)[number];
export interface NativeArchiveProfile {
  schema: 1;
  envelope: 'nested-keyed-100000' | 'unclassified';
  payload: 'raw' | 'zlib';
  outerVersion: number | null;
  innerVersion: number | null;
  /** Absent in legacy copies. Null indicates an unreadable value. */
  documentVersion?: string | null;
  shapes: ArchiveShape[];
  issues: ProfileIssue[];
}
export const MAX_ARCHIVE_SHAPES = 48;
export const MAX_PROFILE_CHARS = 32768;
export const validClassName = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= 128 && /^[A-Za-z_$][\w.$]*$/.test(s);
export const validFieldShape = (s: unknown): s is string =>
  typeof s === 'string' &&
  s.length <= 160 &&
  /^(?:[\w.$]+|973rbp\[ag|a8p73;'mfv;):[0-9a-f](?:>[0-9a-f])?$/.test(s);

const record = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const version = (x: unknown) =>
  x === null || (typeof x === 'number' && Number.isSafeInteger(x) && x >= 0);

export const validDocumentVersion = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9]{1,6}(?:\.[0-9]{1,6}){1,3}$/.test(value);

export function isNativeArchiveProfile(x: unknown): x is NativeArchiveProfile {
  let size = 0,
    refs = 0;
  return (
    record(x) &&
    Object.keys(x).length === (Object.prototype.hasOwnProperty.call(x, 'documentVersion') ? 8 : 7) &&
    (!Object.prototype.hasOwnProperty.call(x, 'documentVersion') || x.documentVersion === null ||
      validDocumentVersion(x.documentVersion)) &&
    (x.envelope === 'unclassified' ||
      (x.envelope === 'nested-keyed-100000' &&
        x.outerVersion === 100000 &&
        x.innerVersion === 100000)) &&
    x.schema === 1 &&
    (x.payload === 'raw' || x.payload === 'zlib') &&
    version(x.outerVersion) &&
    version(x.innerVersion) &&
    Array.isArray(x.issues) &&
    x.issues.length <= problems.length &&
    x.issues.every((v: unknown) => problems.some((p) => v === p)) &&
    Array.isArray(x.shapes) &&
    x.shapes.length <= MAX_ARCHIVE_SHAPES &&
    x.shapes.every(
      (v: unknown) =>
        record(v) &&
        Object.keys(v).length === 4 &&
        Array.isArray(v.refs) &&
        (refs += v.refs.length) <= 14336 &&
        v.refs.every(
          (ref: unknown) =>
            typeof ref === 'number' &&
            Number.isInteger(ref) &&
            ref > 0 &&
            ref < 120000,
        ) &&
        roles.some((r) => v.role === r) &&
        Array.isArray(v.classes) &&
        v.classes.length <= 16 &&
        v.classes.every(
          (s: unknown) =>
            validClassName(s) && (size += s.length) <= MAX_PROFILE_CHARS,
        ) &&
        Array.isArray(v.fields) &&
        v.fields.length <= 256 &&
        v.fields.every(
          (s: unknown) =>
            validFieldShape(s) && (size += s.length) <= MAX_PROFILE_CHARS,
        ),
    )
  );
}

// Raw per-button observations shared with the unpacked archive worker.
export const nativeFlagKeys = [
  'blockDeactivateAll', 'blockLabels', 'blockLabelsUnlessLastDown',
  'populateTimeline', 'frameIsLocked',
] as const;
export type NativeFlags = Partial<Record<(typeof nativeFlagKeys)[number], boolean | 'unreadable'>>;

export function nativeFlagsOf(source:NativeFlags):NativeFlags {
  const flags:NativeFlags={};
  for(const key of nativeFlagKeys) if(source[key]!==undefined) flags[key]=source[key];
  return flags;
}
