import { parentPort, workerData } from 'node:worker_threads';
import { inspectSportscodeWindow } from './inspection';
import { UnsupportedWindow } from './binaryPropertyList';
import { readFamily } from './recordingProfile';
import { makeNativeDraft } from './nativeDraft';
const { bytes, draftName } = workerData ?? {};
function inspect(): void {
  if (!parentPort || !(bytes instanceof Uint8Array)) return;
  try {
    const buffer = Buffer.from(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    );
    if (typeof draftName === 'string') {
      try {
        const layout = readFamily(buffer, draftName);
        parentPort.postMessage({
          ok: true,
          result: { version: 4, layout },
          verifiedFamily: !!layout.nativeDraft?.links.length ||
            layout.buttons.some(b => b.nativeOrigin?.kind === 2 &&
              b.scriptSource && /\badd\s+label\b/i.test(b.scriptSource)),
        });
        return;
      } catch {
        // A different profile may still be opened with the normal safety rules.
      }
    }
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

inspect();
