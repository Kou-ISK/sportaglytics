import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { withinStep } from './e2e-media-progress.mjs';

// Own the synthetic HTTP producer until both the process and its stdio
// have closed. An HTTP disconnect alone says nothing about FFmpeg's exit.
export function captureFeed(tool, fixture, start = spawn) {
  const jobs = new Map();
  let last = 'none';
  let closing = false;
  let failure;
  const running = (child) => child.exitCode == null && child.signalCode == null;
  const server = createServer((request, response) => {
    if (closing || request.url === '/unavailable.ts') {
      response.writeHead(503).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'video/mp2t' });
    const child = start(
      tool,
      [
        '-v',
        'error',
        '-re',
        '-stream_loop',
        '-1',
        '-i',
        fixture,
        '-c',
        'copy',
        '-f',
        'mpegts',
        'pipe:1',
      ],
      { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
    );
    const entry = { response, stopping: false };
    jobs.set(child, entry);
    last = 'starting';
    const fail = () => {
      last = 'error';
      failure ??= Error('Synthetic producer failed');
      response.destroy();
    };
    child.on('error', fail);
    child.stdout.on('error', fail);
    child.stdout.once('data', () => {
      last = 'flowing';
    });
    response.once('close', () => {
      entry.stopping = true;
      if (running(child)) child.kill();
    });
    // This input loops indefinitely. A sender EOF must not masquerade
    // as the client's disconnect just because stdout closed before exit.
    child.once('exit', () => {
      if (!entry.stopping) fail();
    });
    entry.done = new Promise((resolve) =>
      child.once('close', () => {
        if (!entry.stopping) fail();
        jobs.delete(child);
        if (!jobs.size && last !== 'error') last = 'closed';
        resolve();
      }),
    );
    child.stdout.pipe(response, { end: false });
  });

  const disconnect = () => {
    for (const entry of jobs.values()) {
      entry.stopping = true;
      entry.response.destroy();
    }
  };
  return {
    async listen() {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      return server.address().port;
    },
    disconnect,
    state(input) {
      const kind = ['device', 'network'].includes(input.kind)
        ? input.kind
        : 'other';
      const count = input.segmentCount;
      const segments =
        Number.isInteger(count) && count >= 0 && count <= 99999
          ? count
          : 'unknown';
      return (
        'input=' +
        kind +
        ' segments=' +
        segments +
        ' feed=' +
        last +
        ' pending=' +
        jobs.size
      );
    },
    async close() {
      closing = true;
      const closed = new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      disconnect();
      server.closeAllConnections();
      try {
        await withinStep(
          () =>
            Promise.all([
              closed,
              ...Array.from(jobs.values(), (entry) => entry.done),
            ]),
          5000,
        );
      } catch (error) {
        // Only reap the producers started here after marking the check failed.
        for (const child of jobs.keys()) {
          if (running(child)) child.kill('SIGKILL');
          child.stdout.destroy();
        }
        throw error;
      }
      if (failure) throw failure;
    },
  };
}
