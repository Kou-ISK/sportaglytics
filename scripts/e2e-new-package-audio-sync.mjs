import assert from "node:assert/strict";
import {
  audioFiles, delay, generateAudioPair, copyUpgradePair, verifyUpgradePair,
} from "./macos/audio-fixtures.mjs";
import fs from "node:fs/promises";
import { writeSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { _electron as electron } from "playwright";
import { getTimelineWindow } from "./e2e-angle-sync-workspace.mjs";
import { getElectronLaunchOptions } from "./e2e-electron-launch.mjs";
import { describeCorrection, firstUnattributedSeek, normalCorrection, startupPlacements } from "./macos/audio-correction-report.mjs";

// Signed-upgrade logs stay runner-local. Only literal phase names from this
// sequence are written to descriptor 3. Keep the ordinary E2E output intact.
const reportUpgradeAudio = process.argv.includes("--report-upgrade-audio-phases");
let currentPhase;
function markAudioPhase(phase) {
  currentPhase = phase;
  if (reportUpgradeAudio) writeSync(3, "START audio-" + phase + "\n");
}

const root = await fs.mkdtemp(path.join(os.tmpdir(), "sportag-audio-pair-"));
const folder = path.join(root, "Audio Pair.stpkg");
const config = path.join(folder, ".metadata", "config.json");
const profile = path.join(root, "profile");
const sources = audioFiles(root);
const pinned = process.argv.includes("--verified-upgrade-audio");

async function createFromWizard(app, page) {
  await app.evaluate(
    ({ dialog }, { sources, root }) => {
      const files = [...sources];
      dialog.showOpenDialog = async (...args) => {
        const directory = args.at(-1)?.properties?.includes("openDirectory");
        return {
          canceled: false,
          filePaths: [directory ? root : files.shift()],
        };
      };
    },
    { sources, root },
  );
  await page.getByText("新しいパッケージを作成", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "パッケージ", exact: true })
    .fill("Audio Pair");
  assert.equal(
    await page.getByRole("textbox", { name: /Team [12]|チーム名/ }).count(),
    0,
  );
  await page.getByRole("button", { name: "次へ" }).click();
  for (const [i, source] of sources.entries()) {
    if (i)
      await page
        .getByRole("button", { name: "アングルを追加", exact: true })
        .click();
    await page
      .getByRole("button", { name: "このアングルに映像を追加" })
      .click();
    await page.getByRole("menuitem", { name: /ローカル映像/ }).click();
    await page
      .getByText(path.basename(source), { exact: true })
      .first()
      .waitFor();
  }
  await page.getByRole("button", { name: "パッケージを作成…" }).click();
  await page.locator("#video_1 video").waitFor();
}

