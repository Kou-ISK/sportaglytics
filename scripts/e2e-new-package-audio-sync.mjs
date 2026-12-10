import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron } from "playwright";
import { getTimelineWindow } from "./e2e-angle-sync-workspace.mjs";
import { getElectronLaunchOptions } from "./e2e-electron-launch.mjs";
import { fixtureH264Encoder } from "./e2e-platform.mjs";
import { ffmpegPath } from "./media-tool-paths.mjs";

const root = await fs.mkdtemp(path.join(os.tmpdir(), "sportag-audio-pair-"));
const folder = path.join(root, "Audio Pair.stpkg");
const config = path.join(folder, ".metadata", "config.json");
const profile = path.join(root, "profile");
const delay = 1.25;
const sampleRate = 16000;
const seconds = 32;
const sources = ["primary", "secondary"].map((name) =>
  path.join(root, name + ".mp4"),
);

async function createMedia() {
  // Aperiodic amplitude and waveform give the correlator a unique match.
  const pcm = Buffer.alloc(sampleRate * seconds * 2);
  let seed = 42;
  let gain = 1;
  for (let i = 0; i < pcm.length / 2; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    if (i % 3200 === 0) gain = 0.05 + (0.9 * seed) / 2 ** 32;
    pcm.writeInt16LE(Math.round((seed / 2 ** 31 - 1) * gain * 20000), i * 2);
  }
  for (const [index, source] of sources.entries()) {
    const audio =
      index === 0
        ? pcm
        : Buffer.concat([Buffer.alloc(sampleRate * delay * 2), pcm]);
    // The output is intentionally shorter than the delayed source. A file
    // avoids EPIPE if FFmpeg reaches its output limit before draining input.
    const input = source + ".pcm";
    await fs.writeFile(input, audio);
    execFileSync(
      ffmpegPath,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "s16le",
        "-ar",
        String(sampleRate),
        "-ac",
        "1",
        "-i",
        input,
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:s=160x90:r=10",
        "-map",
        "1:v",
        "-map",
        "0:a",
        "-c:v",
        fixtureH264Encoder,
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-t",
        String(seconds),
        source,
      ],
      { timeout: 60000 },
    );
  }
}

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
async function watchTransportEvents(page, secondaryReadinessMs = 0) {
  await page.evaluate((holdMs) => {
    // Only the observation run advertises temporary low readiness. The decoder,
    // actual seek, package clock, play/pause methods and acceptance stay live.
    let exercised = false;
    const exposeLowReadiness = (video, current, target) => {
      if (!holdMs || exercised || video !== document.querySelector("#video_1 video") ||
          video.paused || video.seeking || video.readyState < 3 ||
          target - current < 0.149 || target - current > 0.30) return;
      const buffered = video.buffered;
      if (!Array.from({length: buffered.length}, (_, i) =>
        buffered.start(i) <= current && buffered.end(i) > target + 0.3).some(Boolean)) return;
      const actualReady = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "readyState")?.get;
      if (!actualReady || Object.hasOwn(video, "readyState")) throw new Error("Unexpected readiness descriptor");
      exercised = true;
      const started = performance.now();
      window.__readinessObservation = {holdMs, started, reads: 0, maxObservedMs: 0, recovered: false};
      Object.defineProperty(video, "readyState", { configurable: true, get() {
        const elapsed = performance.now() - started;
        if (elapsed < holdMs) {
          window.__readinessObservation.reads++;
          window.__readinessObservation.maxObservedMs = Math.max(window.__readinessObservation.maxObservedMs, elapsed);
          return HTMLMediaElement.HAVE_METADATA;
        }
        return actualReady.call(video);
      }});
      setTimeout(() => {
        delete video.readyState;
        Object.assign(window.__readinessObservation, {recovered: true, nativeReady: actualReady.call(video)});
      }, holdMs);
    };
    window.__syncTransportEvents = [];
    window.__syncTimingTrace = [];
    const trace = (event) => {
      if (window.__syncTimingTrace.length < 50) {
        window.__syncTimingTrace.push({ at: performance.now(), ...event });
      }
    };
    const pairSample = () => [...document.querySelectorAll('#video_0 video, #video_1 video')].map(v=>({
      video:v.id,time:v.currentTime,ready:v.readyState,
      nativeReady:Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,"readyState").get.call(v),
      paused:v.paused,seeking:v.seeking,network:v.networkState,
      frames:v.getVideoPlaybackQuality().totalVideoFrames,
      buffered:Array.from({length:v.buffered.length},(_,i)=>[v.buffered.start(i),v.buffered.end(i)]),
    }));
    const mediaPause=HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause=function(...args) {
      trace({kind:'observed-pause-call',video:this.id,pair:pairSample()});
      return mediaPause.apply(this,args);
    };
    for(const kind of ['waiting','seeked','playing']) document.addEventListener(kind,({target})=>{
      if(target instanceof HTMLVideoElement) trace({kind:'observed-'+kind,video:target.id,pair:pairSample()});
    },true);
    const originalTime = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "currentTime");
    if (originalTime?.configurable && originalTime.set && originalTime.get) {
      Object.defineProperty(HTMLMediaElement.prototype, "currentTime", {
        ...originalTime,
        set(next) {
          if (this instanceof HTMLVideoElement) trace({
            kind: "setter",
            video: this.id,
            pair: pairSample(),
            before: originalTime.get.call(this),
            next,
            paused: this.paused,
            ready: this.readyState,
            stack: new Error().stack?.split("\n").slice(2, 12),
          });
          if (this instanceof HTMLVideoElement) exposeLowReadiness(this, originalTime.get.call(this), next);
          return originalTime.set.call(this, next);
        },
      });
    }
    window.addEventListener("video-seek-start", ({ detail }) =>
      trace({ kind: "user-seek-event", time: detail?.time })
    );
    for (const event of ["play", "pause", "seeking"]) {
      document.addEventListener(event, ({ target }) => {
        if (target instanceof HTMLVideoElement) {
          window.__syncTransportEvents.push(event);
          trace({ kind: event, video: target.id, time: target.currentTime,
            paused: target.paused, ready: target.readyState });
        }
      }, true);
    }
  }, secondaryReadinessMs);
}

