import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from '@mui/material';
import { expect, fn, within } from 'storybook/test';
import { PlaylistClipInspector } from './PlaylistClipInspector';
import { PlaylistReviewView } from './PlaylistReviewView';
import { PlaylistVideoControlsOverlay } from './PlaylistVideoControlsOverlay';
import controllerStory from './PlaylistVideoControlsOverlay.stories';

const meta = {
  title: 'Workspace/Playlist/Review',
  component: PlaylistReviewView,
  decorators: [
    (Story) => (
      <Box sx={{ height: 220, width: 350 }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    stackInspectorOnNarrow: true,
    media: <PlaylistVideoControlsOverlay {...controllerStory.args} />,
    inspector: (
      <PlaylistClipInspector
        width={280}
        item={null}
        onPlay={fn()}
        onEditNote={fn()}
        onUpdateNote={fn()}
      />
    ),
  },
} satisfies Meta<typeof PlaylistReviewView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const NarrowWithInspector: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const inspector = canvas.getByRole('complementary').getBoundingClientRect();
    for (const name of [
      '1秒進む',
      '次のクリップ',
      '描画（図形・テキスト）',
      '全画面',
    ]) {
      const button = canvas.getByRole('button', { name });
      const bounds = button.getBoundingClientRect();
      await expect(bounds.bottom).toBeLessThanOrEqual(inspector.top);
      const hit = button.ownerDocument.elementFromPoint(
        bounds.left + bounds.width / 2,
        bounds.top + bounds.height / 2,
      );
      await expect(button.contains(hit)).toBe(true);
    }
  },
};
