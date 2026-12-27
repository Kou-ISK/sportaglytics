import { changeSwitch, toggleEdges } from '../../../../../shared/codeWindowScript/toggleEdges';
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

  const flip = useCallback((id: string, filters?: ReadonlySet<string>, exclusive?: ReadonlySet<string>) => {
    const peers = exclusive ?? (filters?.has(id) ? new Set<string>() : layout && toggleEdges(layout).get(id));
    if (!peers) return;
    latest.current = changeSwitch(latest.current, id, peers);
    setSwitches(latest.current);
    return latest.current;
  }, [layout]);
  const current = useCallback(() => latest.current === switches, [switches]);
  const snapshot = useCallback(() => latest.current, []);
  return { switches, flip, current, snapshot };
}
