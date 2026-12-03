import { randomUUID } from 'node:crypto';
import { link, open, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** Commit a complete draft under a new filename without a check/write race.
 * If the filesystem cannot create a hard link, fail closed instead of replacing.
 */
export async function writeFreshDraft(
  path: string,
  text: string,
): Promise<void> {
  const temporary = join(
    dirname(path),
    `.sportaglytics-${randomUUID()}.writing`,
  );
  const handle = await open(temporary, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(text, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await link(temporary, path);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}
