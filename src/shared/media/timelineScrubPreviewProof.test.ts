import { expect, it, vi } from 'vitest';
import { TimelineScrub } from './timelineScrub';
it('does not assign the tag clock to a request superseded before drawing its image', async () => {
  let supersede: () => void = () => {};
  const queued = new Promise<undefined>((resolve) => {
    supersede = () => resolve(undefined);
  });
  const present = vi
    .fn()
    .mockReturnValueOnce(queued)
    .mockResolvedValueOnce(8.5);
  const confirm = vi.fn(),
    finish = vi.fn();
  const scrub = new TimelineScrub('timeline', present, confirm, finish);
  scrub.request(8, false);
  scrub.request(8.51, true);
  supersede();
  await vi.waitFor(() => expect(finish).toHaveBeenCalledWith(false));
  expect(confirm.mock.calls).toEqual([[8.51]]);
  expect(present.mock.calls.map((call) => call[2])).toEqual([false, true]);
});

it('finishes an unproved final request without advancing the coding clock', async () => {
  const confirm = vi.fn(),
    finish = vi.fn();
  const scrub = new TimelineScrub(
    'timeline',
    async () => undefined,
    confirm,
    finish,
  );
  scrub.request(24, true);
  await vi.waitFor(() => expect(finish).toHaveBeenCalledExactlyOnceWith(true));
  expect(confirm).not.toHaveBeenCalled();
});

it('hands the confirmed destination to a held key even when owner cleanup cancels the finished scrub', async () => {
  const scrub = new TimelineScrub(
    'timeline',
    async () => 28.078,
    vi.fn(),
    () => scrub.cancel(),
  );
  scrub.request(28.08, true);
  await expect(scrub.waitForDestination()).resolves.toBe(28.08);
});

it('does not carry a key into a later ruler gesture before the first image settles', async () => {
  let present!: (time: number) => void;
  const first = new Promise<number>((resolve) => {
    present = resolve;
  });
  const scrub = new TimelineScrub(
    'timeline',
    vi.fn().mockReturnValueOnce(first).mockResolvedValue(9),
    vi.fn(),
    vi.fn(),
  );
  scrub.request(28, true);
  const original = scrub.waitForDestination();
  scrub.request(9, false);
  scrub.request(9, true);
  const replacement = scrub.waitForDestination();
  present(28);
  await expect(original).resolves.toBeNull();
  await expect(replacement).resolves.toBe(9);
});
