import { describe, expect, it } from 'vitest';
import { parseBatchRenameCsv, planBatchRename } from './batchRename';

describe('Hudl-style batch rename CSV', () => {
  it('selects a named set and matches IDs, not the displayed names', () => {
    const csv = parseBatchRenameCsv(
      '\uFEFF,相手A,相手B\r\nteam-a,"A, ""北""",南\r\nteam-b,東,\r\n',
    );
    expect(csv).toMatchObject({
      ok: true,
      value: { presets: ['相手A', '相手B'] },
    });
    if (!csv.ok) throw new Error(csv.error);
    const buttons = [
      { id: '1', scriptIdentifier: 'team-a', name: 'team-b', type: 'code' },
      { id: '2', scriptIdentifier: 'team-b', name: 'team-a', type: 'code' },
    ];
    expect(planBatchRename(csv.value, 0, buttons)).toMatchObject({
      ok: true,
      value: [
        { id: '1', after: 'A, "北"' },
        { id: '2', after: '東' },
      ],
    });
    expect(planBatchRename(csv.value, 1, buttons)).toMatchObject({
      ok: true,
      value: [{ id: '1', after: '南' }],
    });
  });
  it.each([
    ',A\na,"missing',
    ',A\na,"bad" trailing',
    ',A,B\na,onlyOne',
    ',A,A\na,1,2',
    ',A\na,1\na,2',
    ',A\na,\0',
  ])('rejects invalid input without a partial result: %j', (raw) => {
    expect(parseBatchRenameCsv(raw)).toMatchObject({ ok: false });
  });
  it('rejects missing, ambiguous and imported targets before any changes', () => {
    const csv = parseBatchRenameCsv(',A\nfirst,new\nlast,new');
    if (!csv.ok) throw new Error(csv.error);
    const first = {
      id: '1',
      scriptIdentifier: 'first',
      name: 'unchanged',
      type: 'code',
    };
    const last = {
      id: '2',
      scriptIdentifier: 'last',
      name: 'old',
      type: 'native',
    };
    expect(planBatchRename(csv.value, 0, [first])).toMatchObject({ ok: false });
    expect(planBatchRename(csv.value, 0, [first, last])).toMatchObject({
      ok: false,
    });
    expect(
      planBatchRename(csv.value, 0, [first, last, { ...last, id: '3' }]),
    ).toMatchObject({ ok: false });
    expect(first.name).toBe('unchanged');
  });
});
