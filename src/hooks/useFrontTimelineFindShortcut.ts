import { useEffect } from 'react';
import { shouldYieldWorkspaceKey } from './globalHotkeyUtils';
import {
  getKeyboardPlatform,
  usesAppleKeyboard,
} from '../utils/platformShortcut';
import { openFrontTimelineFind } from '../shared/appShell/appShellGateway';

export function useFrontTimelineFindShortcut(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const open = (event: KeyboardEvent) => {
      const primary = usesAppleKeyboard(getKeyboardPlatform())
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey;
      if (
        !primary ||
        event.key.toLowerCase() !== 'f' ||
        event.altKey ||
        event.shiftKey ||
        shouldYieldWorkspaceKey(event) ||
        document.querySelector('dialog[open], [aria-modal="true"], [role="menu"]')
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) void openFrontTimelineFind();
    };
    window.addEventListener('keydown', open, true);
    return () => window.removeEventListener('keydown', open, true);
  }, [enabled]);
}
