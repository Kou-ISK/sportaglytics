import {saveStandalone,openStandalone} from './e2e-scvideo-standalone.mjs';
import { switchReviewTimeline, reviewClip, verifyAudioCopies, verifyExportTones } from './e2e-scvideo-muted-angles.mjs';
import { checkMovieFrames, editFixture, runningMovieGap, seekMovieEdits } from './e2e-scvideo-movie-edits.mjs';
// A synthetic native-shaped directory, not an assertion about Hudl's offset units.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';
import { expect } from 'playwright/test';
import {
  getElectronLaunchOptions,
  observeElectronErrors,
} from './e2e-electron-launch.mjs';
import { getTimelineWindow } from './e2e-angle-sync-workspace.mjs';
import {
  checkGapPixels,
  exerciseGapSeeks,
  observeRunningGap,
} from './e2e-multi-clip-gaps.mjs';
import { fixtureH264Encoder, primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath as hostFFmpeg, ffprobePath as hostFFprobe } from './media-tool-paths.mjs';

const installed = process.argv.includes('--require-installed');
if (installed) {
  assert.equal(process.platform, 'win32');
  assert.ok(process.env.E2E_APP_PATH, 'Installed Windows executable required');
}
const ffmpegPath = installed
  ? path.join(path.dirname(process.env.E2E_APP_PATH), 'resources', 'media-tools', 'ffmpeg.exe')
  : hostFFmpeg;

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sc-clock-'));
const source = path.join(root, 'Study.SCVideo');
const profile = path.join(root, 'profile');
const embedded = process.argv.includes('--movie-edits');
const muted = process.argv.includes('--muted-pair');
assert.ok(!muted || !embedded);
const observeGap = embedded ? runningMovieGap : observeRunningGap;
let app;
async function fixture() {
  const put = (file, value) =>
    fs.writeFile(path.join(source, file), JSON.stringify(value));
  if (embedded) await editFixture(source, ffmpegPath, fixtureH264Encoder);
  else for (const [i, names] of [
    ['A', 'B'],
    ['C', 'D'],
  ].entries()) {
    const stream = 'Video/Stream000' + i;
    await fs.mkdir(path.join(source, stream), { recursive: true });
    await put(stream + '/stream.json', {
      id: String(i),
      name: 'Camera ' + i,
      ...(muted ? { isAudioMuted: i === 1 } : {}),
      segments: names.map((n, j) => ({
        fileName: n + '.mp4',
        offset: j ? 2 : 999,
      })),
    });
    for (const [j, name] of names.entries()) {
      const k = i * 2 + j;
      const clock = [
        '00:00:00+0900',
        '00:00:06+0900',
        '00:00:01+09:00',
        '00:00:08+09:00',
      ][k];
      execFileSync(ffmpegPath, [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=' +
          ['red', 'blue', 'green', 'yellow'][k] +
          ':s=160x90:r=' +
          (i ? 50 : 25) +
          ':d=6',
        ...(muted ? ['-f', 'lavfi', '-i', 'sine=frequency=' + (i ? 880 : 440) + ':sample_rate=48000:duration=6', '-c:a', 'aac'] : []),
        '-c:v',
        fixtureH264Encoder,
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        'use_metadata_tags',
        '-metadata',
        'com.apple.quicktime.creationdate=2026-02-01T' + clock,
        path.join(source, stream, name + '.mp4'),
      ]);
    }
  }
  await put('Video/video.json', { id: 'clock' });
  await put('Match.SCTimeline', {
    timeline: {
      uniqueId: 'match',
      rows: [
        {
          rowNum: 0,
          uniqueId: 'row',
          name: 'Review',
          color: '#123456',
          instances: [
            {
              uniqueId: 'cross',
              startTime: 4.5,
              endTime: 9.25,
              notes: 'initial',
              labels: [{ group: 'Area', name: 'Near' }],
            },
          ],
        },
      ],
    },
  });
  if (muted) await put('Other.SCTimeline', {
    timeline: { uniqueId:'alternate', rows: [{
      rowNum:0, uniqueId:'other-row', name:'Other', color:'#332211',
      instances:[{uniqueId:'other', startTime:2, endTime:3, notes:'unchanged', labels:[]}],
    }] },
  });
}
async function original() {
  const files = await fs.readdir(source, { recursive: true });
  return Promise.all(
    files.sort().map(async (name) => {
      const file = path.join(source, name);
      return [
        name,
        (await fs.stat(file)).isFile() ? await fs.readFile(file) : null,
      ];
    }),
  );
}
async function launch(first) {
  app = await electron.launch(getElectronLaunchOptions(profile));
  observeElectronErrors(app);
  if (installed) {
    const actual = await app.evaluate(({ app }) => ({
      packaged: app.isPackaged, exe: process.execPath,
    }));
    assert.equal(actual.packaged, true);
    assert.equal(await fs.realpath(actual.exe), await fs.realpath(process.env.E2E_APP_PATH));
    console.log('Verified installed Windows SCVideo executable', first ? 'first' : 'cold');
  }
  const page = await app.firstWindow();
  await page.waitForURL((url) => url.href !== 'about:blank', {
    waitUntil: 'domcontentloaded',
  });
  await page.evaluate(() =>
    localStorage.setItem('sportaglytics-onboarding-completed', 'true'),
  );
  await page.reload();
  await page.getByText('新しいパッケージを作成', { exact: true }).waitFor();
  await app.evaluate(async ({ Menu, BrowserWindow, dialog }, { input, other }) => {
    globalThis.choices = [];
    dialog.showOpenDialog = async (...args) => {
      if (args.at(-1).title === '読み込むSportscodeタイムラインを選択') {
        globalThis.choices.push('timeline');
        return { canceled: false, filePaths: [other] };
      }
      return { canceled: false, filePaths: [input] };
    };
    const prior = dialog.showMessageBox;
    globalThis.clockPrompts = [];
    dialog.showMessageBox = async (...args) => {
      const opts = args.at(-1);
      if (opts.message === 'ミュート指定のある映像をどう開きますか？') {
        globalThis.choices.push(opts.detail);
        return { response: opts.buttons.indexOf('対象を無音にして開く') };
      }
      if (opts.message !== '分割映像を撮影日時で配置しますか？')
        return prior(...args);
      globalThis.clockPrompts.push(opts.detail);
      return { response: opts.buttons.indexOf('日時で配置して開く') };
    };
    const menu = Menu.getApplicationMenu().getMenuItemById('open-document');
    await menu.click(
      menu,
      BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0],
    );
  }, {input:source, other:path.join(source,'Other.SCTimeline')});
  await page.waitForFunction(
    () => document.querySelector('#video_0 video')?.readyState >= 2,
  );
  const prompts = await app.evaluate(() => globalThis.clockPrompts);
  assert.equal(prompts.length, first && !embedded ? 1 : 0);
  if (first && !embedded)
    assert.match(
      prompts[0],
      /2026-01-31T15:00:00.000Z[\s\S]*0〜6秒、6〜12秒[\s\S]*1〜7秒、8〜14秒/,
    );
  const timeline = await getTimelineWindow(app);
  const choices = await app.evaluate(() => globalThis.choices);
  if (first && muted) {
    assert.equal(choices.length,2);
    assert.equal(choices[0],'timeline');
    assert.match(choices[1], /Stream0001.*Camera 1/);
    assert.doesNotMatch(choices[1], /Stream0000/);
  } else assert.deepEqual(choices, []);
  if (muted) await switchReviewTimeline(page,timeline,first);
  const item = timeline.getByTestId('timeline-instance-cross');
  await item.waitFor();
  return { page, timeline, item };
}
try {
  await fixture();
  const before = await original();
  const first = await launch(true);
  console.log(embedded ? 'SCVideo automatic edit-list Open passed' : 'SCVideo confirmed dates and File Open passed');
  await first.page.getByRole('button', { name: '再生', exact: true }).click();
  await first.page.waitForFunction((name) =>
    document.querySelector('#video_1 video')?.currentSrc.endsWith(name),
    embedded ? 'part-1.mp4' : 'C.mp4',
  );
  await observeGap(first.page);
  await first.page.waitForFunction((name) => {
    const v = document.querySelector('#video_1 video');
    return v?.currentSrc.endsWith(name) && v.currentTime > 0.3 && !v.paused;
  }, embedded ? 'part-2.mp4' : 'D.mp4');
  await first.page
    .getByRole('button', { name: '一時停止', exact: true })
    .click();
  if (embedded) await seekMovieEdits(first.page, first.timeline);
  else await exerciseGapSeeks(first.page, first.timeline, 'Shift+2');
  console.log('SCVideo playback, gap seeks and switch passed');
  await first.item.click();
  await first.timeline.keyboard.press('Enter');
  await first.timeline.getByLabel('ノート').fill('checked');
  await first.timeline
    .getByRole('button', { name: '保存', exact: true })
    .click();
  await first.timeline.keyboard.press(primaryModifier + '+s');
  const store = path.join(
    await app.evaluate(({ app }) => app.getPath('userData')),
    'native-video-packages',
  );
  const working = async () => {
    const files = (await fs.readdir(store, { recursive: true })).filter(
      (f) => path.basename(f) === 'timeline.json',
    );
    assert.equal(files.length, 1);
    return path.join(store, files[0]);
  };
  const file = await working();
  const read = async () => {
    const saved = JSON.parse(await fs.readFile(file, 'utf8'));
    return muted ? reviewClip(saved) : saved.instances[0];
  };
  await expect.poll(async () => (await read()).memo).toBe('checked');
  await app.close();
  const second = await launch(false);
  console.log('SCVideo memo save and cold Open passed');
  assert.equal(await working(), file);
  const item = await read();
  assert.deepEqual(
    [item.id, item.startTime, item.endTime, item.memo],
    ['cross', 4.5, 9.25, 'checked'],
  );
  assert.ok(item.labels.some((l) => l.name === 'Near' && l.group === 'Area'));
  await second.item.dblclick();
  await observeGap(second.page);
  await second.page.waitForFunction((name) => {
    const v = document.querySelector('#video_1 video');
    return (
      v?.currentSrc.endsWith(name) && v.readyState >= 2 && v.currentTime > 0
    );
  }, embedded ? 'part-2.mp4' : 'D.mp4');
  await second.page
    .getByRole('button', { name: '再生', exact: true })
    .waitFor();
  const dir = path.dirname(file);
  const { angles, sportscodeImport } = JSON.parse(
    await fs.readFile(path.join(dir, '.metadata/config.json'), 'utf8'),
  );
  assert.equal(sportscodeImport.alignment.basis,
    embedded ? 'quicktime-empty-edits' : 'confirmed-quicktime-content-date');
  assert.deepEqual(
    angles.map((a) =>
      a.clips.map((c) => [c.timelineStartSeconds, c.gapBeforeSeconds]),
    ),
    [
      embedded ? [[0,0]] : [
        [0, 0],
        [6, 0],
      ],
      [
        [1, 1],
        [8, 1],
      ],
    ],
  );
  if (embedded) {
    const parts = angles[1].clips.map(c => path.join(dir, c.relativePath));
    checkMovieFrames(ffmpegPath, path.join(source, 'Video', 'Stream0001', 'secondary.mp4'), parts);
    console.log('PASS SCVideo 300 source frames match both working clips in order');
  }
  if (muted) await verifyAudioCopies({
    ffmpeg:ffmpegPath, ffprobe:installed ? path.join(path.dirname(ffmpegPath),'ffprobe.exe') : hostFFprobe,
    dir,source,angles,provenance:sportscodeImport,
  });
  const out = path.join(root, 'output');
  await fs.mkdir(out);
  const result = await second.page.evaluate(
    ({ paths, out }) =>
      window.electronAPI.exportClipsWithOverlay({
        sourcePath: paths[0],
        sourcePath2: paths[1],
        mode: 'dual',
        angleOption: 'multi',
        exportMode: 'perInstance',
        outputDir: out,
        outputFileName: 'segments',
        clips: [
          { id: 'segments', actionName: 'segments', startTime: 0, endTime: 12 },
        ],
        overlay: {
          enabled: false,
          showActionName: false,
          showActionIndex: false,
          showLabels: false,
          showMemo: false,
        },
      }),
    { paths: angles.map((a) => path.join(dir, a.clips[0].relativePath)), out },
  );
  assert.equal(result?.success, true, result?.error);
  const files = (await fs.readdir(out)).filter((f) => f.endsWith('.mp4'));
  assert.equal(files.length, 1);
  checkGapPixels(ffmpegPath, path.join(out, files[0]));
  if (muted) verifyExportTones(ffmpegPath, path.join(out, files[0]));
  const standalone = muted ? await saveStandalone({
    app,root,second,ffmpeg:ffmpegPath,
    ffprobe:installed ? path.join(path.dirname(ffmpegPath),'ffprobe.exe') : hostFFprobe,
  }) : null;
  await app.close();
  app = undefined;
  if (standalone) await openStandalone(root,standalone,dir);
  assert.deepEqual(await original(), before);
  console.log(
    embedded ? 'PASS automatic SCVideo, empty edits, angle switch, note, cold review, labels, dual pixels, original bytes' : 'PASS split SCVideo Open, confirmed content dates, secondary gap/switch, edit, cold review, dual MP4 pixels, original bytes',
  );
} finally {
  await app?.close().catch(() => {});
  await fs.rm(root, { recursive: true, force: true });
}
