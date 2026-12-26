// Standalone, offline, stdin only. Never print input, parser diagnostics,
// binding IDs, issue messages or caught errors. See docs/sportscode-acceptance.md.
import { linkObservations } from './cw-link-observations';
import { compileNativeCodeTitle } from '../src/shared/codeWindowScript/textProgram';
import { linkedStateReads } from '../src/features/videoPlayer/components/Controls/domain/linkedStateNotice';
import { normalizeAppSettings } from '../src/types/settings/normalizers';
import { isCodeWindowFilePayload } from '../src/features/videoPlayer/components/Controls/gateways/codeWindowRuntimeFileGateway';
import { resolveScriptedLayout } from '../src/features/videoPlayer/components/Controls/domain/scriptedLayout';
import { nativeRecordingTiming } from '../src/features/videoPlayer/components/Controls/domain/nativeRecordingButton';
import { inspectNativeLinks } from '../src/shared/codeWindowScript/nativeLinkEvidence';
import { nativeShortcutNotices, resolveCodeWindowKeys } from '../src/features/videoPlayer/app/codeWindowKeyBindings';
import { legacyRecordingEvent, resolveArchivedShortcut } from '../src/types/settings/archivedRecordingShortcut';
import { chordId, reservedRecordingKey } from '../src/features/videoPlayer/app/recordingKeyOwnership';
import { findMatchingHotkey, matchesHotkeyEvent, parseElectronKey } from '../src/hooks/globalHotkeyUtils';
import { usesAppleKeyboard } from '../src/utils/platformShortcut';

function counts() {
  return {
    archivedCandidate: 0, manualCandidate: 0, otherMode: 0,
    waiting: 0, waitingConflict: 0, duplicate: 0, reserved: 0,
    manualPriority: 0, localCopyPriority: 0, unsupportedKey: 0,
    unknownType: 0, nativeLink: 0, timing: 0, script: 0, unavailable: 0,
  };
}

