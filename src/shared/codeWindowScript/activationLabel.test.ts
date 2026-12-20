import { expect, it } from 'vitest';
import { readActivationLabel } from './activationLabel';

// Hudl Change Dynamic Button Name, Code button #1. This checks only its
// script, not the exclusive links in the complete workflow.
const sample = '$var100 = "Carlos"\nif (button #"who1" state = 1, ADD LABEL "WHO":$var100 with ID "C1")';

it('reads the documented self-state example, including the tracking ID', () => {
  expect(readActivationLabel(sample, 'who1')).toEqual({ group: 'WHO', name: 'Carlos', trackingId: 'C1' });
  expect(readActivationLabel("// example\r\n$value='左, 外'\r\nIF(BUTTON #'x' STATE=1,add label '位置' : $value WITH ID 't')", 'x'))
    .toEqual({ group: '位置', name: '左, 外', trackingId: 't' });
});

it('never extracts a partial operation or substitutes another code, value or tracking ID', () => {
  expect(readActivationLabel(sample, 'WHO1')).toBeUndefined();
  for (const script of [
    sample.replace('who1', 'other'), sample.replace('#', ''), sample.replace('= 1', '= 0'),
    sample.replace(':$var100', ':$var10'), sample.replace(':$var100', ':"Carlos"'),
    sample.replaceAll('var100', 'THIS_BUTTON'), sample.replace(' with ID "C1"', ''),
    sample.replace('C1', ''), sample.replace('WHO', '  '), sample.replace('Carlos', ''),
    sample.replace('Carlos', 'a'.repeat(4097)), sample + '\nUNKNOWN', sample + ' trailing',
    sample.replace('ADD LABEL', 'OTHER'), sample.replace('= 1', '= 1 OR button #"b" state=1'),
    sample + '\n' + sample, '\n'.repeat(128) + sample,
  ]) expect(readActivationLabel(script, 'who1')).toBeUndefined();
});
