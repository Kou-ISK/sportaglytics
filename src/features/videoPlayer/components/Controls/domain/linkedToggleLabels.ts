import { authoredProgram } from './authoredProgram';
import { bindButtonText } from '../../../../../shared/codeWindowScript/buttonText';
import { compileCodeWindowTextProgram } from '../../../../../shared/codeWindowScript/textProgram';
import type { CodeWindowScriptInput } from '../../../../../shared/codeWindowScript/resolveNames';
import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
import {
  evaluatePath,
  parseOutputPath,
  type OutputWindow,
} from '../../../../../shared/codeWindowScript/outputPath';
import { toggleEdges } from '../../../../../shared/codeWindowScript/toggleEdges';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { resolveScriptedLayout } from './scriptedLayout';

// The local dialect has explicit switch identities and ordinary manual
// Codes. A linked action may exist only as a derived row, not an active
// button. Never manufacture a stopped state for such a row.
export function localSignals(
  writer: CodeWindowLayout,
  active: readonly string[],
): OutputWindow {
  const index = stateIndex(writer.buttons);
  const peers = toggleEdges(writer);
  const held = new Set(active);
  const connected = new Set(
    writer.buttonLinks?.flatMap((e) => [e.fromButtonId, e.toButtonId]),
  );
  const ids = new Set<string>(),
    duplicates = new Set<string>();
  for (const b of writer.buttons) {
    if (ids.has(b.id)) duplicates.add(b.id);
    ids.add(b.id);
  }
  // Publish completed immutable SHOW values only. No recorded state, raw
  // role, dynamic name, pending program or private output from another window
  // is made available by this reader. Keep rejected IDs in the alias index.
  let outputs: ReadonlyMap<string, string> | undefined;
  function readOutput(id: string): string | undefined {
    if (!outputs) {
      if (!authoredProgram(writer) || writer.splitByTeam) return;
      const inputs: CodeWindowScriptInput[] = writer.buttons.map((b) => ({
        id: b.id,
        name: b.name,
        scriptIdentifier: b.scriptIdentifier,
        scriptSource: b.scriptSource,
        textScope:
          b.id &&
          !duplicates.has(b.id) &&
          !connected.has(b.id) &&
          b.type === 'action' &&
          (!b.team || b.team === 'shared') &&
          !b.recordingMode
            ? 'local'
            : undefined,
      }));
      const programs = inputs.map((b) =>
        b.textScope && b.scriptSource
          ? compileCodeWindowTextProgram(b.scriptSource)
          : undefined,
      );
      const bound = bindButtonText(inputs, programs, stateIndex(inputs));
      outputs = new Map(
        [...bound.staticOutputs].map(([button, value]) => [button.id, value]),
      );
    }
    return outputs.get(id);
  }
  return {
    name: writer.name,
    read(field, key) {
      const b = (
        field === 'name' || field === 'output' ? index.id : index.name
      ).get(key);
      if (field === 'output' || field === 'named-output')
        return b ? readOutput(b.id) : undefined;
      if (
        !b ||
        duplicates.has(b.id) ||
        !b.id ||
        b.nativeOrigin ||
        (b.scriptSource?.trim() && !peers.has(b.id)) ||
        b.copiedRecordingKey ||
        b.copiedShortcutEvent ||
        (b.scriptIdentifier && index.id.get(b.scriptIdentifier) !== b)
      )
        return;
      if (
        !peers.has(b.id) &&
        (b.type !== 'action' ||
          connected.has(b.id) ||
          b.recordingMode ||
          writer.splitByTeam ||
          (b.team && b.team !== 'shared'))
      )
        return;
      if (field === 'state') return held.has(b.id) ? '1' : '0';
      if (field === 'identifier') return b.scriptIdentifier;
      if (field === 'name' && index.name.get(b.name) === b) return b.name;
    },
  };
}

export function projectSwitchLabels(
  source: OutputWindow,
  reader: CodeWindowLayout,
): ReturnType<typeof resolveScriptedLayout> {
  const projection = resolveScriptedLayout(reader);
  const blocked = new Set<string>();
  const seen = new Set<string>();
  for (const b of reader.buttons) {
    if (seen.has(b.id)) blocked.add(b.id);
    seen.add(b.id);
  }
  const statuses = new Map(projection.statuses);
  const waiting = new Set<string>();
  const output = new Map<string, string>();
  const nativeIssues = new Map<string, string>();
  const buttons = reader.buttons.map((b) => {
    const path =
      b.scriptSource &&
      parseOutputPath(
        b.scriptSource,
        false,
        (b.type === 'label' && !b.nativeOrigin) || (b.type === 'native' && b.nativeOrigin?.role === 'label'),
      );
    const effect = path && evaluatePath(path, () => undefined, source)?.effects;
    if (
      !blocked.has(b.id) &&
      effect &&
      effect.show !== undefined &&
      !effect.rename &&
      !effect.renameGroup
    ) {
      blocked.add(b.id);
      statuses.set(b.id, { status: 'resolved', effects: effect });
      output.set(b.id, effect.show);
      return { ...b, showScriptOutput: true };
    }
    if (
      blocked.has(b.id) ||
      !effect ||
      effect.inactiveState ||
      (!effect.rename && !effect.renameGroup) ||
      !(effect.rename ?? b.labelValue)?.trim() ||
      !(effect.renameGroup ?? b.name)?.trim()
    ) {
      blocked.add(b.id);
      if (effect && effect.inactiveState) waiting.add(b.id);
      else
        nativeIssues.set(
          b.id,
          '参照する記録窓、ボタン名とラベルの条件を確認してください。',
        );
      return b;
    }
    statuses.set(b.id, { status: 'resolved', effects: effect });
    if (effect.show !== undefined) output.set(b.id, effect.show);
    return {
      ...b,
      ...(effect.show !== undefined ? { showScriptOutput: true } : {}),
      labelValue: effect.rename ?? b.labelValue,
      name: effect.renameGroup ?? b.name,
    };
  });
  return {
    ...projection,
    layout: { ...reader, buttons },
    statuses,
    waiting,
    nativeIssues,
    unavailable: blocked,
    output,
  };
}
