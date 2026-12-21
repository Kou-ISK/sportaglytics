import { expect, it } from 'vitest';
import type { CodingPanelWindowCommand } from '../../src/types/ipc/codingPanelWindow';
import { readerTransport } from './linkedLabelTransport';

it('finishes held reader transport exactly once, including retirement ahead of blur', () => {
  const commands: CodingPanelWindowCommand[] = [];
  const reader = readerTransport((c) => commands.push(c));
  for (const hotkeyId of ['reverse-playback-6x', 'skip-forward-small']) {
    reader.forward({ type: 'hotkey-key-down', hotkeyId });
    reader.forward({ type: 'hotkey-key-down', hotkeyId });
    reader.release();
    reader.forward({ type: 'hotkey-key-up', hotkeyId });
    reader.release();
    expect(commands.splice(0)).toEqual([
      { type: 'hotkey-key-down', hotkeyId },
      { type: 'hotkey-key-up', hotkeyId },
    ]);
  }
  reader.forward({ type: 'hotkey-key-down', hotkeyId: 'play-pause' });
  reader.forward({ type: 'hotkey-key-down', hotkeyId: 'other' });
  reader.forward({ type: 'hotkey-key-up', hotkeyId: 'reverse-playback-2x' });
  reader.release();
  expect(commands).toEqual([
    { type: 'hotkey-key-down', hotkeyId: 'play-pause' },
  ]);
});
