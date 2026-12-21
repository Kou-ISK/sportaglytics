import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
import {
  evaluatePath,
  parseOutputPath,
  type OutputWindow,
} from '../../../../../shared/codeWindowScript/outputPath';
import { toggleEdges } from '../../../../../shared/codeWindowScript/toggleEdges';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { resolveScriptedLayout } from './scriptedLayout';

/** Read only the named states of validated STCW switches. Recompute on
 * the owner when applying a label, using its current recording batch. */
export function projectSwitchLabels(
  writer: CodeWindowLayout,
  reader: CodeWindowLayout,
  active: readonly string[],
): ReturnType<typeof resolveScriptedLayout> {
  const projection = resolveScriptedLayout(reader);
  const index = stateIndex(writer.buttons);
  const peers = toggleEdges(writer);
  const held = new Set(active);
  const source: OutputWindow = {
    name: writer.name,
    read(field, key) {
      const b = index.name.get(key);
      if (field !== 'state' || !b || !peers.has(b.id)) return;
      return held.has(b.id) ? '1' : '0';
    },
  };
  const blocked = new Set<string>();
  const seen = new Set<string>();
  for (const b of reader.buttons) {
    if (seen.has(b.id)) blocked.add(b.id);
    seen.add(b.id);
  }
  const statuses = new Map(projection.statuses);
  const waiting = new Set<string>();
  const nativeIssues = new Map<string, string>();
  const buttons = reader.buttons.map((b) => {
    const path = b.scriptSource && parseOutputPath(b.scriptSource);
    const effect =
      path &&
      path.some((l) => l.condition) &&
      evaluatePath(path, () => undefined, source)?.effects;
    if (
      blocked.has(b.id) ||
      !effect ||
      effect.show !== undefined ||
      !(effect.rename ?? b.labelValue)?.trim() ||
      !(effect.renameGroup ?? b.name)?.trim()
    ) {
      blocked.add(b.id);
      if (effect && effect.inactiveState) waiting.add(b.id);
      else
        nativeIssues.set(
          b.id,
          '参照する状態切替と条件付きのラベル名を確認してください。',
        );
      return b;
    }
    statuses.set(b.id, { status: 'resolved', effects: effect });
    return {
      ...b,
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
    output: new Map(),
  };
}
