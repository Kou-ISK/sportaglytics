/* @vitest-environment jsdom */

import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { LiveCaptureTimelineView } from './LiveCaptureTimelineView';

it('releases pointer focus but preserves keyboard and text input focus', () => {
  const onGoLive = vi.fn();
  const view = render(
    <>
      <input />
      <LiveCaptureTimelineView
        state={{ availableEndSeconds: 30, following: false, interrupted: false }}
        onGoLive={onGoLive}
      />
    </>,
  );
  const button = view.getByRole('button', { name: 'ライブ位置' });
  button.focus();
  fireEvent.click(button, { detail: 0 });
  expect(document.activeElement).toBe(button);
  fireEvent.click(button, { detail: 1 });
  expect(document.activeElement).not.toBe(button);

  const input = view.getByRole('textbox');
  input.focus();
  fireEvent.click(button, { detail: 0 });
  expect(document.activeElement).toBe(input);
  expect(onGoLive).toHaveBeenCalledTimes(3);
});