function audit(input: unknown) {
  if (!isCodeWindowFilePayload(input)) throw Error();
  const { layout } = input;
  // Legacy v1/v2 payloads do not enforce unique IDs at the file gateway.
  if (layout.buttons.length > 4096 ||
      layout.buttons.some(b => typeof b.id !== 'string' || !b.id ||
        typeof b.name !== 'string' || (b.hotkey !== undefined && typeof b.hotkey !== 'string')) ||
      new Set(layout.buttons.map(b => b.id)).size !== layout.buttons.length)
    throw Error();

  // The initial, editable Code Window. No active recordings and no private
  // settings, presets, input-source information or user-controlled execution.
  const workspace = normalizeAppSettings({}).hotkeys.filter(k => !k.id.startsWith('codewindow-'));
  const projection = resolveScriptedLayout(layout, true, []);
  const buttons = projection.layout!.buttons;
  const { blockedRefs } = inspectNativeLinks(layout);
  const waiting = new Set(nativeShortcutNotices(projection, workspace).waiting.map(i => i.id));
  const bindings = resolveCodeWindowKeys(buttons.filter(b => !projection.unavailable.has(b.id)), workspace);
  const manualIssues = new Set(bindings.issues.map(i => i.id));
  const authored = new Map(layout.buttons.map(b => [b.id, b]));
  const blockedAssignments = new Set<string>();
  const linkedTargets = new Set<string>();
  const linked = linkedStateReads(layout, projection.statuses);
  // Keep these counters separate from shortcut ownership. They overlap:
  // an unresolved caption can hide a later read of an unclassified state.
  const conditionalCodes = {
    parsedPairs: 0, waiting: 0, blocked: 0, nameRead: 0, stateRead: 0,
    colorRead: 0, other: 0, linkedStateReads: 0, linkedStateSources: 0,
  };
  // Fixed categories only. Do not disclose IDs, script text or arbitrary
  // numeric payloads. The buckets describe storage, not executable roles.
  let passiveRowCounts = 0;
  const observations = new Map<string, {
    kind: string; action: string; total: number; scripts: number; links: number;
    archivedKeys: number; reportSelections: number;
  }>();
  for (const button of layout.buttons) {
    const origin = button.nativeOrigin;
    if (button.type !== 'native' || !origin) continue;
    const kind = [0,1,2,3,4].includes(origin.kind) ? String(origin.kind) : 'other';
    const raw = origin.actionTypeRaw;
    const action = raw === undefined ? 'absent' : raw === 'unreadable' ? raw :
      raw === 0 || raw === 1 ? String(raw) : 'other';
    const key = kind + '/' + action;
    const bucket = observations.get(key) ?? {
      kind, action, total: 0, scripts: 0, links: 0, archivedKeys: 0, reportSelections: 0,
    };
    bucket.total++;
    if (button.scriptSource?.trim()) bucket.scripts++;
    if (blockedRefs.has(origin.ref)) bucket.links++;
    if (origin.shortcut) bucket.archivedKeys++;
    if (projection.reportOnly?.get(button.id)?.displayOnly) passiveRowCounts++;
    else if (projection.reportOnly?.has(button.id)) bucket.reportSelections++;
    observations.set(key, bucket);
  }
  const summary = {
    archiveButtons: [...observations.values()].sort((a,b) =>
      a.kind.localeCompare(b.kind) || a.action.localeCompare(b.action)),
    conditionalCodes, passiveRowCounts,
    manualTiming: { dormantReactive: 0, unspecifiedLead: 0, inheritedLead: 0 },
    appleDefaults: Number(usesAppleKeyboard(bindings.platform)),
    buttons: buttons.length, unassigned: 0, unreadable: 0, indeterminate: 0,
    assignments: 0, native: 0, copied: 0, manual: 0,
    uniqueArchivedChords: 0, duplicateArchivedAssignments: 0,
    uniqueManualAccelerators: 0, duplicateManualAssignments: 0,
    code: counts(), label: counts(),
  };
  const archived = new Set<string>();
  const manual = new Set<string>();
  const duplicateArchived = new Set<string>();
  const duplicateManual = new Set<string>();
  const assigned = buttons.flatMap(button => {
    const origin = button.nativeOrigin;
    const event = origin?.shortcut ?? button.copiedShortcutEvent ??
      (button.copiedRecordingKey && legacyRecordingEvent(button.copiedRecordingKey));
    if (!button.hotkey && !event) {
      if (origin?.shortcutReadStatus === 'unreadable') summary.unreadable++;
      else if (origin && !origin.shortcutReadStatus && layout.nativeDraft?.omittedButtonFields.includes('m_hotkey'))
        summary.indeterminate++;
      else summary.unassigned++;
      return [];
    }
    summary.assignments++;
    if (button.hotkey) summary.manual++;
    else if (origin) summary.native++;
    else summary.copied++;
    const parsed = event && !button.hotkey ? resolveArchivedShortcut(event) : undefined;
    const chord = parsed && 'chord' in parsed ? parsed.chord : undefined;
    const accelerator = button.hotkey ? parseElectronKey(button.hotkey, bindings.platform) : undefined;
    if (chord) {
      const key = chordId(chord);
      if (archived.has(key)) duplicateArchived.add(key);
      archived.add(key);
    }
    if (accelerator) {
      const key = JSON.stringify(accelerator);
      if (manual.has(key)) duplicateManual.add(key);
      manual.add(key);
    }
    return [{ button, chord, accelerator }];
  });
  summary.uniqueArchivedChords = archived.size;
  summary.uniqueManualAccelerators = manual.size;
  for (const { button, chord, accelerator } of assigned) {
    const { id, nativeOrigin: origin } = button;
    const key = chord && chordId(chord);
    const manualDuplicate = !!accelerator && duplicateManual.has(JSON.stringify(accelerator));
    if (manualDuplicate) summary.duplicateManualAssignments++;
    if (key && duplicateArchived.has(key)) summary.duplicateArchivedAssignments++;
    const classify = (): keyof ReturnType<typeof counts> => {
      if (!button.hotkey && !chord) return 'unsupportedKey';
      if (origin?.role === 'unsupported') return 'unknownType';
      if (origin && blockedRefs.has(origin.ref)) return 'nativeLink';
      if (origin?.role === 'code' && !nativeRecordingTiming(origin.sourceTiming, layout.nativeDraft)) return 'timing';
      if (projection.waiting.has(id)) return waiting.has(id) ? 'waiting' : 'waitingConflict';
      if (projection.unavailable.has(id))
        return projection.statuses.get(id)?.status === 'blocked' ? 'script' : 'unavailable';
      if (button.hotkey) {
        if (!accelerator?.key) return 'unsupportedKey';
        if (manualDuplicate) return 'duplicate';
        return manualIssues.has(id) ? 'reserved' : 'manualCandidate';
      }
      if (!chord || !key) return 'unsupportedKey';
      if (bindings.groups.get(key)?.[0]?.id === id) return 'archivedCandidate';
      if (reservedRecordingKey(chord, bindings.platform) ||
          findMatchingHotkey(chord, bindings.reserved)) return 'reserved';
      if (bindings.manuals.some(m => matchesHotkeyEvent(chord, m.chord))) return 'manualPriority';
      if (bindings.groups.has(key)) return 'localCopyPriority';
      return duplicateArchived.has(key) ? 'duplicate' : 'unavailable';
    };
    const reason = classify();
    if (reason === 'nativeLink') blockedAssignments.add(id);
    summary.code[reason]++;
    const raw = authored.get(id);
    if (origin?.role === 'code' && raw?.type === 'native' &&
        raw.scriptSource && !blockedRefs.has(origin.ref)) {
      const reads = linked.get(id) ?? [];
      conditionalCodes.linkedStateReads += reads.length;
      for (const read of reads) linkedTargets.add(read.targetId);
      const program = compileNativeCodeTitle(raw.scriptSource);
      if (program.ok && program.value.some(s => s.kind === 'rename' && s.pairedColor)) {
        conditionalCodes.parsedPairs++;
        if (projection.waiting.has(id)) conditionalCodes.waiting++;
        const status = projection.statuses.get(id);
        if (status?.status === 'blocked') {
          conditionalCodes.blocked++;
          const line = status.issue.line;
          const field = program.value.find(s => s.line === line);
          if (field?.kind === 'assign') conditionalCodes.nameRead++;
          else if (field?.kind === 'rename') conditionalCodes.stateRead++;
          else if (program.value.some(s => s.kind === 'rename' && s.pairedColor?.line === line))
            conditionalCodes.colorRead++;
          else conditionalCodes.other++;
        }
      }
    }
    // The listener first arbitrates all buttons, then checks Label mode.
    const candidate = reason === 'manualCandidate' || reason === 'archivedCandidate';
    if (candidate && origin?.role === 'code' && raw?.type === 'native' &&
        origin.sourceTiming?.lagEnabled === false) {
      if (origin.sourceTiming.lagReactive) summary.manualTiming.dormantReactive++;
      if (origin.sourceTiming.customLeadEnabled === false) {
        if (layout.nativeDraft?.defaultLeadSeconds === undefined) summary.manualTiming.unspecifiedLead++;
        else summary.manualTiming.inheritedLead++;
      }
    }
    summary.label[candidate && button.type !== 'label' ? 'otherMode' : reason]++;
  }
  conditionalCodes.linkedStateSources = linkedTargets.size;
  return { ...summary, linkObservations: linkObservations(layout, blockedAssignments, linkedTargets) };
}

async function main() {
  if (process.argv.length !== 2 || process.stdin.isTTY) throw Error();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 32 * 1024 * 1024) throw Error();
    chunks.push(chunk);
  }
  const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  process.stdout.write(JSON.stringify(audit(data)) + '\n');
}

main().catch(() => {
  process.stderr.write('STCW_AUDIT_REJECTED\n');
  process.exitCode = 1;
});
