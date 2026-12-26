// Structural checks. Only original bytes enter this boundary. Never accept a
// serialized profile or write inferred edges to the document.
import { makeNativeDraft } from './nativeDraft';
import { field, openNativeEnvelope } from './nativeArchive';
import { inspectNativeLinks } from '../../../src/shared/codeWindowScript/nativeLinkEvidence';
import { literalRecordingProgram } from '../../../src/shared/codeWindowScript/literalRecordingProgram';
import { nativeFlagKeys } from '../../../src/types/settings/nativeArchiveProfile';

const windowFields =
  'm_backgroundColor:8>d m_backgroundImageFillType:1 m_codeButtonLinks:8>d m_codeButtons:8>d m_defaultLeadTime:2 m_documentVersion:8>5 m_isReadOnly:0 m_linkVisibilityMode:1 m_mergeInstancesDuringCoding:0 m_rememberedWindowFrame:8>d m_showIPadGuides:0 m_windowOpacity:2';
const observed = new Set(
  '$class:8>d chart:8>d m_actionType:1 m_applyLabelBeforeDeactivations:0 m_autoloadRenames:0 m_autoloadRenamesURL:8>d m_backgroundCGImage:8>d m_backgroundColor.cw:8>d m_blockDeactivateAll:0 m_blockLabels:0 m_blockLabelsUnlessLastDown:0 m_borderCGColor:8>d m_borderWidth:2 m_buttonOpacity:2 m_codeButtonType:1 m_customLeadTime:2 m_defaultOutput:8>5 m_defaultOutput:8>6 m_frame.cg:8>d m_frameIsLocked:0 m_hasCustomLeadTime:0 m_hasLagTime:0 m_hotkey:8>d m_hotkeyStringAttributes.cw:8>d m_identifier:8>5 m_instanceSharingEnabled:0 m_lagTime:2 m_lagTimeIsReactive:0 m_nameStringAttributes.cw:8>d m_outputStringAttributes.cw:8>d m_populateTimeline:0 m_primaryName:8>5 m_primaryName:8>6 m_renames.v2:8>d m_scriptData:8>d m_secondaryName:8>5 m_secondaryName:8>6 m_showHotkey:0 m_showIdentifiers:0 m_showLiveTranscription:0 m_showLiveTranscriptionOnActivation:0 m_showOutput:0 m_showTitle:0 m_textOffset.cg:8>d m_wrapText:0'.split(
    ' ',
  ),
);
function exact(actual: string[], expected: string): boolean {
  return actual.join(' ') === expected.split(' ').sort().join(' ');
}
export function readFamily(
  bytes: Buffer,
  name: string,
): ReturnType<typeof makeNativeDraft>['layout'] {
  const { layout } = makeNativeDraft(bytes, name);
  const d = layout.nativeDraft,
    p = d?.archiveProfile;
  const compressed = p?.payload === 'zlib' && p.documentVersion === undefined;
  if (
    !d ||
    !p ||
    (!compressed && (p.documentVersion !== '1.0.1' || p.payload !== 'raw')) ||
    p.outerVersion !== 100000 ||
    p.innerVersion !== 100000 ||
    p.issues.some((i) => i !== 'field' && i !== 'envelope') ||
    !literalRecordingProgram(layout) ||
    d.defaultLeadSeconds === undefined ||
    d.omittedLinkFields.length ||
    d.omittedButtonFields.includes('m_hotkey')
  )
    throw Error('family');
  // Older generic profile reports "envelope" and "field" on the auxiliary UID.
  // Verify that exact fourth field in the original wrapper; its bytes stay opaque.
  const { outer, wrap, inner } = openNativeEnvelope(bytes);
  if (
    outer.top.size !== 1 ||
    outer.header.size !== 4 ||
    inner.header.size !== 4 ||
    inner.plist.dict(inner.deref(field(inner.top, 'm_codeButtons'))).size !==
      2 ||
    inner.plist.dict(inner.deref(field(inner.top, 'm_codeButtonLinks')))
      .size !== 2 ||
    wrap.size !== 4 ||
    outer.plist.bytes(outer.deref(field(wrap, '=[as.]f.g'))).length !== 16
  )
    throw Error('wrapper');
  const scripts = new Set<number>();
  const annotated = new Set<number>();
  for (const s of p.shapes) {
    const c = s.classes.join('/'),
      f = s.fields;
    const valid = (() => {
      switch (s.role) {
        case 'inner':
        case 'outer':
          return !c && exact(f, '$archiver:5 $objects:a $top:d $version:1');
        case 'wrapper':
          return (
            c === 'x38101746/NSObject' &&
            exact(f, "$class:8>d 973rbp[ag:8>4 a8p73;'mfv;:0")
          );
        case 'window':
          return (
            !c &&
            exact(
              f,
              compressed
                ? windowFields.replace(' m_documentVersion:8>5', '')
                : !d.links.length && !f.includes('m_backgroundColor:8>d')
                  ? windowFields.replace('m_backgroundColor:8>d ', '')
                  : windowFields,
            ) &&
            f.length === inner.top.size
          );
        case 'buttons':
        case 'links':
          return (
            c === 'NSArray/NSObject' && exact(f, '$class:8>d NS.objects:a')
          );
        case 'edge':
          return (
            c === 'CWLink/NSObject' &&
            exact(f, '$class:8>d m_fromButton:8>d m_toButton:8>d m_type:8>1')
          );
        case 'script':
          for (const ref of s.refs) {
            scripts.add(ref);
            const b = inner.plist.dict(inner.object(ref));
            if (
              inner.plist.dict(inner.deref(field(b, 'm_scriptData'))).size !==
              f.length
            )
              return false;
          }
          return (
            c === 'script_data_threads_SJ/script_data_SJ/NSObject' &&
            f.includes('script_regular_expression:0') &&
            f.every((k) =>
              [
                '$class:8>d',
                'script_regular_expression:0',
                'script_code:8>5',
                'script_code:8>6',
              ].includes(k),
            )
          );
        default:
          for (const ref of s.refs) {
            annotated.add(ref);
            if (inner.plist.dict(inner.object(ref)).size !== f.length)
              return false;
          }
          return (
            c === 'CWButton/NSObject' &&
            f.every(
              (k) =>
                observed.has(k) &&
                (!compressed ||
                  ![
                    'chart:8>d',
                    'm_instanceSharingEnabled:0',
                    'm_autoloadRenamesURL:8>d',
                    'm_renames.v2:8>d',
                  ].includes(k)),
            ) &&
            ['m_codeButtonType:1', 'm_actionType:1', 'm_scriptData:8>d'].every(
              (k) => f.includes(k),
            )
          );
      }
    })();
    if (!valid) throw Error('shape-' + s.role);
  }
  if (
    layout.buttons.some(
      ({ nativeOrigin: o }) =>
        !o ||
        !scripts.has(o.ref) ||
        !annotated.has(o.ref) ||
        o.scriptRegularExpression !== false ||
        nativeFlagKeys.some((k) => o[k] === 'unreadable'),
    )
  )
    throw Error('button');
  if (compressed) {
    for (const { role, fields } of p.shapes)
      if (role === 'code' || role === 'label' || role === 'other') {
        if (
          ![
            'm_hasCustomLeadTime:0',
            'm_hasLagTime:0',
            'm_blockLabels:0',
            'm_applyLabelBeforeDeactivations:0',
            'm_showLiveTranscription:0',
            'm_showLiveTranscriptionOnActivation:0',
          ].every((f) => fields.includes(f))
        )
          throw Error('grouped-shape');
      }
    validateGroupedArchive(layout);
    return layout;
  }
  const seen = new Set<string>();
  const exclusive = new Set<string>();
  for (const { from, to, issues, link } of inspectNativeLinks(layout).rows) {
    if (!from || !to || issues.length || ![0, 1, 2].includes(link.kind))
      throw Error('edge');
    const key = from.id + '/' + to.id;
    if (link.kind === 0) exclusive.add(key);
    if (
      exclusive.has(to.id + '/' + from.id) ||
      seen.has(key) ||
      (link.kind === 0 &&
        (seen.has(to.id + '/' + from.id) ||
          from.nativeOrigin?.role !== 'code' ||
          to.nativeOrigin?.role !== 'code')) ||
      (link.kind === 2 && to.nativeOrigin?.role !== 'code')
    )
      throw Error('topology');
    seen.add(key);
  }
  return layout;
}

