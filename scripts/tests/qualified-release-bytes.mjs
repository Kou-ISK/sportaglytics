import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  readFile,
  writeFile,
  symlink,
  readdir,
  rm,
  appendFile,
} from 'node:fs/promises';

import { join } from 'node:path';
import test from 'node:test';
import {
  retainBytes,
  verifyBytes,
  verifyFileIdentity,
} from '../qualified-release-bytes.mjs';
import { prepare, stage } from '../qualification-fixture.mjs';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('only the eight public assets are returned and each byte must survive retention', async (t) => {
  const proof = await stage(t);
  const files = await verifyBytes(proof);
  assert.equal(files.length, 8);
  assert.equal(
    (await readdir(proof.directory)).includes('diagnostic.txt'),
    false,
  );
  for (const name of [...files, 'qualified-bytes.json']) {
    const file = join(proof.directory, name);
    const before = await readFile(file);
    await appendFile(file, '!');
    await assert.rejects(verifyBytes(proof));
    await writeFile(file, before);
  }
  await writeFile(join(proof.directory, 'unexpected'), 'extra');
  await assert.rejects(verifyBytes(proof), /file set/);
});
test('requires independently pinned receipt, exact run, attempt, repository, tags and tree', async (t) => {
  const proof = await stage(t);
  for (const change of [
    { runId: '124' },
    { attempt: '3' },
    { tree: 'c'.repeat(40) },
    { repository: 'fixture/other' },
    { main: 'd'.repeat(40) },
    { stableTag: null },
    { candidateTag: 'v1.2.3-rc.4' },
    { event: 'pull_request' },
  ])
    await assert.rejects(
      verifyBytes({ ...proof, context: { ...proof.context, ...change } }),
    );
  await assert.rejects(verifyBytes({ ...proof, receiptDigest: undefined }));
  await assert.rejects(
    verifyBytes({ ...proof, receiptDigest: digest('other') }),
  );
});
test('skipped Windows, unsigned reports, altered source and incomplete checksums are rejected', async (t) => {
  const input = await prepare(t);
  await assert.rejects(
    retainBytes({ ...input, windows: undefined }),
    /Windows/,
  );
  input.macReports.arm64.stapled = false;
  await assert.rejects(retainBytes(input), /verification gates/);
  input.macReports.arm64.stapled = true;
  await appendFile(join(input.dist, input.native), 'modified');
  await assert.rejects(retainBytes(input), /native archive/);
  input.context.nativeArchiveSha256 = digest(
    await readFile(join(input.dist, input.native)),
  );
  await assert.rejects(
    retainBytes({ ...input, destination: input.destination + '-new' }),
    /checksums/,
  );
  await assert.rejects(retainBytes(input), /EEXIST/);
});
test('rejects links, surplus native archives and private summary fields', async (t) => {
  const input = await prepare(t);
  const bad = join(input.dist, input.native + '-extra');
  await writeFile(bad, 'other');
  await assert.rejects(retainBytes(input), /native sources/);
  await rm(bad);
  await appendFile(
    join(input.dist, 'release-verification.json'),
    'private diagnostic',
  );
  await assert.rejects(retainBytes(input), /public summary/);
  if (process.platform !== 'win32') {
    const file = join(input.dist, input.names[0]);
    await rm(file);
    await symlink(join(input.dist, 'diagnostic.txt'), file);
    await assert.rejects(
      retainBytes({ ...input, destination: input.destination + '2' }),
      /regular file/,
    );
  }
});

test('compares full path and handle identities before and after reading across Windows volume APIs', () => {
  const path = {
    isFile: () => true,
    ino: 9007199254740992n,
    dev: 0x100000001n,
    nlink: 1n,
    size: 12n,
    mtimeNs: 2n,
    ctimeNs: 3n,
  };
  const handle = { ...path, dev: 1n };
  const verify = (after, witness, platform = 'win32') =>
    verifyFileIdentity(path, handle, after, witness, platform);
  verify(path, handle);
  assert.throws(() => verify(path, handle, 'darwin'), /device changed/);
  assert.throws(() => verify({ ...path, dev: 1n }, handle), /path device/);
  assert.throws(() => verify(path, { ...handle, dev: 2n }), /handle device/);
  for (const change of [
    { isFile: () => false },
    { nlink: 2n },
    { ino: 0n },
    { ino: path.ino + 1n },
    { size: 11n },
    { mtimeNs: 3n },
    { ctimeNs: 4n },
  ]) {
    assert.throws(() => verify({ ...path, ...change }, handle));
    assert.throws(() => verify(path, { ...handle, ...change }));
  }
});
