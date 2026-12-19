// Observe actual media events, even if an accidental resume immediately pauses.
export async function watchTransportEvents(page) {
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
    // Independent, bounded history. A synthetic secondary's timeupdate
    // can show whether lag built up before the first correction, while
    // playing/waiting and frame counters distinguish decoder progress from
    // a late event delivery. Never inject an event into the assertion trace.
    const samples = [];
    const decoded = video => {
      const quality = video.getVideoPlaybackQuality?.();
      return [Math.round(originalTime.get.call(video) * 1000), video.readyState,
        quality?.totalVideoFrames, quality?.droppedVideoFrames];
    };
    for (const event of ["timeupdate", "waiting", "playing", "seeked"]) {
      document.addEventListener(event, ({ target, timeStamp }) => {
        if (!(target instanceof HTMLVideoElement) || target.id !== "video_1_html5_api") return;
        const primary = document.querySelector("#video_0 video");
        if (!(primary instanceof HTMLVideoElement)) return;
        const now = performance.now();
        if (samples.length >= 5) samples.shift();
        samples.push({ event, atMs: Math.round(now), dispatchLagMs: Math.round(now-timeStamp),
          primary: decoded(primary), secondary: decoded(target) });
      }, true);
    }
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
        preceding: samples.slice(),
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
