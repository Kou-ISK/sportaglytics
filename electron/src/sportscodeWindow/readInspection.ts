import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { MAX_CODE_WINDOW_BYTES } from './inspection';
import type { Inspection } from './inspection';

type Reply = { ok: true; result: Inspection } | { ok: false; reason: string };
/** No network, writable handles, or renderer-supplied paths; the caller supplies a selected native file. */
export async function readInspection(
  path: string,
  workerPath: string,
): Promise<Inspection> {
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
      workerData: buffer,
      resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    const timer = setTimeout(() => {
      reject(new Error('検査時間の上限を超えました。'));
      void worker.terminate();
    }, 5000);
    worker.once('message', (reply: Reply) => {
      clearTimeout(timer);
      if (reply.ok) resolve(reply.result);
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