async function assertTransport(page, playing) {
  const observed = await page.evaluate(() => ({
    events: window.__syncTransportEvents,
    paused: [...document.querySelectorAll("#video_0 video, #video_1 video")]
      .map(video => video.paused),
  }));
  assert.deepEqual(observed.paused, [!playing, !playing], "audio sync preserves transport");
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
  await page
    .getByText("音声同期完了", { exact: true })
    .waitFor({ timeout: 30000 });
  await verifyPlayers(page);
  await page.waitForFunction(async (configPath) => {
    const data = await window.electronAPI.readJsonFile(configPath);
    return (
      data.syncData?.isAnalyzed && data.syncData.angleOffsets?.length === 2
    );
  }, config);
  const data = JSON.parse(await fs.readFile(config, "utf8"));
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
  const shared = process.env.MATRIX_DIAGNOSTIC_FIXTURES;
  if (shared) {
    await fs.mkdir(shared,{recursive:true});
    if (process.env.MATRIX_DIAGNOSTIC_CONTROL === '1') {
      await createMedia();
      for(const src of sources) await fs.copyFile(src,path.join(shared,path.basename(src)));
    } else {
      for(const src of sources) await fs.copyFile(path.join(shared,path.basename(src)),src);
    }
  } else await createMedia();
  app = await electron.launch(getElectronLaunchOptions(profile));
  let page = await mainPage(app);
  await page.evaluate(() =>
    localStorage.setItem("sportaglytics-onboarding-completed", "true"),
  );
  await page.reload();
  await createFromWizard(app, page);
  await watchTransportEvents(page);
  const fresh = await analyze(app, page);
  await assertTransport(page, false);
  const savedCodes = await recordNeutralCodes(app, page);
  await assertTransport(page, false);
  console.log("Audio sync did not start paused angles before or during coding");
  console.log("Fresh package offset (seconds):", fresh);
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
  await verifyPlayers(page, 4);
  for (const item of savedCodes) {
    await timeline.getByTestId(`timeline-instance-${item.id}`).waitFor();
  }
  assert.deepEqual(
    JSON.parse(await fs.readFile(path.join(folder, "timeline.json"), "utf8"))
      .instances,
    savedCodes,
  );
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
            starting = new Promise((resolve, reject) => setTimeout(() => {
              delete video.play;
              video.play().then(resolve, reject);
            }, 230));
          }
          return starting;
        };
      }
    }, delaySecondary);
  }
  await timeline.keyboard.press("Space");
  await page.waitForFunction(() => {
    const a = document.querySelector("#video_0 video");
    const b = document.querySelector("#video_1 video");
    return a && b && !a.paused && !b.paused && a.currentTime > 4.15;
  }, undefined, { timeout: 15000 });
  const playingAt = await page.locator("#video_0 video").evaluate(video => video.currentTime);
  const readinessMs = Number(process.env.MATRIX_DIAGNOSTIC_READY_MS ?? 0);
  assert.ok([0, 40, 120].includes(readinessMs));
  await watchTransportEvents(page, readinessMs);
  const reopened = await analyze(app, page);
  assert.equal(reopened, fresh, "synthetic reanalysis must confirm the same placement");
  await page.waitForFunction(start => {
    const a = document.querySelector("#video_0 video");
    const b = document.querySelector("#video_1 video");
    return a && b && !a.paused && !b.paused && a.currentTime > start + 0.25;
  }, playingAt, { timeout: 10000 });
  if (readinessMs) {
    const observation = await page.evaluate(() => window.__readinessObservation);
    console.log("Controlled secondary readiness", JSON.stringify(observation ?? null));
    assert.ok(observation?.recovered && observation.reads > 0, "A buffered secondary-only correction must exercise the injected observation");
  }
  const sample = await page.evaluate(()=>window.__syncTimingTrace.map(({stack,...event})=>event));
  console.log('Paired synthetic reanalysis observation',JSON.stringify(sample));
  try {
    await assertTransport(page, true);
    const trace = await page.evaluate(() => window.__syncTimingTrace);
    assert.ok(!trace.some(({ kind }) => kind === "user-seek-event"),
      "unchanged alignment must not request a global seek");
    const seekWrites = trace.filter(({ kind }) => kind === "setter");
    // The display clock can correct a lagging secondary angle even during
    // ordinary playback. On macOS that is a forward step of just over 150 ms
    // without a transport change. It is not evidence of a global reseek.
    const normalCorrection = ({ video, before, next, paused, ready }) =>
      video.startsWith("video_1_") &&
      !paused && ready >= 2 &&
      next - before >= 0.149 && next - before <= 0.30;
    assert.ok(seekWrites.every(normalCorrection),
      "unchanged alignment must not reposition the master or force a secondary seek");
    const seekEvents = trace.filter(({ kind }) => kind === "seeking");
    assert.ok(seekEvents.every(({ video, time }) => seekWrites.some(
      write => write.video === video && Math.abs(write.next - time) < 0.01,
    )), "all decoder seeks must be attributable to observed drift correction");
    console.log("Audio reanalysis: no transport interruption or global seek;",
      seekWrites.length, "bounded secondary drift corrections");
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
} finally {
  await app?.close();
  await fs.rm(root, { recursive: true, force: true });
}
