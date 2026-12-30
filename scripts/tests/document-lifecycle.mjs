import './signed-quit.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { angleSession } from '../e2e-angle-session.mjs';
import { getTimelineWindow } from '../e2e-angle-sync-workspace.mjs';
import { EventEmitter } from 'node:events';
import { runSignedSessions } from '../macos/signed-dmg-e2e.mjs';
import { observePaintProcesses, paintDetail } from '../macos/paint-process-times.mjs';
import { reverseFailure, reverseSnapshot } from '../e2e-scenario-runner.mjs';
import { scenarios } from '../e2e-scenarios.mjs';

const blank = {
  url: () => 'about:blank',
  on() {},
  off() {},
};
import {
  documentTimings,
  finishFirstRun,
  lastDocumentStep,
  waitForPackageTimeline,
} from '../e2e-document-lifecycle.mjs';

test('fresh launcher is ready only after tutorial dismissal and persistence', async () => {
  const events = [];
  await finishFirstRun({
    ...blank,
    waitForURL: (match, options) => {
      assert.equal(match(new URL('about:blank')), false);
      assert.equal(match(new URL('file:///index.html#/timeline')), false);
      assert.equal(match(new URL('file:///index.html')), true);
      assert.equal(match(new URL('file:///another.html')), false);
      assert.equal(match(new URL('https://example.invalid/index.html')), false);
      assert.deepEqual(options, { waitUntil: 'domcontentloaded' });
      events.push(options.waitUntil);
    },
    bringToFront: () => events.push('foreground'),
    getByRole: (role, { name }) => ({
      click: () => events.push([role, name]),
      waitFor: (options) => events.push(options?.state ?? name),
    }),
    waitForFunction: (fn) => events.push(
      String(fn).includes('localStorage') ? 'persisted' : 'launcher-mounted',
    ),
  });
  assert.deepEqual(events, [
    'domcontentloaded', 'foreground', 'launcher-mounted', ['button', 'スキップ'], 'hidden', 'persisted', '分析を開始',
  ]);
});

test('closing is gated by a live, populated Timeline, not another window', async () => {
  const page = (route, closed = false) => ({
    isClosed: () => closed,
    url: () => route,
  });
  let observed = false;
  const timeline = {
    ...page('file:///index.html#/timeline'),
    getByRole: (role, { name }) => ({
      waitFor: async () => {
        assert.equal(role, 'button');
        assert.equal(name, 'Attack 行');
        observed = true;
      },
    }),
  };
  await waitForPackageTimeline({
    windows: () => [page('#/timeline', true), page('about:blank'), timeline],
  });
  assert.equal(observed, true);
  await assert.rejects(
    waitForPackageTimeline({
      windows: () => [{
        ...timeline,
        getByRole: () => ({ waitFor: async () => { throw new Error('missing row'); } }),
      }],
    }),
    /missing row/,
  );
});

test('document diagnostics forward only fixed checkpoint names', () => {
  assert.equal(lastDocumentStep('close-drop\nremaining-timeline\n'), 'remaining-timeline');
  assert.equal(lastDocumentStep('remaining-main /private\nclose-unknown'), undefined);
  assert.equal(lastDocumentStep('first-run\nfile:///path'), 'first-run');
});

test('missing renderer or playlist bridge stops the flow before any click', async () => {
  const events = [];
  await assert.rejects(finishFirstRun({
    ...blank,
    waitForURL: async () => {},
    bringToFront: async () => {},
    waitForFunction: async () => { throw new Error('launcher unavailable'); },
    getByRole: () => events.push('premature action'),
  }), /launcher unavailable/);
  assert.deepEqual(events, []);
  assert.equal(lastDocumentStep('launcher-mount\ntutorial-persist\n'), 'tutorial-persist');
  assert.equal(lastDocumentStep('tutorial-click /private\nlauncher-mountX'), undefined);
});

test('timings contain only known operations and bounded integer milliseconds', () => {
  const clocks = ['CLOCK launcher-mount ms=106', 'CLOCK paint-dual ms=211000'];
  assert.deepEqual(documentTimings([
    ...clocks, 'CLOCK tutorial-click ms=7 /private', 'CLOCK file ms=24',
    'CLOCK launcher-focus ms=2.5', 'CLOCK samples-dual ms=1000000',
  ].join('\n')), clocks);
  assert.equal(documentTimings((clocks[0] + '\n').repeat(20)).length, 16);
});


