import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeSync } from 'node:fs';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { getElectronLaunchOptions } from './e2e-electron-launch.mjs';
import { assignRecordingKeys } from './e2e-code-window-recording-keys.mjs';

const signed = process.argv.includes('--signed-upgrade');
const sourceComparison = process.argv.includes('--public-baseline-source');
if (signed && sourceComparison) throw Error('Choose one migration target');
const report = (phase) =>
  signed || sourceComparison ? writeSync(3, phase + '\n') : console.log(phase);
const root = await fs.mkdtemp(path.join(tmpdir(), 'stg-v3-upgrade-'));
const profile = path.join(root, 'profile');
const pkg = path.join(root, 'Synthetic-first-run.stpkg');
const timelineFile = path.join(pkg, 'timeline.json');
const input = path.join(root, 'Starter.stcw');
const manual = path.join(root, 'Manual.stcw');
const resaved = path.join(root, 'Resaved.stcw');
const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const timeline = (name, start) => ({
  name,
  document: {
    version: 2,
    rows: [{ id: 'row-' + name, name, color: '#123456' }],
    instances: [
      {
        id: 'clip-' + name,
        actionName: name,
        startTime: start,
        endTime: start + 2,
        labels: [{ group: 'Original', name }],
        memo: name,
      },
    ],
  },
});
const expected = {
  version: 3,
  active: 'One',
  timelines: [timeline('One', 1.25), timeline('Two', 6.5)],
};
const label = { group: 'Result', name: 'Confirmed' };
const button = { x: 0, y: 0, width: 140, height: 36 };
const starter = {
  version: 1,
  layout: {
    id: 'manual',
    name: 'Manual keys',
    canvasWidth: 500,
    canvasHeight: 240,
    buttons: [
      { ...button, id: 'code', type: 'action', name: 'Manual code' },
      {
        ...button,
        x: 160,
        id: 'label',
        type: 'label',
        name: label.group,
        labelValue: label.name,
      },
    ],
  },
};
let app;
let phase = '';
let visit = '';
const checkpoint = (name) => {
  phase = visit + '-' + name;
  report('STEP ' + phase);
};

async function openPackage(baseline, firstLaunch = false) {
  const packaged = signed || (sourceComparison && baseline);
  if (packaged) {
    assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
    assert.equal(process.platform, 'darwin');
    assert.equal(process.arch, 'arm64');
    process.env.E2E_APP_PATH = path.join(
      await fs.realpath(process.env.RUNNER_TEMP),
      baseline ? 'release-031/baseline' : 'release-upgrade/installed',
      'SporTagLytics.app/Contents/MacOS/SporTagLytics',
    );
  }
  if (sourceComparison && !baseline) delete process.env.E2E_APP_PATH;
  checkpoint('launch');
  const options = getElectronLaunchOptions(profile);
  if (!packaged && baseline && process.env.E2E_PREVIOUS_SOURCE)
    options.args[0] = await fs.realpath(process.env.E2E_PREVIOUS_SOURCE);
  app = await electron.launch(options);
  checkpoint('identity');
  const identity = await app.evaluate(({ app }) => ({
    version: app.getVersion(),
    packaged: app.isPackaged,
    exe: process.execPath,
    profile: app.getPath('userData'),
    session: app.getPath('sessionData'),
  }));
  for (const directory of [identity.profile, identity.session])
    assert.equal(await fs.realpath(directory), await fs.realpath(profile));
  assert.equal(
    identity.version,
    baseline
      ? '0.31.0'
      : signed
        ? process.env.RELEASE_VERSION
        : (await read('package.json')).version,
  );
  if (packaged) {
    assert.equal(identity.packaged, true);
    assert.equal(
      await fs.realpath(identity.exe),
      await fs.realpath(process.env.E2E_APP_PATH),
    );
  }
  checkpoint('onboarding');
  const main = await app.firstWindow();
  const skip = main.getByRole('button', { name: 'スキップ', exact: true });
  if (firstLaunch) await skip.click();
  await main.waitForFunction(
    () => localStorage.getItem('sportaglytics-onboarding-completed') === 'true',
  );
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [folder],
    });
  }, pkg);
  checkpoint('package-open');
  const timelineWindow = app.waitForEvent('window', {
    predicate: async (p) => {
      await p.waitForLoadState('domcontentloaded');
      return p.url().endsWith('#/timeline');
    },
  });
  await main
    .getByRole('button', { name: 'パッケージを開く', exact: true })
    .click();
  const page = await timelineWindow;
  checkpoint('timeline-ready');
  await page.getByTestId('timeline-instance-clip-' + expected.active).waitFor();
  await main
    .getByRole('combobox', { name: '表示するタイムライン' })
    .filter({ hasText: expected.active })
    .waitFor();
  assert.deepEqual(await read(timelineFile), expected);
  return { main, page };
}

