// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseSportscodeLegacyTimeline } from './parseSportscodeLegacyTimeline';

const clip = (id: string, start: number, end: number, labels = '') =>
  `<dict><key>unique_ID</key><string>${id}</string>
     <key>start_time</key><real>${start}</real>
     <key>end_time</key><real>${end}</real>
     <key>labels</key><array>${labels}</array></dict>`;
const row = (id: string, name: string, items = '') =>
  `<dict><key>unique_ID</key><string>${id}</string>
    <key>row_name</key><string>${name}</string>
    <key>color</key><dict><key>red</key><integer>65535</integer>
       <key>green</key><integer>32768</integer><key>blue</key><integer>0</integer></dict>
    <key>instances</key><array>${items}</array></dict>`;
const header = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">`;
const fixture = (
  rows = row('second', '攻撃 &amp; 支援', clip('b', 1.25, 2.5)) +
    row('first', '空行'),
  offset = 0,
) => `${header}
<plist version="1.0"><dict>
  <key>application version</key><integer>11002034</integer>
  <key>unique_ID_timeline</key><string>synthetic</string>
  <key>movie_duration_seconds</key><real>3.0</real>
  <key>controls</key><dict><key>movie_time_seconds_offset</key><real>${offset}</real></dict>
  <key>path__linked_movie_path</key><string>/not/a/file/to/open.mp4</string>
  <key>drawing</key><data>YWJjZA==</data>
  <key>rows</key><array>${rows}</array>
</dict></plist>`;

describe('observed legacy Sportscode timeline subset', () => {
  it('keeps row order, empty rows, RGB16 color, and exact times/IDs while omitting stored paths', () => {
    const parsed = parseSportscodeLegacyTimeline(fixture());
    expect(parsed.reportedDurationSeconds).toBe(3);
    expect(parsed.document).toEqual({
      version: 2,
      rows: [
        { id: 'second', name: '攻撃 & 支援', color: '#ff8000' },
        { id: 'first', name: '空行', color: '#ff8000' },
      ],
      instances: [
        {
          id: 'b',
          actionName: '攻撃 & 支援',
          startTime: 1.25,
          endTime: 2.5,
          labels: [],
          memo: '',
        },
      ],
    });
    expect(JSON.stringify(parsed)).not.toContain('/not/a/file');
    expect(parsed.warnings.join(' ')).toContain('描画');
  });

  it('preserves optional instance notes from older files', () => {
    const annotated = clip('a', 1, 2).replace(
      '</dict>',
      '<key>instance_note</key><string>攻撃 &amp; 支援&#10;次の局面</string></dict>',
    );
    const parsed = parseSportscodeLegacyTimeline(
      fixture(row('r', 'AT', annotated)),
    );
    expect(parsed.document.instances[0].memo).toBe('攻撃 & 支援\n次の局面');
  });

  it.each([
    [fixture().replace('/DTDs/PropertyList', '/Other/PropertyList'), 'XML宣言'],
    [
      fixture().replace('</plist>', '<?anything do-not-interpret?></plist>'),
      'XML宣言',
    ],
    [fixture().replace('11002034', '11002035'), '作成版'],
    [fixture(row('r', 'AT', clip('a', 1, 2)), 0.25), '時刻差'],
    [fixture(row('r', 'AT', clip('a', 1, 3.01))), '範囲外'],
    [
      fixture(row('r', 'AT', clip('a', 1, 2, '<string>海外</string>'))),
      'ラベル',
    ],
    [fixture().replace('<key>row_name</key>', '<key>unique_ID</key>'), '行'],
  ])(
    'does not return a partial conversion for unsupported data %#',
    (input, reason) => {
      expect(() => parseSportscodeLegacyTimeline(input)).toThrow(reason);
    },
  );
});