test('one deadline per document and no leaked paths, even on a stalled navigation', async () => {
  for (const stalled of ['commit', 'dom', 'foreground']) {
    const page = new EventEmitter();
    const phases = [];
    const frame = {url: () => 'file:///private/index.html'};
    page.mainFrame = () => frame;
    page.url = () => '';
    let waits = 0;
    page.waitForURL = async (matches, options) => {
      waits++;
      assert.deepEqual(options, {waitUntil: 'domcontentloaded'});
      page.emit('framenavigated', {...frame});
      if (stalled === 'commit') throw Error('timeout');
      page.emit('framenavigated', frame);
      if (stalled === 'dom') throw Error('timeout');
    };
    page.bringToFront = async () => { throw Error('timeout'); };
    await assert.rejects(finishFirstRun(page, p => phases.push(p)), /timeout/);
    assert.equal(waits, 1);
    assert.equal(page.listenerCount('framenavigated'), 0);
    assert.deepEqual(phases, ['launcher-document',
      ...(stalled === 'commit' ? [] : ['launcher-commit']),
      ...(stalled === 'foreground' ? ['launcher-dom'] : [])]);
    assert.equal(lastDocumentStep(phases.join('\n')), phases.at(-1));
  }
});

test('read-only mounts keep the entire suite, its order and failures from every group', async () => {
  for (const failure of [null, scenarios[0], 'held-reverse --long-gop', 'export-menu', scenarios.at(-1)]) {
    const seen = [];
    const result = runSignedSessions(async batch => {
      seen.push(batch);
      return batch.includes(failure) ? [failure] : [];
    });
    if (failure) await assert.rejects(result, /Signed application E2E failed/);
    else await result;
    assert.deepEqual(seen.map(batch => batch[0]),
      [scenarios[0], 'held-reverse', 'code-window-menu', 'paint-export']);
    assert.deepEqual(seen.flat(), scenarios);
    assert.ok(seen[1].includes('held-reverse --long-gop'));
    assert.ok(seen.at(-1).includes('playlist-references-angles'));
  }
  let calls = 0;
  await assert.rejects(runSignedSessions(async () => {
    calls++;
    throw Error('mount failure');
  }), /mount failure/);
  assert.equal(calls, 1);
});

test('launcher failure preserves its deadline, observed failures and private details', async () => {
  const main = new EventEmitter();
  const phases = [];
  main.url = () => 'file:///private/index.html';
  const script = () => ({resourceType: () => 'script'});
  const failure = new Error('private message');
  main.waitForURL = async () => {
    const pending = script();
    const failed = script();
    main.emit('request', pending);
    main.emit('request', failed);
    main.emit('requestfailed', failed);
    main.emit('pageerror', failure);
    main.emit('crash');
    throw failure;
  };
  await assert.rejects(finishFirstRun(main, p => phases.push(p)), err => err === failure);
  assert.deepEqual(main.eventNames(), []);
  assert.deepEqual(phases, ['launcher-document', 'launcher-existing',
    'launcher-script-pending', 'launcher-script-failed', 'launcher-js-error', 'launcher-crash']);
  const clocks = phases.map(p => 'CLOCK ' + p + ' ms=123');
  assert.deepEqual(documentTimings(clocks.join('\n')), clocks);
  assert.equal(lastDocumentStep(phases.join('\n')), 'launcher-crash');
  main.waitForURL = async () => {
    const completed = script();
    main.emit('request', completed);
    main.emit('requestfinished', completed);
    throw failure;
  };
  phases.length = 0;
  await assert.rejects(finishFirstRun(main, p => phases.push(p)), err => err === failure);
  assert.deepEqual(phases, ['launcher-document', 'launcher-existing']);
});

test('long GOP preserves the first playback failure without exposing freeform output', () => {
  const bad = ['timeline-seek-0 FAIL ms=9 /private', 'launch TIMEOUT ms=1000000',
    'file FAIL ms=78', 'playlist-slider-click-3 FAIL ms=12', 'launch private ms=5'];
  assert.equal(reverseFailure(bad.join('\n')), undefined);
  const first = 'timeline-reverse-1 ASSERT ms=358';
  assert.equal(reverseFailure([...bad, 'fixture START ms=0', first, 'failure-close START ms=0',
    'cleanup TIMEOUT ms=11000'].join('\r\n')), first);
  assert.equal(reverseFailure('fixture START ms=0\nplaylist-slider-seek-2 START ms=0\n'),
    'playlist-slider-seek-2 START ms=0');
});

