/* @vitest-environment jsdom */

import { describe, expect, it } from 'vitest';
import { chordId } from '../types/settings/recordingKeyIdentity';
import type { HotkeyConfig } from '../types/settings/coreTypes';
import {
  findFallbackKeyUpHotkey,
  findMatchingHotkey,
  parseElectronKey,
  shouldIgnoreHotkeyTarget,
  shouldResetPlaybackHotkeyState,
  sortHotkeysBySpecificity,
} from './globalHotkeyUtils';

const hotkeys: HotkeyConfig[] = [
  { id: 'plain-right', label: 'Plain Right', key: 'Right' },
  { id: 'shift-right', label: 'Shift Right', key: 'Shift+Right' },
  { id: 'cmd-shift-a', label: 'Command Shift A', key: 'Command+Shift+A' },
];

describe('parseElectronKey', () => {
  it('parses modifiers and arrow aliases', () => {
    expect(parseElectronKey('Command+Shift+Right')).toEqual({
      ctrlKey: false,
      shiftKey: true,
      altKey: false,
      metaKey: true,
      key: 'arrowright',
    });
  });
});

describe('sortHotkeysBySpecificity', () => {
  it('sorts hotkeys with more modifiers first', () => {
    expect(
      sortHotkeysBySpecificity(hotkeys).map((hotkey) => hotkey.id),
    ).toEqual(['cmd-shift-a', 'shift-right', 'plain-right']);
  });
});

describe('findMatchingHotkey', () => {
  it('matches the most specific hotkey event', () => {
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      shiftKey: true,
    });

    const matched = findMatchingHotkey(
      event,
      sortHotkeysBySpecificity(hotkeys),
    );
    expect(matched?.id).toBe('shift-right');
  });

  it('matches shifted number shortcuts by code', () => {
    const event = new KeyboardEvent('keydown', {
      key: '!',
      code: 'Digit1',
      shiftKey: true,
    });

    const matched = findMatchingHotkey(event, [
      { id: 'digit-hotkey', label: 'Digit', key: 'Shift+1' },
    ]);
    expect(matched?.id).toBe('digit-hotkey');
  });
});

describe('findFallbackKeyUpHotkey', () => {
  it('matches by plain key when modifier state has already changed', () => {
    const event = new KeyboardEvent('keyup', { key: 'ArrowRight' });
    const matched = findFallbackKeyUpHotkey(
      event,
      sortHotkeysBySpecificity(hotkeys),
    );
    expect(matched?.id).toBe('shift-right');
  });
});

describe('shouldIgnoreHotkeyTarget', () => {
  it('ignores inputs and editable content', () => {
    const input = document.createElement('input');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');

    expect(shouldIgnoreHotkeyTarget(input)).toBe(true);
    expect(shouldIgnoreHotkeyTarget(editable)).toBe(true);
    expect(shouldIgnoreHotkeyTarget(document.createElement('button'))).toBe(
      false,
    );
  });
});

describe('shouldResetPlaybackHotkeyState', () => {
  it('resets on arrow-right and meta release', () => {
    expect(
      shouldResetPlaybackHotkeyState(
        new KeyboardEvent('keyup', { key: 'ArrowRight' }),
      ),
    ).toBe(true);
    expect(
      shouldResetPlaybackHotkeyState(
        new KeyboardEvent('keyup', { key: 'Meta', code: 'MetaLeft' }),
      ),
    ).toBe(true);
    expect(
      shouldResetPlaybackHotkeyState(new KeyboardEvent('keyup', { key: 'a' })),
    ).toBe(false);
  });

  it('resets held reverse playback when an arrow or modifier is released', () => {
    expect(
      shouldResetPlaybackHotkeyState(
        new KeyboardEvent('keyup', { key: 'ArrowLeft' }),
      ),
    ).toBe(true);
    expect(
      shouldResetPlaybackHotkeyState(
        new KeyboardEvent('keyup', { key: 'Alt', code: 'AltLeft' }),
      ),
    ).toBe(true);
  });
});

