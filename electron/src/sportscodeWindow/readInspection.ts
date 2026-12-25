import { open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { MAX_CODE_WINDOW_BYTES } from './inspection';
import type { Inspection } from './inspection';

type Reply<T> =
  | { ok: true; result: T; verifiedFamily?: true }
  | { ok: false; reason: string };
/** No network, writable handles, or renderer-supplied paths; the caller supplies a selected native file. */
async function readNativeWindow<T>(
  path: string,
  workerPath: string,
  draftName?: string,
  testLinkProfile = false,
): Promise<{ result: T; digest: string; verifiedFamily?: true }> {
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  let buffer: Buffer;
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 40 || stat.size > MAX_CODE_WINDOW_BYTES)
      throw new Error('8 MiB以下のコードウィンドウファイルを選んでください。');
    buffer = Buffer.alloc(stat.size + 1);
    let used = 0;
    while (used < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        used,
        buffer.length - used,
        null,
      );
      if (bytesRead === 0) break;
      used += bytesRead;
    }
    if (used !== stat.size)
      throw new Error(
        '読込中に原本が変更されました。もう一度選択してください。',
      );
    buffer = buffer.subarray(0, used);
  } finally {
    await handle.close();
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerPath, {
      workerData: { bytes: buffer, draftName, testLinkProfile },
      resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    const timer = setTimeout(() => {
      reject(new Error('検査時間の上限を超えました。'));
      void worker.terminate();
    }, 5000);
    worker.once('message', (reply: Reply<T>) => {
      clearTimeout(timer);
      if (reply.ok)
        resolve({
          result: reply.result,
          ...(reply.verifiedFamily === true
            ? { verifiedFamily: true as const }
            : {}),
          digest: createHash('sha256').update(buffer).digest('hex'),
        });
      else reject(new Error(reply.reason));
    });
    worker.once('error', () => {
      clearTimeout(timer);
      reject(new Error('検査を開始できませんでした。'));
    });
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('検査は完了しませんでした。'));
    });
  });
}

export const readInspection = (path: string, workerPath: string) =>
  readNativeWindow<Inspection>(path, workerPath).then((reply) => reply.result);

export const readNativeDraft = (
  path: string,
  workerPath: string,
  name: string,
  testLinkProfile = false,
) =>
  readNativeWindow<ReturnType<typeof import('./nativeDraft').makeNativeDraft>>(
    path,
    workerPath,
    name,
    testLinkProfile,
  );
