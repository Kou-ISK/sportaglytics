// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import {
  checkpointCanvas,
  clearRecovery,
  recoverCanvas,
} from './codeWindowRecovery';
const base = {
  id: 'layout',
  name: 'Original',
  canvasWidth: 400,
  canvasHeight: 300,
  buttons: [],
  buttonLinks: [],
};
const edit = { ...base, name: 'New' };
afterEach(() => localStorage.clear());
it('recovers only an unchanged document at its original path and clears after save or undo', () => {
  expect(checkpointCanvas('one', base, edit)).toBe(true);
  expect(recoverCanvas('two', base)).toBeUndefined();
  expect(recoverCanvas('one', { ...base, name: 'Changed' })).toBeUndefined();
  expect(recoverCanvas('one', base)).toMatchObject(edit);
  expect(checkpointCanvas('one', base, base)).toBe(true);
  expect(recoverCanvas('one', base)).toBeUndefined();
  checkpointCanvas('one', base, edit);
  clearRecovery('one');
  expect(recoverCanvas('one', base)).toBeUndefined();
});
it('does not restore a malformed draft or apply another layout ID', () => {
  expect(checkpointCanvas('one', base, { ...edit, id: 'elsewhere' })).toBe(
    false,
  );
  localStorage.setItem('cw-recovery-v1:one', '{');
  expect(recoverCanvas('one', base)).toBeUndefined();
});
