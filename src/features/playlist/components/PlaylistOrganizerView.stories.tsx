import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from '@mui/material';
import { expect, fn, within } from 'storybook/test';
import { PlaylistOrganizerView } from './PlaylistOrganizerView';

const meta = {
  title: 'Workspace/Playlist/Organizer',
  component: PlaylistOrganizerView,
  decorators: [
    (Story) => (
      <Box sx={{ width: 350, height: 250 }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    rows: [
      {
        id: 'review',
        name: '攻撃のレビュー：長いテーマ名',
        enabled: true,
        order: 0,
      },
    ],
    items: Array.from({ length: 16 }, (_, index) => ({
      id: String(index),
      rowId: 'review',
      timelineItemId: String(index),
      sourceInstanceNumber: index + 4,
      addedAt: 0,
      actionName: '相手ディフェンスラインへの対応とサポートの位置関係',
      startTime: 5,
      endTime: 30,
    })),
    actions: {
      add: fn(),
      rename: fn(),
      remove: fn(),
      reposition: fn(),
      placeRow: fn(),
      moveClips: fn(),
      play: fn(),
      export: fn(),
      saveSlide: fn(),
    },
    currentIndex: 0,
    selectedItemIds: new Set<string>(),
    onSelectItem: fn(),
    onPlayItem: fn(),
  },
} satisfies Meta<typeof PlaylistOrganizerView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const NarrowLongLane: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const organizer = canvas.getByRole('region', {
      name: 'Organizer workspace',
    });
    const row = canvas.getByTestId('organizer-row-review');
    const add = canvas.getByRole('button', { name: '行を追加' });
    const menu = canvas.getByRole('button', { name: /の行操作/ });
    const left = menu.getBoundingClientRect().left;
    await expect(row.getBoundingClientRect().height).toBeLessThanOrEqual(40);
    await expect(add.getBoundingClientRect().right).toBeLessThanOrEqual(
      organizer.getBoundingClientRect().right,
    );
    organizer.scrollLeft = organizer.scrollWidth;
    try {
      await expect(organizer.scrollLeft).toBeGreaterThan(0);
      await expect(menu.getBoundingClientRect().left).toBeCloseTo(left);
      await expect(add.getBoundingClientRect().left).toBeGreaterThanOrEqual(
        organizer.getBoundingClientRect().left,
      );
    } finally {
      organizer.scrollLeft = 0;
    }
  },
};
export const SingleLongClip: Story = {
  args: { items: meta.args.items.slice(0, 1) },
  play: async ({ canvasElement }) => {
    const organizer = within(canvasElement).getByRole('region', {
      name: 'Organizer workspace',
    });
    await expect(organizer.scrollWidth).toBeLessThanOrEqual(
      organizer.clientWidth,
    );
  },
};
