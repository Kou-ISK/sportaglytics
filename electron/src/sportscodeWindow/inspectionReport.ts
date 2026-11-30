import type { Inspection } from './inspection';
const esc = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] ?? '',
  );
const label = (s: string): string =>
  esc(s.length > 140 ? s.slice(0, 139) + '…' : s);
const CAP = 1024;
export function inspectionReport(name: string, result: Inspection): string {
  const duplicate = new Set(result.duplicateIds);
  const names = new Map(result.buttons.map((b) => [b.key, b.name]));
  const title = (key: number): string =>
    label(names.get(key) ?? '一覧にないボタン') +
    ' <small>#' +
    key +
    '</small>';
  const section = (
    heading: string,
    columns: string[],
    rows: string[][],
    total: number,
  ): string =>
    '<h2>' +
    heading +
    ' <small>' +
    total +
    '件</small></h2>' +
    (total === 0
      ? '<p>なし</p>'
      : '<table><thead><tr>' +
        columns.map((c) => '<th>' + c + '</th>').join('') +
        '</tr></thead><tbody>' +
        rows
          .map(
            (r) =>
              '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>',
          )
          .join('') +
        '</tbody></table>' +
        (total > rows.length
          ? '<p>表示は先頭' +
            rows.length +
            '件まで。総数は全件を集計しています。</p>'
          : ''));
  return (
    '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>コードウィンドウの検査</title><style>html{color-scheme:light dark;font:14px system-ui}body{margin:24px 32px}h1{font-size:20px}h2{font-size:16px;margin-top:24px}small{font-size:12px;opacity:.7}table{border-collapse:collapse;width:100%}td,th{padding:5px 8px;text-align:left;vertical-align:top;border-bottom:1px solid GrayText;overflow-wrap:anywhere}p{line-height:1.55}</style></head><body>' +
    '<h1>' +
    label(name) +
    '</h1><p>読み取り専用の検査です。ボタンの実行・記録・編集はできません。原本と現在のタイムラインは変更されません。</p>' +
    '<p>スクリプト付き ' +
    result.buttons.filter((b) => b.hasScript).length +
    ' ボタン · 重複ID ' +
    result.duplicateIds.length +
    ' 種類 · リンク先不明 ' +
    result.links.filter((l) => l.unresolved).length +
    ' 件</p>' +
    section(
      'ボタン',
      ['名前 / 原本内キー', 'スクリプトID', 'スクリプト'],
      result.buttons
        .slice(0, CAP)
        .map((b) => [
          title(b.key),
          label(b.identifier || '未設定') +
            (b.identifier && duplicate.has(b.identifier) ? '（重複）' : ''),
          b.hasScript ? 'あり（実行なし）' : 'なし',
        ]),
      result.buttons.length,
    ) +
    section(
      '名前の参照候補',
      ['参照元', '行', '参照したID', '原本内での完全一致'],
      result.references
        .slice(0, CAP)
        .map((r) => [
          title(r.from),
          String(r.line),
          label(r.id),
          r.target !== undefined
            ? title(r.target)
            : r.matches
              ? '複数一致（特定せず）'
              : 'なし',
        ]),
      result.references.length,
    ) +
    '<p>単独の BUTTON NAME / # による代入行のみ。実行時の反映順・過去の記録への影響は判定しません。</p>' +
    section(
      'リンク',
      ['元', '先', '原本の種別番号'],
      result.links
        .slice(0, CAP)
        .map((l) => [title(l.from), title(l.to), String(l.kind)]),
      result.links.length,
    ) +
    '<p>原本内キー（#数字）は名前やスクリプトIDとは別です。種別番号からリンクの実行動作は推定していません。</p></body></html>'
  );
}
