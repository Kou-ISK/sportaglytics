// @vitest-environment jsdom
import { projectLinkedLabels } from './domain/linkedLabelWindow';
import React from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../types/settings/coreTypes';
import { CustomCodeLayout } from './CustomCodeLayout';

afterEach(cleanup);

const button = (
  id: string,
  fields: Partial<CodeWindowButton> = {},
): CodeWindowButton => ({
  id,
  type: 'action',
  name: id,
  x: 0,
  y: 0,
  height: 36,
  width: 190,
  ...fields,
});

it('keeps opt-in SHOW separate from the clicked button name and blocks invalid or native output', () => {
  const onButtonClick = vi.fn();
  const layout: CodeWindowLayout = {
    id: 'code',
    name: 'Test',
    canvasWidth: 400,
    canvasHeight: 200,
    buttons: [
      button('other', { name: '同名', scriptIdentifier: 'other' }),
      button('team', { name: '同名', scriptIdentifier: 'team' }),
      button('scrum', {
        name: 'スクラム',
        scriptSource: 'SHOW #"team"',
        showScriptOutput: true,
      }),
      button('legacy', { scriptSource: 'SHOW "Tooltip only"' }),
      button('native', {
        type: 'native',
        scriptSource: 'SHOW "Must not display"',
        showScriptOutput: true,
      }),
      button('blocked', {
        scriptSource: 'SHOW #"team" + #"missing"',
        showScriptOutput: true,
      }),
    ],
  };
  const canvas = (input: CodeWindowLayout) => (
    <CustomCodeLayout
      layout={input}
      teamContext={{ team1Name: '', team2Name: '' }}
      activeButtonIds={['scrum']}
      activeLabelButtons={{}}
      isRecording
      selectedTimelineLabels={[]}
      layoutContainerRef={React.createRef()}
      onButtonClick={onButtonClick}
    />
  );
  const { rerender, container } = render(canvas(layout));
  expect(screen.getAllByLabelText('SHOW 出力')).toHaveLength(1);
  expect(screen.getByLabelText('SHOW 出力').textContent).toBe('同名');
  expect(
    container
      .querySelector('[data-code-window-button="legacy"]')
      ?.getAttribute('title'),
  ).toContain('Tooltip only');
  expect(
    screen
      .getByText('⚠ blocked')
      .closest('[data-code-window-button]')
      ?.getAttribute('title'),
  ).toContain('参照先のボタンIDがありません（ID:「missing」）');
  const target = container.querySelector<HTMLElement>(
    '[data-code-window-button="scrum"]',
  );
  if (!target) throw new Error('Record button missing');
  expect(within(target).getByText('スクラム')).toBeTruthy();
  expect(onButtonClick).not.toHaveBeenCalled();
  fireEvent.click(within(target).getByLabelText('SHOW 出力'));
  expect(onButtonClick).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ id: 'scrum', name: 'スクラム' }),
  );

  rerender(
    canvas({
      ...layout,
      buttons: layout.buttons.map((entry) =>
        entry.id === 'team' ? { ...entry, name: '青チーム' } : entry,
      ),
    }),
  );
  expect(screen.getByLabelText('SHOW 出力').textContent).toBe('青チーム');
  rerender(
    canvas({
      ...layout,
      buttons: [
        ...layout.buttons,
        button('duplicate', { scriptIdentifier: 'team' }),
      ],
    }),
  );
  expect(screen.queryByLabelText('SHOW 出力')).toBeNull();
  expect(
    screen
      .getByText('⚠ スクラム')
      .closest('[data-code-window-button]')
      ?.getAttribute('title'),
  ).toContain('重複しています（ID:「team」）');
  expect(onButtonClick).toHaveBeenCalledTimes(1);

  // Restoring a unique ID recovers the same button, not a replacement record.
  rerender(canvas(layout));
  expect(within(target).getByLabelText('SHOW 出力').textContent).toBe('同名');
  fireEvent.click(target);
  expect(onButtonClick).toHaveBeenCalledTimes(2);
  expect(onButtonClick).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'scrum', name: 'スクラム' }),
  );
});

