import { numericReading } from '../../../../../shared/codeWindowScript/reportSlice';
import { hasObservedRecipient, literalObservedLabels, observedStateReader } from './observedLabel';
import { archiveActions } from './archiveActions';
import { nativeDisplays } from './nativeDisplays';
import {dynamicSwitches, switchNames} from './dynamicSwitches';
import {passiveLabels, type PassivePlan} from './passiveLabels';
import { authoredProgram } from './authoredProgram';
import { executionSource, literalRecordingProgram, nativeBindingScope } from './nativeProgram';
import { validIndependentStarts, validRecordingCode } from '../../../../../types/settings/independentStarts';
import { zoneEffects, zonePlans } from './zoneLabels';
import { parsePeriodLabel } from '../../../../../shared/codeWindowScript/periodLabel';
import { bindNativeStoredData } from './nativeStoredData';
import { bindReportFilters } from './reportFilters';
import { resolveSwitches } from '../../../../../shared/codeWindowScript/toggleEdges';
import { bindNativePush, type PushRoute } from './nativePush';
import { linkedStateNotices } from './linkedStateNotice';
import { bindCountColorSources } from './countColorBindings';
import { parseInstanceCount } from '../../../../../shared/codeWindowScript/instanceCount';
import { reportWindowFields, isLiteralArchive, bindCountNames, reportSelections, selfCountingCodes } from './countBindings';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import { inspectNativeLinks } from '../../../../../shared/codeWindowScript/nativeLinkEvidence';
import { projectNativeRecordingButton } from './nativeRecordingButton';
import { resolveCodeWindowNames } from '../../../../../shared/codeWindowScript/resolveNames';
import type { ResolvedButtonScript } from '../../../../../shared/codeWindowScript/resolveNames';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';

import { percentageBar } from './percentageBar';

type ScriptedLayout = {
  actions?: ReturnType<typeof archiveActions>;
  /** Detached presses must identify the recording/switch snapshot. */
  observedLabels?: ReadonlySet<string>;
  passive?: PassivePlan;
  dynamic?: ReturnType<typeof dynamicSwitches>;
  percentage?: ReturnType<typeof percentageBar>;
  clipPreviews?: ReadonlySet<string>;
  metricDisplays?: ReadonlySet<string>;
  layout: CodeWindowLayout | null;
  statuses: ReadonlyMap<string, ResolvedButtonScript>;
  unavailable: ReadonlySet<string>;
  /** Inert until the referenced codes match the condition. A subset of unavailable. */
  waiting: ReadonlySet<string>;
  output: ReadonlyMap<string, string>;
  nativeIssues: ReadonlyMap<string, string>;
  pushRoutes?: ReadonlyMap<string, PushRoute>;
  linkedStates?: ReadonlyMap<string, string>;
  rowNames?: ReadonlyMap<string,number>;
  reportOnly?: ReturnType<typeof reportSelections>['selections'];
  slices?: ReturnType<typeof reportSelections>['slices'];
  filters?: ReturnType<typeof bindReportFilters>;
  metrics?: ReturnType<typeof reportSelections>['metrics'];
};

const EMPTY_STATUS = new Map<string, ResolvedButtonScript>();
const EMPTY_UNAVAILABLE = new Set<string>();
const EMPTY_OUTPUT = new Map<string, string>();

const issueLabels = {
  limit: '実行上限を超えています',
  syntax: '構文を解釈できません',
  unsupported: '未対応の命令です',
  'missing-name': '参照先の保存名を持つボタンがありません',
  'ambiguous-name': '参照先のボタン名が重複しています',
  'unavailable-name': '保存名で指定したコードの記録状態を確認できません',
  'missing-id': '参照先のボタンIDがありません',
  'ambiguous-id': '参照先のボタンIDが重複しています',
  'undefined-variable': '未定義の変数があります',
  'scripted-dependency': '別スクリプトによる名前は参照できません',
} as const;

