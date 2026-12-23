import { readFile, mkdir, writeFile, realpath } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const hash = (data) => createHash('sha256').update(data).digest('hex');
const fixture = async () =>
  Buffer.from(
    await readFile(
      new URL(
        '../../electron/src/sportscodeWindow/label-recording.synthetic.b64',
        import.meta.url,
      ),
      'utf8',
    ),
    'base64',
  );
const filename = '確認用 A.CWcode2SC';
const sibling = '確認用 B.CWcode2SC';

// Only a disposable candidate. Never edit a built app or its signature.
// Use the same narrowly scoped declaration as the controlled #505 trial.
export async function prepareFinderTrial(folder) {
  const config = JSON.parse(
    await readFile(
      new URL('../../electron-builder.json', import.meta.url),
      'utf8',
    ),
  );
  const types = config.mac.extendInfo.CFBundleDocumentTypes;
  assert(
    !JSON.stringify(config.mac.extendInfo).toLowerCase().includes('cwcode2sc'),
  );
  types.push({
    CFBundleTypeName: 'Sportscode Code Window',
    CFBundleTypeRole: 'Viewer',
    CFBundleTypeExtensions: ['CWcode2SC'],
    LSHandlerRank: 'None',
  });
  config.directories.output = join(folder, 'output');
  const bytes = await fixture();
  await mkdir(folder, { mode: 0o700 });
  for (const name of [filename, sibling])
    await writeFile(join(folder, name), bytes, { flag: 'wx' });
  await writeFile(
    join(folder, 'candidate.json'),
    JSON.stringify(config, null, 2),
    { flag: 'wx' },
  );
}

export function evaluateFinderTrial(before, after, mode, step) {
  assert.ok(['discovery', 'cold', 'warm', 'restart'].includes(step));
  assert.ok(['once', 'individual'].includes(mode));
  assert.equal(before.pid, 0);
  assert.equal(before.a, before.b);
  assert.equal(before.listed, false);
  assert.equal(before.working, null);
  assert.equal(after.b, before.b, 'Sibling default changed');
  assert.equal(
    after.a,
    step !== 'discovery' && mode === 'individual' ? after.bundle : before.a,
    'Unexpected document default',
  );
  assert.notEqual(after.b, after.bundle);
  assert.equal(after.otherWorking, false);
  assert.equal(after.signed, true);
  if (step === 'discovery') {
    assert.equal(after.pid, 0);
    assert.equal(after.working, null);
    return { listed: after.listed };
  }
  if (mode === 'once')
    assert.equal(after.listed, true, 'Normal candidate list missing');
  assert.ok(after.pid > 0);
  // A stale file and a still running PID alone do not prove another open.
  assert.equal(after.working, 'Finder ' + step + ' A');
  return { listed: after.listed, pid: after.pid };
}

// Capture observations, never register a handler, launch an app, change a
// preference or programmatically simulate a Finder action.
async function observe(folder, bundle) {
  const a = join(folder, filename);
  const b = join(folder, sibling);
  const bytes = await fixture();
  for (const path of [a, b]) {
    assert.equal(await realpath(path), path);
    assert.deepEqual(await readFile(path), bytes);
  }
  const swift = new URL('./finder-observe.swift', import.meta.url);
  const result = JSON.parse(
    execFileSync('/usr/bin/swift', [fileURLToPath(swift), a, b, bundle], {
      encoding: 'utf8',
      timeout: 60000,
    }),
  );
  async function readWorking(path) {
    const dir = join(
      'native-code-windows',
      hash(path),
      hash(bytes),
      'CodeWindow.stcw',
    );
    const matches = [];
    for (const name of ['sportaglytics', 'SporTagLytics']) {
      const file = join(result.support, name, dir);
      let exact;
      try {
        exact = await realpath(file);
      } catch (e) {
        if (e.code === 'ENOENT') continue;
        throw e;
      }
      if (!matches.includes(exact)) matches.push(exact);
    }
    if (!matches.length) return null;
    assert.equal(matches.length, 1);
    const doc = JSON.parse(await readFile(matches[0], 'utf8'));
    assert.ok(doc.layout.nativeDraft);
    return doc.layout.buttons[0].name;
  }
  const working = await readWorking(a);
  const otherWorking = (await readWorking(b)) !== null;
  delete result.support;
  return { ...result, working, otherWorking };
}

async function run() {
  const [step, input, app] = process.argv.slice(2);
  assert.equal(process.platform, 'darwin');
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
  const folder = join(await realpath(process.env.RUNNER_TEMP), 'finder-trial');
  if (step === 'prepare') return prepareFinderTrial(folder);
  assert.equal(await realpath(folder), folder);
  const save = async (name, value) =>
    writeFile(join(folder, name + '.json'), JSON.stringify(value), {
      flag: 'wx',
      mode: 0o600,
    });
  const load = async (name) =>
    JSON.parse(await readFile(join(folder, name + '.json'), 'utf8'));
  if (step === 'before') {
    const initial = await observe(folder, '-');
    assert.equal(initial.pid, 0);
    assert.equal(initial.otherWorking, false);
    return save('before', initial);
  }
  assert.ok(['discovery', 'cold', 'warm', 'restart'].includes(step));
  assert.ok(['once', 'individual'].includes(input));
  const bundle = await realpath(app);
  assert.ok(
    bundle.startsWith(folder + '/output/') &&
      bundle.endsWith('/SporTagLytics.app'),
  );
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle]);
  execFileSync('/usr/bin/codesign', [
    '--verify',
    '--strict',
    '-R=anchor apple generic and identifier "com.kouisk.sportaglytics" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists',
    bundle,
  ]);
  const current = await observe(folder, bundle);
  const result = evaluateFinderTrial(
    await load('before'),
    { ...current, bundle, signed: true },
    input,
    step,
  );
  const fingerprint = createHash('sha256');
  for (const member of [
    'Contents/MacOS/SporTagLytics',
    'Contents/Info.plist',
    'Contents/Resources/app.asar',
  ]) {
    const digest = createHash('sha256');
    for await (const chunk of createReadStream(join(bundle, member)))
      digest.update(chunk);
    fingerprint.update(digest.digest());
  }
  const binary = fingerprint.digest('hex');
  const record = {
    ...result,
    binary,
    bundle,
    input,
    finderInteraction: 'unverified',
    visibleEditor: 'unverified',
  };
  if (step !== 'discovery') {
    const previous = await load(
      step === 'cold' ? 'discovery' : step === 'warm' ? 'cold' : 'warm',
    );
    for (const key of ['binary', 'input', 'bundle'])
      assert.equal(previous[key], record[key]);
    if (input === 'once')
      assert.equal(previous.listed, true, 'Candidate absent before launch');
    if (step === 'warm') assert.equal(previous.pid, record.pid);
    if (step === 'restart') assert.notEqual(previous.pid, record.pid);
  }
  await save(step, record);
  console.log({
    step,
    listed: result.listed,
    binary,
    observationOnly: true,
    finderInteraction: record.finderInteraction,
    visibleEditor: record.visibleEditor,
  });
  if (step === 'discovery' && input === 'once')
    assert.equal(result.listed, true, 'Candidate list missing');
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  await run();