it('draws imported fills and title visibility while allowing a known unassigned code button to be clicked', () => {
  const onButtonClick = vi.fn();
  const layout: CodeWindowLayout = {
    id: 'native',
    name: 'Native',
    canvasWidth: 400,
    canvasHeight: 200,
    nativeDraft: {
      format: 'sportscode-edit-only-v1',
      links: [],
      omittedWindowFields: [],
      omittedButtonFields: [],
      omittedScriptFields: [],
      omittedLinkFields: [],
      offsetX: 0,
      offsetY: 0,
      fallbackRefs: [],
      appearance: { fill: { r: 0, g: 0, b: 1, a: 1 } },
    },
    buttons: [
      button('imported', {
        type: 'native',
        name: 'Suppressed title',
        x: 8.5,
        y: 12,
        nativeOrigin: {
          ref: 3,
          kind: 0,
          role: 'code',
          appearance: {
            fill: { r: 1, g: 0, b: 0, a: 0.5 },
            border: { r: 0, g: 1, b: 0, a: 1 },
            borderWidth: 0,
            opacity: 0.65,
            showTitle: false,
            showIdentifiers: true,
          },
        },
      }),
    ],
  };
  const ref = React.createRef<HTMLDivElement>();
  const { container } = render(
    <CustomCodeLayout
      {...{
        layout,
        teamContext: { team1Name: '', team2Name: '' },
        activeButtonIds: [],
        activeLabelButtons: {},
        isRecording: false,
        selectedTimelineLabels: [],
        layoutContainerRef: ref,
        onButtonClick,
      }}
    />,
  );
  const imported = container.querySelector<HTMLElement>(
    '[data-code-window-button="imported"]',
  );
  if (!imported || !ref.current) throw new Error('Imported artwork missing');
  expect(getComputedStyle(ref.current).backgroundColor).toBe('rgb(0, 0, 255)');
  expect(getComputedStyle(imported).backgroundColor).toBe(
    'rgba(255, 0, 0, 0.5)',
  );
  expect(getComputedStyle(imported).borderTopWidth).toBe('0px');
  expect(getComputedStyle(imported).opacity).toBe('0.65');
  expect(getComputedStyle(imported).left).toBe('8.5px');
  expect(screen.queryByText('Suppressed title')).toBeNull();
  expect(
    imported.querySelector(
      '[data-native-type-marker="diamond"][aria-hidden="true"]',
    ),
  ).not.toBeNull();
  fireEvent.click(imported);
  expect(onButtonClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'imported', type: 'action' }));
  expect(layout.buttons[0].hotkey).toBeUndefined();
});

it('recognizes a Mac pointer click with exactly Shift+Option only on a label in Label Mode', () => {
  const onButtonClick = vi.fn();
  const label = button('result', { type: 'label', labelValue: 'Won' });
  const action = button('scrum');
  const props = {
    layout: {
      id: 'cw',
      name: 'CW',
      canvasWidth: 300,
      canvasHeight: 180,
      buttons: [label, action],
    },
    teamContext: { team1Name: '', team2Name: '' },
    activeButtonIds: [],
    activeLabelButtons: {},
    isRecording: false,
    selectedTimelineLabels: [],
    layoutContainerRef: React.createRef<HTMLDivElement>(),
    onButtonClick,
  };
  const platform = vi
    .spyOn(window.navigator, 'platform', 'get')
    .mockReturnValue('MacIntel');
  try {
    const { container, rerender } = render(
      <CustomCodeLayout {...props} labelMode />,
    );
    const click = (id: string, event = {}) =>
      fireEvent.click(
        container.querySelector('[data-code-window-button="' + id + '"]')!,
        {
          detail: 1,
          shiftKey: true,
          altKey: true,
          ...event,
        },
      );
    click('result');
    expect(onButtonClick.mock.lastCall).toEqual([label, 'remove']);
    for (const event of [
      { detail: 0 },
      { altKey: false },
      { shiftKey: false },
      { ctrlKey: true },
      { metaKey: true },
    ]) {
      click('result', event);
      expect(onButtonClick.mock.lastCall).toEqual([label]);
    }
    click('scrum');
    expect(onButtonClick.mock.lastCall).toEqual([action]);
    rerender(<CustomCodeLayout {...props} labelMode={false} />);
    click('result');
    expect(onButtonClick.mock.lastCall).toEqual([label]);
    rerender(<CustomCodeLayout {...props} labelMode isRecording />);
    click('result');
    expect(onButtonClick.mock.lastCall).toEqual([label]);
    platform.mockReturnValue('Win32');
    rerender(<CustomCodeLayout {...props} labelMode />);
    click('result');
    expect(onButtonClick.mock.lastCall).toEqual([label]);
  } finally {
    platform.mockRestore();
  }
});

