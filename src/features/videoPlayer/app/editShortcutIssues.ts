import { bindDirect, presentDirect } from '../components/Controls/domain/nativeLinks/direct';
import type {
  CodeWindowLayout,
  HotkeyConfig,
} from '../../../types/settings/coreTypes';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import { describeScriptBlock } from '../components/Controls/domain/scriptedLayout';
import {
  nativeShortcutNotices,
  resolveCodeWindowKeys,
} from './codeWindowKeyBindings';

/** Preview the draft with no active codes. Never register keys from Edit. */
export function editShortcutIssues(
  layout: CodeWindowLayout | null,
  workspaceKeys?: HotkeyConfig[],
  verifiedLayout?: CodeWindowLayout,
): Map<string, string> {
  const issues = new Map<string, string>();
  if (!layout) return issues;
  const projected = presentDirect(
    resolveRecordingLayout(layout), bindDirect(verifiedLayout, layout), [], {},
  );
  const available = projected.layout?.buttons.filter(
    (b) => !projected.unavailable.has(b.id),
  );
  const bindings = resolveCodeWindowKeys(available, workspaceKeys);
  const native = nativeShortcutNotices(projected, workspaceKeys);
  for (const issue of [...bindings.issues, ...native.issues])
    issues.set(issue.id, issue.message);
  for (const b of layout.buttons) {
    if (
      b.type === 'native' ||
      !projected.unavailable.has(b.id) ||
      projected.waiting.has(b.id)
    )
      continue;
    if (!b.hotkey && !b.copiedRecordingKey && !b.copiedShortcutEvent) continue;
    const reason =
      projected.metrics?.has(b.id) || projected.reportOnly?.has(b.id)
        ? 'Report 専用のため記録キーは無効です。'
        : describeScriptBlock(projected, b.id);
    issues.set(b.id, (b.name || b.labelValue || b.id) + '：' + reason);
  }
  return issues;
}
