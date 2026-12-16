import type { Meta, StoryObj } from '@storybook/react-vite';
import { NativeLinkEvidenceView } from './NativeLinkEvidenceView';

const meta = {
  title: 'Workspace/Code Window/Native links',
  component: NativeLinkEvidenceView,
} satisfies Meta<typeof NativeLinkEvidenceView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Unresolved: Story = {
  args: {
    rows: [{
      link: { ref: 9, from: 1, to: 2, kind: 0, unresolved: true },
      issues: ['参照先なし #2'],
      from: {
        type: 'native', id: 'native-ref-1', name: 'Phase',
        x: 0, y: 0, width: 80, height: 30,
        nativeOrigin: { ref: 1, kind: 0, role: 'code', applyLabelBeforeDeactivations: false },
      },
    }],
  },
};
