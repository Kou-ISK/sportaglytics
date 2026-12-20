import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { inspectSportscodeWindow } from './inspection';
import { inspectionReport } from './inspectionReport';
// The fixture builders are in scripts/tests/inspect-sportscode-window.py; these
// data-only samples keep Python out of the application's tests and runtime.
const fixtures: Record<string, string> = JSON.parse(
  readFileSync(
    join(__dirname, '../testing/sportscode-window-fixtures.json'),
    'utf8',
  ),
);
const read = (name: string) =>
  inspectSportscodeWindow(Buffer.from(fixtures[name], 'base64'));
describe('read-only native Code Window inspection', () => {
  it('preserves separate identities, links, exact-ID references and no-script-ID targets', () => {
    const r = read('raw');
    expect(r.archiveProfile?.payload).toBe('raw');
    expect(read('zlib')).toEqual({...r, archiveProfile:{...r.archiveProfile,payload:'zlib'}});

    expect(r.buttons.map((b) => b.name)).toEqual(['Same name', 'Same name']);
    expect(r.buttons.map((b) => b.identifier)).toEqual(['anchor', undefined]);
    expect(r.links).toEqual([{ from: 3, to: 4, kind: 2, unresolved: false }]);
    expect(r.references).toEqual([
      { from: 4, line: 1, id: 'anchor', matches: 1, target: 3 },
    ]);
    expect(r.buttons[1].hasScript).toBe(true);
    expect(r.buttons[1].textPreview).toEqual({
      ok: true,
      value: { show: 'Same name' },
    });
  });
  it('cannot guess ambiguous references or detached targets', () => {
    const r = read('ambiguous');
    expect(r.duplicateIds).toEqual(['anchor']);
    expect(r.references[0].matches).toBe(2);
    expect(r.references[0].target).toBeUndefined();
    expect(r.links[0].unresolved).toBe(true);
    expect(r.buttons[1].textPreview).toEqual({
      ok: false,
      issue: { line: 1, code: 'ambiguous-id', identifier: 'anchor' },
    });
  });
  it('rejects malformed refs, trailing compressed data and invalid input', () => {
    for (const type of ['invalid', 'trailing'])
      expect(() => read(type)).toThrow();
    expect(() => inspectSportscodeWindow(Buffer.alloc(80))).toThrow();
  });
  it('renders literal names and IDs as text and does not pass script source to the view', () => {
    const r = read('raw');
    r.buttons[0].name = '<b>NOTE</b>';
    r.buttons[1].textPreview = { ok: true, value: { show: '<b>OUTPUT</b>' } };
    const html = inspectionReport('<i>WINDOW</i>', r);
    expect(html).toContain('&lt;b&gt;NOTE&lt;/b&gt;');
    expect(html).toContain('&lt;i&gt;WINDOW&lt;/i&gt;');
    expect(html).not.toContain('<b>NOTE');
    expect(html).toContain('&lt;b&gt;OUTPUT&lt;/b&gt;');
    expect(html).not.toContain('SHOW $s');
    expect(html).toContain('読み取り専用');
  });
});
