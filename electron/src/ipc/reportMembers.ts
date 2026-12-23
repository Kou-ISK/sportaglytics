import { access, constants, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';

// A split-clock prompt can keep an earlier selection open while files change.
// Keep snapshots in Main only; no capability or metadata is sent to the renderer.
export function reportMembers(root: string) {
  const stamps = new Map<string, string>();
  async function member(relative: string) {
    const parts = relative.split(/[\\/]/);
    if (parts.some((s) => !s || s === '.' || s === '..' || s.includes(':')))
      throw Error('Invalid member');
    let file = root;
    if ((await realpath(root)) !== root) throw Error('Indirect package');
    for (const part of parts) {
      file = path.join(file, part);
      if ((await lstat(file)).isSymbolicLink()) throw Error('Indirect member');
    }
    const stat = await lstat(file);
    if (!stat.isFile() || (await realpath(file)) !== file)
      throw Error('Invalid file');
    const stamp = [
      stat.dev,
      stat.ino,
      stat.size,
      stat.mtimeMs,
      stat.ctimeMs,
    ].join('/');
    if (stamps.has(relative) && stamps.get(relative) !== stamp)
      throw Error('Report source changed');
    await access(file, constants.R_OK);
    stamps.set(relative, stamp);
    return file;
  }
  return {
    member,
    async verify() {
      for (const relative of stamps.keys()) await member(relative);
    },
  };
}

// Used only while checking a media member. A missing or unreadable metadata
// file still rejects the selection, as do indirect paths and invalid kinds.
export function isOfflineReportMedia(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    ['ENOENT', 'EACCES', 'EPERM'].includes(String(error.code))
  );
}
