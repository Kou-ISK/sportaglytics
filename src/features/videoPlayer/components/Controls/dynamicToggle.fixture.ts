import type {
  CodeWindowLayout,
  CodeWindowButton,
} from '../../../../types/settings/coreTypes';
const term = (id: string) => 'BUTTON #"' + id + '" STATE=1';
const frame = { x: 0, y: 0, width: 80, height: 55 };
export function choice(
  id: string,
  names: string[],
  inputs: string[],
): CodeWindowButton {
  const condition = inputs.map(term).join(' OR ');
  return {
    ...frame,
    type: 'toggle',
    id,
    name: '',
    hotkey: id,
    scriptIdentifier: id,
    scriptSource: [
      'IF (' + condition + ', BUTTON OPACITY 100, BUTTON OPACITY 15)',
      '$text=""',
      ...names.map(
        (name, i) =>
          'IF (' +
          (names.length === 1 ? condition : term(inputs[i])) +
          ', $text="' +
          name +
          '")',
      ),
      'RENAME $text',
      'SHOW $text',
      ...names.map((name, i) => '$label' + i + '="' + name + ' value"'),
      ...names.map(
        (_, i) =>
          'IF (' +
          (names.length === 1 ? '' : term(inputs[i]) + ' AND ') +
          term(id) +
          ', ADD LABEL "Category":$label' +
          i +
          ' WITH ID "' +
          id +
          i +
          '")',
      ),
    ].join('\n'),
  };
}
export function documentLayout(): CodeWindowLayout {
  return {
    id: 'doc',
    name: 'Examples',
    canvasWidth: 500,
    canvasHeight: 400,
    buttons: [
      {
        ...frame,
        id: 'one',
        type: 'action',
        name: 'One',
        scriptIdentifier: 'One',
      },
      {
        ...frame,
        id: 'two',
        type: 'action',
        name: 'Two',
        scriptIdentifier: 'Two',
      },
      choice('R', ['Red'], ['One', 'Two']),
      choice('B', ['Blue'], ['One', 'Two']),
      choice('K', ['Square', 'Circle'], ['R', 'B']),
    ],
    buttonLinks: [
      {
        id: 'exclusive',
        type: 'exclusive',
        fromButtonId: 'R',
        toButtonId: 'B',
      },
    ],
  };
}