test('after-failure video evidence and media process timing remain numeric and bounded', () => {
  const sample = 'AFTER ready=2 seeking=1 paused=1 time_ms=123 shown_ms=unknown seeks=0 frames=5';
  const media = 'MEDIA ffmpeg=3 ffprobe=1 max_spawn_ms=99 max_run_ms=14999 sum_run_ms=25780';
  for (const [read, record] of [[reverseSnapshot, sample], [paintDetail, media]]) {
    assert.equal(read(record), record);
    assert.equal(read(record + ' private'), undefined);
    assert.equal(read(record.replace('ms=', 'ms=1234567')), undefined);
  }
  const channel = process.getBuiltinModule('node:diagnostics_channel').channel('child_process');
  const stop = observePaintProcesses();
  const signal = name => {
    const child = new EventEmitter();
    channel.publish({ process: child });
    child.spawnfile = '/private/' + name;
    child.emit('spawn');
    child.emit('close');
  };
  signal('ffmpeg');
  signal('ffprobe');
  signal('other');
  assert.deepEqual(stop().slice(0, 2), [1, 1]);
  signal('ffmpeg');
  assert.deepEqual(stop().slice(0, 2), [1, 1]);
});

import { readLauncherMain, observeLauncher, summary } from '../macos/signed-launcher-observer.mjs';

test('cold control observes Main without copying untrusted detail into release logs', () => {
  const win = {
    isDestroyed:()=>false,
    webContents:{
      getOSProcessId:()=>72,isDestroyed:()=>false,isLoadingMainFrame:()=>true,isCrashed:()=>false,
      getURL(){throw Error('never read page data');},
    },
  };
  const windows=[win];
  const electron={
    app:{getAppMetrics:()=>[
      {pid:71, name:'private', cpu:{cumulativeCPUUsage:2}, memory:{workingSetSize:23456}},
      {pid:72, name:'sensitive', cpu:{cumulativeCPUUsage:0.7}, memory:{workingSetSize:10240}},
    ]},
    BrowserWindow:{getAllWindows:()=>windows},
    ipcMain:{listenerCount:key=>key==='preload:ready'?1:9},
  };
  assert.equal(summary(readLauncherMain(electron)),
    'window=single urlMatch=na loading=yes crashed=no preloadListeners=1 cpuMs=700 rssMiB=10');
  windows.push(win);
  assert.equal(summary(readLauncherMain(electron)), 'window=unconfirmed');
  assert.equal(summary({single:true,frameLoading:'private',listeners:1e20,cpuSeconds:-1,workingKiB:Infinity}),
    'window=single urlMatch=na loading=na crashed=na preloadListeners=na cpuMs=na rssMiB=na');
});

test('the launcher observer does not retry, delay shutdown or emit late evidence',async()=>{
  const callbacks=[];
  const marks=[];
  let calls=0;
  let release;
  const stop=observeLauncher({
    evaluate:()=>{calls++;return new Promise(resolve=>{release=resolve;});},
  },line=>marks.push(line),(fn,ms)=>{callbacks.push({fn,ms});});
  assert.deepEqual(callbacks.map(item=>item.ms),[5000,11000]);
  for (const {fn} of callbacks) fn();
  assert.equal(calls,1);
  assert.match(marks[1],/^CLOCK signed-main pending ms=\d+$/);
  stop();
  release({single:true});
  await Promise.resolve();
  callbacks[0].fn();
  assert.equal(marks.length,2);
});

import { finishDesktop, imageObservers, mappedProcesses } from '../macos/signed-process-boundary.mjs';

test('calibrate executable mapping counts on this exact mount and hide OS details', () => {
  const samples = [
    {status:0,stdout:'48123\n48123\n48555\n'},
    {status:1,stdout:''},
    {status:0,stdout:'48555\n'},
    {status:1,stderr:'private'},
    {status:0,stdout:'private'},
    {status:0,stdout:'48123',signal:'SIGKILL'},
  ];
  const logs = [];
  const probe = imageObservers('/synthetic',48123, line=>logs.push(line),mount=>
    mappedProcesses(mount, (file, args, options)=>{
      assert.equal(file, '/usr/sbin/lsof');
      assert.deepEqual(args, ['-nP','-t','+w','-a','-d','txt','+f','--','/synthetic']);
      assert.equal(options.timeout,2000);
      return samples.shift();
    }));
  for (const phase of ['active','closed','scenarios','closed','closed','closed']) probe(phase);
  imageObservers('/synthetic',48123,line=>logs.push(line),()=>new Set())('active');
  assert.deepEqual(logs.map(line=>line.replace(/ ms=\d+$/,'')),[
    'CLOCK signed-image active mapped=2',
    'CLOCK signed-image closed mapped=0',
    'CLOCK signed-image scenarios mapped=1',
    'CLOCK signed-image closed mapped=na',
    'CLOCK signed-image closed mapped=na',
    'CLOCK signed-image closed mapped=na',
    'CLOCK signed-image active mapped=na',
  ]);
});

