// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles';
import { getAppTheme } from '../../../design-system';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AnnotationCanvas from './AnnotationCanvas';
import { AnnotationTextInputOverlay } from './AnnotationTextInputOverlay';
import type { DrawingObject } from '../../../types/playlist/core';

vi.mock('../hooks/annotation/useAnnotationCanvasRendering', () => ({
  useAnnotationCanvasRendering: () => '',
}));
afterEach(cleanup);

it('deletes a selected annotation only when the canvas owns the plain key', () => {
  const obj: DrawingObject = {
    id: 'shape',
    type: 'rectangle',
    startX: 10,
    startY: 10,
    endX: 80,
    endY: 80,
    color: '#000',
    strokeWidth: 3,
    timestamp: 0,
  };
  const change = vi.fn();
  const { container } = render(
    <ThemeProvider theme={getAppTheme('dark')}>
      <input aria-label="note" />
      <AnnotationCanvas
        width={200}
        height={150}
        isActive={true}
        initialObjects={[obj]}
        onObjectsChange={change}
      />
    </ThemeProvider>,
  );
  const canvas = container.querySelector('canvas')!;
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 200, 150),
  );
  fireEvent.click(screen.getByTestId('OpenWithIcon').closest('button')!);
  fireEvent.mouseDown(canvas, { clientX: 10, clientY: 10 });
  fireEvent.mouseUp(canvas);
  const note = screen.getByRole('textbox');
  note.focus();
  fireEvent.keyDown(note, { key: 'Backspace' });
  expect(change).not.toHaveBeenCalled();
  fireEvent.mouseDown(canvas, { clientX: 10, clientY: 10 });
  fireEvent.mouseUp(canvas);
  expect(document.activeElement).toBe(canvas);
  fireEvent.keyDown(canvas, { key: 'Backspace', metaKey: true });
  fireEvent.keyDown(canvas, { key: 'Delete', isComposing: true });
  fireEvent.keyDown(canvas, { key: 'Delete', repeat: true });
  expect(change).not.toHaveBeenCalled();
  expect(fireEvent.keyDown(canvas, { key: 'Backspace' })).toBe(false);
  expect(change.mock.calls).toEqual([[[], 'primary']]);
});

it('lets an IME confirm or cancel a candidate before committing a text annotation', () => {
  const submit = vi.fn(),
    cancel = vi.fn();
  render(
    <AnnotationTextInputOverlay
      width={200}
      height={150}
      textPosition={{ x: 10, y: 30 }}
      textInput="日"
      color="#000"
      onChange={vi.fn()}
      onSubmit={submit}
      onCancel={cancel}
    />,
  );
  const input = screen.getByRole('textbox');
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(input, { key: 'Escape', keyCode: 229 });
  expect(submit).not.toHaveBeenCalled();
  expect(cancel).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(submit).toHaveBeenCalledOnce();
});