it('matches stored text and position together for workspace recording without reducing it to its displayed accelerator', () => {
  const source = new KeyboardEvent('keydown',{key:'é',code:'KeyE',altKey:true});
  const binding = {id:'codewindow-example',key:'Option+É',label:'Synthetic label',recordingKeyId:chordId(source)};
  const event = (key:string, code:string) => new KeyboardEvent('keydown',{key,code,altKey:true});
  expect(findMatchingHotkey(event('e\u0301','KeyE'),[binding])).toBe(binding);
  expect(findMatchingHotkey(event('é','KeyQ'),[binding])).toBeUndefined();
  expect(findMatchingHotkey(event('e','KeyE'),[binding])).toBeUndefined();
  const other = event('é','KeyE');
  Object.defineProperty(other,'getModifierState',{value:(name:string)=>name==='AltGraph'});
  expect(findMatchingHotkey(other,[binding])).toBeUndefined();
  const manual = {id:'codewindow-manual',key:'Option+É',label:'Manual'};
  expect(findMatchingHotkey(event('e\u0301','KeyE'),[manual])).toBe(manual);
});

it('rejects an ambiguous recording key even for two different textual accelerators', () => {
  const shifted = {key:'!',code:'Digit1',ctrlKey:false,altKey:false,metaKey:false,shiftKey:true} as KeyboardEvent;
  const first = {id:'codewindow-a',key:'Shift+1',label:'Row A'};
  const other = {id:'codewindow-b',key:'Shift+!',label:'Row B'};
  expect(findMatchingHotkey(shifted,[first,other])).toBeUndefined();
  expect(findMatchingHotkey(shifted,[other,first])).toBeUndefined();
  expect(findMatchingHotkey(shifted,[first])).toBe(first);
  const angle = {id:'toggle-angle1',key:'Shift+1',label:'Camera'};
  expect(findMatchingHotkey(shifted,[angle,other])).toBe(angle);
  expect(findMatchingHotkey(shifted,[other,first,angle])).toBe(angle);
});

it('gives only an exact archived recording chord priority over angle switching', () => {
  const event = new KeyboardEvent('keydown', { key: '!', code: 'Digit1', shiftKey: true });
  const native = { id: 'codewindow-source', key: 'Shift+!', label: 'Source', recordingKeyId: chordId(event) };
  const angle = { id: 'toggle-angle1', key: 'Shift+1', label: 'Camera' };
  const transport = { id: 'play-pause', key: 'Shift+1', label: 'Play' };
  for (const keys of [[angle, native], [native, angle]]) {
    expect(findMatchingHotkey(event, keys)).toBe(native);
    expect(findMatchingHotkey(event, [...keys, transport])).toBe(angle);
    expect(findMatchingHotkey(event, [transport, ...keys])).toBe(transport);
    expect(findMatchingHotkey(event, [...keys, { ...native, id: 'codewindow-other' }])).toBe(angle);
  }
  expect(findMatchingHotkey(event, [angle, { ...native, recordingConflictOnly: true }])).toBe(angle);
  const other = new KeyboardEvent('keydown', { key: '1', code: 'Digit1', shiftKey: true });
  expect(findMatchingHotkey(other, [native, angle])).toBe(angle);
});

it('preserves the first existing camera or team action when no archive owns the chord', () => {
  const event = new KeyboardEvent('keydown', { key: '!', code: 'Digit1', shiftKey: true });
  const angle = { id: 'toggle-angle1', key: 'Shift+1', label: 'Camera' };
  const team = { id: 'action-away-pass', key: 'Shift+1', label: 'Away' };
  expect(findMatchingHotkey(event, [angle, team])).toBe(angle);
  expect(findMatchingHotkey(event, [team, angle])).toBe(team);
});
