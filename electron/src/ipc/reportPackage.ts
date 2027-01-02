import { readNativeReport, type ConfirmReportClock } from './reportNative';
import { reportMembers } from './reportMembers';
import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { readReportAngles } from './reportAngles';
import { MAX_PACKAGE_JSON_BYTES } from '../../../src/shared/packageJsonLimits';
import { readTimelineCollection } from '../../../src/shared/timeline/timelineCollection';
import { validateTimelineDocumentData } from '../../../src/shared/timeline/timelineValidation';
import type { TimelineDocument } from '../../../src/types/timeline/core';
import type { ReportPackage } from '../../../src/types/ipc/reportPackage';
import { readBoundedSportscodeMetadata } from './readBoundedSportscodeMetadata';
import { isPlainObject, normalizeSyncDataPayload } from './ipcPayloadGuards';

function checked(value: unknown): value is TimelineDocument {
  validateTimelineDocumentData(value);
  return isPlainObject(value) && value.version === 2;
}

// No migrations, package creation, source discovery or writes in Report.
export async function readReportPackages(
  paths: string[],
  confirmClock?: ConfirmReportClock,
  capture?: (
    pkg: ReportPackage,
    root: string,
    verify: () => Promise<void>,
  ) => void,
): Promise<ReportPackage[]> {
  if (!paths.length || paths.length > 16)
    throw Error('Invalid report selection');
  let remaining = MAX_PACKAGE_JSON_BYTES;
  // Independent input and IPC budgets. Account for array brackets and commas
  // as well as UTF-8 expansion, scoped IDs and resolved media URLs.
  let expanded = MAX_PACKAGE_JSON_BYTES - 2;
  const checks: Array<() => Promise<void>> = [];
  let prompted = false;
  function append(
    pkg: ReportPackage,
    root: string,
    verify: () => Promise<void>,
  ) {
    capture?.(pkg, root, verify);
    expanded -=
      Buffer.byteLength(JSON.stringify(pkg)) + (result.length ? 1 : 0);
    if (expanded < 0) throw Error('Report output limit');
    result.push(pkg);
  }
  const seen = new Set<string>();
  const result: ReportPackage[] = [];
  for (const selected of paths) {
    if (
      !path.isAbsolute(selected) ||
      !/\.(stpkg|scvideo)$/i.test(selected) ||
      !(await lstat(selected)).isDirectory()
    )
      throw Error('Invalid package');
    const root = await realpath(selected);
    if (seen.has(root)) throw Error('Duplicate source');
    seen.add(root);
    const { member, verify } = reportMembers(root);
    checks.push(verify);
    async function text(relative: string, limit = remaining) {
      const bytes = await readBoundedSportscodeMetadata(
        await member(relative),
        Math.min(limit, remaining),
      );
      if (bytes.length > remaining) throw Error('Report metadata limit');
      remaining -= bytes.length;
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    if (/\.scvideo$/i.test(root)) {
      const ask: ConfirmReportClock | undefined = confirmClock
        ? async (_title, clock) => {
            prompted = true;
            return confirmClock(
              `選択 ${result.length + 1}/${paths.length} · ${JSON.stringify(selected)}`,
              clock,
            );
          }
        : undefined;
      append(
        await readNativeReport(root, member, text, expanded, ask),
        root,
        verify,
      );
      continue;
    }
    async function read(relative: string): Promise<unknown> {
      return JSON.parse(await text(relative));
    }
    const data = await read('timeline.json');
    const timelines =
      readTimelineCollection(data)?.timelines ??
      (checked(data) ? [{ name: 'Timeline', document: data }] : []);
    const config = await read('.metadata/config.json');
    if (!timelines.length || !isPlainObject(config))
      throw Error('Unsupported report source');
    const teams = [config.team1Name, config.team2Name].map((t) =>
      typeof t === 'string' ? t : '',
    );
    const angles = await readReportAngles(config, member);
    const sync = normalizeSyncDataPayload(config.syncData);
    // A single legacy secondary offset says nothing about a third camera.
    const synchronized =
      angles.length > 2 &&
      sync?.isAnalyzed &&
      sync.angleOffsets?.length === angles.length &&
      sync.angleOffsets[0] === 0 &&
      angles.every((a, i) => a.offsetSeconds === sync.angleOffsets?.[i]);
    append(
      {
        title: path.basename(root),
        timelines,
        teams,
        angles,
        ...(synchronized && { sequence: 'synchronized' as const }),
      },
      root,
      async () => {
        // A surviving angle can still be previewed in Report. Do not
        // promote a partial camera set to a different Playlist slot.
        if (
          !Array.isArray(config.angles) ||
          config.angles.length !== angles.length
        )
          throw Error('Incomplete Report angles');
        await verify();
      },
    );
  }
  if (prompted) for (const verify of checks) await verify();
  return result;
}
