import { readButtonEffects } from './buttonPresentation';
import { resolveTitleStates } from './titleStates';
import { readStateDisplay, stateIndex } from './stateReferences';
import { bindStateOutputs } from './stateOutput';
import { bindDisplayText } from './displayText';
import { bindButtonText, type TextScope } from './buttonText';
import { bindActivationLabels } from './activationLabel';
import { bindActiveCodeColors } from './activeCodeColor';
import type { CountNames } from './instanceSelection';
import { nativeTally, recordingDurations, selfLabelRate } from './recordingStats';
import { parseInstanceCount } from './instanceCount';
import {
  compileCodeWindowTextProgram,
  compileNativeCodeTitle,
  opaquePaletteColor,
  evaluateCodeWindowTextProgram,
} from './textProgram';
import type { ScriptButtonName, ScriptResult, ScriptTextEffects } from './textProgram';

export interface CodeWindowScriptInput {
  id: string;
  name: string;
  scriptIdentifier?: string;
  scriptSource?: string;
  skipEvaluation?: boolean;
  /** Only a fully bound PUSH receiver may provide its state while skipping text evaluation. */
  pushStateSource?: boolean;
  /** Only for a standalone, non-imported Code in a wholly local document. */
  authoredCode?: { recording: boolean };
  textScope?: TextScope;
  /** Unclassified, unlinked image with no input route. Never grants a role. */
  decorative?: boolean;
  paintOnly?: boolean;
  presentationTitle?: string;
  allowInstanceCount?: boolean;
  stateLabel?: boolean;
  localSwitch?: boolean;
  /** A validated local start endpoint, readable by ID only. */
  linkedRecording?: boolean;
  nativeCode?: { allowActivationLabel?: boolean; activeGuard?: string; recording?: boolean };
  recording?: boolean;
  native?: boolean;
  /** A projected native label stores the value in its authored primary name. */
  nativeLabelValueAnchor?: boolean;
  /** A read-only name and optional unmodified stored fill, never a role. */
  storedData?: { fill?: ScriptButtonName['paletteFill'] };
  paletteFill?: ScriptButtonName['paletteFill'];
}

export type ResolvedButtonScript =
  | { status: 'original' }
  | { status: 'resolved'; effects: ScriptTextEffects }
  | {
      status: 'blocked';
      issue:
        | Extract<ScriptResult<never>, { ok: false }>['issue']
        | { code: 'scripted-dependency'; line: number; identifier: string };
    };

/**
 * Name-only mode for editable templates. Stable authored names are read
 * from one snapshot. A name computed by another script is not an anchor: the
 * native dependency order has not been established and must not be guessed.
 */
