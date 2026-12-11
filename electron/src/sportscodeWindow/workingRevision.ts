import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { BrowserWindow } from 'electron';
import { writeTextFileAtomically } from '../ipc/atomicTextFile';

const revisions = new Map<string, WeakMap<BrowserWindow, string>>();
const hash = (contents: string) =>
  createHash('sha256').update(contents).digest('hex');

export function rememberWorkingRevision(
  owner: BrowserWindow,
  file: string,
  contents: string,
): void {
  let owners = revisions.get(file);
  if (!owners) {
    owners = new WeakMap();
    revisions.set(file, owners);
  }
  owners.set(owner, hash(contents));
}

export async function saveCodeWindowRevision(
  owner: BrowserWindow,
  file: string,
  contents: string,
): Promise<boolean> {
  const owners = revisions.get(file);
  if (!owners) {
    await writeTextFileAtomically(file, contents);
    return true;
  }
  const expected = owners.get(owner);
  if (!expected) return false;
  const changed = new Error('working revision changed');
  try {
    await writeTextFileAtomically(file, contents, async () => {
      if (hash(await readFile(file, 'utf8')) !== expected) throw changed;
    });
    owners.set(owner, hash(contents));
    return true;
  } catch (error) {
    if (error === changed) return false;
    throw error;
  }
}
