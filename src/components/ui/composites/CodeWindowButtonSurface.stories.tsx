import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from '@mui/material';
import { expect } from 'storybook/test';
import { CodeWindowButtonSurface } from './CodeWindowButtonSurface';

const meta = {
  title: 'Components/Code Window Button',
  component: CodeWindowButtonSurface,
  decorators: [
    (Story) => (
      <Box sx={{ position: 'relative', height: 70 }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    button: {
      id: 'example',
      type: 'action',
      x: 0,
      y: 0,
      width: 80,
      height: 32,
      name: '相手ラインアウトの再獲得',
      hotkey: 'Shift+A',
      showHotkey: true,
    },
    displayText: '相手ラインアウトの再獲得',
    buttonColor: '#388ecc',
  },
} satisfies Meta<typeof CodeWindowButtonSurface>;
export default meta;
type Story = StoryObj<typeof meta>;
const noOverlap: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const surface = canvasElement.querySelector('[data-code-window-button]');
  const [name, shortcut] = Array.from(surface?.children ?? [], (child) =>
    child.getBoundingClientRect(),
  );
  await expect(name).toBeDefined();
  await expect(shortcut).toBeDefined();
  await expect(
    name.right <= shortcut.left + 1 || name.bottom <= shortcut.top + 1,
  ).toBe(true);
  await expect(surface?.getAttribute('title')).toContain(meta.args.displayText);
};
export const Compact: Story = { play: noOverlap };
export const ShortCustomButton: Story = {
  args: { button: { ...meta.args.button, height: 20 } },
  play: noOverlap,
};

export const NativeLabelOpacity: Story = {
  args: {
    button: {
      id: 'label',
      name: 'Pass',
      type: 'native',
      nativeOrigin: { ref: 8, role: 'label', kind: 1, secondaryName: 'Play' },
      x: 0,
      y: 0,
      width: 80,
      height: 32,
    },
    displayText: 'Pass',
    scriptOpacity: 0.4,
    scriptFill: 'rgb(255, 0, 0)',
  },
  play: async ({ canvasElement }) => {
    const label = canvasElement.querySelector('[data-code-window-button]');
    await expect(label).toHaveStyle({ opacity: '0.4', backgroundColor: 'rgb(255, 0, 0)' });
  },
};
