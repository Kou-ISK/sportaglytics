import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

/** Held switches are ephemeral. Never publish a dependent label from a
 * previous projection, even across two inputs in the same renderer tick. */
export function useDocumentSwitches(
  layout: CodeWindowLayout | null | undefined,
  scope: string | undefined,
  revision: number,
  coding: boolean,
  session: string | undefined,
  capture: boolean,
) {
  const [switches, setSwitches] = useState<readonly string[]>([]);
  const latest = useRef(switches);
  useLayoutEffect(() => {
    if (!latest.current.length) return;
    latest.current = [];
    setSwitches(latest.current);
  }, [layout, scope, revision, coding, session, capture]);

  const flip = useCallback((id: string) => {
    const previous = latest.current;
    latest.current = previous.includes(id)
      ? previous.filter(key => key !== id)
      : [...previous, id];
    setSwitches(latest.current);
  }, []);
  const current = useCallback(() => latest.current === switches, [switches]);
  return { switches, flip, current };
}
