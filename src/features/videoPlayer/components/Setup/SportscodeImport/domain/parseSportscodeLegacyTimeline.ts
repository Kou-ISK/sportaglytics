import type { TimelineDocument } from '../../../../../../types/timeline/core';
import { isWithinPackageJsonSizeLimit } from '../../../../../../shared/packageJsonLimits';
import { validateTimelineDocumentData } from '../../../../../../shared/timeline/timelineValidation';

import { stripSportscodeLegacyTimelineProlog } from '../../../../../../shared/timeline/sportscodeLegacyEnvelope';

const maxRecords = 50_000;
const error = (reason: string): never => {
  throw new Error(`旧Sportscodeタイムラインを読み込めません（${reason}）。`);
};

const scalar = (
  node: Element | undefined,
  type: string,
  reason: string,
): string => {
  if (
    node?.tagName !== type ||
    node.children.length ||
    node.attributes.length ||
    node.namespaceURI
  )
    return error(reason);
  return node.textContent ?? '';
};
const checkedChildren = (
  node: Element | undefined,
  type: string,
  reason: string,
): Element[] => {
  if (node?.tagName !== type || node.attributes.length || node.namespaceURI)
    return error(reason);
  if (
    Array.from(node.childNodes).some(
      (n) => n.nodeType === 3 && n.textContent?.trim(),
    )
  )
    return error(reason);
  return Array.from(node.children);
};
const dict = (
  node: Element | undefined,
  reason: string,
): Map<string, Element> => {
  const children = checkedChildren(node, 'dict', reason);
  if (children.length % 2 || children.length > 200) return error(reason);
  const values = new Map<string, Element>();
  for (let i = 0; i < children.length; i += 2) {
    const key = scalar(children[i], 'key', reason);
    if (!key || values.has(key)) return error(reason);
    values.set(key, children[i + 1]);
  }
  return values;
};
const id = (value: Element | undefined, reason: string): string => {
  const name = scalar(value, 'string', reason);
  if (!name.trim() || name.includes('\0') || name.length > 2048)
    return error(reason);
  return name;
};
const num = (
  node: Element | undefined,
  type: 'integer' | 'real',
  reason: string,
): number => {
  const s = scalar(node, type, reason).trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))
    return error(reason);
  const v = Number(s);
  if (!Number.isFinite(v) || (type === 'integer' && !Number.isSafeInteger(v)))
    return error(reason);
  return v;
};
const color = (value: Element | undefined): string => {
  const channels = dict(value, '行色');
  return (
    '#' +
    ['red', 'green', 'blue']
      .map((channel) => {
        const n = num(channels.get(channel), 'integer', '行色');
        if (n < 0 || n > 65535) return error('行色');
        return Math.round((n / 65535) * 255)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
};

export interface ParsedSportscodeLegacyTimeline {
  document: TimelineDocument;
  reportedDurationSeconds: number;
  warnings: string[];
}

/** Observed TLCodes XML plist subset. Do not follow stored paths or deserialize drawing data. */
export const parseSportscodeLegacyTimeline = (
  input: string,
): ParsedSportscodeLegacyTimeline => {
  const body = stripSportscodeLegacyTimelineProlog(input);
  const xml = new DOMParser().parseFromString(body, 'application/xml');
  const plist = xml.documentElement;
  if (
    xml.querySelector('parsererror') ||
    plist.tagName !== 'plist' ||
    plist.namespaceURI ||
    plist.attributes.length !== 1 ||
    plist.getAttribute('version') !== '1.0' ||
    plist.children.length !== 1
  )
    return error('XML plist形式');
  const root = dict(plist.children[0], 'タイムライン');
  if (num(root.get('application version'), 'integer', '作成版') !== 11002034)
    return error('未確認の作成版');
  id(root.get('unique_ID_timeline'), 'タイムラインID');
  const controls = dict(root.get('controls'), '時刻設定');
  if (
    num(controls.get('movie_time_seconds_offset'), 'real', '映像との時刻差') !==
    0
  )
    return error('未対応の映像との時刻差');
  const duration = num(
    root.get('movie_duration_seconds'),
    'real',
    '映像の長さ',
  );
  if (duration <= 0 || duration > 86400) return error('映像の長さ');

  const rows = checkedChildren(root.get('rows'), 'array', '行一覧');
  if (rows.length > maxRecords) return error('行数');
  const document: TimelineDocument = { version: 2, rows: [], instances: [] };
  for (const node of rows) {
    const row = dict(node, '行');
    const rowName = id(row.get('row_name'), '行名');
    document.rows.push({
      id: id(row.get('unique_ID'), '行ID'),
      name: rowName,
      color: color(row.get('color')),
    });
    const instances = checkedChildren(
      row.get('instances'),
      'array',
      '場面一覧',
    );
    if (document.instances.length + instances.length > maxRecords)
      return error('場面数');
    for (const child of instances) {
      const clip = dict(child, '場面');
      if (
        Array.from(clip.keys()).some(
          (key) =>
            ![
              'unique_ID',
              'start_time',
              'end_time',
              'labels',
              'instance_note',
            ].includes(key),
        )
      )
        return error('未確認の場面項目');
      const startTime = num(clip.get('start_time'), 'real', '開始時刻');
      const endTime = num(clip.get('end_time'), 'real', '終了時刻');
      if (startTime < 0 || endTime < startTime || endTime > duration)
        return error('映像範囲外の場面');
      if (checkedChildren(clip.get('labels'), 'array', 'ラベル一覧').length > 0)
        return error('未確認の旧ラベル形式');
      document.instances.push({
        id: id(clip.get('unique_ID'), '場面ID'),
        actionName: rowName,
        startTime,
        endTime,
        memo: clip.has('instance_note')
          ? scalar(clip.get('instance_note'), 'string', '場面メモ')
          : '',
        labels: [],
      });
    }
  }
  document.instances.sort((a, b) => a.startTime - b.startTime);
  validateTimelineDocumentData(document);
  if (!isWithinPackageJsonSizeLimit(JSON.stringify(document)))
    return error('変換結果のサイズ');
  return {
    document,
    reportedDurationSeconds: duration,
    warnings: [
      '対応する元映像を自分で指定してください。記録されたパスや同名ファイルを自動では開きません。',
      '描画・オーバーレイ・ウィンドウの設定は取り込みません。',
    ],
  };
};