it('renders the resolved native value and records it literally without applying local aliases', () => {
  const click = vi.fn();
  const buttons = [
    button('local', { name: 'Team1 Attack' }),
    button('import', {
      type: 'native', name: '', scriptSource: 'RENAME "Team1 Attack"',
      nativeOrigin: { ref: 1, kind: 0, role: 'code', appearance: { showTitle: true } },
    }),
    button('value', {
      type: 'native', name: 'Old label',
      scriptSource: 'RENAME "Won"\nRENAME GROUP "Team1 Outcome"',
      nativeOrigin: { ref: 2, kind: 1, role: 'label', secondaryName: 'Before' },
    }),
    button('unsafe', {
      type: 'native', name: 'Original',
      scriptSource: 'RENAME "Partial"\nUNKNOWN',
      nativeOrigin: { ref: 3, kind: 0, role: 'code' },
    }),
  ];
  const layout: CodeWindowLayout = {
    id: 'window', name: 'Window', canvasWidth: 750, canvasHeight: 120, buttons,
    nativeDraft: {
      format: 'sportscode-edit-only-v1', links: [], omittedWindowFields: [],
      omittedButtonFields: [], omittedScriptFields: [], omittedLinkFields: [],
      offsetX: 0, offsetY: 0, fallbackRefs: [],
    },
  };
  render(<CustomCodeLayout layout={layout} teamContext={{team1Name:'Red',team2Name:'Blue'}}
    activeButtonIds={[]} activeLabelButtons={{}} isRecording={false} selectedTimelineLabels={[]}
    layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={click} />);
  expect(screen.getByText('Red Attack')).toBeTruthy();
  expect(screen.queryByText('Partial')).toBeNull();
  expect(screen.getByText('Original').closest('[data-code-window-button]')?.getAttribute('title')).toContain('スクリプト');
  expect(click).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Team1 Attack'));
  fireEvent.click(screen.getByText('Won'));
  expect(click.mock.calls.map(([b]) => [b.id, b.name, b.labelValue])).toEqual([
    ['import', 'Team1 Attack', undefined], ['value', 'Team1 Outcome', 'Won'],
  ]);
  expect(buttons[1].name).toBe('');
});

it('clears a previously resolved title when the same label has an unsupported state condition', () => {
  const click = vi.fn();
  const canvas = (scriptSource: string, recording = true) => (
    <CustomCodeLayout
      layout={{
        id: 'same-window',
        name: 'Window',
        canvasWidth: 400,
        canvasHeight: 150,
        nativeDraft: {
          format: 'sportscode-edit-only-v1',
          links: [],
          offsetX: 0,
          offsetY: 0,
          fallbackRefs: [],
          omittedWindowFields: [],
          omittedButtonFields: [],
          omittedScriptFields: [],
          omittedLinkFields: [],
        },
        buttons: [
          button('code', {
            type: 'native',
            name: 'Active',
            scriptIdentifier: 'interval',
            nativeOrigin: { ref: 1, kind: 0, role: 'code' },
          }),
          button('conditional', {
            type: 'native',
            name: '',
            scriptSource,
            nativeOrigin: {
              ref: 2,
              kind: 1,
              role: 'label',
              secondaryName: 'Conditional',
              appearance: { showTitle: true },
            },
          }),
        ],
      }}
      teamContext={{ team1Name: 'Red', team2Name: 'Blue' }}
      activeButtonIds={recording ? ['code'] : []}
      activeLabelButtons={{}}
      isRecording={recording}
      selectedTimelineLabels={[]}
      layoutContainerRef={React.createRef<HTMLDivElement>()}
      onButtonClick={click}
    />
  );
  const { container, rerender } = render(canvas('RENAME "Previously resolved"'));
  const surface = () =>
    container.querySelector('[data-code-window-button="conditional"]')!;
  expect(surface().textContent).toBe('Previously resolved');
  const conditional = 'IF (BUTTON #"interval" STATE = 1, RENAME "Active title")';
  rerender(canvas(conditional, false));
  expect(surface().getAttribute('title')).toContain('条件待ち');
  expect(surface().textContent).toBe('');
  fireEvent.click(surface());
  expect(click).not.toHaveBeenCalled();
  rerender(canvas(conditional));
  expect(surface().textContent).toBe('Active title');
  fireEvent.click(surface());
  expect(click.mock.calls[0][0].labelValue).toBe('Active title');
  rerender(canvas(conditional, false));
  expect(surface().textContent).toBe('');
  fireEvent.click(surface());
  expect(click).toHaveBeenCalledTimes(1);
  rerender(canvas(conditional));
  const stopped = 'IF (BUTTON #"interval" STATE = 0, RENAME "Stopped")';
  rerender(canvas(stopped, false));
  expect(surface().textContent).toBe('Stopped');
  rerender(canvas(stopped));
  expect(surface().getAttribute('title')).toContain('条件待ち');
  rerender(canvas('IF (BUTTON #"interval" STATE = 2, RENAME "Unexpected")'));
  expect(screen.queryByText('Active title')).toBeNull();
  expect(surface().querySelector('[data-code-window-title]')?.textContent).toBe('');
  expect(surface().getAttribute('title')).toContain('未対応の命令');
  expect(screen.queryByText('Previously resolved')).toBeNull();
  expect(screen.queryByText('Unexpected')).toBeNull();
});

