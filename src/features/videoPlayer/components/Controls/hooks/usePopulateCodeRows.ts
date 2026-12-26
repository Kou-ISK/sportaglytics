import { useEffect, useRef } from 'react';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

// Entry is a command. Changing a label, re-rendering, undo or ticking a
// clock must never repeat it. A new package or writer has its own identity.
export function usePopulateCodeRows(
  entry: string | undefined,
  layout: CodeWindowLayout | null | undefined,
  unavailable: ReadonlySet<string>,
  populate?: (names: string[]) => void,
) {
  const entered = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (entry === undefined) {
      entered.current = undefined;
      return;
    }
    if (!layout || !populate || entered.current === entry) return;
    entered.current = entry;
    const names = layout.buttons.flatMap((b) =>
      b.nativeOrigin?.role === 'code' &&
      b.nativeOrigin.populateTimeline === true &&
      b.type === 'action' &&
      !unavailable.has(b.id) &&
      b.name.trim()
        ? [b.name.trim()]
        : [],
    );
    if (names.length) populate([...new Set(names)]);
  }, [entry, layout, unavailable, populate]);
}
