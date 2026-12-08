import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { primaryModifier } from './e2e-platform.mjs';
import { ffmpegPath, ffprobePath } from './media-tool-paths.mjs';

const work = await fs.realpath(await fs.mkdtemp(
  path.join(os.tmpdir(), 'sportaglytics-first-run-'),
));
const folder = path.join(work, "Migration.stpl");
const file = path.join(folder, "playlist.json");
const output = path.join(work, "exports");
await fs.mkdir(folder);
await fs.mkdir(output);
let app;
let phase = 'first launch';
let launchTrace;
const onboardingComplete = () =>
  localStorage.getItem('sportaglytics-onboarding-completed') === 'true';
const launch = async (executable, version) => {
  assert.ok(executable, 'Signed DMG executable required');
  process.env.E2E_APP_PATH = executable;
  const trace = { events: [], stderr: [] };
  launchTrace = trace;
  const record = (list, value) => {
    if (list.length >= 16) list.shift();
    list.push(value);
  };
  const application = await electron.launch({
    ...getElectronLaunchOptions(
      path.join(work, 'profile'),
      process.platform === 'linux' && process.env.E2E_CLOUD_LINUX === '1'
        ? ['--no-sandbox', '--disable-gpu']
        : [],
    ),
    timeout: 120000,
  });
  trace.child = application.process();
  trace.child?.stderr?.on('data', (buffer) => {
    // Preserve only diagnostic categories, never raw paths, tokens or content.
    const rules = [
      ['crash', /crashpad|crash report|segmentation fault|fatal/i],
      ['navigation', /navigation|execution context.*destroyed/i],
      [
        'child process',
        /resource temporarily unavailable|posix_spawn|failed to launch|sandbox/i,
      ],
      ['graphics', /GPU process.*(crash|exit)|AppleM2ScalerParavirtDriver/i],
      ['signing', /code signature|library validation|notari[sz]/i],
    ];
    const message = String(buffer).slice(0, 4096);
    for (const [kind, matches] of rules) {
      if (matches.test(message)) record(trace.stderr, kind);
    }
  });
  const watched = new WeakSet();
  const watch = (page) => {
    if (watched.has(page)) return;
    watched.add(page);
    page.setDefaultTimeout(30000);
    for (const event of ['close', 'crash', 'domcontentloaded', 'load']) {
      page.on(event, () => record(trace.events, event));
    }
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame())
        record(trace.events, 'main-frame navigation');
    });
  };
  application.on('window', watch);
  application.windows().forEach(watch);
  try {
    const identity = await application.evaluate(({ app }) => ({
      version: app.getVersion(), executable: process.execPath,
      userData: app.getPath('userData'),
    }));
    assert.equal(identity.version, version);
    assert.equal(await fs.realpath(identity.executable), await fs.realpath(executable));
    assert.equal(await fs.realpath(identity.userData), await fs.realpath(path.join(work, 'profile')));
    console.log('Verified isolated signed app version ' + version);
  } catch (error) {
    await application.close().catch(() => {});
    throw error;
  }
  return application;
};
const source = path.join(work, 'synthetic.mp4');
execFileSync(ffmpegPath, ['-v','error','-f','lavfi','-i','color=blue:s=320x180:r=30',
  '-t','3','-c:v','libx264','-pix_fmt','yuv420p',source]);