it('renders opacity without making a closed label clickable or retaining its previous text', () => {
  const onButtonClick = vi.fn();
  const layout: CodeWindowLayout = {
    id: 'opacity', name: 'Synthetic', canvasWidth: 400, canvasHeight: 200,
    nativeDraft: {
      format: 'sportscode-edit-only-v1', offsetX: 0, offsetY: 0,
      fallbackRefs: [], links: [], omittedButtonFields: [], omittedScriptFields: [],
      omittedLinkFields: [], omittedWindowFields: [],
    },
    buttons: [
      ...['x', 'y'].map((id, ref) => button(id, {
        type: 'native', scriptIdentifier: id,
        nativeOrigin: { ref: ref + 1, role: 'code', kind: 0 },
      })),
      button('dynamic', {
        type: 'native', name: 'Old',
        nativeOrigin: { ref: 3, role: 'label', kind: 1, secondaryName: 'Play' },
        scriptSource: [
          'IF (button #"x" state = 1, BUTTON COLOR (100,0,0), BUTTON COLOR (0,0,100))',
          'IF (button #"x" state = 1 OR button #"y" state = 1, button opacity 100, button opacity 15)',
          'IF (button #"x" state = 1, RENAME "Live")',
        ].join('\n'),
      }),
    ],
  };
  const canvas = (active: string[]) => (
    <CustomCodeLayout
      layout={layout}
      teamContext={{ team1Name: '', team2Name: '' }}
      activeButtonIds={active}
      activeLabelButtons={{}}
      isRecording={!!active.length}
      selectedTimelineLabels={[]}
      layoutContainerRef={React.createRef()}
      onButtonClick={onButtonClick}
    />
  );
  const { container, rerender } = render(canvas([]));
  for (const active of [[], ['x'], ['y'], []]) {
    rerender(canvas(active));
    const element = container.querySelector('[data-code-window-button="dynamic"]')!;
    expect(getComputedStyle(element).backgroundColor)
      .toBe(active.includes('x') ? 'rgb(255, 0, 0)' : 'rgb(0, 0, 255)');
    expect(getComputedStyle(element).opacity).toBe(active.length ? '1' : '0.15');
    expect(element.querySelector('[data-code-window-title]')?.textContent)
      .toBe(active.includes('x') ? 'Live' : '');
    onButtonClick.mockClear();
    fireEvent.click(element);
    expect(onButtonClick).toHaveBeenCalledTimes(active.includes('x') ? 1 : 0);
  }
});