export const resolveCodeWindowNames = (
  buttons: readonly CodeWindowScriptInput[],
  names?: CountNames,
  context?: import('./outputPath').OutputContext,
): ReadonlyMap<string, ResolvedButtonScript> => {
  const highlights = bindActiveCodeColors(buttons);
  const counts = new Map<string, number>();
  const unstableNames = new Set<string>();
  const index = stateIndex(buttons);
  const durations = recordingDurations(buttons);
  const queries = buttons.map(button => {
    if (!button.allowInstanceCount || button.skipEvaluation || !button.scriptSource) return;
    // New set operations require the same complete metadata as other
    // native text programs. Keep older count forms available as before.
    const trusted = !button.native || button.textScope === 'native';
    if (button.native && button.nativeCode && button.textScope === 'native') {
      const tally = nativeTally(button.scriptSource, names) ?? selfLabelRate(button, index.id, names);
      if (tally) return tally;
    }
    const query = parseInstanceCount(button.scriptSource, names, button.textScope === 'native');
    if ((query?.tally || query?.outputRule) && !trusted) return;
    return query;
  });
  const switches = new Set(buttons.flatMap(b => (b.localSwitch || b.linkedRecording !== undefined) && !b.native && b.scriptIdentifier ? [b.scriptIdentifier] : []));
  const programs = buttons.map(
    ({ scriptSource, skipEvaluation, stateLabel, native, nativeCode }, i) => {
      if (highlights.has(i)) return undefined;
      if (skipEvaluation || !scriptSource?.trim()) return undefined;
      if (nativeCode && native) return compileNativeCodeTitle(scriptSource);
      return compileCodeWindowTextProgram(
        scriptSource,
        stateLabel && native ? 'native' : stateLabel,
        false, stateLabel && !native ? switches : undefined,
        buttons[i].textScope === 'native' && !!buttons[i].nativeLabelValueAnchor,
        !native && buttons[i].textScope === 'local' && stateLabel === true,
      );
    },
  );
  const snapshot = buttons.map(
    ({ name, scriptIdentifier, scriptSource }, i) => {
      if (scriptIdentifier) {
        counts.set(scriptIdentifier, (counts.get(scriptIdentifier) ?? 0) + 1);
        const program = programs[i];
        // A self-contained group change cannot alter a native label's
        // primary value. Evaluate without other IDs to reject even indirect
        // dependencies. No ordering between button programs is assumed.
        const groupOnly =
          buttons[i].nativeLabelValueAnchor &&
          name.trim() &&
          program?.ok &&
          program.value.some((statement) => statement.kind === 'renameGroup')
            ? evaluateCodeWindowTextProgram(program.value, [], name)
            : undefined;
        const stableGroup =
          groupOnly?.ok &&
          groupOnly.value.renameGroup?.trim() &&
          groupOnly.value.rename === undefined;
        // SHOW writes an output, not the button name.
        if (
          !queries[i] && !highlights.get(i)?.ok && scriptSource?.trim() &&
          (!program?.ok ||
            program.value.some(
              (s) =>
                s.value.some(operand => 'id' in operand && operand.kind !== 'button-name') ||
                s.kind === 'opacity' ||
                s.kind === 'color' ||
                s.kind === 'rename' ||
                (s.kind === 'renameGroup' && !stableGroup),
            ))
        )
          unstableNames.add(scriptIdentifier);
      }
      return {
        name,
        identifier: scriptIdentifier,
        linkedRecording: buttons[i].linkedRecording,
        recording: highlights.get(i)?.ok
          ? buttons[i].nativeCode?.recording
          : buttons[i].recording,
        storedName: buttons[i].storedData || (scriptSource === undefined && !buttons[i].skipEvaluation &&
          buttons[i].native && buttons[i].nativeLabelValueAnchor && buttons[i].textScope === 'native')
          ? true as const : undefined,
        paletteFill: scriptSource === undefined
          ? buttons[i].storedData?.fill ?? (!buttons[i].skipEvaluation ? buttons[i].paletteFill : undefined)
          : undefined,
        native: buttons[i].native,
      };
    },
  );
  const verifiedWriters = new Set<CodeWindowScriptInput>();
  const { forButton: textFor, staticOutputs } = bindButtonText(buttons, programs, index, verifiedWriters);
  // Resolve in bounded, document-wide passes, never in canvas order.
  // A title can consume static inputs, a guarded Code can read that Code's
  // ID, and a label can observe both. No recursion or computed name lookup.
  const evaluate = (
    button: CodeWindowScriptInput, i: number, inputs: readonly ScriptButtonName[],
  ): [string, ResolvedButtonScript] => {
    const program = programs[i];
    if (!program?.ok)
      return [button.id, { status: 'blocked', issue: { code: 'unsupported', line: 1 } }];
    // An expanded guard must never turn a missing, mixed-origin or unclassified operand
    // into an off state. Keep the two already validated local ID routes.
    for (const row of program.value) {
      if (!row.when?.scopedLocal) continue;
      for (const term of row.when.terms) {
        const ref = index.id.get(term.key);
        if (!ref || ref === button || ref.native || ref.skipEvaluation ||
            (ref.textScope !== 'local' && !(ref.localSwitch && !ref.scriptSource) &&
              !(typeof ref.linkedRecording === 'boolean' && !ref.scriptSource)))
          return [button.id, { status: 'blocked', issue: {
            code: !ref ? (ref === null ? 'ambiguous-id' : 'missing-id') : 'unsupported',
            line: row.line, identifier: term.key,
          } }];
      }
    }
    const read = textFor(button);
    const evaluation = evaluateCodeWindowTextProgram(
      program.value,
      inputs,
      button.name,
      button.native,
      button.native ? button.nativeCode : undefined,
      read,
    );
    if (!evaluation.ok)
      return [button.id, { status: 'blocked', issue: evaluation.issue }];
    for (const statement of program.value) {
      for (const operand of statement.value) {
        if (
          operand.kind === 'button-name' &&
          counts.get(operand.id) === 1 &&
          unstableNames.has(operand.id) &&
          // A validated conditional title consumes the immutable name
          // directly. Never broaden textScope for a flagged document.
          !(button.native && button.nativeCode && index.id.get(operand.id)?.storedData &&
            program.value.some(row => row.kind === 'rename' && row.pairedColor)) &&
          // The static pass can certify an immutable title even when
          // its separate SHOW output depends on another static button.
          !read?.('button-name', operand.id, statement.line).ok
        )
          return [
            button.id,
            {
              status: 'blocked',
              issue: {
                code: 'scripted-dependency',
                line: statement.line,
                identifier: operand.id,
              },
            },
          ];
      }
    }
    return [button.id, { status: 'resolved', effects: evaluation.value }];
  };
  const { titles, codes, observed } = resolveTitleStates(
    buttons, snapshot, programs, index.id, evaluate,
  );
  // A verified projected title can supply recording state by stable ID
  // only. Never resolve a computed name, use an unverified label writer,
  // or turn an unavailable source into a match for STATE = 0.
  const controls = new Map<string, string>();
  const named = new Map<string, string>();
  const localWriter = (b: CodeWindowScriptInput) =>
    !!b.authoredCode && !b.native && b.textScope === 'local';
  const canWrite = (b: CodeWindowScriptInput) =>
    localWriter(b) || (b.native && b.nativeCode?.allowActivationLabel);
  const eligible = (b: CodeWindowScriptInput) =>
    !b.skipEvaluation && canWrite(b) &&
    (!b.scriptIdentifier || index.id.get(b.scriptIdentifier) === b);
  buttons.forEach((button, i) => {
    if (observed[i].idRecording !== undefined && button.scriptIdentifier) {
      controls.set(button.scriptIdentifier, button.id);
      return;
    }
    const receiver = button.pushStateSource && canWrite(button) &&
      (localWriter(button) || button.textScope === 'native') && button.skipEvaluation && typeof button.recording === 'boolean';
    if (!receiver && (!eligible(button) ||
        (button.scriptSource !== undefined && !highlights.get(i)?.ok))) return;
    if (button.scriptIdentifier) controls.set(button.scriptIdentifier, button.id);
    if ((localWriter(button) || button.textScope === 'native') && index.name.get(button.name) === button)
      named.set(button.name, button.id);
  });
  const bindWriter = (button: CodeWindowScriptInput) => {
    if (!eligible(button) || !button.scriptSource) return;
    return bindActivationLabels(button.scriptSource, button.scriptIdentifier ?? '', controls, counts,
      textFor(button), localWriter(button) || button.textScope === 'native' ? {
        nativeState: button.native === true && button.textScope === 'native',
        self: index.name.get(button.name) === button ? button.name : undefined,
        controls: named, index: index.name,
        palette(id) {
          const ref = index.id.get(id);
          if (ref?.native && ref.scriptSource === undefined) {
            if (ref.storedData) return opaquePaletteColor(ref.storedData.fill);
            if (ref.textScope === 'native' && !ref.skipEvaluation) return opaquePaletteColor(ref.paletteFill);
          }
        },
      } : undefined);
  };
  const activations = buttons.map(bindWriter);
  // Expose stable identity and the recording bit of a checked writer. Bind each
  // layer against the preceding layer, never against a guessed idle state.
  // A cycle has no certified root. No write is replayed by binding a peer.
  let layer = buttons.flatMap((b, i) => activations[i]?.ok ? [b] : []);
  for (let depth = 1; depth < 8 && layer.length; depth++) {
    for (const writer of layer) {
      if (!localWriter(writer) && (writer.textScope !== 'native' || typeof writer.nativeCode?.recording !== 'boolean')) continue;
      verifiedWriters.add(writer);
      if (writer.scriptIdentifier) controls.set(writer.scriptIdentifier, writer.id);
      if (index.name.get(writer.name) === writer) named.set(writer.name, writer.id);
    }
    layer = [];
    activations.forEach((result, i) => {
      if (!result || result.ok || (!localWriter(buttons[i]) && buttons[i].textScope !== 'native')) return;
      const { code, identifier } = result.issue;
      if (!identifier || !(code === 'unsupported' && (controls.has(identifier) || named.has(identifier)) ||
          code === 'unavailable-name' && named.has(identifier))) return;
      activations[i] = bindWriter(buttons[i]);
      if (activations[i]?.ok) layer.push(buttons[i]);
    });
  }
  const labelSnapshot = observed.map((item, i) => activations[i]?.ok
    ? { ...item, recording: buttons[i].nativeCode?.recording }
    : item);
  // A validated ADD LABEL Code can supply a state bit to a conditional
  // recording title. This terminal pass cannot feed back into the writer
  // graph, expose an opaque endpoint or execute a second activation.
  const titleInputs = codes.map((item, i) => activations[i]?.ok &&
    buttons[i].textScope === 'native' && buttons[i].nativeCode
    ? { ...item, idRecording: buttons[i].nativeCode?.recording }
    : item);
  const states = new Map(buttons.map((b, i) => [b, labelSnapshot[i]]));
  const statuses = new Map(
    buttons.map((button, i): [string, ResolvedButtonScript] => {
      const program = programs[i];
      const highlight = highlights.get(i);
      if (highlight) {
        if (!highlight.ok)
          return [button.id, { status: 'blocked', issue: highlight.issue }];
        return [button.id, { status: 'resolved', effects: { color: highlight.value } }];
      }
      const writes = activations[i];
      if (writes) {
        if (!writes.ok) return [button.id, { status: 'blocked', issue: writes.issue }];
        const presentation = (button.authoredCode?.recording ?? button.nativeCode?.recording) && writes.feedback;
        return [button.id, { status: 'resolved', effects: {
          activationRules: writes.value, ...(presentation ? { presentation } : {}),
        } }];
      }
      const display = button.native && button.stateLabel && button.nativeLabelValueAnchor &&
        button.textScope === 'native' && !button.skipEvaluation && button.scriptSource
        ? readStateDisplay(button.scriptSource) : undefined;
      if (display) {
        const ref = index[display.by].get(display.key);
        const target = ref?.native && ref.textScope === 'native' &&
          (!ref.scriptIdentifier || index.id.get(ref.scriptIdentifier) === ref)
          ? states.get(ref) : undefined;
        const state = target?.recording ?? (display.by === 'id' ? target?.idRecording : undefined);
        if (state !== undefined)
          return [button.id, { status: 'resolved', effects: { show: state ? '1' : '0', displayState: true } }];
        return [button.id, { status: 'blocked', issue: {
          line: 1, identifier: display.key,
          code: display.by === 'name'
            ? ref === null ? 'ambiguous-name' : ref ? 'unavailable-name' : 'missing-name'
            : ref === null ? 'ambiguous-id' : ref ? 'unsupported' : 'missing-id',
        } }];
      }
      const durationMetric = durations.get(button.id);
      if (durationMetric) return [button.id, { status: 'resolved', effects: { durationMetric } }];
      const instanceCount = queries[i];
      if (instanceCount) return [button.id, { status: 'resolved', effects: { instanceCount } }];
      if (!program) return [button.id, { status: 'original' }];
      if (!program.ok)
        return [button.id, { status: 'blocked', issue: program.issue }];
      const title = titles.get(i);
      if (button.nativeCode && button.textScope === 'native' &&
          program.value.some(s => s.kind === 'rename' && s.pairedColor))
        return evaluate(button, i, titleInputs);
      if (title) return [button.id, title];
      return evaluate(button, i, button.native && button.stateLabel ? labelSnapshot : button.nativeCode ? codes : snapshot);
    }),
  );
  const liveOutput = bindStateOutputs(buttons, programs, counts, statuses, staticOutputs, context);
  const displayReader = bindDisplayText(buttons, index, textFor);
  // Bind combined display/label programs only after all authored references
  // have been sealed. Their results cannot feed any other program.
  for (const button of buttons) {
    if (!button.scriptSource || (!button.decorative && !button.paintOnly && statuses.get(button.id)?.status !== 'blocked')) continue;
    const effects = readButtonEffects(button, index, displayReader(button), (ref, by) => {
      const verified = states.get(ref);
      return verified?.recording ?? (by === 'id' ? verified?.idRecording : undefined);
    }, context?.source ? undefined : liveOutput);
    if (effects) statuses.set(button.id, { status: 'resolved', effects });
  }
  return statuses;
};
