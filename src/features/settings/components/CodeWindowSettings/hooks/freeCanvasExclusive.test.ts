import { expect, it } from 'vitest';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { addLayoutLink } from './freeCanvasDragOperations';

const layout: CodeWindowLayout = {
  id: 'doc',
  name: 'Local',
  canvasWidth: 400,
  canvasHeight: 80,
  buttons: ['A', 'B', 'L', 'N'].map((id, i) => ({
    id,
    type: i === 3 ? 'native' : i === 2 ? 'label' : 'action',
    name: 'same name',
    x: i * 80,
    y: 0,
    width: 72,
    height: 30,
  })),
};
const link = (fromButtonId: string, toButtonId: string, doc = layout) =>
  addLayoutLink({
    layout: doc,
    fromButtonId,
    toButtonId,
    linkType: 'exclusive',
  });

it.each([
  ['L', 'A'],
  ['A', 'L'],
])('routes a new label-code pair by ID %s → %s', (from, to) => {
  const next = link(from, to)!;
  expect(next.buttons.map((b) => b.labelTargetMode)).toEqual([
    undefined,
    undefined,
    'linked',
    undefined,
  ]);
  expect(next.buttonLinks).toMatchObject([
    { fromButtonId: from, toButtonId: to, type: 'exclusive' },
  ]);
  expect(layout.buttons[2].labelTargetMode).toBeUndefined();
  expect(link(to, from, next)).toBeNull();
});
it('never promotes native edges, unrelated buttons or an existing legacy graph', () => {
  expect(link('A', 'B')!.buttons).toBe(layout.buttons);
  expect(link('L', 'N')).toBeNull();
  expect(link('L', 'missing')).toBeNull();
  expect(link('L', 'L')).toBeNull();
  const legacy: CodeWindowLayout = {
    ...layout,
    buttonLinks: [
      { id: 'prior', fromButtonId: 'L', toButtonId: 'A', type: 'activate' },
    ],
  };
  expect(link('B', 'L', legacy)!.buttons).toBe(legacy.buttons);
});

it('keeps local state switches outside the recording link graph', () => {
  const copy = structuredClone(layout);
  copy.buttons[0].type = 'toggle';
  expect(link('A', 'B', copy)).toBeNull();
  expect(link('L', 'A', copy)).toBeNull();
});

it('authors only symmetric exclusion between independent switches',()=>{
  const doc:CodeWindowLayout={...layout,buttons:layout.buttons.map(b=>b.type==='action'?{...b,type:'toggle'}:b)};
  expect(link('A','L',doc)).toBeNull();
  expect(link('L','A',doc)).toBeNull();
  expect(addLayoutLink({layout:doc,fromButtonId:'A',toButtonId:'B',linkType:'activate'})).toBeNull();
  const pair=link('A','B',doc)!;
  expect(pair.buttonLinks).toMatchObject([{fromButtonId:'A',toButtonId:'B',type:'exclusive'}]);
  expect(link('B','A',pair)).toBeNull();
});

it('isolates manual starts from imported, chained, duplicate and conflicting edges',()=>{
  const add=(doc:CodeWindowLayout,fromButtonId:string,toButtonId:string)=>
    addLayoutLink({layout:doc,fromButtonId,toButtonId,linkType:'start'});
  expect(add(layout,'A','B')).toBeNull();
  const doc={...layout,buttons:[...layout.buttons,{...layout.buttons[0],id:'C'}].map(b=>({...b,name:b.id}))};
  const single=add(doc,'A','B')!;
  expect(add(single,'A','C')?.buttonLinks).toHaveLength(2);
  expect(link('L','B',single)?.buttons[2].labelTargetMode).toBe('linked');
  expect(add(single,'B','C')).toBeNull();
  expect(add(single,'C','A')).toBeNull();
  expect(add(single,'A','B')).toBeNull();
  expect(add(doc,'A','L')).toBeNull();
  expect(add(doc,'A','N')).toBeNull();
  const switched = link('A','C',single)!;
  expect(switched.buttonLinks?.map(l => l.type)).toEqual(['start','exclusive']);
  expect(link('A','B',single)).toBeNull();
  expect(link('B','C',single)).toBeNull();
  expect(add(switched,'A','C')).toBeNull();
});