async function openWindow(file, saveAs) {
  await app.evaluate(
    ({ dialog }, [file, saveAs]) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [file],
      });
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: saveAs,
      });
    },
    [file, saveAs],
  );
  checkpoint('open-code-window');
  const isCodeWindow = (page) => page.url().endsWith('#/coding-panel');
  const existing = app.windows().find(isCodeWindow);
  const opened =
    existing ??
    app.waitForEvent('window', {
      predicate: async (page) => {
        await page.waitForLoadState('domcontentloaded');
        return isCodeWindow(page);
      },
    });
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click(),
  );
  const code = await opened;
  checkpoint('code-document-ready');
  await code
    .getByText((await read(file)).layout.name, { exact: true })
    .waitFor();
  await code.locator('[data-code-window-button="label"]').waitFor();
  return code;
}

async function untilSaved(file, predicate) {
  const deadline = Date.now() + 15000;
  do {
    try {
      const value = await read(file);
      if (predicate(value)) return value;
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError))
        throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  } while (Date.now() < deadline);
  throw Error('Document save was not observed');
}

async function switchAndLabel({ main, page }, code, name) {
  checkpoint('select-timeline');
  await main.getByRole('combobox', { name: '表示するタイムライン' }).click();
  await main.getByRole('option', { name, exact: true }).click();
  await page.getByTestId('timeline-instance-clip-' + name).click();
  await code.getByRole('button', { name: 'ラベル', exact: true }).click();
  checkpoint('apply-assigned-key');
  const native = await app.browserWindow(code);
  await native.evaluate((win) => win.focus());
  await code.waitForFunction(() => document.hasFocus());
  assert.equal(await native.evaluate((win) => win.isFocused()), true);
  await code.keyboard.press('Shift+C');
  checkpoint('read-saved-label');
  const saved = await untilSaved(
    timelineFile,
    (set) =>
      set.active === name &&
      set.timelines
        .find((entry) => entry.name === name)
        ?.document.instances[0].labels.some((l) => l.name === label.name),
  );
  expected.active = name;
  expected.timelines
    .find((entry) => entry.name === name)
    .document.instances[0].labels.push(label);
  assert.deepEqual(saved, expected);
}

async function quit() {
  if (!app) return;
  await app.close();
  app = undefined;
}

