import { localGuards } from '../../../../../types/settings/workingBehavior';
import { runtimeButtonName, shadowsImportedRow } from '../domain/runtimeButtonName';
import {
  containsUnresolvedTeamPlaceholder,
  type TeamContext,
} from '../../../../../utils/teamPlaceholder';
import { useEffect, useRef } from 'react';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

// Entry is a command. Changing a label, re-rendering, undo or ticking a
// clock must never repeat it. A new package or writer has its own identity.
export function usePopulateCodeRows(
  entry: string | undefined,
  layout: CodeWindowLayout | null | undefined,
  unavailable: ReadonlySet<string>,
  populate?: (names: string[]) => void,
  context?: TeamContext,
) {
  const entered = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (entry === undefined) {
      entered.current = undefined;
      return;
    }
    if (!layout || !populate || entered.current === entry) return;
    entered.current = entry;
    const names = layout.buttons.flatMap((b) => {
      if (b.type !== 'action' || unavailable.has(b.id)) return [];
      if (
        b.nativeOrigin
          ? b.nativeOrigin.role !== 'code' ||
            b.nativeOrigin.populateTimeline !== true
          : !localGuards(b)?.populate
      )
        return [];
      const name = (context ? runtimeButtonName(b, context) : b.name).trim();
      if (shadowsImportedRow(b, name, layout)) return [];
      return name &&
        (b.nativeOrigin || !containsUnresolvedTeamPlaceholder(name))
        ? [name]
        : [];
    });
    if (names.length) populate([...new Set(names)]);
  }, [entry, layout, unavailable, populate, context]);
}
