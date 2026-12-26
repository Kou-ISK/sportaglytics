// @vitest-environment jsdom

import { createRef } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EnhancedCodePanelHandle } from '../../components/Controls/EnhancedCodePanel';
import {
  findMatchingHotkey,
  sortHotkeysBySpecificity,
} from '../../../../hooks/globalHotkeyUtils';
import { useHotkeyBindings } from './useHotkeyBindings';

describe('useHotkeyBindings reverse playback', () => {
  it('maps slow, 2x, 4x, and 6x reverse commands and stops them on keyup', () => {
    const startReversePlayback = vi.fn();
    const stopReversePlayback = vi.fn();
    const finishReversePlayback = vi.fn();
    const { result } = renderHook(() =>
      useHotkeyBindings({
        isVideoPlaying: false,
        videoPlayBackRate: 1,
        teamNames: [],
        settingsHotkeys: [],
        activeActions: [],
        codeWindowButtons: [
          { type: 'native', id: 'native', name: 'Inert', hotkey: 'Q' },
          { type: 'action', id: 'edited', name: 'Edit', nativeOrigin: {
            role: 'code', kind: 0, ref: 9,
            shortcut: {keys:'k', unmodifiedKeys:'k', keyCode:40, modifierFlags:0},
          }, workingShortcut:{key:'Shift+U',show:true} },
          { type: 'label', id: 'cleared', name: 'Clear', nativeOrigin: {
            role: 'label', kind: 1, ref: 10,
            shortcut: {keys:'j', unmodifiedKeys:'j', keyCode:38, modifierFlags:0},
          }, workingShortcut:{key:null,show:false} },
          { type: 'action', id: 'regular', name: 'Regular', hotkey: 'W' },
        ],
        timelineActionRef: createRef<EnhancedCodePanelHandle | null>(),
        setVideoPlayBackRate: vi.fn(),
        setIsVideoPlaying: vi.fn(),
        setViewMode: vi.fn(),
        startReversePlayback,
        stopReversePlayback,
        finishReversePlayback,
        performUndo: vi.fn(),
        performRedo: vi.fn(),
        resyncAudio: vi.fn(),
        resetSync: vi.fn(),
        manualSyncFromPlayers: vi.fn(),
        setSyncMode: vi.fn(),
        onAnalyze: vi.fn(),
      }),
    );

    act(() => {
      result.current.combinedHandlers['reverse-playback-slow']?.();
      result.current.combinedHandlers['reverse-playback-2x']?.();
      result.current.combinedHandlers['reverse-playback-4x']?.();
      result.current.combinedHandlers['reverse-playback-6x']?.();
    });

    expect(startReversePlayback.mock.calls.map(([rate]) => rate)).toEqual([
      0.5, 2, 4, 6,
    ]);

    act(() => {
      result.current.keyUpHandlers['reverse-playback-6x']?.();
    });
    expect(finishReversePlayback).toHaveBeenCalledTimes(1);
    expect(stopReversePlayback).not.toHaveBeenCalled();
    act(() => result.current.combinedHandlers['play-pause']?.());
    expect(result.current.combinedHotkeys.map(({ id }) => id)).toContain(
      'codewindow-regular',
    );
    expect(result.current.combinedHotkeys.map(({ id }) => id)).not.toContain(
      'codewindow-native',
    );
    expect(
      result.current.combinedHandlers['codewindow-native'],
    ).toBeUndefined();
    expect(result.current.combinedHotkeys.filter(k=>k.id==='codewindow-edited').map(k=>k.key)).toEqual(['Shift+U']);
    expect(result.current.combinedHotkeys.some(k=>k.id==='codewindow-cleared')).toBe(false);
    expect(stopReversePlayback).toHaveBeenCalledTimes(1);
    expect(finishReversePlayback).toHaveBeenCalledTimes(1);
  });
});

it.each([
  { labelOnly: true, duplicate: false },
  { labelOnly: false, duplicate: true },
  { labelOnly: true, duplicate: true },
])(
  'retains collision-only chords in the movie and Timeline, labelOnly=$labelOnly duplicate=$duplicate',
  ({ labelOnly, duplicate }) => {
    const { result, unmount } = renderHook(() =>
      useHotkeyBindings({
        isVideoPlaying: false,
        videoPlayBackRate: 1,
        teamNames: [],
        settingsHotkeys: [],
        activeActions: [],
        codeWindowLabelsOnly: labelOnly,
        codeWindowButtons: [
          { type: 'action', id: 'row', name: 'Row', hotkey: 'Shift+9' },
          ...(duplicate
            ? [
                {
                  type: 'action' as const,
                  id: 'second',
                  name: 'Second',
                  hotkey: 'Shift+9',
                },
              ]
            : []),
          { type: 'label', id: 'mark', name: 'Mark', hotkey: 'Shift+(' },
          { type: 'label', id: 'free', name: 'Free', hotkey: 'P' },
        ],
        timelineActionRef: createRef<EnhancedCodePanelHandle | null>(),
        setVideoPlayBackRate: vi.fn(),
        setIsVideoPlaying: vi.fn(),
        setViewMode: vi.fn(),
        startReversePlayback: vi.fn(),
        stopReversePlayback: vi.fn(),
        finishReversePlayback: vi.fn(),
        performUndo: vi.fn(),
        performRedo: vi.fn(),
        resyncAudio: vi.fn(),
        resetSync: vi.fn(),
        manualSyncFromPlayers: vi.fn(),
        setSyncMode: vi.fn(),
        onAnalyze: vi.fn(),
      }),
    );
    const { combinedHotkeys, combinedHandlers } = result.current;
    expect(combinedHandlers['codewindow-row']).toBeUndefined();
    for (const list of [combinedHotkeys, structuredClone(combinedHotkeys)]) {
      const sorted = sortHotkeysBySpecificity(list);
      for (const key of ['(', '9']) {
        expect(
          findMatchingHotkey(
            new KeyboardEvent('keydown', {
              key,
              code: 'Digit9',
              shiftKey: true,
            }),
            sorted,
          ),
        ).toBeUndefined();
      }
      expect(
        findMatchingHotkey(
          new KeyboardEvent('keydown', {
            key: 'p',
            code: 'KeyP',
          }),
          sorted,
        )?.id,
      ).toBe('codewindow-free');
    }
    unmount();
  },
);
