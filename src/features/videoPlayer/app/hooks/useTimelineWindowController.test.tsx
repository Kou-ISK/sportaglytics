// @vitest-environment jsdom
import React from 'react';
import { chordId } from '../../../../types/settings/recordingKeyIdentity';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TimelineEditDialog } from '../../components/Timeline/VisualTimeline/TimelineEditDialog';
import { useTimelineEditActions } from '../../components/Timeline/VisualTimeline/hooks/useTimelineEditDraft';
import { useTimelineWindowController } from './useTimelineWindowController';

vi.mock('../../../../contexts/ActionPresetContext', () => ({
  useActionPreset: () => ({ activeActions: [] }),
}));
vi.mock('./useTimelineWindowSnapshot', () => ({
  useTimelineWindowSnapshot: () => ({
    snapshot: {
      hotkeys: [
        { id: 'play-pause', key: 'Space' },
        { id: 'toggle-angle1', key: 'Shift+1' },
        { id: 'action-away-pass', key: 'Shift+1' },
        { id: 'toggle-angle2', key: 'Shift+2' },
        {
          id: 'codewindow-source',
          key: 'Shift+@',
          recordingKeyId: chordId(new KeyboardEvent('keydown', { key: '@', code: 'Digit2', shiftKey: true })),
        },
        { id: 'codewindow-synthetic', key: 'G' },
      ],
      videoSources: ['synthetic'],
      selectedIds: ['a'],
      timeline: [
        { id: 'a', actionName: 'A', memo: 'before', startTime: 1, endTime: 2 },
      ],
    },
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Match TimelineLaneItem's focusable root. Keep the dialog, draft, hotkey
// routing and IPC gateway real. Native window ownership is a separate check.
function TimelineEditor() {
  const controller = useTimelineWindowController()!;
  const draft = useTimelineEditActions({
    timeline: controller.timeline,
    onUpdateTimelineItem: controller.updateTimelineItem,
    onDelete: controller.deleteTimelineDatas,
    onSeek: vi.fn(),
  });
  return (
    <>
      <div
        role="button"
        tabIndex={0}
        data-timeline-item-id="a"
        onClick={() => draft.openDraftFromItemId('a')}
      >
        A
      </div>
      <TimelineEditDialog
        open={!!draft.editingDraft}
        draft={draft.editingDraft}
        timeline={controller.timeline}
        onChange={draft.handleDialogChange}
        onClose={draft.handleCloseDialog}
        onSave={draft.handleSaveDialog}
        onDelete={draft.handleDeleteSingle}
      />
    </>
  );
}

it('keeps IME Return separate from Timeline Save and routes the first subsequent Space exactly once', () => {
  const send = vi.fn();
  vi.stubGlobal('electronAPI', { timelineWindow: { sendCommand: send } });
  render(<TimelineEditor />);
  const item = screen.getByText('A');
  item.focus();
  fireEvent.click(item);
  const note = screen.getByRole('textbox', { name: 'ノート' });
  note.focus();
  fireEvent.compositionStart(note);
  fireEvent.change(note, { target: { value: '変換' } });
  for (const key of [' ', 'g', 'Enter'])
    fireEvent.keyDown(note, { key, isComposing: true, keyCode: 229 });
  fireEvent.compositionEnd(note, { data: '変換' });
  expect(document.activeElement).toBe(note);
  // A second Return remains available to the multiline editor.
  expect(fireEvent.keyDown(note, { key: 'Enter' })).toBe(true);
  expect(send).not.toHaveBeenCalled();

  const save = screen.getByRole('button', { name: '保存' });
  save.focus();
  fireEvent.click(save);
  fireEvent.keyDown(document.activeElement!, { key: ' ', code: 'Space' });
  expect(document.activeElement).toBe(item);
  expect(send.mock.calls).toEqual([
    [
      {
        type: 'update-item',
        id: 'a',
        updates: { memo: '変換', labels: [], startTime: 1, endTime: 2 },
      },
    ],
    [{ type: 'hotkey-key-down', hotkeyId: 'play-pause' }],
  ]);
});

it('sends one Timeline command per camera collision and preserves the ordinary owner', () => {
  const send = vi.fn();
  vi.stubGlobal('electronAPI', { timelineWindow: { sendCommand: send } });
  render(<TimelineEditor />);
  fireEvent.keyDown(document.body, { key: '!', code: 'Digit1', shiftKey: true });
  fireEvent.keyDown(document.body, { key: '@', code: 'Digit2', shiftKey: true });
  fireEvent.keyDown(document.body, { key: '"', code: 'Digit2', shiftKey: true });
  expect(send.mock.calls).toEqual([
    [{ type: 'hotkey-key-down', hotkeyId: 'toggle-angle1' }],
    [{ type: 'hotkey-key-down', hotkeyId: 'codewindow-source' }],
    [{ type: 'hotkey-key-down', hotkeyId: 'toggle-angle2' }],
  ]);
});
