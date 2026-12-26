/** Hudl Batch Rename CSV: ID in column one, application presets across columns. */
export type BatchRenameTable = {
  presets: readonly string[];
  rows: readonly { id: string; names: readonly string[] }[];
};

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): Result<never> => ({ ok: false, error });
export const BATCH_RENAME_MAX_BYTES = 256 * 1024;

export const parseBatchRenameCsv = (
  source: string,
): Result<BatchRenameTable> => {
  if (source.length > BATCH_RENAME_MAX_BYTES)
    return fail('CSVのサイズが上限を超えています。');
  const text = source.replace(/^\uFEFF/, '');
  if (text.includes('\0') || text.includes('\uFFFD'))
    return fail('UTF-8のCSVを選んでください。');
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let state: 'plain' | 'quoted' | 'closed' = 'plain';
  const finishField = () => {
    record.push(field);
    field = '';
    state = 'plain';
  };
  const finishRecord = () => {
    finishField();
    if (record.length > 1 || record[0].trim()) records.push(record);
    record = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (state === 'quoted') {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else state = 'closed';
    } else if (ch === ',') finishField();
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      finishRecord();
    } else if (state === 'closed') {
      return fail(
        `CSVの${records.length + 1}レコード目に不正な引用符があります。`,
      );
    } else if (ch === '"') {
      if (field)
        return fail(
          `CSVの${records.length + 1}レコード目に不正な引用符があります。`,
        );
      state = 'quoted';
    } else field += ch;
  }
  if (state === 'quoted') return fail('CSVに閉じていない引用符があります。');
  finishRecord();
  const [head, ...body] = records;
  const presets = head?.slice(1).map((name) => name.trim()) ?? [];
  if (
    !presets.length ||
    presets.length > 64 ||
    !body.length ||
    body.length > 2000
  )
    return fail(
      '1行目にセット名、2行目以降にボタンIDと名前を指定してください。',
    );
  if (presets.some((name) => !name) || new Set(presets).size !== presets.length)
    return fail('最初の行のセット名は空欄や重複のない名前にしてください。');
  const ids = new Set<string>();
  const rows: { id: string; names: string[] }[] = [];
  for (const [index, [rawId, ...names]] of body.entries()) {
    const id = rawId.trim();
    if (!id || names.length !== presets.length)
      return fail(
        `CSVの${index + 2}レコード目のIDまたは列数を確認してください。`,
      );
    if (ids.has(id)) return fail(`CSV内でボタンID「${id}」が重複しています。`);
    ids.add(id);
    rows.push({ id, names });
  }
  return { ok: true, value: { presets, rows } };
};

type BatchButton = {
  id: string;
  name: string;
  scriptIdentifier?: string;
  type: string;
};
export type BatchRenameChange = {
  id: string;
  identifier: string;
  before: string;
  after: string;
};

export const planBatchRename = (
  table: BatchRenameTable,
  preset: number,
  buttons: readonly BatchButton[],
  editableNativeIds?: ReadonlySet<string>,
): Result<readonly BatchRenameChange[]> => {
  if (!Number.isInteger(preset) || !table.presets[preset])
    return fail('セットを選んでください。');
  const identities = new Set<string>();
  const byIdentifier = new Map<string, BatchButton | null>();
  for (const button of buttons) {
    if (identities.has(button.id))
      return fail('ボタンの内部 ID が重複しています。');
    identities.add(button.id);
    const id = button.scriptIdentifier;
    if (id) byIdentifier.set(id, byIdentifier.has(id) ? null : button);
  }
  const value: BatchRenameChange[] = [];
  for (const { id, names } of table.rows) {
    const after = names[preset];
    // Blank cells leave the target untouched. No change is applied until the
    // entire selected set has been checked and the user confirms the preview.
    if (!after.trim()) continue;
    const target = byIdentifier.get(id);
    if (target === null)
      return fail(`コードウィンドウのボタンID「${id}」が重複しています。`);
    if (!target) return fail(`ボタンID「${id}」が見つかりません。`);
    if (target.type === 'native' && !editableNativeIds?.has(target.id))
      return fail(
        `「${id}」は種類・参照・スクリプト・リンクを確認してください。固定名を持つ独立したコードとラベルが対象です。`,
      );
    if (target.type === 'native' && after.length > 4096)
      return fail(`「${id}」の名前は4096文字以内にしてください。`);
    if (after !== target.name)
      value.push({ id: target.id, identifier: id, before: target.name, after });
  }
  return { ok: true, value };
};