const ids = Array.from({length: 18}, (_, i) => 'R' + (i + 1));
const expected = [ids[1], ids[0], ...ids.slice(2)];
const clipTestId = (id) => 'organizer-clip-' + id;
const rows = ids.map((id, order) => ({ id, name: 'Row ' + id, enabled: true, order }));
const items = ids.map((rowId, presentationOrder) => ({
  id: rowId, rowId, actionName: 'Clip ' + rowId, presentationOrder,
  timelineItemId: null, startTime: 0, endTime: 2, addedAt: 1, videoSource: source,
}));
await fs.writeFile(file, JSON.stringify({
  id: 'migration', name: 'Migration', type: 'reference', createdAt: 1, updatedAt: 1, rows, items,
}));
const sortIds = (doc) => [...doc.rows].sort((a, b) => a.order - b.order).map((r) => r.id);
const open = async (firstRun) => {
  const main = await app.firstWindow();
  if (firstRun) {
    const skip = main.getByRole('button', {name: 'スキップ', exact: true});
    // Activate the focused onboarding control with the keyboard. The runner's
    // synthetic pointer previously stalled during the click on the mounted app.
    const focused = await app.browserWindow(main);
    await focused.evaluate((win) => { if (!win.isDestroyed()) win.focus(); });
    await skip.waitFor({state: 'visible'});
    await skip.focus();
    await skip.press('Enter');
  }
  await main.waitForFunction(onboardingComplete);
  phase = firstRun ? 'old native File > Open' : 'candidate native File > Open';
  await main.getByRole('button',{name:'パッケージを開く',exact:true}).waitFor();
  const owner = await app.browserWindow(main);
  const menuDeadline = Date.now() + 15000;
  let menuReady = false;
  while (Date.now() < menuDeadline && !menuReady) {
    menuReady = await app.evaluate(({ Menu }) => !!Menu.getApplicationMenu()?.getMenuItemById('open-playlist-file'));
    if (!menuReady) await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(menuReady, 'native File > Open menu not registered');
  const ownerId = await owner.evaluate(w => w.id);
  await app.evaluate(({ app, Menu, BrowserWindow, dialog }, {ownerId, folder, output}) => {
    app.focus({ steal: true });
    const owner = BrowserWindow.fromId(ownerId);
    if (!owner || owner.isDestroyed()) throw new Error('Native menu owner missing');
    owner.focus();
    globalThis.__migrationPicker = [];
    globalThis.__migrationErrors = [];
    dialog.showMessageBox = async (...args) => {
      const options = args.at(-1);
      globalThis.__migrationErrors.push({
        title: options.title || options.type || 'unknown',
        detail: String(options.detail || '').replaceAll(folder, '<fixture>'),
      });
      return { response: 0, checkboxChecked: false };
    };
    dialog.showOpenDialog = async (...args) => {
      const options = args.at(-1);
      const playlist = options.filters?.some(({ extensions }) => extensions?.includes('stpl'));
      globalThis.__migrationPicker.push({title: options.title, ownerId: args[0]?.id,
        properties: options.properties, playlist});
      return { canceled: false, filePaths: [playlist ? folder : output] };
    };
    const item = Menu.getApplicationMenu()?.getMenuItemById('open-playlist-file');
    if (!item) throw new Error('Missing native playlist-open menu');
    item.click(item, owner, {});
  }, {ownerId, folder, output});
  let page;
  let observed;
  const deadline = Date.now() + 25000;
  do {
    observed = await app.evaluate(({ BrowserWindow }) => ({
      picker: globalThis.__migrationPicker, errors: globalThis.__migrationErrors,
      windows: BrowserWindow.getAllWindows().map(w => ({
        id: w.id, route: w.webContents.getURL().split('#')[1]?.split('?')[0],
      })),
    }));
    page = app.windows().find(w => w.url().split('#')[1]?.split('?')[0] === '/playlist');
    if (!page && !observed.errors.length) await new Promise(r => setTimeout(r, 150));
  } while (!page && !observed.errors.length && Date.now() < deadline);
  console.log('Native playlist menu and window:', JSON.stringify(observed));
  assert.ok(observed.picker.some(p => p.playlist && p.ownerId === ownerId && p.properties?.includes('openDirectory')),
    'native playlist picker did not target its owning window');
  assert.deepEqual(observed.errors, []);
  assert.ok(page, 'native menu did not open the playlist renderer');
  try {
    await page.waitForFunction(() => [...document.querySelectorAll('video')].some(
      v => v.readyState >= 2 && v.videoWidth > 0), undefined, {timeout: 35000});
    await page.getByRole('button',{name:'Organizer',exact:true}).click();
    await page.getByTestId('organizer-row-R1').waitFor({state:'attached'});
    await page.getByTestId(clipTestId(ids[0])).waitFor({state:'visible'});
  } catch (error) {
    console.error('Playlist hydration diagnostics', await app.evaluate(() => ({
      picker: globalThis.__migrationPicker, errors: globalThis.__migrationErrors,
    })), await page.evaluate(() => ({
      hash: location.hash.split('?')[0],
      rows: Array.from(document.querySelectorAll('[data-testid^="organizer-row-"]')).slice(0,3).map(el => el.dataset.testid),
      videos: Array.from(document.querySelectorAll('video')).map(el => ({ready:el.readyState,width:el.videoWidth})),
    })));
    throw error;
  }
  return page;
};
const waitOrder = async (page, order) => page.waitForFunction((ids) =>
  [...document.querySelectorAll('[data-testid^="organizer-row-"]')].map(
    r => r.dataset.testid.slice('organizer-row-'.length)).join(',') === ids.join(','), order);
const command = async (page,id,name) => {
  await page.getByTestId('organizer-row-' + id).getByRole('button',{name:/の行操作/}).click();
  await page.getByRole('menuitem',{name,exact:true}).click();
};
const normalClose = async (page) => {
  const closed = page.waitForEvent('close');
  const win = await app.browserWindow(page);
  await win.evaluate(w => w.close());
  await closed;
};
let succeeded = false;
try {
  app = await launch(process.env.OLD_SIGNED_APP, '0.27.0');
  let page = await open(true);
  await command(page,'R2','行を上へ');
  await waitOrder(page, expected);
  await page.keyboard.press(primaryModifier + '+s');
  let persisted = false;
  for (let i = 0; i < 150; i++) {
    const doc = JSON.parse(await fs.readFile(file,'utf8'));
    if (sortIds(doc).join(',') === expected.join(',') && await app.evaluate(({ app: a }, folder) => {
      const require = process.getBuiltinModule('module').createRequire(a.getAppPath() + '/package.json');
      const { getPlaylistWindows } = require('./build/electron/src/playlistWindow/state.js');
      return [...getPlaylistWindows().values()].some(w => w.filePath === folder && !w.isDirty);
    }, folder)) { persisted = true; break; }
    await new Promise(r => setTimeout(r,100));
  }
  assert.ok(persisted, 'public v0.27.0 persisted the reordered playlist');
  await normalClose(page);
  await app.close();
  app = undefined;
  console.log('Old native File > Open, reorder and durable save passed');
  phase = 'candidate mount and reopen';
  // Replace a copy at the same install location without touching any real app or profile.
  const root = await fs.realpath(process.env.MIGRATION_INSTALL_ROOT);
  const bundle = 'SporTagLytics.app';
  const installed = path.join(root, 'installed', bundle);
  const staged = path.join(root, 'replacement', bundle);
  const retired = path.join(root, 'retired', bundle);
  assert.equal(await fs.realpath(installed), installed);
  assert.equal(await fs.realpath(staged), staged);
  const nestedApp = executable => path.resolve(executable, '../../..');
  assert.equal(nestedApp(process.env.OLD_SIGNED_APP), installed);
  assert.equal(nestedApp(process.env.MIGRATION_STAGED_APP), staged);
  assert.equal(process.env.OLD_SIGNED_APP, process.env.NEW_SIGNED_APP);
  await fs.rename(installed, retired);
  execFileSync('/usr/bin/ditto', [staged, installed], { stdio: 'inherit' });
  const verifiedVersion = execFileSync('/usr/libexec/PlistBuddy',
    ['-c', 'Print :CFBundleShortVersionString', path.join(installed, 'Contents/Info.plist')],
    { encoding: 'utf8' }).trim();
  assert.equal(verifiedVersion, '0.29.0');
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', installed], { stdio: 'inherit' });
  execFileSync('/usr/bin/xcrun', ['stapler', 'validate', installed], { stdio: 'inherit' });
  execFileSync('/usr/sbin/spctl', ['--assess', '--type', 'execute', '-vv', installed], { stdio: 'inherit' });
  app = await launch(process.env.NEW_SIGNED_APP, '0.29.0');
  page = await open(false);
  await waitOrder(page,expected);
  phase = 'minimum viewport and wheel input';
  await page.getByTestId(clipTestId(ids[1])).dblclick();
  await page.waitForFunction(() => [...document.querySelectorAll('video')].some(v => v.videoWidth > 0 && v.readyState >= 2));
  const native = await app.browserWindow(page);
  const [w,h] = await native.evaluate(win => {
    win.setSize(...win.getMinimumSize());
    return win.getContentSize();
  });
  await page.waitForFunction(([w,h]) => Math.abs(innerWidth-w)<=1 && Math.abs(innerHeight-h)<=1,[w,h]);
  const organizer = page.getByTestId('playlist-organizer');
  const before = await organizer.evaluate(el => ({
    max: el.scrollHeight - el.clientHeight, top: el.scrollTop, y: el.getBoundingClientRect().y,
    bottom: el.getBoundingClientRect().bottom, header: el.firstElementChild.firstElementChild.getBoundingClientRect().y,
  }));
  assert.ok(before.max > 38 && before.bottom <= h+1);
  const box = await organizer.boundingBox();
  assert.ok(box && box.height >= 90);
  await page.mouse.move(box.x + 100, box.y + 72);
  await page.mouse.wheel(0, Math.ceil(before.max) + 150);
  await page.waitForFunction((lastId) => {
    const el = document.querySelector('[data-testid="playlist-organizer"]');
    const last = el.querySelector('[data-testid="organizer-row-' + lastId + '"]');
    const frame = el.getBoundingClientRect();
    const header = el.firstElementChild.firstElementChild.getBoundingClientRect();
    const row = last.getBoundingClientRect();
    return el.scrollTop > 0 && row.bottom <= frame.bottom + 1 && row.top >= header.bottom - 1;
  }, ids.at(-1));
  const after = await organizer.evaluate(el => ({
    top: el.scrollTop, header: el.firstElementChild.firstElementChild.getBoundingClientRect().y,
    video: Math.max(0, ...[...document.querySelectorAll('video')].filter(v => v.videoWidth > 0).map(v => {
      const b = v.getBoundingClientRect();
      return Math.min(b.height, b.width * v.videoHeight / v.videoWidth, innerHeight - b.top);
    })),
  }));
  assert.ok(after.top > before.top);
  assert.ok(Math.abs(after.header - before.header) <= 1);
  assert.ok(after.video >= 96, 'media remains visible after real wheel scroll');
  console.log('Verified reordered rows and native minimum viewport', JSON.stringify({w,h,before,after}));
  phase = 'last row playback and MP4 export';
  await command(page,ids.at(-1),'この行を再生');
  await page.waitForFunction(() => [...document.querySelectorAll('video')].some(
    v => v.videoWidth > 0 && !v.paused && v.currentTime > 0.12));
  await command(page,ids.at(-1),'この行を MP4 に書き出す');
  const dialog = page.getByRole('dialog',{name:'プレイリストのMP4書き出し',exact:true});
  await dialog.getByLabel('ファイル名 (拡張子不要)').fill('migration-row');
  await dialog.getByRole('radio',{name:'含めない',exact:true}).check();
  const pending = app.waitForEvent('window');
  await dialog.getByRole('button',{name:'書き出す',exact:true}).click();
  const progress = await pending;
  await progress.getByText('書き出し完了',{exact:true}).waitFor({timeout:90000});
  const files = (await fs.readdir(output)).filter(f => f.startsWith('migration-row') && f.endsWith('.mp4'));
  assert.equal(files.length,1);
  const info = JSON.parse(execFileSync(ffprobePath,['-v','error','-show_format','-show_streams','-of','json',path.join(output,files[0])]));
  assert.ok(info.streams.some(s => s.codec_type === 'video'));
  assert.ok(Math.abs(Number(info.format.duration)-2)<0.25);
  assert.deepEqual(sortIds(JSON.parse(await fs.readFile(file,'utf8'))),expected);
  console.log('Signed playlist migration, lowest row playback and two-second MP4 verified');
  succeeded = true;
} catch(error) {
  console.error('Signed playlist verification failed at ' + phase, error, launchTrace?.events,launchTrace?.stderr);
  throw error;
} finally {
  if (app) {
    // Keep diagnostics even if the temporary Electron app leaves a modal or a
    // partially loaded renderer open. This is the isolated test child only.
    const child = app.process();
    const deadline = setTimeout(() => child?.kill('SIGKILL'), 8000);
    try { await app.close().catch(() => {}); }
    finally { clearTimeout(deadline); }
  }
  if (succeeded) await fs.rm(work,{recursive:true,force:true});
}