try {
  execFileSync(process.env.PYTHON ?? 'python3', [
    '-m',
    'zipfile',
    '-e',
    'samples/synthetic-first-run.stpkg.zip',
    root,
  ]);
  await fs.writeFile(timelineFile, JSON.stringify(expected));
  await fs.writeFile(input, JSON.stringify(starter));
  report('START previous-v3-save');
  visit = 'baseline-first';
  const previous = await openPackage(true, true);
  const previousCode = await openWindow(input, manual);
  checkpoint('edit-code-window');
  await previousCode.getByRole('button', { name: '編集', exact: true }).click();
  if (process.env.BASELINE_INPUT_TEST === 'window') {
    const observeButtons = async (stage) => {
      const evidence = await previousCode.evaluate(() => {
        const rectangles = [...document.querySelectorAll('[data-code-window-button]')].map(button => {
          const rect = button.getBoundingClientRect();
          const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          return {
            fixture: ['code', 'label'].includes(button.dataset.codeWindowButton) ? button.dataset.codeWindowButton : 'other',
            box: [rect.x, rect.y, rect.width, rect.height].map(Math.round),
            hit: !!target && button.contains(target),
            hitTag: target?.tagName || 'none',
            hitRole: ['button','dialog','toolbar','tooltip','tab'].find(role => target?.closest('[role="'+role+'"]')) || 'other',
          };
        });
        return {viewport:[innerWidth,innerHeight],rectangles};
      });
      report('OBSERVED ' + stage + ' ' + JSON.stringify(evidence));
    };
    await observeButtons('initial');
    const win = await app.browserWindow(previousCode);
    await win.evaluate(w => { w.maximize(); w.focus(); });
    await previousCode.waitForFunction(() => document.hasFocus());
    await observeButtons('maximized');
  }
  checkpoint('assign-keys');
  await assignRecordingKeys(
    previousCode,
    previousCode.getByRole('dialog', { name: 'ボタン Inspector' }),
    {observe:checkpoint, ...(process.env.BASELINE_INPUT_TEST==='context' ? {ids:['code','label'],gesture:'context-menu'} : {})},
  );
  checkpoint('save-manual-code-window');
  await previousCode
    .getByRole('button', { name: '別名保存', exact: true })
    .click();
  checkpoint('check-manual-code-window');
  const savedKeys = await untilSaved(
    manual,
    (doc) => doc.layout.buttons[1].hotkey === 'Shift+C',
  );
  assert.deepEqual(
    savedKeys.layout.buttons.map((b) => b.hotkey),
    ['C', 'Shift+C'],
  );
  await switchAndLabel(previous, previousCode, 'Two');
  checkpoint('quit');
  await quit();
  visit = 'baseline-cold';
  await openPackage(true);
  await openWindow(manual, resaved);
  checkpoint('quit');
  await quit();
  report('PASS previous-v3-save');

  if (process.env.BASELINE_INPUT_TEST) {
    report('PASS baseline-only-probe');
  } else {
  report('START replacement-v3-save');
  visit = 'replacement-first';
  const replacement = await openPackage(false);
  const replacementCode = await openWindow(manual, resaved);
  await switchAndLabel(replacement, replacementCode, 'One');
  checkpoint('edit-and-resave');
  await replacementCode
    .getByRole('button', { name: '編集', exact: true })
    .click();
  await replacementCode
    .getByRole('button', { name: '別名保存', exact: true })
    .click();
  assert.deepEqual(await untilSaved(resaved, () => true), savedKeys);
  checkpoint('quit');
  await quit();
  visit = 'replacement-cold';
  await openPackage(false);
  await openWindow(resaved, resaved);
  checkpoint('verify-originals');
  assert.deepEqual(await read(manual), savedKeys);
  assert.deepEqual(await read(input), starter);
  await quit();
  report('PASS replacement-v3-save');
  }
} catch (error) {
  const code=app?.windows().find(p=>p.url().endsWith('#/coding-panel'));
  if(code) {
    const state=await code.evaluate(()=>({
      active:document.hasFocus(),edit:document.querySelector('[aria-label="編集"]')?.getAttribute('aria-pressed'),
      buttons:document.querySelectorAll('[data-code-window-button]').length,
      dialogs:document.querySelectorAll('[role="dialog"]').length,
      capture:!!document.querySelector('[aria-label="ホットキーを設定"]'),
      captureFocused:document.activeElement?.getAttribute('aria-label')==='ホットキーを設定',
      prompting:document.body.textContent?.includes('キーを押してください...')??false,
    })).catch(()=>({available:false}));
    report('OBSERVED '+JSON.stringify(state));
  }
  if (process.env.BASELINE_INPUT_TEST) {
    const detail = String(error.message);
    const clues = ['intercepts pointer events','outside of the viewport','element is not stable','element is not visible','element is not enabled','element was detached','locator resolved to','waiting for locator','scrolling into view','Target closed','Timeout'].filter(term => detail.includes(term));
    report('OBSERVED actionability ' + JSON.stringify(clues));
  }
  const category =
    error instanceof assert.AssertionError
      ? 'assertion'
      : error?.name === 'TimeoutError'
        ? 'timeout'
        : 'operation';
  report('FAIL ' + phase + ' ' + category);
  throw error;
} finally {
  await quit();
  await fs.rm(root, { recursive: true, force: true });
}
