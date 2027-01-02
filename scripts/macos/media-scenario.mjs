import { spawn } from 'node:child_process';

// No diagnostics from a renderer, exception, private stdout/stderr or path
// may be copied to the release log. A checkpoint never proves success.
const steps = new Set([
  'fixture',
  'tail',
  'package',
  'setup',
  'document',
  'setup-close',
  'first',
  'second',
  'video',
  'timeline',
  'play',
  'snapshot',
  'close',
  'absolute',
  'uri',
  'initial',
  'find',
  'playlist',
  'playlist-save',
  'playlist-close',
  'links',
  'export-open',
  'export-start',
  'export-ready',
  'export-failed',
  'export-verified',
  'matrix',
  'report',
  'scrum',
  'dashboard',
  'recent',
  'restored',
  'empty',
  'launch',
  'record',
  'recorded',
  'stop',
  'stopped',
  'restart',
  'diagnostics',
  'diagnostics-failed',
  'shutdown-failed',
  'drain',
  'drained',
  'drain-failed',
  'cleanup',
  'complete',
  'timeout',
  'assertion',
  'disk-full',
  'spawn-busy',
  'error',
]);

function accepted(line) {
  return (
    steps.has(line) ||
    /^seek-[1-6]$/.test(line) ||
    /^input=(device|network|other) segments=(unknown|\d{1,5}) feed=(none|starting|flowing|closed|error) pending=\d{1,3}$/.test(
      line,
    ) ||
    /^exit=(clean|pending|abnormal) request=(done|failed|pending) ms=(na|\d{1,6})$/.test(
      line,
    )
  );
}

// Drain both private channels during execution. Preserve their contents for
// the normal failure-line parser. Require the real child status *and* EOF.
export function monitoredMedia(command, args, options, mark) {
  return new Promise((resolve) => {
    const child = spawn(command, args, options);
    const output = ['', '', '', '', ''];
    let error, timer, exitTimer;
    let pending = '';
    let complete = false;
    const failed = (cause) => {
      error ??= cause;
    };
    child.once('error', failed);
    for (const fd of [3, 4]) {
      const stream = child.stdio[fd];
      stream.on('error', failed);
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => {
        if (output[fd].length + chunk.length > 1024 * 1024) {
          failed(Error('Media observations overflowed'));
          return;
        }
        output[fd] += chunk;
        if (fd !== 3) return;
        const lines = (pending + chunk).split('\n');
        pending = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('MEDIA ')) continue;
          const value = line.slice(6);
          if (!accepted(value)) continue;
          if (value === 'complete' && !complete) {
            // App, feed and file cleanup have already finished. Stuck
            // Node handles must not consume the remaining suite budget.
            complete = true;
            exitTimer = setTimeout(() => {
              if (child.exitCode != null || child.signalCode != null) return;
              failed(Error('Scenario retained handles after cleanup'));
              mark('node-open');
              child.kill('SIGKILL');
            }, 5000);
          }
          mark(value);
        }
      });
    }
    child.once('exit', () => {
      // An inherited descriptor can outlive the scenario. Such a leak
      // fails the run even if the scenario itself reported success.
      timer = setTimeout(() => {
        failed(Error('Media pipe remained open after exit'));
        mark('pipe-open');
        child.stdio[3].destroy();
        child.stdio[4].destroy();
      }, 5000);
    });
    child.once('close', (status, signal) => {
      clearTimeout(timer);
      clearTimeout(exitTimer);
      // Keep the existing LAST/DETAIL parsers independent of progress
      // events, including those emitted during failure cleanup.
      output[3] = output[3]
        .split('\n')
        .filter((line) => !line.startsWith('MEDIA '))
        .join('\n');
      if (signal) mark('signal');
      else if (status !== 0) mark('nonzero');
      else if (!complete) {
        mark('incomplete');
        failed(Error('Media scenario exited before cleanup'));
      }
      resolve({ error, status, signal, output });
    });
  });
}
