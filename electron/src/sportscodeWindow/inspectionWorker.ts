import { parentPort, workerData } from 'node:worker_threads';
import { inspectSportscodeWindow } from './inspection';
import { UnsupportedWindow } from './binaryPropertyList';
import { makeNativeDraft } from './nativeDraft';
const { bytes, draftName } = workerData ?? {};
if (parentPort && bytes instanceof Uint8Array) {
  try {
    const buffer = Buffer.from(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    );
    parentPort.postMessage({
      ok: true,
      result:
        typeof draftName === 'string'
          ? makeNativeDraft(buffer, draftName)
          : inspectSportscodeWindow(buffer),
    });
  } catch (error) {
    parentPort.postMessage({
      ok: false,
      reason:
        error instanceof UnsupportedWindow
          ? error.message
          : '圧縮データまたは原本の形式に対応していません。',
    });
  }
}
