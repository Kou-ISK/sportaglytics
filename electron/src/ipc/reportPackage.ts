import { readNativeReport, type ConfirmReportClock } from './reportNative';
import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { readReportAngles } from './reportAngles';
import { MAX_PACKAGE_JSON_BYTES } from '../../../src/shared/packageJsonLimits';
import { readTimelineCollection } from '../../../src/shared/timeline/timelineCollection';
import { validateTimelineDocumentData } from '../../../src/shared/timeline/timelineValidation';
import type { TimelineDocument } from '../../../src/types/timeline/core';
import type { ReportPackage } from '../../../src/types/ipc/reportPackage';
import { readBoundedSportscodeMetadata } from './readBoundedSportscodeMetadata';
import { isPlainObject } from './ipcPayloadGuards';

function checked(value: unknown): value is TimelineDocument {
  validateTimelineDocumentData(value);
  return isPlainObject(value) && value.version === 2;
}

// No migrations, package creation, source discovery or writes in Report.
export async function readReportPackages(
  paths: string[],
  confirmClock?: ConfirmReportClock,
): Promise<ReportPackage[]> {
  if (!paths.length || paths.length > 16)
    throw Error('Invalid report selection');
  let remaining = MAX_PACKAGE_JSON_BYTES;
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
    async function member(relative: string) {
      const parts = relative.split(/[\\/]/);
      if (parts.some((s) => !s || s === '.' || s === '..' || s.includes(':')))
        throw Error('Invalid member');
      let file = root;
      for (const part of parts) {
        file = path.join(file, part);
        if ((await lstat(file)).isSymbolicLink())
          throw Error('Indirect member');
      }
      if ((await realpath(file)) !== file || !(await lstat(file)).isFile())
        throw Error('Invalid file');
      return file;
    }
    async function text(relative: string, limit = remaining) {
      const bytes = await readBoundedSportscodeMetadata(
        await member(relative),
        Math.min(limit, remaining),
      );
      // Stream manifests may finish concurrently.
      if (bytes.length > remaining) throw Error('Report metadata limit');
      remaining -= bytes.length;
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    if (/\.scvideo$/i.test(root)) {
      result.push(await readNativeReport(root, member, text, confirmClock));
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
    result.push({ title: path.basename(root), timelines, teams, angles });
  }
  return result;
}
