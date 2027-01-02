import { observeChart } from './observedChart';
import { nativeFlagKeys, type NativeFlags } from '../../../src/types/settings/nativeArchiveProfile';
import { inspectArchiveProfile } from './archiveProfile';
// Main-process data model only: neither a runnable window nor an IPC payload.
// Source and names may contain private user data. Never log/serialize by default.
import type { NativeButtonTiming } from '../../../src/types/settings/nativeDraft';
import type { NativeShortcut } from '../../../src/types/settings/nativeShortcut';
import { demand, UnsupportedWindow } from './binaryPropertyList';
import {
  BUTTON_APPEARANCE_FIELDS,
  createNativeAppearanceReader,
} from './nativeAppearance';
import { field, readWindowSettings, openNativeEnvelope } from './nativeArchive';

export function decodeAuthoringSnapshot(bytes: Buffer) {
  const envelope = openNativeEnvelope(bytes);
  const a = envelope.inner;
  const p = a.plist;
  const appearance = createNativeAppearanceReader(a);
  const keys = new Set<number>();
  let budget = 0;
  function text(ref: number | undefined, max = 4096) {
    if (ref === undefined) return undefined;
    const value = p.text(a.deref(ref), max);
    budget += value.length;
    demand(budget <= 4_194_304, '文字列の合計が上限を超えています。');
    return value;
  }
  function frame(ref: number | undefined) {
    if (ref === undefined) return undefined;
    const dict = p.dict(a.deref(ref));
    const names = p.array(field(dict, 'NS.keys'), 4);
    const values = p.array(field(dict, 'NS.objects'), 4);
    demand(names.length === 4 && values.length === 4, '未対応の矩形形式です。');
    const coords = new Map(
      names.map((n, i) => [
        p.text(a.deref(n), 8),
        p.coordinate(a.deref(values[i])),
      ]),
    );
    const x = field(coords, 'X'),
      y = field(coords, 'Y'),
      width = field(coords, 'Width'),
      height = field(coords, 'Height');
    demand(width >= 0 && height >= 0, '負の寸法には対応していません。');
    return { x, y, width, height };
  }
  const timingKeys = {
    customLeadEnabled: 'm_hasCustomLeadTime',
    customLeadSeconds: 'm_customLeadTime',
    lagEnabled: 'm_hasLagTime',
    lagSeconds: 'm_lagTime',
    lagReactive: 'm_lagTimeIsReactive',
  } as const;
  function observeTiming(
    b: Map<string, number>,
  ): NativeButtonTiming | undefined {
    const observed: NativeButtonTiming = {};
    const boolKeys = [
      'customLeadEnabled',
      'lagEnabled',
      'lagReactive',
    ] as const;
    const numberKeys = ['customLeadSeconds', 'lagSeconds'] as const;
    for (const key of boolKeys) {
      const ref = b.get(timingKeys[key]);
      if (ref !== undefined) observed[key] = p.boolean(ref);
    }
    for (const key of numberKeys) {
      const ref = b.get(timingKeys[key]);
      if (ref !== undefined) observed[key] = p.coordinate(ref);
    }
    return Object.keys(observed).length ? observed : undefined;
  }
  const known = [
    '$class',
    'm_primaryName',
    'm_secondaryName',
    'm_identifier',
    'm_scriptData',
    'm_hotkey',
    'm_frame.cg',
    'm_codeButtonType',
    'm_applyLabelBeforeDeactivations',
    ...Object.values(timingKeys),
    ...nativeFlagKeys.map(key=>'m_'+key),
    ...BUTTON_APPEARANCE_FIELDS,
  ];
  const omittedButtonFields = new Set<string>();
  const omittedScriptFields = new Set<string>();
  function readShortcut(ref: number | undefined): NativeShortcut | null | undefined {
    if (ref === undefined) return undefined;
    try {
      if (p.uid(ref) === 0) return undefined;
      const keyEvent = p.dict(a.deref(ref)).get('m_keyEvent');
      if (keyEvent === undefined) {
        omittedButtonFields.add('m_hotkey');
        return null;
      }
      if (p.uid(keyEvent) === 0) return undefined;
      const fields = p.dict(a.deref(keyEvent));
      const keys = text(field(fields, 'NSKeys'), 64);
      const unmodifiedKeys = text(field(fields, 'NSUnmodKeys'), 64);
      const keyCode = p.integer(field(fields, 'NSKeyCode'));
      const modifierFlags = p.integer(field(fields, 'NSModifierFlags'));
      // The plist reader already bounds strings and reads safe unsigned integers.
      if (keys !== undefined && unmodifiedKeys !== undefined && keyCode <= 0xffff)
        return { keys, unmodifiedKeys, keyCode, modifierFlags };
    } catch (error) {
      if (!(error instanceof UnsupportedWindow)) throw error;
    }
    omittedButtonFields.add('m_hotkey');
    return null;
  }
  // Keep the unsupported-field diagnostic for all general execution paths
  // (including older readers). Record the literal separately for stored names.
  function scriptFlag(script?: Map<string, number>): boolean | 'unreadable' | undefined {
    const ref = script?.get('script_regular_expression');
    if (ref === undefined) return;
    try {
      return p.boolean(ref);
    } catch (error) {
      if (!(error instanceof UnsupportedWindow)) throw error;
      return 'unreadable';
    }
  }
  const buttons = a.group('m_codeButtons', 2048).map((ref) => {
    demand(!keys.has(ref), 'ボタンのオブジェクトが重複しています。');
    keys.add(ref);
    const b = p.dict(a.object(ref));
    for (const key of b.keys())
      if (!known.includes(key)) omittedButtonFields.add(key);
    const code = b.get('m_scriptData');
    const script = code === undefined ? undefined : p.dict(a.deref(code));
    if (script)
      for (const key of script.keys())
        if (key !== '$class' && key !== 'script_code')
          omittedScriptFields.add(key);
    const kind = p.integer(field(b, 'm_codeButtonType'));
    // Retain the original observation per button. Leave the field in
    // omittedButtonFields: no enum semantics have been established.
    const autoload = b.get('m_autoloadRenames');
    let autoloadRenamesRaw: boolean | 'unreadable' | undefined;
    if (autoload !== undefined) {
      try {
        autoloadRenamesRaw = p.boolean(autoload);
      } catch (error) {
        if (!(error instanceof UnsupportedWindow)) throw error;
        autoloadRenamesRaw = 'unreadable';
      }
    }
    const chartRaw = observeChart(a, b.get('chart'));
    const action = b.get('m_actionType');
    let actionTypeRaw: number | 'unreadable' | undefined;
    if (action !== undefined) {
      try {
        actionTypeRaw = p.integer(action);
      } catch (error) {
        if (!(error instanceof UnsupportedWindow)) throw error;
        actionTypeRaw = 'unreadable';
      }
    }
    const timing = b.get('m_applyLabelBeforeDeactivations');
    const flags: NativeFlags = {};
    for (const key of nativeFlagKeys) {
      const fieldName = 'm_' + key;
      const ref = b.get(fieldName);
      if (ref === undefined) continue;
      try {
        flags[key] = p.boolean(ref);
      } catch (error) {
        if (!(error instanceof UnsupportedWindow)) throw error;
        flags[key] = 'unreadable';
        omittedButtonFields.add(fieldName);
      }
    }
    return {
      ...flags,
      ...(autoloadRenamesRaw === undefined ? {} : { autoloadRenamesRaw }),
      ...(chartRaw === undefined ? {} : { chartRaw }),
      ...(actionTypeRaw === undefined ? {} : { actionTypeRaw }),
      ref,
      kind,
      role:
        kind === 0
          ? ('code' as const)
          : kind === 1
            ? ('label' as const)
            : ('unsupported' as const),
      primaryName: text(field(b, 'm_primaryName'))!,
      secondaryName: text(b.get('m_secondaryName')),
      identifier: text(b.get('m_identifier')),
      scriptRegularExpression: scriptFlag(script),
      source: text(script?.get('script_code'), 1_048_576),
      shortcut: readShortcut(b.get('m_hotkey')),
      sourceTiming: observeTiming(b),
      appearance: appearance.readButton(b, omittedButtonFields),
      frame: frame(b.get('m_frame.cg')),
      applyLabelBeforeDeactivations:
        timing === undefined ? undefined : p.boolean(timing),
    };
  });
  const omittedLinkFields = new Set<string>();
  const links = a.group('m_codeButtonLinks', 10240).map((ref) => {
    const b = p.dict(a.object(ref)),
      from = p.uid(field(b, 'm_fromButton')),
      to = p.uid(field(b, 'm_toButton'));
    a.object(from);
    a.object(to);
    for (const key of b.keys())
      if (!['$class', 'm_type', 'm_fromButton', 'm_toButton'].includes(key))
        omittedLinkFields.add(key);
    return {
      ref,
      from,
      to,
      kind: p.integer(a.deref(field(b, 'm_type'))),
      unresolved: !keys.has(from) || !keys.has(to),
    };
  });
  const { omittedWindowFields, ...settings } = readWindowSettings(a);
  // This optional dictionary is independent of button frames and the
  // canvas origin. Never use archived screen coordinates for OS placement.
  let rememberedWindowFrameRaw: ReturnType<typeof frame>;
  const windowFrame = a.top.get('m_rememberedWindowFrame');
  if (windowFrame !== undefined) {
    try {
      const dict = p.dict(a.deref(windowFrame));
      if ([...dict.keys()].every(key => ['NS.keys', 'NS.objects', '$class'].includes(key)))
        rememberedWindowFrameRaw = frame(windowFrame);
    } catch (error) {
      if (!(error instanceof UnsupportedWindow)) throw error;
    }
  }
  const canvasAppearance = appearance.readCanvas(omittedWindowFields);
  const archiveProfile = inspectArchiveProfile(envelope);
  if (archiveProfile.documentVersion) omittedWindowFields.delete('m_documentVersion');
  if ((omittedWindowFields.size || omittedButtonFields.size ||
       omittedLinkFields.size || omittedScriptFields.size) &&
      !archiveProfile.issues.includes('field')) archiveProfile.issues.push('field');
  return {
    archiveProfile,
    canvasAppearance,
    rememberedWindowFrameRaw,
    ...settings,
    format: 'native-authoring-snapshot-v1' as const,
    runnable: false as const,
    buttons,
    links,
    diagnostics: {
      unsupportedButtonRefs: buttons
        .filter((b) => b.role === 'unsupported')
        .map((b) => b.ref),
      missingFrameRefs: buttons.filter((b) => !b.frame).map((b) => b.ref),
      omittedButtonFields: [...omittedButtonFields],
      omittedScriptFields: [...omittedScriptFields],
      omittedLinkFields: [...omittedLinkFields],
      omittedWindowFields: [...omittedWindowFields],
      linkExecution: 'not-mapped' as const,
      scriptExecution: 'not-mapped' as const,
    },
  };
}