// An independent, falsifiable family hypothesis. Never infer an enum from
// compression alone. Require the observed role, scope and reset relations.
function validateGroupedArchive(
  layout: ReturnType<typeof makeNativeDraft>['layout'],
) {
  const { rows } = inspectNativeLinks(layout);
  const pairs = new Set<string>(),
    labels = new Set<string>();
  type Adj = Map<string, Set<string>>;
  const exclusive: Adj = new Map(),
    on: Adj = new Map(),
    off: Adj = new Map(),
    scopes: Adj = new Map(),
    muted: Adj = new Map();
  function add(m: Adj, a: string, b: string) {
    const list = m.get(a) ?? new Set<string>();
    list.add(b);
    m.set(a, list);
  }
  for (const { from, to, issues, link } of rows) {
    if (!from || !to || issues.length || ![0, 1, 2].includes(link.kind))
      throw Error('edge');
    const a = from.id,
      b = to.id;
    const pair = JSON.stringify([a, b].sort());
    if (a === b || pairs.has(pair)) throw Error('ambiguous-pair');
    pairs.add(pair);
    for (const button of [from, to]) {
      const o = button.nativeOrigin!;
      if (
        !['code', 'label'].includes(o.role) ||
        o.actionTypeRaw !== 0 ||
        (button.scriptSource !== undefined && button.scriptSource !== '')
      )
        throw Error('grouped-endpoint');
      if (o.role === 'label') {
        if (
          o.sourceTiming?.lagEnabled !== false ||
          o.applyLabelBeforeDeactivations !== false ||
          !o.secondaryName?.trim()
        )
          throw Error('label-role');
        labels.add(button.id);
      }
    }
    if (link.kind === 0) {
      if (!labels.has(b)) {
        if (labels.has(a)) throw Error('scope-direction');
        add(exclusive, a, b);
        add(exclusive, b, a);
      } else {
        if (from.nativeOrigin!.secondaryName !== to.nativeOrigin!.secondaryName)
          throw Error('scope-group');
        if (labels.has(a)) {
          add(muted, a, b);
          add(muted, b, a);
        } else add(scopes, b, a);
      }
    } else if (link.kind === 1) {
      if (labels.has(b)) throw Error('activation-target');
      add(on, a, b);
    } else {
      if (labels.has(b) && labels.has(a)) throw Error('reset-source');
      add(off, a, b);
    }
  }
  function coversPair(targets: Set<string>) {
    for (const t of targets)
      for (const peer of exclusive.get(t) ?? [])
        if (targets.has(peer)) return true;
    return false;
  }
  for (const targets of on.values()) {
    if (
      coversPair(targets) ||
      [...targets].some((t) => on.has(t) || off.has(t))
    )
      throw Error('ambiguous-start');
  }
  const covered = new Set<string>();
  for (const targets of off.values()) {
    if ([...targets].some((t) => off.has(t))) throw Error('ambiguous-stop');
    for (const t of targets) {
      if (!labels.has(t)) continue;
      const scope = scopes.get(t),
        starts = on.get(t);
      if (
        covered.has(t) ||
        !scope ||
        !coversPair(scope) ||
        !starts ||
        [...scope, ...starts, ...(muted.get(t) ?? [])].some(
          (v) => !targets.has(v),
        ) ||
        [...starts].some((v) => scope.has(v))
      )
        throw Error('incomplete-reset');
      covered.add(t);
    }
  }
  if (
    !covered.size ||
    covered.size !== scopes.size ||
    [...muted.keys()].some((t) => !covered.has(t))
  )
    throw Error('missing-witness');
}