// Observe actual media events, even if an accidental resume immediately pauses.
async function watchTransportEvents(page) {
  await page.evaluate(() => {
    window.__syncTransportEvents = [];
    window.__syncTimingTrace = [];
    const instances = new WeakMap();
    let nextInstance = 0;
    const instance = (video) => {
      if (!instances.has(video)) instances.set(video, ++nextInstance);
      return instances.get(video);
    };
    const trace = (event) => {
      if (window.__syncTimingTrace.length < 256) {
        window.__syncTimingTrace.push({ at: performance.now(), ...event });
      } else if (window.__syncTimingTrace.length === 256) {
        window.__syncTimingTrace.push({ kind: "overflow" });
      }
    };
    const originalTime = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "currentTime");
    if (!originalTime?.configurable || !originalTime.set || !originalTime.get)
      throw new Error("Cannot observe media time writes");
    window.__syncMarkRunning = () => trace({ kind: "running" });
    // Only the actual pending play injected below can qualify. Read both
    // decoders synchronously before changing the secondary currentTime.
    const placement = (video, next) => {
      const pending = window.__syncPendingSecondary;
      if (!pending || pending.video !== video) return undefined;
      const { primary } = pending;
      const primaryTime = originalTime.get.call(primary);
      const ranges = video.buffered;
      let buffered = false;
      for (let i = 0; i < ranges.length; i++) {
        if (ranges.start(i) <= next && ranges.end(i) > next) buffered = true;
      }
      return {
        primaryTime, primaryReady: primary.readyState,
        primaryPlaying: !primary.paused && !primary.ended && !primary.error && !primary.seeking,
        secondaryStable: !video.ended && !video.error && !video.seeking,
        samePair: primary === document.querySelector("#video_0 video") &&
          video === document.querySelector("#video_1 video") &&
          primary.currentSrc === pending.primarySource && video.currentSrc === pending.secondarySource,
        buffered,
      };
    };
    // Observe a running correction independently of pending-play placement.
    // Keep decoder observations out of the event list used by the assertions.
    const lastSettled = new WeakMap();
    document.addEventListener("seeked", ({ target, timeStamp }) => {
      if (target instanceof HTMLVideoElement) lastSettled.set(target, timeStamp);
    }, true);
    const correction = (video, next) => {
      if (video !== document.querySelector("#video_1 video")) return;
      const primary = document.querySelector("#video_0 video");
      if (!(primary instanceof HTMLVideoElement)) return;
      const before = originalTime.get.call(video);
      const ranges = video.buffered;
      let end;
      for (let i = 0; i < ranges.length; i++) {
        if (ranges.start(i) <= Math.min(before, next) && ranges.end(i) >= Math.max(before, next))
          end = ranges.end(i);
      }
      const settled = lastSettled.get(video);
      return {
        primaryTime: originalTime.get.call(primary),
        primaryReady: primary.readyState,
        primaryPlaying: !primary.paused && !primary.ended && !primary.error && !primary.seeking,
        deltaMs: Math.round((next - before) * 1000),
        bufferedPastTargetMs: end === undefined ? null : Math.round((end - next) * 1000),
        sinceSeekedMs: settled === undefined ? null : Math.round(performance.now() - settled),
        seeking: video.seeking,
        rate: video.playbackRate,
      };
    };
    Object.defineProperty(HTMLMediaElement.prototype, "currentTime", {
      ...originalTime,
      set(next) {
        if (this instanceof HTMLVideoElement) trace({
          kind: "setter",
          video: this.id,
          instance: instance(this),
          pending: placement(this, next),
          correction: correction(this, next),
          before: originalTime.get.call(this),
          next,
          paused: this.paused,
          ready: this.readyState,
          stack: new Error().stack?.split("\n").slice(2, 12),
        });
        return originalTime.set.call(this, next);
      },
    });
    window.addEventListener("video-seek-start", ({ detail }) =>
      trace({ kind: "user-seek-event", time: detail?.time })
    );
    for (const event of ["play", "pause", "seeking"]) {
      document.addEventListener(event, ({ target, timeStamp }) => {
        if (target instanceof HTMLVideoElement) {
          window.__syncTransportEvents.push(event);
          trace({ kind: event, video: target.id, time: target.currentTime,
            instance: instance(target), eventAt: timeStamp,
            paused: target.paused, ready: target.readyState });
        }
      }, true);
    }
  });
}

async function assertTransport(page, playing) {
  const observed = await page.evaluate(() => ({
    events: window.__syncTransportEvents,
    paused: [...document.querySelectorAll("#video_0 video, #video_1 video")]
      .map(video => video.paused),
  }));
  markAudioPhase("transport-state");
  assert.deepEqual(observed.paused, [!playing, !playing], "audio sync preserves transport");
  markAudioPhase("transport-events");
  assert.ok(!observed.events.includes(playing ? "pause" : "play"),
    "audio sync must not send a transient transport command: " + JSON.stringify(observed));
}

