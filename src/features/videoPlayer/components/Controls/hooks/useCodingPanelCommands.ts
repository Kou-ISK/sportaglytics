import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CodingPanelWindowCommand } from '../../../../../types/ipc/codingPanelWindow';
import { subscribeCodingPanelWindowCommand } from '../gateways/codingPanelWindowGateway';

/** Keep IPC connected while the package clock and the active recording change. */
export const useCodingPanelCommands = (
  handler: (command: CodingPanelWindowCommand) => void,
  listen = true,
): void => {
  const latest = useRef(handler);
  useLayoutEffect(() => {
    latest.current = handler;
  }, [handler]);
  useEffect(
    () =>
      listen ? subscribeCodingPanelWindowCommand((command) => latest.current(command)) : undefined,
    [listen],
  );
};