test('close acknowledgement is insufficient until the desktop process exits cleanly', async t=>{
  const child = new EventEmitter();
  const application={process:()=>child};
  const logs=[];
  const mark=line=>logs.push(line);
  const finish=finishDesktop(application,async()=>{},mark);
  await Promise.resolve();
  assert.equal(logs.length,0);
  child.exitCode=0;
  child.emit('exit');
  await finish;
  assert.match(logs.pop(),/^CLOCK signed-exit clean request=done ms=\d+$/);
  for(const [exitCode,signalCode] of [[1,null],[null,'SIGTERM']]){
    Object.assign(child,{exitCode,signalCode});
    await assert.rejects(finishDesktop(application,async()=>{},mark),/abnormally/);
    assert.match(logs.pop(),/^CLOCK signed-exit abnormal request=done ms=\d+$/);
  }
  child.signalCode=null;
  t.mock.timers.enable({apis:['setTimeout']});
  const killed=[];
  child.kill=signal=>killed.push(signal);
  const hung=finishDesktop(application,async()=>{},mark);
  await Promise.resolve();
  t.mock.timers.tick(5000);
  await assert.rejects(hung,/shutdown timed out/);
  assert.deepEqual(logs,['CLOCK signed-exit pending request=done ms=na']);
  assert.equal(child.listenerCount('exit'),0);
  assert.deepEqual(killed,['SIGKILL']);
  const stalled=finishDesktop(application,()=>new Promise(()=>{}),mark);
  child.exitCode=0;
  child.emit('exit');
  t.mock.timers.tick(5000);
  await assert.rejects(stalled,/shutdown timed out/);
  assert.match(logs.pop(),/^CLOCK signed-exit clean request=pending ms=\d+$/);
  await assert.rejects(finishDesktop(application,async()=>{ throw Error('private'); },mark),/request failed/);
  assert.match(logs.pop(),/^CLOCK signed-exit clean request=failed ms=\d+$/);
  assert.deepEqual(killed,['SIGKILL']);
});

test('two Main observations distinguish renderer replacement without exposing identities',async()=>{
  const callbacks=[];
  const logs=[];
  const url='file:///synthetic/index.html';
  const contents={id:32000,isDestroyed:()=>false,getURL:()=>url,isCrashed:()=>false,
    getOSProcessId:()=>45678,isLoadingMainFrame:()=>true};
  const win={id:12345,webContents:contents,isDestroyed:()=>false};
  const electron={BrowserWindow:{getAllWindows:()=>[win]},app:{getAppMetrics:()=>[]},
    ipcMain:{listenerCount:()=>0}};
  const stop=observeLauncher({evaluate:async(fn,value)=>fn(electron,value)},line=>logs.push(line),
    fn=>{callbacks.push(fn);},{url:()=>url});
  callbacks[0]();
  await Promise.resolve();
  contents.getOSProcessId=()=>56789;
  contents.getURL=()=>url+'#other';
  callbacks[1]();
  await Promise.resolve();
  stop();
  assert.match(logs[1],/urlMatch=yes loading=yes crashed=no preloadListeners=0/);
  assert.match(logs[3],/sameWindow=yes sameContents=yes sameRenderer=no/);
  assert.match(logs[4],/urlMatch=no/);
  assert.doesNotMatch(logs.join(' '),/synthetic|other|12345|32000|45678|56789/);
});

import {
  requestSummary, timingSummary, runControl, watchRequests, readTiming,
} from '../macos/signed-startup-evidence.mjs';

