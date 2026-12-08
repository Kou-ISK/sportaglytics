import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { chromium } from "playwright";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const locateBundleProcess = (exe) =>
  execFileSync("/bin/ps", ["-axww", "-o", "pid=,command="], {
    encoding: "utf8",
  })
    .split("\n")
    .flatMap((line) => {
      const match = line.trimStart().match(/^(\d+)\s+(.*)$/);
      if (!match || (match[2] !== exe && !match[2].startsWith(exe + " ")))
        return [];
      return [{ pid: Number(match[1]), command: match[2] }];
    });

const chooseLocalPort = async () => {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
};

// Only the isolation workflow may call this. The separate Code Window fixture
// substitutes native dialog answers, not registration or routing. Observe the renderer;
// do not emit an event or pass the input path in argv (which would hide a bug).
export async function verifyColdNativeSportscodeOpen(source, profile, checkCodeWindow) {
  const exe = process.env.E2E_APP_PATH;
  assert.equal(process.platform, "darwin");
  assert.equal(process.env.STG_FINDER_COLD_TEST, "1");
  assert.ok(exe && path.isAbsolute(exe));
  const bundle = path.resolve(exe, "../../..");
  assert.equal(path.basename(bundle), "SporTagLytics.app");
  assert.ok(bundle.includes("/dist/mac-arm64/"));
  assert.deepEqual(locateBundleProcess(exe), [], "bundled app must be stopped");
  const port = await chooseLocalPort();
  const endpoint = `http://127.0.0.1:${port}`;
  const profileFlag = `--user-data-dir=${profile}`;
  let connection;
  try {
    execFileSync(
      "/usr/bin/open",
      [
        "-a",
        bundle,
        source,
        "--args",
        profileFlag,
        "--remote-debugging-address=127.0.0.1",
        `--remote-debugging-port=${port}`,
        "--mute-audio",
      ],
      { timeout: 15000 },
    );
    for (let step = 0; step < 100; step++) {
      try {
        const response = await fetch(endpoint + "/json/version", {
          signal: AbortSignal.timeout(500),
        });
        if (response.ok) break;
      } catch {
        // The renderer endpoint is expected to be absent until launch.
      }
      await delay(100);
    }
    const matching = locateBundleProcess(exe).filter((item) =>
      item.command.includes(profileFlag),
    );
    assert.equal(
      matching.length,
      1,
      "one freshly started app in the test profile",
    );
    connection = await chromium.connectOverCDP(endpoint, { timeout: 10000 });

    let main;
    for (let step = 0; step < 100; step++) {
      main = connection
        .contexts()
        .flatMap((context) => context.pages())
        .find(
          (page) => page.url().startsWith("file:") && !new URL(page.url()).hash,
        );
      if (main) break;
      await delay(100);
    }
    assert.ok(main, "cold launch has a primary renderer");
    if (checkCodeWindow) {
      await checkCodeWindow(connection);
      const primaryWindows = connection.contexts().flatMap((context) =>
        context.pages().filter((page) =>
          page.url().startsWith("file:") && !new URL(page.url()).hash,
        ),
      );
      assert.equal(primaryWindows.length, 1, "one primary window for a cold code-window open");
      return;
    }
    const dialog = main.getByRole("dialog", {
      name: "Sportscodeパッケージから新しいプロジェクト",
    });
    await dialog
      .getByText("2行 / 2場面", { exact: false })
      .waitFor({ timeout: 15000 });
    assert.equal(await dialog.count(), 1, "one prompt for a single OS open");
    assert.equal(
      await dialog.getByRole("button", { name: "XMLを選択" }).count(),
      0,
    );
    await dialog
      .getByRole("alert")
      .filter({
        hasText: "元のミュート設定は引き継げません",
      })
      .waitFor();
    assert.equal(
      await dialog
        .getByRole("button", {
          name: "保存先を選んで作成",
        })
        .isEnabled(),
      false,
    );
    const windowTargets = connection
      .contexts()
      .flatMap((context) => context.pages())
      .filter(
        (page) => page.url().startsWith("file:") && !new URL(page.url()).hash,
      );
    assert.equal(windowTargets.length, 1, "no duplicate primary window");
    console.log(
      "Cold macOS Open With: real .SCVideo delivery reaches exactly one primary preview, no copy without consent",
    );
  } finally {
    // Browser.close drops the transport before it can reply in Electron.
    // Terminate only the isolated CI bundle with this exact profile, then
    // check for its exit; this is not a test of native quit behavior.
    const children = () =>
      locateBundleProcess(exe).filter((item) =>
        item.command.includes(profileFlag),
      );
    for (const item of children()) {
      try {
        process.kill(item.pid, "SIGTERM");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }
    for (let step = 0; step < 80 && children().length; step++) await delay(100);
    assert.deepEqual(children(), [], "cold fixture process has shut down");
  }
}
