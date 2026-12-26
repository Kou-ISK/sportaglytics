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
function sectionProfile(profile: NonNullable<Inspection['archiveProfile']>) {
  const rows = profile.shapes
    .map(
      (s) =>
        '<li>' +
        esc(s.role) +
        ' ' +
        esc(s.classes.join(' → ')) +
        ' ' +
        esc(s.fields.join(', ')) +
        (s.refs.length
          ? ' UID ' +
            esc(s.refs.slice(0, 64).join(', ')) +
            (s.refs.length > 64 ? '…' : '')
          : '') +
        '</li>',
    )
    .join('');
  return (
    '<details><summary>原本の構造（参考情報）</summary><p>' +
    esc(profile.issues.join(', ')) +
    '</p><ul>' +
    rows +
    '</ul></details>'
  );
}
const previewIssue = {
  limit: '上限を超えています',
  syntax: '構文を解釈できません',
  unsupported: 'プレビュー対象外の構文',
  'missing-name': '参照先の保存名がありません',
  'ambiguous-name': '参照先のボタン名が重複しています',
  'unavailable-name': '保存名で指定したコードの記録状態を確認できません',
  'missing-id': '参照先IDがありません',
  'ambiguous-id': '参照先IDが重複しています',
  'undefined-variable': '未定義の変数',
} as const;
export function inspectionReport(name: string, result: Inspection): string {
  const profile = result.archiveProfile;
  const provenance = profile
    ? '<p>NSKeyedArchiver 外側 ' +
      (profile.outerVersion ?? '不明') +
      ' / 内側 ' +
      (profile.innerVersion ?? '不明') +
      ' / 文書版 ' + esc(profile.documentVersion === null ? '不正' : profile.documentVersion ?? '未記載') +
      '（' +
      esc(profile.payload) +
      ' / ' +
      esc(profile.envelope) +
      '）。Sportscode の製品版とリンク動作は未判定です。</p>' +
      sectionProfile(profile)
    : '';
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
  const scripted = result.buttons.filter((button) => button.textPreview);
  return (
    '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>コードウィンドウの検査</title><style>html{color-scheme:light dark;font:14px system-ui}body{margin:24px 32px}h1{font-size:20px}h2{font-size:16px;margin-top:24px}small{font-size:12px;opacity:.7}table{border-collapse:collapse;width:100%}td,th{padding:5px 8px;text-align:left;vertical-align:top;border-bottom:1px solid GrayText;overflow-wrap:anywhere}p{line-height:1.55}</style></head><body>' +
    '<h1>' +
    label(name) +
    '</h1><p>読み取り専用の検査です。ボタンの実行・記録・編集はできません。原本と現在のタイムラインは変更されません。</p>' +
    provenance +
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
      '文字列スクリプトのプレビュー',
      ['ボタン', '名前の候補（RENAME）', '表示の候補（SHOW）', '判定'],
      scripted.slice(0, CAP).map((button) => {
        const result = button.textPreview;
        return result?.ok
          ? [
              title(button.key),
              result.value.rename === undefined
                ? '―'
                : label(result.value.rename) || '（空）',
              result.value.show === undefined
                ? '―'
                : label(result.value.show) || '（空）',
              '候補のみ',
            ]
          : [
              title(button.key),
              '―',
              '―',
              result
                ? result.issue.line + '行目: ' + previewIssue[result.issue.code]
                : 'プレビューなし',
            ];
      }),
      scripted.length,
    ) +
    '<p>原本の名前だけを使った静的な試算です。表示や記録は変更せず、実行の順序・条件分岐・別ウィンドウ・集計には対応していません。</p>' +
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
