import { observeWorkspaceComposition } from './workspaceComposition';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { HotkeyConfig } from '../types/settings/coreTypes';
import {
  parseElectronKey,
  findFallbackKeyUpHotkey,
  findMatchingHotkey,
  shouldYieldWorkspaceKey,
  shouldResetPlaybackHotkeyState,
  sortHotkeysBySpecificity,
} from './globalHotkeyUtils';

const heldPlaybackIds = new Set([
  'skip-forward-small',
  'skip-forward-medium',
  'skip-forward-large',
  'skip-forward-xlarge',
  'reverse-playback-slow',
  'reverse-playback-2x',
  'reverse-playback-4x',
  'reverse-playback-6x',
]);

/** On a non-recording canvas only the configured transport accelerators
 * using Space or horizontal arrows can be used. Never forward an editor
 * shortcut (such as Undo), Delete, or a recording assignment here. */
export function isCanvasTransport(hotkey: HotkeyConfig): boolean {
  if (hotkey.id !== 'play-pause' && !heldPlaybackIds.has(hotkey.id))
    return false;
  return [' ', 'arrowleft', 'arrowright'].includes(
    parseElectronKey(hotkey.key).key,
  );
}

/**
 * グローバルホットキーを処理するHook
 * ウィンドウにフォーカスがある時のみ動作し、他のアプリケーションを妨害しません
 */
export const useGlobalHotkeys = (
  hotkeys: HotkeyConfig[],
  handlers: Record<string, () => void>,
  keyUpHandlers?: Record<string, () => void>,
  scope: 'default' | 'workspace' = 'default',
): void => {
  // ハンドラーをuseRefで保持し、再レンダリング時にイベントリスナーが再登録されないようにする
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const keyUpHandlersRef = useRef(keyUpHandlers);
  keyUpHandlersRef.current = keyUpHandlers;

  useLayoutEffect(
    () => (scope === 'workspace' ? observeWorkspaceComposition() : undefined),
    [scope],
  );
  const heldPlayback = useRef<{
    id: string;
    physicalKey: string;
    meta: boolean;
    finish: () => void;
  } | null>(null);

  useEffect(() => {
    const sortedHotkeys = sortHotkeysBySpecificity(hotkeys);
    const completedReleases = new WeakSet<KeyboardEvent>();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (shouldYieldWorkspaceKey(event)) {
        return;
      }

      const hotkey = findMatchingHotkey(event, sortedHotkeys);
      if (!hotkey) {
        return;
      }

      const handler = handlersRef.current[hotkey.id];
      if (!handler) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      // A shortcut represents one user action per physical key press. Keep
      // suppressing the browser default during OS key repeat, but do not run
      // toggle actions (play/pause and coding buttons) again.
      if (event.repeat) {
        return;
      }
      if (
        heldPlaybackIds.has(hotkey.id) &&
        keyUpHandlersRef.current?.[hotkey.id]
      ) {
        heldPlayback.current = {
          id: hotkey.id,
          meta: event.metaKey,
          finish: keyUpHandlersRef.current[hotkey.id],
          physicalKey: event.code || event.key.toLowerCase(),
        };
      }
      handler();
    };

    // Use the action that started the hold, not modifiers at release time.
    // Capture also works when an editor consumes keyup before it can bubble.
    const captureHeldRelease = (event: KeyboardEvent): void => {
      const held = heldPlayback.current;
      if (!held) return;
      const sameKey =
        held.physicalKey === (event.code || event.key.toLowerCase());
      // macOS can swallow the arrow release while Command is held.
      if (
        !sameKey &&
        !(scope === 'workspace' && held.meta && event.key === 'Meta')
      )
        return;
      heldPlayback.current = null;
      const finish =
        scope === 'workspace'
          ? held.finish
          : keyUpHandlersRef.current?.[held.id];
      if (finish) {
        completedReleases.add(event);
        finish();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (!keyUpHandlersRef.current) {
        return;
      }

      if (shouldYieldWorkspaceKey(event)) {
        return;
      }

      if (completedReleases.delete(event)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      // Detached windows share a player. An unrelated modifier release or
      // a keyup in the newly focused window cannot terminate its shuttle.
      if (scope === 'workspace') return;
      const matchedHotkey = findMatchingHotkey(event, sortedHotkeys);
      if (matchedHotkey) {
        const keyUpHandler = keyUpHandlersRef.current[matchedHotkey.id];
        if (keyUpHandler) {
          event.preventDefault();
          event.stopPropagation();
          keyUpHandler();
          return;
        }
      }

      const fallbackHotkey = findFallbackKeyUpHotkey(event, sortedHotkeys);
      if (fallbackHotkey) {
        const keyUpHandler = keyUpHandlersRef.current[fallbackHotkey.id];
        if (keyUpHandler) {
          event.preventDefault();
          event.stopPropagation();
          keyUpHandler();
          return;
        }
      }

      if (shouldResetPlaybackHotkeyState(event)) {
        heldPlayback.current = null;
        for (const id of heldPlaybackIds) {
          const h = keyUpHandlersRef.current[id];
          if (h) {
            event.preventDefault();
            event.stopPropagation();
            h();
          }
        }
      }
    };

    const handleBlur = (): void => {
      const held = heldPlayback.current;
      heldPlayback.current = null;
      if (scope === 'workspace') {
        held?.finish();
        return;
      }
      const handlers = keyUpHandlersRef.current;
      if (!handlers) return;
      for (const id of heldPlaybackIds) {
        handlers[id]?.();
      }
    };

    globalThis.window.addEventListener('keydown', handleKeyDown);
    globalThis.window.addEventListener('keyup', captureHeldRelease, true);
    globalThis.window.addEventListener('keyup', handleKeyUp);
    globalThis.window.addEventListener('blur', handleBlur);

    return () => {
      globalThis.window.removeEventListener('keydown', handleKeyDown);
      globalThis.window.removeEventListener('keyup', captureHeldRelease, true);
      globalThis.window.removeEventListener('keyup', handleKeyUp);
      globalThis.window.removeEventListener('blur', handleBlur);
    };
  }, [hotkeys, scope]);
};
