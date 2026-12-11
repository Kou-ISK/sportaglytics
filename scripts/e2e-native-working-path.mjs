import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';

export async function workingDocument(app, source) {
  const profile = await app.evaluate(({ app }) => app.getPath('userData'));
  const hash = (input) => createHash('sha256').update(input).digest('hex');
  return join(
    profile,
    'native-code-windows',
    hash(await realpath(source)),
    hash(await readFile(source)),
    'CodeWindow.stcw',
  );
}
