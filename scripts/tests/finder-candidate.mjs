import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  prepareFinderTrial,
  evaluateFinderTrial,
} from '../macos/finder-candidate.mjs';

test('isolated package adds only Viewer/None, no new UTI or default, no re-use', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'finder-synthetic-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const trial = join(root, 'trial');
  const path = new URL('../../electron-builder.json', import.meta.url);
  const raw = await readFile(path, 'utf8');
  await prepareFinderTrial(trial);
  await assert.rejects(prepareFinderTrial(trial), { code: 'EEXIST' });
  assert.equal(await readFile(path, 'utf8'), raw);
  const expected = JSON.parse(raw);
  const candidate = JSON.parse(
    await readFile(join(trial, 'candidate.json'), 'utf8'),
  );
  assert.deepEqual(candidate.mac.extendInfo.CFBundleDocumentTypes.pop(), {
    CFBundleTypeExtensions: ['CWcode2SC'],
    CFBundleTypeName: 'Sportscode Code Window',
    CFBundleTypeRole: 'Viewer',
    LSHandlerRank: 'None',
  });
  assert.equal(candidate.directories.output, join(trial, 'output'));
  candidate.directories.output = expected.directories.output;
  assert.deepEqual(candidate, expected);
  const source = await readFile(join(trial, '確認用 A.CWcode2SC'));
  assert.equal(source.subarray(0, 8).toString(), 'bplist00');
  assert.deepEqual(source, await readFile(join(trial, '確認用 B.CWcode2SC')));
});
test('a list entry alone never passes delivery, and document choice cannot spill to sibling', () => {
  for (const original of ['', 'Original app']) {
    const before = {
      pid: 0,
      a: original,
      b: original,
      working: null,
      listed: false,
    };
    const app = {
      ...before,
      signed: true,
      bundle: 'Candidate',
      otherWorking: false,
    };
    assert.equal(
      evaluateFinderTrial(before, app, 'once', 'discovery').listed,
      false,
    );
    const open = { ...app, listed: true, pid: 9, working: 'Finder cold A' };
    assert.throws(() =>
      evaluateFinderTrial(before, { ...open, listed: false }, 'once', 'cold'),
    );
    assert.equal(evaluateFinderTrial(before, open, 'once', 'cold').pid, 9);
    assert.equal(
      evaluateFinderTrial(
        before,
        { ...open, a: app.bundle },
        'individual',
        'cold',
      ).pid,
      9,
    );
    for (const step of ['warm', 'restart']) {
      assert.throws(() => evaluateFinderTrial(before, open, 'once', step));
      assert.equal(
        evaluateFinderTrial(
          before,
          { ...open, working: 'Finder ' + step + ' A' },
          'once',
          step,
        ).pid,
        9,
      );
    }
    for (const invalid of [
      { ...app, listed: true },
      { ...open, a: app.bundle },
      { ...open, b: app.bundle },
      { ...open, working: 'not edited' },
      { ...open, otherWorking: true },
      { ...open, signed: false },
    ]) {
      assert.throws(() => evaluateFinderTrial(before, invalid, 'once', 'cold'));
    }
    assert.throws(() =>
      evaluateFinderTrial(before, open, 'individual', 'cold'),
    );
  }
});
