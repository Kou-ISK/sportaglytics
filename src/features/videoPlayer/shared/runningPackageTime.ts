import { createContext } from 'react';

/** Sample the running package clock in the source coordinates of a mounted angle. */
export type ReadRunningPackageTime = (
  playerId: string,
  source: string,
) => { committed: number; projected: number; decoded?: number } | undefined;

export const RunningPackageTime = createContext<ReadRunningPackageTime | null>(
  null,
);

/** Recheck a sampled package hold immediately before issuing a transport command. */
export const ConfirmPackageHold = createContext<() => boolean>(() => true);
