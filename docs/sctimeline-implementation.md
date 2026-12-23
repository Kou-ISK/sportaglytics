# SCTimeline JSONとSportscode XML

SCTimelineとXMLは別の入力経路です。SCTimelineは既存の`timeline.rows[].instances[]` JSON converterであり、メニューと保存ダイアログは「SCTimeline（JSON）」と表示します。既定の出力名は`timeline.SCTimeline`です。旧既定名`SportscodeXML.SCTimeline`から名前だけを変更し、JSON構造・拡張子・読み込み条件は変更しません。XML bytesの出力やSportscodeネイティブパッケージへの書き込みを実装するものではありません。

## 既存TimelineへのJSON取り込みと出力

`timelineImportExportService`がJSON配列を先に判定し、SCTimeline JSON構造をfallbackとして扱います。成功すると現在の場面一覧を置き換え、暗黙mergeはしません。通常JSON入力は時刻・ID・ラベルを検証してから正規化します。旧actionType/actionResultはType/Result labelsへ移します。

「ファイル」→「エクスポート」→「SCTimeline（JSON）」は表示中のタイムラインを1件書き出します。空の行も含め、保存済みの行 ID・行名・順序・色と、その行に属する場面の ID・時刻・ノート・ラベルを出力します。グループ未指定のラベルは空のグループ名で書き出します。複数タイムラインのパッケージでは切り替え後にもう一度書き出して別の文書を作れます。出力した文書を行ごと読み直すには「Sportscodeデータから作成」で単体ファイルと対応映像を選び、新規 `.stpkg` に保存します。JSON配列とCSVは場面中心です。TimelineメニューのCSVはType/Result以外のラベル群や内部メタデータを保持しません。分析画面のデータCSVは全ラベル群の列を含みますが、これも完全バックアップではありません。完全な分析を保管・移動するときは`.stpkg`を保存してください。SCTimelineでの外部Sportscode実機往復は未検証です。

## 表計算ソフト向けCSVの文字列

Timeline、分析データ、マトリクスのCSVは、文字列をダブルクォートで囲み、内部のダブルクォートを二重化します。セルの先頭が`=`・`+`・`-`・`@`または全角の`＝`・`＋`・`－`・`＠`になる文字列には、先頭にアポストロフィ`'`を付けます。先頭の空白やBOMに続く記号、先頭の空白に続くタブ・改行・復帰も対象です。区切り文字・改行は引用したセル内に保持します。

例えばノートの`=1+1`はCSVでは`"'=1+1"`となります。先頭の`'`はソフトによって表示され、プログラムで読み込む場合には値の一部になります。文字列の`-2.5`にも接頭辞が付きますが、マトリクスの数値や分析データの秒数・件数は元の数値表現を保ちます。アプリ内のノート、保存済み`.stpkg`、JSON/SCTimeline出力は変更しません。正確な文字列の交換にはJSONを、完全な分析の保管には`.stpkg`を使ってください。マトリクスのXLSXは文字列セルと数値セルを区別し、CSV用接頭辞を追加しません。

これは式としての解釈を抑える出力処理です。すべての表計算ソフトや、編集・再保存後のCSVの挙動を保証するものではありません。表計算ソフトで読み込む際は文字列列として扱い、再保存したCSVを共有するときにも出力内容を確認してください。[OWASPのCSV Injection解説](https://community.owasp.org/attacks/CSV_Injection)も、ソフト間の違いと再保存で保護が失われる制限を説明しています。自動試験では出力bytes・引用・数値保持・元データ不変を検査し、Excel/LibreOffice実機での式実行は検証していません。

| 責務                   | 正本                                                                |
| ---------------------- | ------------------------------------------------------------------- |
| 型                     | `src/types/timeline/sportscode.ts`、`core.ts`                       |
| pure JSON converter    | `src/utils/scTimelineConverter.ts`                                  |
| serialize / format選択 | `src/features/videoPlayer/app/utils/timelineImportExportService.ts` |
| native I/O             | 同featureのgatewayと`window.electronAPI`                            |

## Sportscode公式Edit List XML

XMLは起動画面の専用操作で、明示的に選んだ映像と秒数補正から別の新規`.stpkg`を作ります。既存Timelineへの上書きとは分けます。フィールド対応、拒否条件、原本保護、検証限界は[パッケージ互換とXML仕様](package-compatibility.md#sportscode-xmlから新規作成)を正本とします。

Rendererの`Setup/SportscodeImport/domain`がXMLを解析し、Hookが入力・確認・取消を管理し、Viewはpropsだけで描画します。Gatewayと専用IPCがbounded XML読取・hash確認・動画copy/probe・容量確認・完成renameを担当します。Mainはsenderとrequest、version 2文書、原本hash・映像範囲を検証します。XML parser自体はRenderer側です。

設計判断は[ADR 0009](adr/0009-timeline-import-export-interoperability.md)、検証入口は[Testing](testing.md#パッケージ互換と保存保護)を参照してください。

## 開いている試合への取り込み

「ファイル」→「インポート」→「SCTimeline（JSON）」は、選択中の文書の場面一覧を置き換える。ダイアログ表示後または読み取り中に対象文書が変わった場合、編集中の行や場面が更新された場合、編集不能になった場合、古い読み取り結果を適用しない。場面が0件の SCTimeline、空の行名、時刻逆転、重複した場面 ID、ラベル名・グループやノートの型異常も置き換え前に拒否する。従来の交換用 JSON では行のメタデータが省略されることがあるため、元の行定義を使う。空行や行色も移行する場合は新規プロジェクトの読み込みを使う。

| 入口 | 検査内容 | 残る境界 |
| --- | --- | --- |
| 既存試合へのインポート | useTimelineExportImport.test.ts の切替・変更・閉鎖と timelineImportExportService.test.ts の不正データ。e2e-sportscode-native-import.mjs --retain-timelines の実メニューから不正入力を拒否し、同名のグループなし／あり両ラベルとメモを選択文書だけに保存 | ファイル選択は自動化。純正アプリでの比較は未実施 |
| .SCVideo を開く、複数映像・タイムラインを切替、書き出して再開 | 同じ試験の合成2映像・2文書で行順、空行、ID、時刻、メモ、ラベル、再生、原本のバイト列を照合 | 未同定の分割映像間の時差や空白はファイル名・更新時刻から補わない |
| 旧 plist とその他の属性 | parseSportscodeLegacyTimeline では時刻差0の確認済み構造に限定。非空の旧ラベル配列は拒否 | 旧ラベルの構造、独立したマーカーの種別・時刻基準と識別子は対応標本が必要。JSON の場面タグだけで移行成功としない |

### 既存の複数タイムラインに場面を取り込む場合

初回に複数のタイムラインを保持する場合と同じ ID 生成関数を使い、既存の別タイムラインと衝突する取り込み場面だけに選択文書の名前を付ける。非表示側の ID はプレイリストから参照されるため変更しない。再出力した一意の ID は再取り込み時にも維持する。生成後も ID が重複する場合や、全タイムラインを合わせた保存結果が JSON の上限を超える場合は置換を中止する。

合成2文書のメニュー試験では、非表示側と同じ ID の場面にグループの有無だけが異なる同名ラベルを付けて取り込む。全体を保存し、再起動後に表示中の文書を再出力して ID、メモ、ラベル、時刻を照合する。JSON 出力時はグループなしを空文字にする。
