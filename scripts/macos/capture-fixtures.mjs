import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

export async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

// Only the release workflow sets mode. Each ordinary E2E still creates its own inputs.
export async function captureFixtures({ mode, directory, files, generate }) {
  if (!mode) return generate();
  assert.ok(['create', 'reuse'].includes(mode) && directory);
  const manifest = join(directory, 'inputs.json');
  if (mode === 'create') {
    await mkdir(directory);
    await generate();
    for (const file of files)
      await copyFile(file, join(directory, basename(file)));
  } else {
    for (const file of files)
      await copyFile(join(directory, basename(file)), file);
  }
  const hashes = {};
  for (const file of files) hashes[basename(file)] = await sha256(file);
  if (mode === 'create')
    await writeFile(manifest, JSON.stringify(hashes), { flag: 'wx' });
  else assert.deepEqual(hashes, JSON.parse(await readFile(manifest, 'utf8')));
}
