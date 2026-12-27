import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';

// Only for the isolated child created by the Capture scenario. A renderer
// timeout does not bound ElectronApplication.close(). Subscribe before
// destroying windows: on non-Mac systems that action itself starts Quit.
export async function quitCaptureFixture(application, evidence, timeout = 20_000) {
  const child = application.process();
  assert.ok(child && child.exitCode === null && child.signalCode === null,
    'capture fixture exited before shutdown');
  let deadline;
  let phase = 'destroy';
  try {
    const exit = once(child, 'exit').then(([code, signal]) => {
      assert.equal(signal, null, 'capture fixture received a signal');
      assert.equal(code, 0, 'capture fixture exited unsuccessfully');
    });
    const closed = once(application, 'close');
    const request = application.evaluate(({ app, BrowserWindow }, file) => {
      const fs = process.getBuiltinModule('fs');
      const mark = (stage) => fs.appendFileSync(file, stage + '\n');
      for (const name of ['before-quit', 'will-quit']) {
        app.on(name, event => mark(event.defaultPrevented ? name + '-held' : name));
      }
      app.once('quit', () => mark('quit'));
      for (const win of BrowserWindow.getAllWindows()) win.destroy();
      // macOS stays resident after the final window. Issue a single normal
      // Quit outside the evaluation, as in the Timeline close scenario.
      if (process.platform === 'darwin') {
        setTimeout(() => {
          mark('requested');
          app.quit();
        }, 0);
      }
    }, evidence).then(() => { phase = 'exit'; });
    await Promise.race([
      Promise.all([request, exit, closed]),
      new Promise((_, reject) => {
        deadline = setTimeout(() => reject(Error('Capture shutdown timed out: ' + phase)), timeout);
      }),
    ]);
    console.log('Capture fixture exited normally and Playwright closed');
  } catch (error) {
    // Terminating a stuck synthetic child is failure cleanup only.
    const running = child.exitCode === null && child.signalCode === null;
    if (running) child.kill('SIGKILL');
    const trace = await readFile(evidence, 'utf8').catch(() => '');
    const stages = trace.split('\n').filter(s =>
      /^(?:requested|(?:before|will)-quit(?:-held)?|quit)$/.test(s));
    console.error('Capture shutdown failed', { phase, running, stages: stages.slice(-8) });
    throw error;
  } finally {
    clearTimeout(deadline);
  }
}
