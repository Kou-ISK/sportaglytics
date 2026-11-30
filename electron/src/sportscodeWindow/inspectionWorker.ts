import { parentPort, workerData } from 'node:worker_threads';
import { inspectSportscodeWindow } from './inspection';
import { UnsupportedWindow } from './binaryPropertyList';
const input: unknown = workerData;
if (parentPort && input instanceof Uint8Array) {
  try {
    parentPort.postMessage({
      ok: true,
      result: inspectSportscodeWindow(
        Buffer.from(input.buffer, input.byteOffset, input.byteLength),
      ),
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
