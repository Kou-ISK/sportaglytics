import { heldPlaybackIds } from '../../src/types/settings/canvasTransport';
import type { CodingPanelWindowCommand } from '../../src/types/ipc/codingPanelWindow';

/** A detached reader owns only the transport operations it started. The
 * window may be retired before Chromium can deliver blur or keyup. */
export function readerTransport(
  send: (command: CodingPanelWindowCommand) => void,
) {
  const held = new Set<string>();
  return {
    forward(command: CodingPanelWindowCommand): void {
      if (
        command.type !== 'hotkey-key-down' &&
        command.type !== 'hotkey-key-up'
      )
        return;
      const id = command.hotkeyId;
      if (id === 'play-pause') {
        if (command.type === 'hotkey-key-down') send(command);
        return;
      }
      if (!heldPlaybackIds.has(id)) return;
      if (command.type === 'hotkey-key-down') {
        if (held.has(id)) return;
        held.add(id);
      } else if (!held.delete(id)) return;
      send(command);
    },
    release(): void {
      for (const hotkeyId of held) send({ type: 'hotkey-key-up', hotkeyId });
      held.clear();
    },
  };
}
