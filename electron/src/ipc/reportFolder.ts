import { lstat, opendir, realpath } from 'node:fs/promises';
import path from 'node:path';

// Main owns the picker. Never interpret an enclosing directory as permission
// to crawl descendants, hidden content or links.
export async function reportFolder(paths: string[]): Promise<string[]> {
  const [selected] = paths;
  const bundle = /\.(scvideo|stpkg)$/i;
  if (
    paths.length !== 1 ||
    !path.isAbsolute(selected) ||
    bundle.test(path.basename(selected)) ||
    !(await lstat(selected)).isDirectory()
  )
    throw Error('Invalid report folder');
  const root = await realpath(selected);
  const files: string[] = [];
  let visited = 0;
  for await (const entry of await opendir(root)) {
    if (++visited > 4096) throw Error('Folder too large');
    if (entry.name.startsWith('.') || !bundle.test(entry.name)) continue;
    if (!entry.isDirectory() || files.length >= 16)
      throw Error('Invalid folder selection');
    files.push(path.join(root, entry.name));
  }
  if (!files.length) throw Error('Empty folder');
  return files.sort();
}
