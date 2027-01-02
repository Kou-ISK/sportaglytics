import { execFile, spawnSync } from 'node:child_process';

// Only consume frames from the main dispatch thread, never a sleeping
// worker, binary image table, file name or per-function summary. These
// observations describe the stack, not why shutdown stalled.
const waits = [
  ['join', /\b(?:_*pthread_join\w*|thread_join)\b/],
  ['condition', /\b_*(?:psynch_cvwait|pthread_cond_wait\w*)\b/],
  ['lock', /\b_*(?:ulock_wait\w*|os_unfair_lock_lock\w*|psynch_mutexwait)\b/],
  ['dispatch', /\b_*dispatch_(?:sync|group_wait|semaphore_wait)\w*\b/],
  ['semaphore', /\b_*semaphore_(?:timed)?wait\w*\b/],
  ['ipc', /\b_*mach_msg\w*\b/],
  ['io', /\b_*(?:fsync|fcntl|close|read|write|pread|pwrite|open|msync)\b/],
  ['poll', /\b_*(?:kevent\w*|select|poll)\b/],
  ['child', /\b_*wait(?:pid|4|id)\b/],
];
export function mainWait(text) {
  let main = false;
  let seen = false;
  const matches = new Set();
  for (const row of text.split('\n')) {
    if (/^Call graph:\s*$/.test(row)) {
      seen = true;
      continue;
    }
    if (!seen) continue;
    if (/^\S/.test(row)) break;
    if (/^\s*\d+\s+Thread_/.test(row)) {
      if (main) break;
      main = /\bcom\.apple\.main-thread\b/.test(row);
      continue;
    }
    if (!main) continue;
    const symbol = /^\s*[+!:|\s]*\d+\s+([^\s(]+)\s+\(in /.exec(row)?.[1];
    if (!symbol) continue;
    for (const [label, pattern] of waits)
      if (pattern.test(symbol)) matches.add(label);
  }
  return main ? [...matches].sort().join('+') || 'unknown' : 'unavailable';
}

const channel = (word) => {
  if (/^(?:select|kevent|poll)$/.test(word)) return 'poll';
  if (/^(?:wait|wait4|waitpid)$/.test(word)) return 'child';
  if (/^(?:pipe|piperd|pipewr|sbwait|sowait)$/.test(word)) return 'io';
  if (/^(?:semwait|sema|psynch|ulock)$/.test(word)) return 'sync';
  return 'unknown';
};

// Sampling happens only on an already failed run. Allow the OS to format
// the trace after the original child is reaped. No paths or text escape the
// callback. Neither this work nor a late exit can affect the frozen verdict.
function collectSample(command, args, options) {
  return new Promise((resolve) => {
    execFile(command, args, options, (error, stdout) => {
      if (!error) return resolve({ status: 0, stdout });
      const code = error.killed ? 'ETIMEDOUT'
        : error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'ENOBUFS' : 'FAILED';
      resolve({ error: { code } });
    });
  });
}

// Check ownership synchronously after a failed deadline, while the driver still
// owns its unreaped child. The image and Electron PID checks run before
// this direct-child + UID check. No attach retry or authorization change.
export async function observeWait(child, run = spawnSync, sample = collectSample) {
  const live = () => child.exitCode == null && child.signalCode == null && !child.killed;
  if (!live() || !Number.isSafeInteger(child.pid) || child.pid < 1 || !process.getuid)
    return 'unverified';
  const pid = String(child.pid);
  const common = {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    killSignal: 'SIGKILL',
    env: { LC_ALL: 'C' },
  };
  try {
    const ps = run('/bin/ps',
      ['-p', pid, '-o', 'pid=', '-o', 'ppid=', '-o', 'uid=', '-o', 'stat=', '-o', 'wchan='],
      { ...common, timeout: 400, maxBuffer: 512 });
    if (ps.status !== 0 || ps.error || ps.signal || ps.stderr?.trim()) return 'unverified';
    const fields = ps.stdout.trim().split(/\s+/);
    if (fields.length !== 5 || fields[0] !== pid || fields[1] !== String(process.pid) ||
        fields[2] !== String(process.getuid()) || !/^[SIUDR]/.test(fields[3]) || !live())
      return 'unverified';
    const prefix = 'channel=' + channel(fields[4]) + ' main=';
    // Darwin /dev/fd/1 duplicates the private pipe. Never allow sample's
    // implicit /tmp report, inherit CI output or forward stderr.
    const stack = await sample('/usr/bin/sample', [pid, '1', '100', '-mayDie', '-file', '/dev/fd/1'],
      { ...common, timeout: 15000, maxBuffer: 2 * 1024 * 1024 });
    // A slow sampler, denied observation and an unrecognised thread dump
    // are different outcomes. Never emit a command error or partial stack.
    if (stack.error?.code === 'ETIMEDOUT') return prefix + 'unavailable sample=timeout';
    if (stack.error?.code === 'ENOBUFS') return prefix + 'unavailable sample=overflow';
    if (stack.error || stack.signal || stack.status !== 0) return prefix + 'unavailable sample=failed';
    return prefix + mainWait(stack.stdout) + ' sample=complete';
  } catch {
    return 'unavailable';
  }
}