it('shows committed counts separately from native titles and clears them on disconnect', () => {
  const onButtonClick = vi.fn();
  const layout: CodeWindowLayout = {
    id: 'example', name: 'Example', canvasWidth: 250, canvasHeight: 120,
    buttons: [button('code', {
      name: 'Pass', type: 'native', nativeOrigin: { ref: 1, kind: 0, role: 'code' },
      scriptSource: 'SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)',
    })],
    nativeDraft: { format:'sportscode-edit-only-v1', offsetX:0,offsetY:0,fallbackRefs:[],
      omittedWindowFields:[],omittedButtonFields:[],omittedScriptFields:[],omittedLinkFields:[],links:[] },
  };
  const view = (count?: number) => <CustomCodeLayout
    layout={layout} teamContext={{team1Name:'', team2Name:''}}
    activeButtonIds={[]} activeLabelButtons={{}} isRecording={false} selectedTimelineLabels={[]}
    layoutContainerRef={React.createRef()} onButtonClick={onButtonClick}
    instanceCounts={count === undefined ? undefined : [{ buttonId: 'code', count }]} />;
  const { rerender } = render(view(0));
  const output = () => screen.getByLabelText('SHOW 出力');
  expect(output().textContent).toBe('0');
  fireEvent.click(output());
  expect(onButtonClick.mock.calls[0][0]).toMatchObject({ id: 'code', type: 'action', name: 'Pass' });
  rerender(view(3));
  expect(output().textContent).toBe('3');
  rerender(view());
  expect(output().textContent).toBe('未接続');
  expect(onButtonClick).toHaveBeenCalledTimes(1);
});

it('switches the front label by the saved selector without rewriting a local label or changing key ownership', () => {
  const onButtonClick = vi.fn();
  const anchor = button('anchor', {name:'North',scriptIdentifier:'picker'});
  const row = (value:string) => button('tag-'+value,{
    name:'Route',type:'label',labelValue:value,scriptIdentifier:'ref-'+value,
    showScriptOutput:true,hotkey:value[0],
    scriptSource: [
      '$choice=BUTTON NAME "picker"',
      '$own=$THIS_BUTTON',
      'IF ($choice = $own, MOVE BUTTON FRONT, MOVE BUTTON BACK)',
      'TEXT COLOR (100,0,0)',
      'SHOW $BUTTON_ID',
      'OUTPUT COLOR (0,100,0)'
    ].join('\n')
  });
  const tags = [row('North'),row('South')];
  const frozen=structuredClone(tags);
  const draw=(value:string)=> <CustomCodeLayout
    layout={{id:'local',name:'local',canvasWidth:560,canvasHeight:150,buttons:[{...anchor,name:value},...tags]}}
    activeButtonIds={[]} activeLabelButtons={{}} isRecording={false}
    selectedTimelineLabels={[]} teamContext={{team1Name:'',team2Name:''}}
    layoutContainerRef={React.createRef()} onButtonClick={onButtonClick}/>;
  const {container,rerender}=render(draw('North'));
  for (const selection of ['North','South','North']){
    rerender(draw(selection));
    for (const tag of tags) {
      const element=container.querySelector<HTMLElement>('[data-code-window-button="'+tag.id+'"]')!;
      const front=tag.labelValue===selection;
      expect(getComputedStyle(element).zIndex).toBe(front?'2':'0');
      expect(element.querySelector('output')?.textContent).toBe(tag.scriptIdentifier);
      if (front) {
        fireEvent.click(element);
        expect(onButtonClick.mock.lastCall?.[0]).toMatchObject(tag);
      }
    }
  }
  expect(onButtonClick).toHaveBeenCalledTimes(3);
  expect(tags).toEqual(frozen);
});

it('keeps a waiting STCW label behind its sibling while suppressing stale text and output', () => {
  const label = button('choice', {
    type: 'label', labelValue: 'Old', name: 'Original', showScriptOutput:true,
    scriptSource: [
      '$on=BUTTON #"A" STATE',
      'IF ($on=1, MOVE BUTTON FRONT, MOVE BUTTON BACK)',
      'IF ($on=1, BUTTON OPACITY 100, BUTTON OPACITY 25)',
      'IF ($on=1, RENAME "Active")',
      'IF ($on=1, RENAME GROUP "Review")',
      'SHOW "Value"',
    ].join('\n'),
  });
  const layout = {id:'doc',name:'doc',canvasWidth:400,canvasHeight:80,
    buttons:[button('first',{scriptIdentifier:'A'}),label]};
  const draw=(on:boolean)=> <CustomCodeLayout layout={layout} activeButtonIds={on?['first']:[]}
    activeLabelButtons={{}} selectedTimelineLabels={[]} isRecording={on}
    teamContext={{team1Name:'',team2Name:''}} layoutContainerRef={React.createRef()} onButtonClick={vi.fn()}/>;
  const {container,rerender} = render(draw(false));
  for(const on of [false,true,false]){
    rerender(draw(on));
    const entry=container.querySelector<HTMLElement>('[data-code-window-button="choice"]')!;
    expect(getComputedStyle(entry).zIndex).toBe(on?'2':'0');
    expect(getComputedStyle(entry).opacity).toBe(on?'1':'0.25');
    expect(entry.querySelector('[data-code-window-title]')?.textContent).toBe(on?'Active':'');
    expect(entry.querySelector('output')?.textContent).toBe(on?'Value':undefined);
  }
});