test('startup metrics never expose URLs, errors, or partial request histories as complete', async () => {
  const request = (type, end, error) => ({
    resourceType:()=>type, timing:()=>({responseEnd:end}), failure:()=>error,
    url:()=>{ throw Error('private'); },
  });
  const assets = [request('script',0), request('stylesheet',-1), request('script',-1,'private'),
    request('document',15), request('image',5)];
  assert.equal(requestSummary(assets),'observed=3 finished=1 pending=1 failed=1');
  assert.equal(requestSummary(Array(100).fill(assets[0])), 'requests=unknown');
  assert.equal(timingSummary({response:4,interactive:19.5,count:4,last:'private',dom:Infinity}),
    'documentMs=4 interactiveMs=20 assets=4 lastAssetMs=na domStartMs=na');
  const callbacks=[], log=[];
  let unblock;
  const stop=watchRequests({requests:()=>new Promise(resolve=>{unblock=resolve;})},
    line=>log.push(line),fn=>{callbacks.push(fn);});
  callbacks[0]();
  callbacks[1]();
  stop();
  unblock(assets);
  await Promise.resolve();
  assert.deepEqual(log, []);
});

class SyntheticDeadline extends Error {}
function control(overrides={}) {
  const calls=[];
  const failure=new SyntheticDeadline('private');
  const first=Object.assign(new EventEmitter(),{
    url:()=> 'file:///private/index.html', isClosed:()=>false,
    evaluate:async()=>{calls.push('timing');return {dom:15750,source:'private'};},
  });
  return {calls, failure, opts:{
    first, lastBatch:true, timeoutClass:SyntheticDeadline, observe:()=>()=>{},
    finish:async(_,step)=>{calls.push('open');step('launcher-existing');throw failure;},
    close:async()=>{calls.push('exit');return 0;},
    verifyImage:async()=>{calls.push('verify');}, mark:x=>calls.push(x), ...overrides,
  }};
}

test('a late DOM can only explain failure, never forgive it or replace the last five operations',async()=>{
  const {opts,calls}=control();
  const seen=[];
  await assert.rejects(runSignedSessions(async batch=>{
    const result=batch.at(-1)===scenarios.at(-1)?await runControl(opts):[];
    seen.push(...batch);
    return result;
  }), /Signed application E2E failed: signed-app-launch/);
  assert.deepEqual(seen,scenarios);
  assert.equal(calls.filter(x=>x==='open').length,1);
  assert.match(calls.join(' '),/FAIL signed-control dom-deadline timing CLOCK signed-navigation after=failure .*domStartMs=15750 exit verify$/);
  assert.doesNotMatch(calls.join(' '),/private|PASS/);
});

test('a failed session cannot proceed on uncertain identity, a crash, a later action, exit error or image change',async()=>{
  for(const bad of [
    {lastBatch:false},{observe:undefined},{close:async()=>undefined},{close:async()=>2},
    {close:async()=>{throw Error('exit');}},{verifyImage:async()=>{throw Error('changed');}},
    {finish:async(_,step)=>{step('launcher-existing');throw Error('protocol');}},
    ...['launcher-dom','launcher-commit','launcher-crash','launcher-js-error','launcher-script-failed','launcher-closed'].map(
      phase=>({finish:async(_,step)=>{step('launcher-existing');step(phase);throw new SyntheticDeadline();}})),
  ]){
    const {opts,calls}=control(bad);
    await assert.rejects(runControl(opts));
    assert.ok(!calls.includes('PASS signed-app-launch'));
  }
});

test('diagnostic failure cannot veto a successful first run, and a stuck renderer cannot postpone shutdown indefinitely',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {opts,calls}=control();
  opts.first.evaluate=()=>new Promise(()=>{});
  const result=runControl(opts);
  await Promise.resolve();
  assert.ok(calls.includes('FAIL signed-app-launch'));
  t.mock.timers.tick(4000);
  assert.deepEqual(await result,['signed-app-launch']);
  assert.ok(calls.includes('CLOCK signed-navigation after=failure timing=no-response'));
  opts.finish=async(_,step)=>step('launcher-dom');
  opts.first.evaluate=async()=>{throw Error('private');};
  assert.deepEqual(await runControl(opts),[]);
  assert.equal(calls.at(-1),'PASS signed-app-launch');
  assert.doesNotMatch(calls.join(' '),/private/);
});

import { documentSummary } from '../macos/signed-launcher-observer.mjs';