async function recordNeutralCodes(app, page) {
  const meta = JSON.parse(await fs.readFile(config, "utf8"));
  assert.ok(!meta.team1Name && !meta.team2Name, "no generated team names");
  const timeline = await getTimelineWindow(app);
  await timeline.getByTestId("timeline-ruler").waitFor();
  await page.evaluate(() => window.electronAPI.codingPanelWindow.openWindow());
  let panel;
  for (let attempt = 0; attempt < 100; attempt++) {
    panel = app.windows().find((view) => view.url().includes("#/coding-panel"));
    if (panel) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(panel, "detached coding window opens");
  await panel.getByRole("button", { name: "コード", exact: true }).waitFor();
  await panel.evaluate(() => {
    const make = (id, name, y) => ({
      id,
      type: "action",
      name,
      x: 20,
      y,
      width: 180,
      height: 38,
    });
    window.electronAPI.codingPanelWindow.sendCommand({
      type: "layout-updated",
      layout: {
        id: "neutral-coding",
        name: "Synthetic opt-in names",
        canvasWidth: 380,
        canvasHeight: 200,
        buttons: [
          make("neutral", "Defensive Lineout", 20),
          { ...make("anchor", "North Shore", 65), scriptIdentifier: "name-a" },
          {
            ...make("scripted", "Scrum", 110),
            scriptSource: 'RENAME #"name-a" + " Scrum"',
            hotkey: "Q",
          },
        ],
      },
    });
    window.electronAPI.codingPanelWindow.sendCommand({
      type: "set-mode",
      mode: "code",
    });
  });
  const neutral = panel.locator('[data-code-window-button="neutral"]');
  const scripted = panel.locator('[data-code-window-button="scripted"]');
  await neutral.getByText("Defensive Lineout", { exact: true }).waitFor();
  await scripted.getByText("North Shore Scrum", { exact: true }).waitFor();
  const seek = async (time) => {
    // This section checks coding against the package clock, not whether the
    // secondary player has decoded a paused frame at every coding boundary.
    // Both-angle audio alignment is still asserted before and after reopen.
    await timeline.bringToFront();
    await timeline.evaluate(
      (target) =>
        new Promise((resolve, reject) => {
          const api = window.electronAPI.timelineWindow;
          const observed = [];
          const timer = setTimeout(() => {
            off();
            reject(new Error(
              "Package clock did not reach " + target +
              "; recent events: " + JSON.stringify(observed) +
              "; timeline focused: " + document.hasFocus(),
            ));
          }, 10000);
          const off = api.onClock((clock) => {
            if (observed.length === 8) observed.shift();
            observed.push(clock);
            if (Math.abs(clock.currentTime - target) > 0.05) return;
            clearTimeout(timer);
            off();
            resolve();
          });
          api.sendCommand({ type: "seek", time: target, seekMode: "exact" });
        }),
      time,
    ).catch(async (error) => {
      const playback = await page.evaluate(() =>
        [...document.querySelectorAll("video")].map((v) => ({
          time: v.currentTime, duration: v.duration, paused: v.paused,
          seeking: v.seeking, readyState: v.readyState, error: v.error?.code,
        })),
      );
      throw new Error("Exact seek failed; view: " + JSON.stringify(playback), {
        cause: error,
      });
    });
    await page.waitForFunction(
      (target) => {
        const primary = document.querySelector("#video_0 video");
        return (
          primary?.readyState >= 2 &&
          primary.paused &&
          !primary.seeking &&
          Math.abs(primary.currentTime - target) < 0.12
        );
      },
      time,
      { timeout: 15000 },
    );
  };
  for (const [button, start, end, useHotkey] of [
    [neutral, 4, 5, false],
    [scripted, 6, 7, true],
  ]) {
    console.log("Record neutral-package interval", start, end, useHotkey);
    await seek(start);
    await panel.bringToFront();
    if (useHotkey) await panel.keyboard.press("q");
    else await button.click();
    await button.locator("svg").waitFor();
    await seek(end);
    await panel.bringToFront();
    if (useHotkey) await panel.keyboard.press("q");
    else await button.click();
    await button.locator("svg").waitFor({ state: "detached" });
  }
  const file = path.join(folder, "timeline.json");
  let saved;
  for (let attempt = 0; attempt < 100; attempt++) {
    saved = JSON.parse(await fs.readFile(file, "utf8"));
    if (saved.instances.length === 2) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.deepEqual(
    saved.instances.map(({ actionName }) => actionName),
    ["Defensive Lineout", "North Shore Scrum"],
  );
  for (const [item, [start, end]] of saved.instances.map((item, index) => [
    item,
    [
      [4, 5],
      [6, 7],
    ][index],
  ])) {
    assert.ok(Math.abs(item.startTime - start) < 0.12);
    assert.ok(Math.abs(item.endTime - end) < 0.12);
  }
  await page.evaluate(() => window.electronAPI.codingPanelWindow.closeWindow());
  return saved.instances;
}

async function verifyPlayers(page, globalTime) {
  await page.waitForFunction(
    ({ delay, globalTime }) => {
      const a = document.querySelector("#video_0 video");
      const b = document.querySelector("#video_1 video");
      return (
        a &&
        b &&
        !a.seeking &&
        !b.seeking &&
        a.readyState >= 2 &&
        b.readyState >= 2 &&
        (globalTime == null || Math.abs(a.currentTime - globalTime) < 0.12) &&
        Math.abs(b.currentTime - a.currentTime - delay) < 0.12
      );
    },
    { delay, globalTime },
    { timeout: 30000 },
  ).catch(async (cause) => {
    const observation = await page.evaluate(() => ({
      videos: [...document.querySelectorAll("#video_0 video, #video_1 video")].map(v => ({
        time: v.currentTime, duration: v.duration, paused: v.paused,
        ended: v.ended, seeking: v.seeking, readyState: v.readyState,
      })),
      trace: window.__syncTimingTrace,
    }));
    throw new Error("Angles did not reach their expected placement: " +
      JSON.stringify(observation), { cause });
  });
}

async function analyze(app, page) {
  const timeline = await getTimelineWindow(app);
  markAudioPhase("analysis-command");
  const handle = await app.browserWindow(timeline);
  try {
    await app.evaluate(({ Menu }, owner) => {
      const command = Menu.getApplicationMenu()?.getMenuItemById(
        "resync-package-audio",
      );
      if (!command) throw new Error("Sync menu missing");
      command.click(command, owner, {});
    }, handle);
  } finally {
    await handle.dispose();
  }
  markAudioPhase("analysis-notification");
  await page
    .getByText("音声同期完了", { exact: true })
    .waitFor({ timeout: 30000 });
  markAudioPhase("analysis-angle-placement");
  await verifyPlayers(page);
  markAudioPhase("analysis-persistence");
  await page.waitForFunction(async (configPath) => {
    const data = await window.electronAPI.readJsonFile(configPath);
    return (
      data.syncData?.isAnalyzed && data.syncData.angleOffsets?.length === 2
    );
  }, config);
  const data = JSON.parse(await fs.readFile(config, "utf8"));
  markAudioPhase("analysis-offset");
  assert.ok(
    Math.abs(data.syncData.syncOffset - delay) < 0.06,
    JSON.stringify(data.syncData),
  );
  assert.deepEqual(data.syncData.angleOffsets, [0, data.syncData.syncOffset]);
  return data.syncData.syncOffset;
}

async function mainPage(app) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const page = app
      .windows()
      .find((p) => p.url().startsWith("file:") && !new URL(p.url()).hash);
    if (page) return page;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Package window missing");
}

let app;
try {
  markAudioPhase("inputs");
  if (pinned) {
    assert.ok(reportUpgradeAudio);
    await copyUpgradePair(root);
  } else {
    await generateAudioPair(root, reportUpgradeAudio
      ? line => writeSync(3, line + "\n") : undefined);
  }
  markAudioPhase("fresh-launch");
  app = await electron.launch(getElectronLaunchOptions(profile));
  let page = await mainPage(app);
  await page.evaluate(() =>
    localStorage.setItem("sportaglytics-onboarding-completed", "true"),
  );
  await page.reload();
  markAudioPhase("create-package");
  await createFromWizard(app, page);
  await watchTransportEvents(page);
  markAudioPhase("fresh-analysis");
  const fresh = await analyze(app, page);
  await assertTransport(page, false);
  markAudioPhase("record-and-save");
  const savedCodes = await recordNeutralCodes(app, page);
  await assertTransport(page, false);
  console.log("Audio sync did not start paused angles before or during coding");
  console.log("Fresh package offset (seconds):", fresh);
  markAudioPhase("cold-open");
  await app.close();
  app = undefined;
  app = await electron.launch(getElectronLaunchOptions(profile, [folder]));
  page = await mainPage(app);
  await page.locator("#video_1 video").waitFor();
  const timeline = await getTimelineWindow(app);
  await timeline.getByTestId("timeline-ruler").waitFor();
  await timeline.evaluate(() => {
    window.electronAPI.timelineWindow.sendCommand({ type: "seek", time: 4 });
  });
  markAudioPhase("saved-placement");
  await verifyPlayers(page, 4);
  markAudioPhase("saved-codes");
  for (const item of savedCodes) {
    await timeline.getByTestId(`timeline-instance-${item.id}`).waitFor();
  }
  assert.deepEqual(
    JSON.parse(await fs.readFile(path.join(folder, "timeline.json"), "utf8"))
      .instances,
    savedCodes,
  );
  // The explicit cold-open seek has settled on both players (verifyPlayers).
  // Arm once before Space and the delay injection. A correction can schedule
  // seeking before we see both players running and dispatch it afterwards.
  await watchTransportEvents(page);
  markAudioPhase("delay-setup");
  await timeline.bringToFront();
  // Delay only this synthetic renderer's first paints. Real decoders, clock,
  // reanalysis, IPC and the transport assertions below remain active.
  if (process.argv.includes("--delay-first-paint")) {
    await page.evaluate(() => {
      const request = window.requestAnimationFrame.bind(window);
      const cancel = window.cancelAnimationFrame.bind(window);
      const pending = new Map();
      let next = -1;
      let deferred = true;
      window.requestAnimationFrame = (callback) => {
        // A consumer may hold this function beyond the first delayed paint.
        if (!deferred) return request(callback);
        const id = next--;
        pending.set(id, callback);
        return id;
      };
      window.cancelAnimationFrame = (id) => {
        if (!pending.delete(id)) cancel(id);
      };
      setTimeout(() => request((timestamp) => {
        deferred = false;
        window.requestAnimationFrame = request;
        try {
          for (const [id, callback] of pending) {
            pending.delete(id);
            callback(timestamp);
          }
        } finally {
          window.cancelAnimationFrame = cancel;
        }
      }), 540);
    });
  }
  const delaySecondary = process.argv.includes("--delay-secondary-start");
  if (process.argv.includes("--delay-decoder-start") || delaySecondary) {
    // Keep both files ready while the actual play requests are pending.
    await page.evaluate((secondaryOnly) => {
      const videos = [...document.querySelectorAll("#video_0 video, #video_1 video")];
      if (videos.length !== 2) throw new Error("Expected a mounted local pair");
      for (const video of secondaryOnly ? videos.slice(1) : videos) {
        let starting;
        video.play = () => {
          if (!starting) {
            if (secondaryOnly) window.__syncPendingSecondary = {
              video, primary: videos[0],
              primarySource: videos[0].currentSrc, secondarySource: video.currentSrc,
            };
            starting = new Promise((resolve, reject) => setTimeout(() => {
              if (secondaryOnly) delete window.__syncPendingSecondary;
              delete video.play;
              video.play().then(resolve, reject);
            }, 230));
          }
          return starting;
        };
      }
    }, delaySecondary);
  }
  markAudioPhase("play-start");
  await timeline.keyboard.press("Space");
  await page.waitForFunction(() => {
    const a = document.querySelector("#video_0 video");
    const b = document.querySelector("#video_1 video");
    return a && b && !a.paused && !b.paused && a.currentTime > 4.15;
  }, undefined, { timeout: 15000 });
  const playingAt = await page.locator("#video_0 video").evaluate(video => {
    window.__syncMarkRunning();
    return video.currentTime;
  });
  markAudioPhase("running-analysis");
  const reopened = await analyze(app, page);
  markAudioPhase("reanalysis-offset");
  assert.equal(reopened, fresh, "synthetic reanalysis must confirm the same placement");
  markAudioPhase("play-progress");
  await page.waitForFunction(start => {
    const a = document.querySelector("#video_0 video");
    const b = document.querySelector("#video_1 video");
    return a && b && !a.paused && !b.paused && a.currentTime > start + 0.25;
  }, playingAt, { timeout: 10000 });
  try {
    await assertTransport(page, true);
    const trace = await page.evaluate(() => window.__syncTimingTrace);
    markAudioPhase("global-seek");
    assert.ok(!trace.some(({ kind }) => kind === "overflow"),
      "transport trace must include every correction and seek");
    assert.ok(!trace.some(({ kind }) => kind === "user-seek-event"),
      "unchanged alignment must not request a global seek");
    const seekWrites = trace.filter(({ kind }) => kind === "setter");
    // Validate prepareLocalAngleStart separately from running drift writes.
    const started = trace.findIndex(({ kind }) => kind === "running");
    assert.ok(started >= 0, "missing running marker");
    const scenario = { delaySecondary, offset: fresh };
    const placements = startupPlacements(trace, scenario);
    const validWrite = write => normalCorrection(write) || placements.has(write);
    markAudioPhase("correction-write");
    if (reportUpgradeAudio) {
      const rejected = seekWrites.find(write => !validWrite(write));
      if (rejected) writeSync(3, describeCorrection(rejected));
    }
    assert.ok(seekWrites.every(validWrite),
      "unchanged alignment must not reposition the master or force a secondary seek");
    markAudioPhase("seek-attribution");
    assert.equal(firstUnattributedSeek(trace, scenario), -1,
      "all decoder seeks require a distinct preceding correction on the same element");
    console.log("Secondary correction observations:", JSON.stringify(
      seekWrites.filter(write => write.correction).map(write => write.correction)
    ));
    console.log("Audio reanalysis: no transport interruption or global seek;",
      seekWrites.length - placements.size, "bounded secondary drift corrections,",
      placements.size, "verified pending secondary placements");
  } catch (error) {
    console.error("Reanalysis timeline trace:", JSON.stringify(
      await page.evaluate(() => window.__syncTimingTrace)
    ));
    throw error;
  }
  console.log("Audio sync maintained playback in both reopened angles");
  assert.ok(Math.abs(fresh - reopened) < 0.02);
  console.log(
    "Synthetic audio delay, fresh/reopened seconds:",
    delay,
    fresh,
    reopened,
  );
  markAudioPhase("cleanup");
  if (pinned) {
    await verifyUpgradePair(root);
    await verifyUpgradePair();
  }
} catch (error) {
  if (reportUpgradeAudio && currentPhase) writeSync(3, "FAIL audio-" + currentPhase + "\n");
  throw error;
} finally {
  await app?.close();
  await fs.rm(root, { recursive: true, force: true });
}
