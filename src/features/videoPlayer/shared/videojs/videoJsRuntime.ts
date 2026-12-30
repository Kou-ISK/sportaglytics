// Reading playback state (including on the launcher) must not evaluate
// Video.js. Its module initializer creates media elements and tests codecs.
type Engine = typeof import('video.js').default;
let loaded: Engine | undefined;
let pending: Promise<Engine> | undefined;

export function currentVideoJs(): Engine | undefined {
  return loaded;
}

export function loadVideoJs(): Promise<Engine> {
  pending ??= import('./videoJsEngine').then(
    ({ default: engine }) => {
      loaded = engine;
      return engine;
    },
    (error: unknown) => {
      pending = undefined;
      throw error;
    },
  );
  return pending;
}
