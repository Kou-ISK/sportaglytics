// The source bookmark belongs to the app profile, never to the editable STCW.
// A bookmark identifies a file to re-read, not permission to execute links.
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath } from 'node:fs/promises';
import {
  basename,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path';
import { writeFreshDraft } from './writeFreshDraft';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const archive = (home: string) => join(home, 'native-code-windows');
const bookmarks = (home: string) => join(home, 'native-code-window-origins');
const digestPattern = /^[a-f0-9]{64}$/;
export const workingPath = (home: string, source: string, digest: string) =>
  join(archive(home), sha(source), digest, 'CodeWindow.stcw');

export async function rememberOrigin(home: string, source: string) {
  const directory = bookmarks(home);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (
    (await realpath(directory)) !==
    join(await realpath(home), 'native-code-window-origins')
  )
    return;
  await writeFreshDraft(join(directory, sha(source) + '.source'), source);
}

// Only a managed working path can ask for a recheck. Neither the JSON nor a
// renderer path supplies the raw file location. Never follow a redirected
// bookmark, source or working path, or search the filesystem for replacements.
export async function workingOrigin(home: string, file: string) {
  if (
    !isAbsolute(file) ||
    resolve(file) !== file ||
    basename(file) !== 'CodeWindow.stcw'
  )
    return;
  const [key, digest, name, ...extra] = relative(archive(home), file).split(
    sep,
  );
  if (
    !digestPattern.test(key) ||
    !digestPattern.test(digest) ||
    name !== 'CodeWindow.stcw' ||
    extra.length
  )
    return;
  const root = await realpath(home);
  if ((await realpath(file)) !== join(archive(root), key, digest, name)) return;
  const record = join(bookmarks(home), key + '.source');
  const info = await lstat(record);
  if (
    !info.isFile() ||
    info.size > 32768 ||
    (await realpath(record)) !== join(bookmarks(root), key + '.source')
  )
    return;
  const source = await readFile(record, 'utf8');
  if (
    !isAbsolute(source) ||
    extname(source).toLowerCase() !== '.cwcode2sc' ||
    workingPath(home, source, digest) !== file ||
    (await realpath(source)) !== source
  )
    return;
  return { source, digest };
}
