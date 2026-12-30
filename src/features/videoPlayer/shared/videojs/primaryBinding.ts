// Video.js registration can now finish after the parent player has
// started playing. Publish only primary replacement, never clock ticks.
const listeners = new Set<() => void>();
let revision = 0;

export function primaryRevision(): number {
  return revision;
}

export function subscribePrimary(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyPlayerBinding(id: string): void {
  if (id !== 'video_0') return;
  revision++;
  for (const listener of listeners) listener();
}
