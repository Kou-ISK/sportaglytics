import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ButtonScriptTab } from './ButtonScriptTab';

const meta = {
  title: 'Workspace/Settings/Code Window/Script',
  component: ButtonScriptTab,
  args: {
    identifier: 'scrum',
    source: 'RENAME #"team" + " スクラム"',
    onChange: () => {},
  },
  decorators: [
    (Story) => (
      <div style={{ width: 220, maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  render: function Inspector(args) {
    const [id, setId] = React.useState(args.identifier);
    const [source, setSource] = React.useState(args.source);
    const [show, setShow] = React.useState(args.showScriptOutput);
    return (
      <ButtonScriptTab
        identifier={id}
        source={source}
        showScriptOutput={show}
        onChange={(field, value) => {
          if (field === 'scriptIdentifier') setId(value);
          else if (field === 'scriptSource') setSource(value);
          else if (typeof value === 'boolean') setShow(value);
        }}
      />
    );
  },
} satisfies Meta<typeof ButtonScriptTab>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Narrow: Story = {};
export const Empty: Story = { args: { identifier: '', source: '' } };
