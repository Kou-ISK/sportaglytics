import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  MAX_PACKAGE_JSON_BYTES,
  isWithinPackageJsonSizeLimit,
} from '../../../src/shared/packageJsonLimits';
import { convertSportscodeNativeTimeline } from '../../../src/shared/timeline/sportscodeNativeTimeline';
import {
  scopedTimelineInstanceId,
  timelineInstancePrefix,
  type TimelineCollection,
} from '../../../src/shared/timeline/timelineCollection';
import { listNativeSportscodePackageTimelines } from './sportscodeNativeProbe';
import { readBoundedSportscodeMetadata } from './readBoundedSportscodeMetadata';

export async function readSportscodeTimelineCollection(
  source: string,
  active: string,
  expectedNames: string[],
) {
  const { root, names } = await listNativeSportscodePackageTimelines(source);
  if (
    !names.includes(active) ||
    names.length < 2 ||
    JSON.stringify(names) !== JSON.stringify(expectedNames)
  )
    throw Error(
      'タイムライン一覧が変更されました。元のパッケージを選び直してください。',
    );
  const collection: TimelineCollection = { version: 3, active, timelines: [] };
  const hash = createHash('sha256');
  let remaining = MAX_PACKAGE_JSON_BYTES;
  for (const name of names) {
    const file = path.join(root, name);
    const bytes = await readBoundedSportscodeMetadata(file, remaining);
    remaining -= bytes.length;
    const document = convertSportscodeNativeTimeline(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
    collection.timelines.push({ name, document });
    hash.update(
      JSON.stringify([name, createHash('sha256').update(bytes).digest('hex')]),
    );
  }
  scopeTimelineIds(collection.timelines);
  if (!isWithinPackageJsonSizeLimit(JSON.stringify(collection)))
    throw Error('タイムラインの合計が16 MiBを超えています。');
  return { collection, hash: hash.digest('hex') };
}

export function scopeTimelineIds(timelines: TimelineCollection['timelines']) {
  // Playlists resolve instances by id across a package. Two independent
  // source timelines can contain the same id after the author duplicates one.
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { document } of timelines) {
    for (const { id } of document.instances) {
      if (seen.has(id)) duplicates.add(id);
      seen.add(id);
    }
  }
  for (const { name, document } of timelines) {
    for (const item of document.instances) {
      if (
        duplicates.has(item.id) ||
        item.id.startsWith(timelineInstancePrefix)
      ) {
        item.id = scopedTimelineInstanceId(name, item.id);
      }
    }
  }
}