test('the last session cannot proceed after a new frame, exit or crash during failure diagnostics',async()=>{
  for (const event of ['crash','close','framenavigated','pageerror','url','requestfailed']) {
    const {opts,calls,failure}=control();
    opts.first.mainFrame=()=>opts.first;
    opts.first.evaluate=async()=>{
      if (event==='url') opts.first.url=()=> 'file:///different/index.html';
      else if (event==='requestfailed') opts.first.emit(event,{resourceType:()=> 'script'});
      else opts.first.emit(event,opts.first);
    };
    await assert.rejects(runControl(opts),e=>e===failure);
    assert.equal(opts.first.eventNames().length,0);
    assert.ok(!calls.includes('verify'));
  }
});

test('Main emits only observed first document times for this window',()=>{
  assert.equal(documentSummary({single:true,initial:{
    start:0,commit:118,bridge:125,dom:15678,loaded:17001,preloadError:'private',
    rejected:-10,gone:NaN,path:'private',
  }}),'startMs=0 commitMs=118 bridgeMs=125 domMs=15678 loadedMs=17001 rejectedMs=na preloadErrorMs=na goneMs=na');
  assert.equal(documentSummary({single:false,initial:{start:0}}),'initial=unavailable');
});

test('angle handoff observes the same initially blank Timeline after navigation', async () => {
  let reads = 0;
  const page = { url: () => ++reads > 1 ? 'file:///index.html#/timeline' : 'about:blank' };
  assert.equal(await getTimelineWindow({ windows: () => [page] }), page);
  assert.equal(reads, 2);
});

test('angle operation timeout fails only the active fixture and preserves the original checkpoint', async () => {
  const timers = [], marks = [], signals = [];
  let failures = 0;
  const child = new EventEmitter();
  Object.assign(child, { exitCode: null, signalCode: null, kill: signal => signals.push(signal) });
  const app = { process: () => child, close: async () => {
    child.exitCode = 0;
    child.emit('exit');
  } };
  const session = angleSession(() => app, {
    arm: (fire, ms) => {
      assert.equal(ms, 90000);
      timers.push(fire);
      return { unref() {} };
    },
    cancel() {},
    mark: phase => marks.push(phase),
    fail: () => failures++,
  });
  session.step('launch');
  session.step('export');
  timers[0]();
  assert.equal(failures, 0);
  timers[1]();
  assert.deepEqual(signals, ['SIGKILL']);
  assert.equal(failures, 1);
  session.failed();
  await session.close('final-close');
  timers[2]();
  assert.equal(failures, 1);
  assert.equal(marks.at(-1), 'angles-export');
  assert.equal(lastDocumentStep(marks.join('\n')), 'angles-export');
  assert.equal(lastDocumentStep('angles-fixture'), 'angles-fixture');
  assert.equal(lastDocumentStep('angles-unknown\nangles-save private'), undefined);
  assert.deepEqual(documentTimings('CLOCK angles-reopen ms=201\nCLOCK angles-save ms=42 path\nCLOCK angles-title ms=50\nCLOCK angles-review ms=1000000'), ['CLOCK angles-reopen ms=201']);
});

test('cold launcher separates local assets by last completion without leaking URLs', () => {
  const resource = (name, initiatorType, startTime, responseStart, responseEnd) => ({
    name, initiatorType, startTime, responseStart, responseEnd,
  });
  const timing = readTiming({
    getEntriesByName: name => [{startTime: name.endsWith('.entry') ? 20950 : 20960}],
    getEntriesByType: type => type === 'navigation'
      ? [{responseEnd: 1800, domInteractive: 5584, domContentLoadedEventStart: 21003}]
      : [
          resource('file:///private/app.js?secret=1', 'script', 5000, 0, 20939),
          resource('file:///private/vendor.js', 'link', 5234, 5240, 5410),
          resource('file:///private/style.css', 'link', 5010, 5030, 5050),
          resource('file:///private/icon.png', 'link', 21100, 21200, 21300),
          resource('https://invalid.example/private.js', 'script', 7, 8, 9),
          resource('private', 'script', 1, 2, 3),
          resource('https://www.youtube.com/iframe_api', 'script', 4, 5, 6),
        ],
  });
  assert.equal(timingSummary(timing),
    'documentMs=1800 interactiveMs=5584 assets=7 lastAssetMs=21300 domStartMs=21003 entryMs=20950 scheduledMs=20960 iframeApis=1' +
    ' jsCount=2 jsStartMs=5000 jsFirstMs=na jsEndMs=20939' +
    ' cssCount=1 cssStartMs=5010 cssFirstMs=5030 cssEndMs=5050');
  assert.doesNotMatch(JSON.stringify(timing), /private|secret/);
  assert.equal(readTiming({getEntriesByType: () => []}), undefined);
});
