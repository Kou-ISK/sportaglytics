import type { CodeWindowButton, CodeWindowLayout } from '../../types/settings/coreTypes';
import type { NativeDraft } from '../../types/settings/nativeDraft';

export interface NativeLinkEvidence {
  link: NativeDraft['links'][number];
  from?: CodeWindowButton;
  to?: CodeWindowButton;
  issues: string[];
}

/** The archive records endpoints, not a verified direction of execution. */
export function inspectNativeLinks(layout: CodeWindowLayout): {
  blockedRefs: Set<number>;
  rows: NativeLinkEvidence[];
} {
  const links = layout.nativeDraft?.links ?? [];
  const blockedRefs = new Set<number>();
  const byRef = new Map<number, CodeWindowButton>();
  const duplicate = new Set<number>();
  const mismatched = new Set<number>();
  const edgeRefs = new Set<number>();
  const repeatedEdges = new Set<number>();
  for (const link of links) {
    if (edgeRefs.has(link.ref)) repeatedEdges.add(link.ref);
    edgeRefs.add(link.ref);
    blockedRefs.add(link.from);
    blockedRefs.add(link.to);
  }
  for (const button of layout.buttons) {
    if (button.type !== 'native' || !button.nativeOrigin) continue;
    const { ref } = button.nativeOrigin;
    if (byRef.has(ref)) {
      duplicate.add(ref);
      blockedRefs.add(ref);
    }
    byRef.set(ref, button);
    // Older working files can have opaque IDs. Only the canonical reserved
    // form asserts an additional archive reference that must agree.
    const idRef = /^native-ref-(\d+)$/.exec(button.id);
    if (idRef && Number(idRef[1]) !== ref) {
      mismatched.add(ref);
      mismatched.add(Number(idRef[1]));
      blockedRefs.add(ref);
      blockedRefs.add(Number(idRef[1]));
    }
  }
  const rows = links.map((link) => {
    const issues: string[] = [];
    if (link.unresolved) issues.push('原本の参照未解決');
    if (repeatedEdges.has(link.ref)) issues.push('リンク参照の重複');
    if (link.from === link.to) issues.push('自己参照');
    const endpoint = (ref: number): CodeWindowButton | undefined => {
      if (duplicate.has(ref)) issues.push('ボタン参照の重複 #' + ref);
      else if (mismatched.has(ref)) issues.push('ID と参照の不一致 #' + ref);
      else if (!byRef.has(ref)) issues.push('参照先なし #' + ref);
      else return byRef.get(ref);
      return undefined;
    };
    return { link, from: endpoint(link.from), to: endpoint(link.to), issues };
  });
  return { blockedRefs, rows };
}