export const describeScriptBlock = (
  scripted: ScriptedLayout,
  id: string,
): string => {
  if (scripted.waiting.has(id)) return '条件待ち：参照先のコードが指定の記録条件を満たすと使えます。';
  const issue = scripted.nativeIssues.get(id);
  if (issue) return issue;
  const result = scripted.statuses.get(id);
  if (result?.status !== 'blocked') {
    if (result?.status === 'resolved' && result.effects.stateDependent)
      return '記録中の参照コードとラベル名を確認してください。';
    if (
      result?.status === 'resolved' &&
      result.effects.renameGroup !== undefined
    )
      return 'RENAME GROUP は名前と値が空でないラベルボタンにのみ使えます。';
    return 'スクリプトで指定された名前が空です。';
  }
  const { line, code, identifier } = result.issue;
  // Only presentation is bounded; matching still uses the entire literal ID.
  const characters = Array.from(identifier ?? '');
  const reference = characters.length
    ? `（ID:「${characters.slice(0, 80).join('')}${characters.length > 80 ? '…' : ''}」）`
    : '';
  const dependency = scripted.linkedStates?.get(id) ?? '';
  return `スクリプト ${line}行目：${issueLabels[code]}${reference}。${dependency}`;
};

/** A projection for coding. Never write it back to the layout or timeline. */
export const resolveScriptedLayout = (
  source: CodeWindowLayout | null,
  enableNativeRecording = false,
  activeButtonIds: readonly string[] = [],
  activeCodeGuards: readonly { buttonId: string; guard: string }[] = [],
  context?: import('../../../../../shared/codeWindowScript/outputPath').OutputContext,
  periodLabels: readonly import('../../../../../types/ipc/codingPanelWindow').PeriodReading[] = [],
  verifiedObserver: boolean | import('./exclusiveObservers').ExclusiveReaders = false,
  displayOnly?: import('./exclusiveObservers').ExclusiveReaders,
  sessions?: import('./observedLabel').LabelSessions,
): ScriptedLayout => {
  if (
    !source?.buttons.some(
      ({ scriptSource, type }) => type === 'native' || type === 'toggle' || type === 'inactive' || type === 'movie' || scriptSource?.trim(),
    )
  )
    return {
      layout: source,
      statuses: EMPTY_STATUS,
      unavailable: EMPTY_UNAVAILABLE,
      waiting: EMPTY_UNAVAILABLE,
      output: EMPTY_OUTPUT,
      nativeIssues: EMPTY_OUTPUT,
    };

  const nativeIssues = new Map<string, string>();
  const { blockedRefs: linked } = inspectNativeLinks(source);
  const direct = new Map<string, CodeWindowButton>();
  if (enableNativeRecording && source.nativeDraft) {
    const hasUnreadableShortcut =
      source.nativeDraft.omittedButtonFields.includes('m_hotkey');
    for (const button of source.buttons) {
      if (button.type !== 'native') continue;
      const projected = projectNativeRecordingButton(
        button,
        linked,
        hasUnreadableShortcut,
        source.nativeDraft,
      );
      if (typeof projected === 'string') nativeIssues.set(button.id, projected);
      else direct.set(button.id, projected);
    }
  }
  const active = new Set(activeButtonIds);
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  for (const { id } of source.buttons) {
    if (seen.has(id)) ambiguous.add(id);
    seen.add(id);
  }
  const connected = new Set(
    source.buttonLinks?.flatMap((link) => [link.fromButtonId, link.toButtonId]),
  );
  // Expose just the state bit of a validated local direct start. Never
  // project through a raw link, a legacy copy, or a disabled program.
  const localStarts = new Set(validIndependentStarts(source) ?
    source.buttonLinks?.flatMap(link => link.type === 'start'
      ? [link.fromButtonId, link.toButtonId] : []) : []);
  // A static palette is data only. Use the same native eligibility and link
  // gates as recording, then narrow to plain labels with known appearance.
  const incompleteAppearance = source.nativeDraft?.omittedButtonFields.some(
    field => ['m_backgroundColor.cw', 'm_backgroundCGImage', 'm_buttonOpacity'].includes(field),
  );
  const paletteFill = (button: CodeWindowButton) => {
    const origin = button.nativeOrigin;
    if (
      incompleteAppearance || button.type !== 'native' || direct.get(button.id)?.type !== 'label' ||
      ambiguous.has(button.id) || connected.has(button.id) || executionSource(button, source.nativeDraft) !== undefined ||
      !button.scriptIdentifier || !/^[A-Za-z0-9]+$/.test(button.scriptIdentifier) ||
      !isNativeButtonOrigin(origin) || origin.role !== 'label' ||
      !button.name.trim() || (origin.secondaryName !== '' && !origin.secondaryName?.trim()) ||
      active.has(button.id)
    ) return;
    const appearance = origin.appearance;
    if (appearance?.image || (appearance?.opacity ?? 1) !== 1) return;
    return appearance?.fill;
  };
  // Validate just the saved identity against the shared role mapping. Do
  // not re-decode button bitmaps every time the set of active IDs changes.
  const validStateRole = (button: CodeWindowButton, role: 'label' | 'code') => {
    if (button.type !== 'native') return true;
    const origin = button.nativeOrigin;
    return origin?.role === role && isNativeButtonOrigin({ ref: origin.ref, kind: origin.kind, role });
  };
  const guards = new Map(activeCodeGuards.map(({ buttonId, guard }) => [buttonId, guard]));
  const recordingProgram = enableNativeRecording && literalRecordingProgram(source);
  // Permit state and label bindings on fully decoded literal programs.
  // Unknown display fields never confer text authority on a Report button.
  const completeProgram = enableNativeRecording && nativeBindingScope(source);
  const nativeCode = (button: CodeWindowButton) => {
    const candidate = direct.get(button.id);
    if (button.type !== 'native' ||
        candidate?.type !== 'action' ||
        ambiguous.has(button.id) || connected.has(button.id) ||
        !validStateRole(button, 'code')) return;
    return {
      allowActivationLabel: recordingProgram &&
        !!button.name.trim() && isNativeButtonOrigin(button.nativeOrigin),
      activeGuard: active.has(button.id) ? guards.get(button.id) : undefined,
      recording: active.has(button.id),
    };
  };
  const blockedReference = (button: CodeWindowButton): boolean =>
    ambiguous.has(button.id) || connected.has(button.id) ||
    (button.nativeOrigin !== undefined && linked.has(button.nativeOrigin.ref));
  // Keep imported and locally authored programs in their own namespace.
  // Even a read-only SHOW must not make an unknown endpoint executable.
  const textScope = (button: CodeWindowButton): 'native' | 'local' | undefined => {
    if (blockedReference(button)) return;
    if (button.type !== 'native')
      return !button.nativeOrigin && (button.type === 'label' || button.type === 'action')
        ? 'local' : undefined;
    const draft = source.nativeDraft;
    const projected = direct.get(button.id);
    // Older working copies can hold a per-surface flag without an archive
    // omission. A passive display flag must not remove all existing text
    // providers. New archive bindings still require the complete program.
    if (!draft || draft.omittedLinkFields.length ||
        (draft.omittedScriptFields.length && !completeProgram) ||
        (button.nativeOrigin?.scriptRegularExpression !== undefined &&
          button.nativeOrigin.scriptRegularExpression !== false) ||
        !projected || !isNativeButtonOrigin(button.nativeOrigin) ||
        !validStateRole(button, projected.type === 'action' ? 'code' : 'label')) return;
    if (projected.type === 'label' && !projected.name.trim() &&
        button.nativeOrigin.secondaryName !== '') return;
    return 'native';
  };
  const stored = enableNativeRecording
    ? bindNativeStoredData(source, blockedReference, active, paletteFill)
    : undefined;
  const {peers:switches,fills,idleFills} = resolveSwitches(source);
  const toggleReady = (button: CodeWindowButton) => switches.has(button.id);
  const selfCounts = selfCountingCodes(
    source, blockedReference, direct, button => textScope(button) === 'native',
  );
  const literal = enableNativeRecording && isLiteralArchive(source);
  const authored = authoredProgram(source);
  const push = bindNativePush(source, direct, blockedReference, selfCounts);
  const names = bindCountNames(source, blockedReference, selfCounts);
  // Only read-only queries and positively witnessed observers may see a
  // verified exclusive row. Ordinary scripts keep the original blocked set.
  const exclusive = typeof verifiedObserver === 'boolean' ? undefined : verifiedObserver;
  const queryNames = exclusive ? bindCountNames(source,
    b => blockedReference(b) && !exclusive.has(b.id), new Set([...selfCounts, ...exclusive])) : names;
  const countColors = bindCountColorSources(source, blockedReference, selfCounts);
  const { selections, metrics, slices, rowNames, clipPreviews } = reportSelections(source, queryNames, blockedReference, countColors, stored);
  const displays = enableNativeRecording ? nativeDisplays(source, blockedReference, direct, active, countColors?.color, exclusive) : undefined;
  // A detached view can reproduce the owner's passive visuals without
  // enabling its label observers, actions or command routes.
  const percentage = percentageBar(source, blockedReference, displays?.surfaces, countColors?.color, exclusive ?? displayOnly);

  const statuses = new Map(resolveCodeWindowNames(
    source.buttons.map((button) => ({
      id: button.id,
      name: button.name,
      scriptIdentifier: button.scriptIdentifier,
      storedData: stored?.(button),
      paletteFill: paletteFill(button),
      textScope: textScope(button),
      presentationTitle: button.type === 'label' ? button.labelValue : undefined,
      // Some public image examples only describe the picture and code,
      // not the stored button kind. Permit painting with NO input route.
      // An output-only script can paint an inert surface. It must never
      // provide recording text, state or presses, even via another display.
      paintOnly: !!(literal && source.nativeDraft &&
        !source.nativeDraft.omittedButtonFields.includes('m_hotkey') &&
        button.type === 'native' && button.nativeOrigin?.role === 'unsupported' &&
        !blockedReference(button) && !button.copiedRecordingKey && !button.copiedShortcutEvent &&
        !button.hotkey && !button.nativeOrigin.shortcut &&
        button.nativeOrigin.shortcutReadStatus !== 'unreadable' &&
        (button.nativeOrigin.scriptRegularExpression === undefined ||
          button.nativeOrigin.scriptRegularExpression === false) &&
        isNativeButtonOrigin(button.nativeOrigin)),
      decorative: !!(completeProgram && source.nativeDraft &&
        !button.copiedRecordingKey && !button.copiedShortcutEvent &&
        !source.nativeDraft.omittedButtonFields.includes('m_hotkey') &&
        !blockedReference(button) && button.type === 'native' &&
        button.nativeOrigin?.role === 'unsupported' &&
        !button.nativeOrigin.shortcut && !button.hotkey &&
        button.nativeOrigin.shortcutReadStatus !== 'unreadable' &&
        button.nativeOrigin.appearance?.image &&
        isNativeButtonOrigin(button.nativeOrigin)),
      scriptSource: button.type==='inactive' || button.type==='movie' || toggleReady(button)
        ? undefined : executionSource(button, source.nativeDraft),
      // PUSH is fully compiled to a press route. It has no text effects.
      skipEvaluation: push.targets.has(button.id) || (button.type === 'native' && !direct.has(button.id)),
      authoredCode: authored && validRecordingCode(button) && !blockedReference(button) &&
        !!button.id.trim() && !!button.name.trim() ? { recording: active.has(button.id) } : undefined,
      pushStateSource: push.targets.has(button.id) && (direct.get(button.id) ?? button).type === 'action',
      nativeLabelValueAnchor: direct.get(button.id)?.type === 'label',
      native: button.type === 'native',
      nativeCode: nativeCode(button),
      allowInstanceCount:
        !!button.name.trim() &&
        !ambiguous.has(button.id) && !connected.has(button.id) &&
        (button.type === 'native'
          ? !!nativeCode(button)
          : button.type === 'action' && !button.nativeOrigin),
      localSwitch: toggleReady(button),
      linkedRecording: button.type === 'action' && localStarts.has(button.id) && !ambiguous.has(button.id)
        ? active.has(button.id) : undefined,
      stateLabel:
        !ambiguous.has(button.id) &&
        !connected.has(button.id) &&
        validStateRole(button, 'label') &&
        (direct.get(button.id) ?? button).type === 'label',
      recording: toggleReady(button) ? active.has(button.id) :
        !ambiguous.has(button.id) &&
        !connected.has(button.id) &&
        validStateRole(button, 'code') &&
        button.name.trim() &&
        (!button.scriptSource?.trim() || selfCounts.has(button.id) || push.targets.has(button.id)) &&
        (direct.get(button.id) ?? button).type === 'action'
          ? active.has(button.id)
          : undefined,
    })),
    names,
    context,
  ));
  // Display-only archive fields can disqualify a Code from recording.
  // A complete literal query can still be evaluated on a detached snapshot.
  // Do not change its blocked status, key routing or script bindings.
  const reportOnly = new Map(selections);
  if (literal && source.nativeDraft && reportWindowFields(source.nativeDraft)) {
    for (const button of source.buttons) {
      if (button.type !== 'native' || button.nativeOrigin?.role !== 'code' ||
          !isNativeButtonOrigin(button.nativeOrigin) ||
          button.nativeOrigin.scriptRegularExpression !== false ||
          !button.scriptSource || blockedReference(button) ||
          statuses.get(button.id)?.status !== 'blocked' ||
          reportOnly.has(button.id) || metrics.has(button.id) || slices.has(button.id)) continue;
      const query = parseInstanceCount(button.scriptSource);
      if (query?.kind === 'row' && (query.outputRule ||
          query.labels?.operator === 'not'))
        reportOnly.set(button.id, query);
    }
  }
  // Do not expose timeline-derived names to other scripts as static anchors.
  const readings = new Map(periodLabels.map(row => [row.buttonId, row]));
  for (const button of source.buttons) {
    if (!button.scriptSource || direct.get(button.id)?.type !== 'label') continue;
    const plan = parsePeriodLabel(button.scriptSource);
    if (!plan || textScope(button) !== 'native') continue;
    const reading = readings.get(button.id);
    const part = reading?.later ? plan.later : plan.first;
    const number = part && reading ? part.offset + reading.count : undefined;
    statuses.set(button.id, { status: 'resolved', effects:
      part && Number.isSafeInteger(number)
        ? { rename: part.prefix + number }
        : { inactiveState: { writesValue: true, writesGroup: false } },
    });
  }
  const observedLabels = new Set<string>();
  const observedSurface = verifiedObserver && literalObservedLabels(source);
  const eligible = (b:CodeWindowButton) => direct.get(b.id)?.type==='label' &&
    !blockedReference(b) && observedSurface && observedSurface(b);
  if (stored && !source.nativeDraft?.omittedButtonFields.includes('m_hotkey')) {
    for (const [id, plan] of zonePlans(source)) {
      const target = source.buttons.find(b => b.id === id);
      if (!target || direct.get(id)?.type !== 'label') continue;
      const linkedPhase = plan.phases.some(p=>exclusive?.has(p.code.id));
      if (linkedPhase ? !eligible(target) : textScope(target)!=='native') continue;
      const effects = zoneEffects(plan, readings.get(id), active, blockedReference,
        !!stored(plan.zone), b => !!exclusive?.has(b.id) || (textScope(b) === 'native' && !!nativeCode(b)));
      if (effects) {
        statuses.set(id, { status: 'resolved', effects });
        if (linkedPhase) observedLabels.add(id);
      }
    }
  }
  const reserved = new Set<string>(exclusive?.trackingIds);
  for (const result of statuses.values()) {
    if (result.status !== 'resolved') continue;
    for (const rule of result.effects.activationRules ?? [])
      reserved.add(rule.label.trackingId);
  }
  const passive: PassivePlan = authored ? passiveLabels(source, switches, reserved) : verifiedObserver ? displays?.automatic(reserved) : undefined;
  // A native switch can serve both the observer and a Report filter.
  // A filter cannot authorize its own scripted selector.
  const witnessed = verifiedObserver && !authored ? passive?.toggles : undefined;
  const observers = observedStateReader(source, witnessed, exclusive ?? displayOnly, active);
  if (observers) {
    for (const b of source.buttons) {
      if (!b.scriptSource) continue;
      if (displays?.stateOutput(b)) {
        const output = observers.display(b.scriptSource);
        if (output !== undefined)
          statuses.set(b.id, {status:'resolved',effects:{presentation:{output}}});
      }
      if (!eligible(b)) continue;
      const effects = observers.label(b.scriptSource);
      if (!effects) continue;
      statuses.set(b.id, {status:'resolved', effects});
      if (effects.stateDependent) observedLabels.add(b.id);
    }
  }
  if (observedLabels.size && !hasObservedRecipient(source, active, sessions)) {
    for (const id of observedLabels) {
      const status = statuses.get(id);
      if (status?.status !== 'resolved' || !status.effects.stateDependent) continue;
      const { rename, renameGroup, opacity } = status.effects;
      statuses.set(id, { status: 'resolved', effects: { opacity, inactiveState: {
        writesValue: rename !== undefined, writesGroup: renameGroup !== undefined,
      } } });
    }
  }
  const filters = bindReportFilters(source, queryNames, blockedReference, witnessed);
  const filtersOnly = enableNativeRecording ? archiveActions(source, filters, active, witnessed, exclusive) : undefined;
  const dynamic = dynamicSwitches(source, statuses, passive, reserved);
  const captions = dynamic && switchNames(dynamic,active);
  const actions = passive?.toggles?.size
    ? filtersOnly ?? { switches: new Set<string>(), movies: new Map() }
    : filtersOnly;
  if (actions && passive?.toggles)
    for (const id of passive.toggles.keys()) actions.switches.add(id);
  const unavailable = new Set<string>();
  const waiting = new Set<string>();
  const output = new Map<string, string>();
  const metricDisplays = new Set<string>();
  const buttons = source.buttons.map((sourceButton): CodeWindowButton => {
    const metric = metrics.get(sourceButton.id);
    // Numeric slice outputs stay on the passive display path. Never turn
    // labels, positions or counts into live signals, keys or movie actions.
    const slice = slices.get(sourceButton.id);
    if (numericReading(slice) &&
        (sourceButton.type === 'inactive' ||
         (displays?.surfaces.has(sourceButton.id) &&
          sourceButton.nativeOrigin?.appearance?.showOutput === true))) {
      metricDisplays.add(sourceButton.id);
    }
    // A completely bound CHART with visible output supplies a readout.
    // Do not infer a chart style or grant authority from a surface number.
    if (metric?.chart && !sourceButton.reportChartView?.categoryGroup &&
        sourceButton.reportChartView?.style !== 'heatMap' &&
        (sourceButton.type === 'inactive' ||
         (sourceButton.type === 'native' && sourceButton.nativeOrigin?.appearance?.showOutput === true &&
          sourceButton.nativeOrigin.chartRaw !== 'unreadable'))) {
      metricDisplays.add(sourceButton.id);
    }
    if (metric && !metric.chart && !metric.countColor &&
        !percentage.displays.has(sourceButton.id) && !percentage.metrics.has(sourceButton.id) && !percentage.cells.has(sourceButton.id) &&
        !reportOnly.has(sourceButton.id) &&
        (sourceButton.type === 'inactive' ||
          ((metric.durationAction || displays?.surfaces.has(sourceButton.id)) &&
           sourceButton.nativeOrigin?.appearance?.showOutput === true))) {
      metricDisplays.add(sourceButton.id);
    }
    if (sourceButton.type==='inactive'||sourceButton.type==='movie') {
      unavailable.add(sourceButton.id);
      nativeIssues.set(sourceButton.id,sourceButton.type==='inactive'
        ? (passive?.programs.has(sourceButton.id) ? '条件が成立したとき、記録中のコードにラベルを一度だけ追加します。'
          : percentage.cells.has(sourceButton.id)||percentage.metrics.has(sourceButton.id) ? '時間の割合を表示します。記録は行いません。'
          : metrics.has(sourceButton.id)||slices.has(sourceButton.id) ? 'Report で集計結果を確認できます。記録は行いません。'
          : reportOnly.get(sourceButton.id)?.displayOnly ? '件数の表示専用です。'
          : reportOnly.has(sourceButton.id) ? '集計は表示専用です。Report で対象場面を再生できます。'
          : sourceButton.scriptSource?.trim()?'見出しのスクリプトは実行しません。':'見出し・背景用です。')
        : reportOnly.has(sourceButton.id) || slices.get(sourceButton.id)?.movie ?'クリックまたは Report で対象場面を再生します。':'同じ場面を指定する SHOW COUNT と SHOW が必要です。');
      return {...sourceButton,hotkey:undefined};
    }
    const choice = dynamic?.switches.get(sourceButton.id);
    if (choice) {
      const name = captions?.get(sourceButton.id);
      if (!name) {
        waiting.add(sourceButton.id);
        unavailable.add(sourceButton.id);
      } else if (choice.show) output.set(sourceButton.id, name);
      statuses.set(sourceButton.id,{status:'resolved', effects:{
        stateDependent:true, presentation:{opacity:name ? choice.on : choice.off},
        ...(name && {rename:name,...(choice.show && {show:name})}),
      }});
      return {...sourceButton,name:name??'', ...(!name && {hotkey:undefined})};
    }
    if (sourceButton.type === 'toggle' && !toggleReady(sourceButton)) {
      nativeIssues.set(sourceButton.id, '状態切替の参照先、排他リンク、表示条件と自動ラベルの追跡 ID を確認してください。');
      unavailable.add(sourceButton.id);
      return { ...sourceButton, hotkey: undefined };
    }
    if(sourceButton.type==='toggle' && fills.has(sourceButton.id)) {
      const color = (active.has(sourceButton.id) ? fills : idleFills).get(sourceButton.id);
      statuses.set(sourceButton.id,{status:'resolved',effects:color ? {color} : {}});
    }
    const status = statuses.get(sourceButton.id);
    if (filters.has(sourceButton.id) || metrics.has(sourceButton.id) || slices.has(sourceButton.id)) {
      nativeIssues.set(sourceButton.id, metric?.durationAction === 'movie' || slices.get(sourceButton.id)?.movie
        ? 'クリックで SHOW の対象場面を確認します。記録とキーは無効です。'
        : actions?.movies.has(sourceButton.id)
          ? '選択した条件の場面を再生します。記録は行いません。'
          : 'Report で計算結果と根拠場面を確認できます。記録とキーは無効です。');
      unavailable.add(sourceButton.id);
      const { hotkey: _hotkey, showHotkey: _showHotkey, ...inert } = sourceButton;
      return inert;
    }
    if (enableNativeRecording && reportOnly.has(sourceButton.id)) {
      nativeIssues.set(sourceButton.id, reportOnly.get(sourceButton.id)?.displayOnly
        ? '件数表示のみです。純正ボタンの操作とキーは無効です。'
        : 'Report で集計と該当場面を確認できます。純正ボタンの操作とキーは無効です。');
    }
    const candidate = direct.get(sourceButton.id);
    const inactive = status?.status === 'resolved' && status.effects.inactiveState;
    if (inactive && candidate?.type === 'action' && inactive.writesValue)
      waiting.add(candidate.id);
    const label = candidate ?? sourceButton;
    if (
      inactive &&
      label.type === 'label' &&
      (inactive.writesValue || label.labelValue?.trim()) &&
      (inactive.writesGroup || label.name.trim() || label.nativeOrigin?.secondaryName === '')
    ) {
      // Use the same inert projection as any unavailable control. Never
      // register a shortcut or use a display fallback as a recording name.
      waiting.add(label.id);
    }
    // Validate what will actually be recorded after the WHOLE text program
    // succeeds. Never patch the archive or use a partial script result.
    if (candidate && !waiting.has(candidate.id) && status?.status !== 'blocked') {
      const effects =
        status?.status === 'resolved' ? status.effects : undefined;
      const isLabel = candidate.type === 'label';
      const name =
        effects?.rename ?? (isLabel ? candidate.labelValue : candidate.name);
      if (!name?.trim())
        nativeIssues.set(
          candidate.id,
          effects?.stateDependent
            ? '記録中の参照コードとラベル名を確認してください。'
            : '記録する名前が空です。',
        );
      else if (
        isLabel &&
        !(effects?.renameGroup ?? candidate.name).trim() &&
        // Only an explicitly archived empty secondary name means ungrouped.
        // Missing fields, whitespace and blank script writes remain blocked.
        !(
          candidate.nativeOrigin?.secondaryName === '' &&
          effects?.renameGroup === undefined
        )
      )
        nativeIssues.set(candidate.id, 'ラベルグループを確認できません。');
    }
    const button =
      candidate && !waiting.has(sourceButton.id) && !nativeIssues.has(sourceButton.id)
        ? candidate
        : sourceButton;
    if (button.type === 'native') {
      if (metricDisplays.has(button.id))
        nativeIssues.set(button.id, '集計を表示します。純正ボタンの操作とキーは無効です。');
      if (clipPreviews.has(button.id))
        nativeIssues.set(button.id, 'クリックで SHOW の対象場面を確認します。記録とキーは無効です。');
      if (actions?.switches.has(button.id)) nativeIssues.set(button.id, passive?.toggles?.has(button.id)
        ? '記録用のラベル条件を切り替えます。オンにすると記録中の対象にも適用します。'
        : '表示条件を切り替えます。条件を一つ選ぶと該当場面を確認できます。');
      const hint = passive?.programs.has(button.id) ? '条件成立時に記録中のコードへラベルを一度だけ追加します。' : displays?.hints.get(button.id);
      if (hint) nativeIssues.set(button.id, hint);
      if (percentage.displays.has(button.id) || percentage.cells.has(button.id) || percentage.metrics.has(button.id))
        nativeIssues.set(button.id, '時間の割合を表示します。純正ボタンの操作とキーは無効です。');
      if (button.nativeOrigin?.role === 'unsupported' && status?.status === 'resolved' && status.effects.presentation)
        nativeIssues.set(button.id, status.effects.presentation.output !== undefined ? '出力の表示だけに対応しています。純正ボタンの操作とキーは無効です。' : '画像の表示設定だけに対応しています。純正ボタンの操作とキーは無効です。');
      unavailable.add(button.id);
      const { hotkey: _hotkey, showHotkey: _showHotkey, ...inert } = button;
      return inert;
    }
    if (!status || status.status === 'original') return button;
    if (status.status === 'blocked') {
      unavailable.add(button.id);
      return button;
    }
    const { rename, renameGroup, show } = status.effects;
    // A group write applies only to labels. Never run part of a mismatched
    // script or silently record a label with a blank group/value.
    if (
      (rename !== undefined && !rename.trim()) ||
      (renameGroup !== undefined &&
        (button.type !== 'label' ||
          !renameGroup.trim() ||
          !(rename ?? button.labelValue)?.trim()))
    ) {
      unavailable.add(button.id);
      return button;
    }
    if (show !== undefined) output.set(button.id, show);
    if (rename === undefined && renameGroup === undefined)
      return status.effects.displayState ? { ...button, showScriptOutput: true } : button;
    return button.type === 'label'
      ? {
          ...button,
          ...(status.effects.displayState ? { showScriptOutput: true } : {}),
          name: renameGroup ?? button.name,
          labelValue: rename ?? button.labelValue,
        }
      : { ...button, name: rename ?? button.name };
  });

  return {
    layout: {
      ...source,
      buttons,
      buttonLinks: source.buttonLinks?.filter(
        ({ fromButtonId, toButtonId }) =>
          !unavailable.has(fromButtonId) && !unavailable.has(toButtonId),
      ),
    },
    statuses,
    filters,
    actions,
    rowNames,
    reportOnly,
    slices,
    passive,
    dynamic,
    percentage,
    metricDisplays,
    observedLabels,
    clipPreviews,
    metrics,
    nativeIssues,
    pushRoutes: push.routes.size ? push.routes : undefined,
    linkedStates: linkedStateNotices(source, statuses),
    unavailable,
    waiting,
    output,
  };
};