it('renders label totals as a percentage without changing the clicked recording identity', () => {
  const onButtonClick = vi.fn();
  const layout: CodeWindowLayout = {
    id: 'sample', name: 'Rates', canvasWidth: 400, canvasHeight: 150,
    nativeDraft: {
      format: 'sportscode-edit-only-v1', offsetX: 0, offsetY: 0, fallbackRefs: [],
      omittedWindowFields: [], omittedButtonFields: [], omittedScriptFields: [], omittedLinkFields: [], links: [],
    },
    buttons: [
      button('row', {
        type: 'native', name: 'Attempts', scriptIdentifier: 'try1',
        nativeOrigin: { ref: 10, kind: 0, role: 'code' },
        scriptSource: [
          '$all = count instances where row = #"try1"',
          '$hits = count label #"yes" where row = #"try1"',
          'show round ($hits/$all*100,0) + "%"',
        ].join('\n'),
      }),
      button('tag', {
        type: 'native', name: 'Goal', scriptIdentifier: 'yes',
        nativeOrigin: { ref: 11, kind: 1, role: 'label', secondaryName: 'Result' },
      }),
    ],
  };
  const view = (count: number, labelRateBase?: number) => (
    <CustomCodeLayout layout={layout} teamContext={{team1Name:'', team2Name:''}}
      activeButtonIds={[]} activeLabelButtons={{}} isRecording={false} selectedTimelineLabels={[]}
      layoutContainerRef={React.createRef()} onButtonClick={onButtonClick}
      instanceCounts={[{buttonId:'row', count, labelRateBase}]} />
  );
  const { rerender } = render(view(2, 3));
  const output = () => screen.getByLabelText('SHOW 出力');
  expect(output().textContent).toBe('67%');
  fireEvent.click(output());
  expect(onButtonClick.mock.calls[0][0]).toMatchObject({ id:'row', name:'Attempts', type:'action' });
  rerender(view(0, 10));
  expect(output().textContent).toBe('0%');
  rerender(view(0, 0));
  expect(output().textContent).toBe('分母なし');
  rerender(view(8));
  expect(output().textContent).toBe('未接続');
  expect(onButtonClick).toHaveBeenCalledTimes(1);
});

it('clears a linked label on disconnect instead of restoring its nonempty authored value', () => {
  const click = vi.fn();
  const writer: CodeWindowLayout = {
    id:'writer', name:'Writer', canvasWidth:400, canvasHeight:100,
    buttons:[button('record')],
  };
  const reader: CodeWindowLayout = {
    ...writer, id:'reader', name:'Reader',
    buttons:[button('mark',{
      type:'label', name:'Group', labelValue:'Placeholder',hotkey:'z',
      scriptSource:'IF (BUTTON "Live" STATE IN WINDOW "Peer"=1, RENAME "Ready", RENAME "Idle")',
    })],
  };
  const canvas = (connected:boolean) => <CustomCodeLayout
    layout={reader}
    linkedProjection={projectLinkedLabels(writer,reader,['record'],[],[],connected ? {
      name:'Peer',entries:[{field:'state',key:'Live',value:'1'}],
    } : undefined)}
    teamContext={{team1Name:'',team2Name:''}}
    activeButtonIds={[]} activeLabelButtons={{}} isRecording selectedTimelineLabels={[]}
    layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={click}
  />;
  const {container,rerender}=render(canvas(true));
  fireEvent.click(screen.getByText('Ready'));
  expect(click).toHaveBeenCalledTimes(1);
  rerender(canvas(false));
  const surface=container.querySelector('[data-code-window-button="mark"]')!;
  expect(surface.textContent).not.toMatch(/Ready|Idle|Placeholder/);
  fireEvent.click(surface);
  expect(click).toHaveBeenCalledTimes(1);
  expect(reader.buttons[0].labelValue).toBe('Placeholder');
});
