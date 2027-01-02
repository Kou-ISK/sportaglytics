import { chartBounds, chartIntegers, type ObservedChart } from '../../../src/types/settings/observedChart';
import { UnsupportedWindow } from './binaryPropertyList';
import type { Archive } from './nativeArchive';

// Retain only directly typed, bounded scalar observations. Keep "chart" in
// omittedButtonFields, even if every field we know how to show was present.
export function observeChart(archive: Archive, ref?: number): ObservedChart | 'unreadable' | undefined {
  if (ref === undefined) return;
  const p = archive.plist;
  try {
    const fields = p.dict(archive.deref(ref));
    const data: ObservedChart = {};
    for (const key of chartIntegers) {
      const item = fields.get(key);
      if (item !== undefined) data[key] = p.integer(item);
    }
    for (const key of chartBounds) {
      const item = fields.get(key);
      if (item !== undefined) data[key] = p.coordinate(item);
    }
    const portrait = fields.get('heatMapFieldIsPortrait');
    if (portrait !== undefined) data.heatMapFieldIsPortrait = p.boolean(portrait);
    if (Object.keys(data).length) return data;
  } catch (error) {
    if (!(error instanceof UnsupportedWindow)) throw error;
    return 'unreadable';
  }
}
