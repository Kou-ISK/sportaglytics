// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CodeWindowButtonSurface } from './CodeWindowButtonSurface';

afterEach(cleanup);

it('renders a static output, respects explicit hiding and never substitutes an unbound SHOW', () => {
  const click = vi.fn();
  const view = (showOutput?: boolean, scriptSource?: string, scriptOutput?: string) => (
    <CodeWindowButtonSurface
      displayText="Zone 1"
      buttonColor="#000"
      onClick={click}
      button={{
        id: 'label', type: 'native', name: 'Zone 1',
        width: 120, height: 40, x: 0, y: 0, scriptSource,
        nativeOrigin: {
          ref: 1, kind: 1, role: 'label',
          appearance: {
            showTitle: false, showOutput, defaultOutput: '<Zone>',
            outputText: { fontSize: 16, underline: true },
          },
        },
      }}
      scriptOutput={scriptOutput}
    />
  );
  const { container, rerender } = render(view(true, ''));
  const output = container.querySelector('output')!;
  expect(output.textContent).toBe('<Zone>');
  expect(output.childElementCount).toBe(0);
  expect(getComputedStyle(output).fontSize).toBe('16px');
  expect(getComputedStyle(output).textDecoration).toBe('underline');
  expect(container.querySelector('[data-code-window-title]')).toBeNull();
  fireEvent.click(output);
  expect(click).toHaveBeenCalledTimes(1);
  rerender(view(true, 'UNKNOWN'));
  expect(container.querySelector('output')).toBeNull();
  rerender(view(false, 'SHOW 3', '3'));
  expect(container.querySelector('output')).toBeNull();
  rerender(view(undefined, 'SHOW 3', '3'));
  expect(container.querySelector('output')?.textContent).toBe('3');
  rerender(view(true, 'SHOW 0', '0'));
  expect(container.querySelector('output')?.textContent).toBe('0');
  rerender(view());
  expect(container.querySelector('output')).toBeNull();
});
