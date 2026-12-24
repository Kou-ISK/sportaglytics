import {
  MAX_ARCHIVE_SHAPES,
  MAX_PROFILE_CHARS,
  validClassName,
  validDocumentVersion,
  validFieldShape,
  type ArchiveShape,
  type NativeArchiveProfile,
  type ProfileIssue,
} from '../../../src/types/settings/nativeArchiveProfile';
import { UnsupportedWindow, demand } from './binaryPropertyList';
import { field, readWindowSettings, type Archive, type openNativeEnvelope } from './nativeArchive';

type Envelope = ReturnType<typeof openNativeEnvelope>;
type Fields = Map<string, number>;
const exactKeys = (record: Fields, keys: string[]) =>
  record.size === keys.length && keys.every((k) => record.has(k));

function classChain(a: Archive, record: Fields): string[] {
  const p = a.plist;
  const descriptor = p.dict(a.deref(field(record, '$class')), 2);
  const name = p.text(field(descriptor, '$classname'), 128);
  const names = p
    .array(field(descriptor, '$classes'), 16)
    .map((i) => p.text(i, 128));
  demand(
    names[0] === name &&
      names.every(validClassName) &&
      new Set(names).size === names.length,
    'クラス階層を識別できません。',
  );
  return names;
}

// This is a bounded structural observation, not a release identifier or
// execution proof. The only traversals are known records and one UID hop.
// An optional metadata error must not disable an otherwise readable draft.
export function inspectArchiveProfile({
  outer,
  wrap,
  inner,
  compressed,
}: Envelope): NativeArchiveProfile {
  const issues = new Set<ProfileIssue>();
  const shapes = new Map<string, ArchiveShape>();
  let budget = MAX_PROFILE_CHARS;
  let observations = 0;
  function optional<T>(read: () => T, problem: ProfileIssue, fallback: T): T {
    try {
      return read();
    } catch (error) {
      if (!(error instanceof UnsupportedWindow)) throw error;
      issues.add(problem);
      return fallback;
    }
  }
  function header(a: Archive) {
    if (!exactKeys(a.header, ['$archiver', '$version', '$objects', '$top']))
      issues.add('envelope');
    const v = optional(
      () => a.plist.integer(field(a.header, '$version')),
      'version',
      null,
    );
    if (v !== 100000) issues.add('version');
    return v;
  }
  function observe(
    a: Archive,
    role: ArchiveShape['role'],
    record: Fields,
    typed = true,
    ref?: number,
  ) {
    if (issues.has('limit')) return;
    observations += record.size + 1;
    if (observations > 100000) {
      issues.add('limit');
      return;
    }
    const classes: string[] = [];
    if (typed) {
      if (!record.has('$class')) issues.add('missing-class');
      else
        classes.push(
          ...optional(() => classChain(a, record), 'invalid-class', []),
        );
    }
    const fields: string[] = [];
    for (const [key, index] of record) {
      const signature = optional(
        () => {
          const marker = a.plist.markerFamily(index);
          let tag = marker.toString(16);
          if (marker === 8 && a.plist.uid(index) !== 0)
            tag += '>' + a.plist.markerFamily(a.deref(index)).toString(16);
          return key + ':' + tag;
        },
        'reference',
        '',
      );
      if (validFieldShape(signature)) fields.push(signature);
      else issues.add('field');
    }
    fields.sort();
    const shape = { role, classes, fields };
    const key = JSON.stringify(shape);
    const existing = shapes.get(key);
    if (existing) {
      if (ref !== undefined) existing.refs.push(ref);
      return;
    }
    budget -= key.length;
    if (shapes.size >= MAX_ARCHIVE_SHAPES || budget < 0) {
      issues.add('limit');
      return;
    }
    shapes.set(key, { ...shape, refs: ref === undefined ? [] : [ref] });
  }
  const outerVersion = header(outer);
  const innerVersion = header(inner);
  if (
    !exactKeys(outer.top, ['root']) ||
    !exactKeys(wrap, ["a8p73;'mfv;", '973rbp[ag', '$class'])
  )
    issues.add('envelope');
  observe(outer, 'outer', outer.header, false);
  observe(outer, 'wrapper', wrap);
  observe(inner, 'inner', inner.header, false);
  observe(inner, 'window', inner.top, false);
  // A family applies only to the container. It says nothing about
  // a particular application's class semantics or the meaning of an edge.
  const envelope = issues.size === 0 ? 'nested-keyed-100000' : 'unclassified';
  const unknown = readWindowSettings(inner).omittedWindowFields;
  const versionRef = inner.top.get('m_documentVersion');
  const documentVersion = versionRef === undefined ? undefined : optional(() => {
    const index = inner.plist.markerFamily(versionRef) === 8 ? inner.deref(versionRef) : versionRef;
    const value = inner.plist.text(index, 32);
    demand(validDocumentVersion(value), '文書版を識別できません。');
    return value;
  }, 'version', null);
  if (documentVersion) unknown.delete('m_documentVersion');
  if (unknown.size) issues.add('field');
  const refs = new Set<number>();
  const buttonRefs = new Set<number>();
  const p = inner.plist;
  optional(
    () => {
      for (const collection of ['buttons', 'links'] as const) {
        if (issues.has('limit')) break;
        const buttons = collection === 'buttons';
        const key = buttons ? 'm_codeButtons' : 'm_codeButtonLinks';
        const list = p.dict(inner.deref(field(inner.top, key)));
        if (!exactKeys(list, ['NS.objects', '$class'])) issues.add('field');
        observe(inner, collection, list);
        for (const id of inner.group(key, buttons ? 2048 : 10240)) {
          if (issues.has('limit')) break;
          if (refs.has(id)) issues.add('reference');
          const row = p.dict(inner.object(id));
          if (buttons) {
            const kind = p.integer(field(row, 'm_codeButtonType'));
            observe(
              inner,
              kind === 0 ? 'code' : kind === 1 ? 'label' : 'other',
              row,
              true,
              id,
            );
            if (row.has('m_scriptData'))
              observe(
                inner,
                'script',
                p.dict(inner.deref(field(row, 'm_scriptData'))),
                true,
                id,
              );
          } else {
            const from = p.uid(field(row, 'm_fromButton'));
            const to = p.uid(field(row, 'm_toButton'));
            if (from === to || !buttonRefs.has(from) || !buttonRefs.has(to))
              issues.add('reference');
            if (
              !exactKeys(row, [
                '$class',
                'm_fromButton',
                'm_toButton',
                'm_type',
              ])
            )
              issues.add('field');
            observe(inner, 'edge', row, true, id);
          }
          refs.add(id);
          if (buttons) buttonRefs.add(id);
        }
      }
    },
    'limit',
    undefined,
  );
  return {
    schema: 1,
    envelope,
    payload: compressed ? 'zlib' : 'raw',
    outerVersion,
    innerVersion,
    ...(documentVersion !== undefined && { documentVersion }),
    shapes: [...shapes.values()],
    issues: [...issues],
  };
}
