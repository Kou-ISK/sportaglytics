import { lifecycleStep } from './e2e-document-lifecycle.mjs';
import { finishDesktop } from './macos/signed-process-boundary.mjs';

// Driver evaluations (including createPackage and export) do not use
// locator deadlines. Keep the last operation observable and fail this
// scenario instead of spending the entire suite waiting for one renderer.
// This is a failure backstop only. Shorter operation deadlines still apply.
export function angleSession(current, { arm = setTimeout, cancel = clearTimeout,
  fail = () => process.exit(1), mark = lifecycleStep } = {}) {
  let timer;
  let operation;
  let failure;
  function failed() {
    failure ??= operation;
  }
  let generation = 0;
  function stop() {
    generation++;
    cancel(timer);
  }
  function step(phase) {
    stop();
    const active = generation;
    operation = phase;
    mark('angles-' + phase);
    timer = arm(() => {
      if (active !== generation) return;
      const child = current()?.process();
      mark('angles-' + (failure ?? phase));
      try {
        if (child && child.exitCode === null && child.signalCode === null)
          child.kill('SIGKILL');
      } finally {
        console.error('Angle operation timed out:', phase);
        fail();
      }
    }, 90000);
    timer.unref();
  }
  async function close(phase) {
    const application = current();
    step(phase);
    try {
      await finishDesktop(application, () => application.close(), line => console.log(line));
      mark('angles-exited');
    } finally {
      stop();
      if (failure) mark('angles-' + failure);
    }
  }
  return { step, close, stop, failed };
}
