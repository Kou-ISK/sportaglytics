// firstWindow may precede navigation. Never read a blank document's storage
// or mistake a secondary window's hash route for the main package picker.
const mainDocument = url =>
  url.protocol === 'file:' && url.pathname.endsWith('/index.html') && !url.hash && !url.search;

async function observeOnboarding(main) {
  const state = main.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const find = (label) => buttons.find((b) => b.textContent?.trim() === label);
    const skip = find('スキップ');
    let target = 'absent';
    if (skip) {
      const rect = skip.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      if (skip.disabled) target = 'disabled';
      else if (!rect.width || !rect.height) target = 'hidden';
      else target = hit && skip.contains(hit) ? 'available' : 'covered';
    }
    return [
      'ready=' + document.readyState,
      'body=' + Boolean(document.body?.childElementCount),
      'skip=' + target,
      'open=' + Boolean(find('パッケージを開く')),
      'saved=' + (localStorage.getItem('sportaglytics-onboarding-completed') === 'true'),
    ].join(' ');
  }).catch(() => 'renderer=unavailable');
  const snapshot = await Promise.race([
    state,
    new Promise((resolve) => setTimeout(() => resolve('renderer=unresponsive'), 1200)),
  ]);
  return /^ready=(loading|interactive|complete) body=(true|false) skip=(absent|disabled|hidden|available|covered) open=(true|false) saved=(true|false)$/.test(snapshot)
    || snapshot === 'renderer=unresponsive' ? snapshot : 'renderer=unavailable';
}

export async function preparePreviousDocument({ app, firstLaunch, pkg, checkpoint, observe }) {
  let main;
  try {
    checkpoint('onboarding-window');
    main = await app.firstWindow();
    checkpoint('document-ready');
    await main.waitForURL(mainDocument, { waitUntil: 'domcontentloaded' });
    try {
      if (firstLaunch) {
        checkpoint('onboarding-skip');
        await main.getByRole('button', { name: 'スキップ', exact: true }).click();
      }
      checkpoint('onboarding-saved');
      await main.waitForFunction(
        () => localStorage.getItem('sportaglytics-onboarding-completed') === 'true',
      );
    } catch (error) {
      observe(await observeOnboarding(main));
      throw error;
    }
    checkpoint('open-button');
    const open = main.getByRole('button', { name: 'パッケージを開く', exact: true });
    await open.waitFor({ state: 'visible' });
    checkpoint('package-dialog');
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [folder],
      });
    }, pkg);
    return { main, open };
  } catch (error) {
    const child = app.process();
    if (main?.isClosed() || child.exitCode != null || child.signalCode != null)
      checkpoint('main-exit');
    throw error;
  }
}
