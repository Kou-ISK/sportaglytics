# Code Window の操作別受入条件

[試合を開いてから映像を共有するまでの P0 受入表](analysis-acceptance.md)で業務全体を判定する。下記の操作例と版別の試験は個別の根拠として使う。

> [直接読込と実行検査の対応範囲](code-window-contract.md#コードウィンドウの対応範囲)を参照。以下の過去の未分類数や A〜D 区分は当時の静的監査・比較課題を示す。現在の操作成功数とは別に扱う。

[語彙90項目の一覧](sportscode-acceptance.md#公式用語集と実行範囲)のうち、入力や記録に直接必要な32項目を判定する。判定単位は「ある入力で何を保存できるか」。表の「確認」は合成入力で検査する範囲を示す。ファイル形式やアプリ全体の合格率へは換算しない。

## 明示した役割と純正から読み取る役割

[Chart とボタンの受入](sportscode-acceptance.md#chart-の確認範囲)では、作業文書に明示した Inactive を静的な色の参照先にし、Toggle が押下時の色を選択する。別のラベルが同じ状態を読むときも、色の反映によって状態は切り替わらない。Make Movie の対象と Chart のセルは同じタイムラインの確定場面から選ぶ。作業文書に記録するのは ID、式と表示条件で、押下状態や検索結果は保存しない。

これらは STCW の実行例。純正のボタン種別とリンクの数値から役割を付ける根拠には使わない。以下の20項目では、純正の出力と操作順を実物で比較する課題を維持する。

## 状態に応じた値の選択と書き込みの中止

Hudl の [IF](https://support.hudl.com/s/article/if-sportscode) は真偽で実行する文を切り替える。ここでは同じ変数への文字列の代入に限定する。[BUTTON STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary) で押下と解除を読み、[EXIT](https://support.hudl.com/s/article/exit-sportscode?topic=Glossary) で後続行を止められる。[ADD LABEL](https://support.hudl.com/s/article/add-label?topic=Glossary) の追跡 ID は区間ごとに扱う。[動的な名前の例](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US&topic=Common_Workflows_Scripting) も状態、変数、グループ付きの付与を組み合わせる。以下はこれらを組み合わせた独自の合成例。

1. 5ボタンの合成アーカイブ `writer-choice.synthetic.b64` を復号して開く。記録元の状態と別コードの状態は、宣言された ID または一意な保存名で解決する。手動ラベルは空文字で初期化した変数を値・グループごとに二択で設定し、後続の RENAME と RENAME GROUP に渡す。
2. 長い区間を開き、最初の記録で内側の値を自動付与し、同じ状態で手動ラベルを付ける。別コードを開始して条件を切り替える。抑止中の2回目は自動ラベルを付けずに区間だけを残す。解除後の3回目で外側の値とグループを確認する。長い区間では同じ追跡 ID の初回値を残す。
3. `scripts/e2e-native-writer-choice.mjs` はクリックと割当キーを交替し、6区間の ID の一意性、開始の先取り、終了時刻、ラベルの組と以前の行・元バイトの不変を照合する。録画済みと追いかけは再生位置、Capture は収録時計を使う。録画済みの作業コピーを開き直し、収録分は別プロセスで保存済み ID と内容を再照合する。

自動付与の二択は一つの他コード状態と二つの非空な文字列に限る。事前の EXIT は AND だけ、または OR だけの列を許す。AND では最初の偽、OR では全項が偽の場合に続行する。展開後も全参照・全行を検査し、条件31個、書き込み32通りを上限とする。不明なリンク、曖昧な ID、同時に書き得る追跡 ID、混在した演算子、書き込み後の中断は拒否する。`nativeWriterChoice.test.ts` が両演算子と3状態の全組み合わせ、別窓、無効な分岐を検査する。

## 判定範囲を固定できる12項目

| 項目 | 操作 | 判定と境界 |
| --- | --- | --- |
| `BUTTON` | ID で同一文書の確定した出力を取得。表示や記録値を構成 | 実装済　改名と同じ SHOW を ID で参照。最大8段を層ごとに確定し、循環・期限切れは記録不可 |
| `@BUTTON_ID` | 引用した固定 ID で同じ出力を取得。合成 Play のラベル値で検査 | 実装済　動的な出力元の編集・保存・再読込と再停止を検査。静的な表示名と区別 |
| `CODE` | 保存名で一意に決まる静的出力を取得 | 実装済　明示した窓の動的な文字列と自窓の静的出力を合成。切断・循環・件数の文字列化を拒否 |
| `BUTTON STATE` | 名前・ID・宣言済み変数で開始と停止を観測。自動付与コード同士でも他ボタンの書き込みを再実行せず状態を読む | 一部　開始順の入替・再開・取消と手動付与時点を検査。1命令内の中間状態の参照は仕様照合待ち |
| `IN WINDOW` | 明示した別窓に限り ID・値を解決。閉じると参照を失う | 一部　同名再接続と切断を検査。記録窓は4枚まで、連動ラベル窓は別。自動探索と窓間操作は対象外 |
| `IF` | 同じ属性の一分岐・二分岐。未選択側も検証。グループ・値の片側だけ成立時は入力を閉じる | 実装済　同じ属性への分岐は4段まで。空の変数に利用前の条件代入を1回だけ許可。多重代入の優先順は未確認 |
| `OR` | いずれかの状態が成立すれば採用。未解決の他項を短絡で飛ばさない | 実装済　2記録窓の OR と条件付き表示を同じ入力から判定。不明な窓は停止中としない |
| `ADD LABEL_IN_GROUP` | 同じ付与にグループを保持。起動後の状態を条件付き表示にも渡す | 実装済　異なる追跡 ID の書き込みと自己状態による表示・色をまとめて検査。欠落時は全体を拒否 |
| `RENAME GROUP` | グループを値と独立に指定。キー・クリックで同一の組を保存 | 実装済　両窓の状態と参照先の保存名からグループを決め、値・表示と同時に適用 |
| `SHOW` | 条件付き表示・保存値の連結。条件待ちで表示を消す | 一部　同一状態の0と1で排他的な2行は対応。同時に複数行が真になるときの表示順は未確認 |
| `BUTTON COLOR` | 背景色を切替。文字色やボタンの不透明度は独立 | 実装済　確認済みの不透明な静的色見本をラベル・自動付与コードの表示と合成。未確定画像と循環は拒否 |
| `OUTPUT COLOR` | 条件付き SHOW と同じ出力だけを着色 | 一部　同時成立しない条件で出力色を再評価。同時に表示する複数系列の色と配置は未確認 |

## 照合中の20項目

左から、実装して回帰を持つ操作、実装上の選択が純正でも同じか未検証の点、実行しない範囲、その区別に必要な観測。項目名から公式の語彙に移動できる。試験名は拡張子を省略した。P1 は参照・記録、P2 は時計、P3 は描画を扱う。

| 項目 | 合成で確認できる操作と試験 | 実装済み・純正未照合 | 未実装または安全のため拒否 | 次に必要な入力と観測 |
| --- | --- | --- | --- | --- |
| [BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?language=en_US) | 宣言 ID → ボタン名。不変の名前と、ゾーン例で明示された局面名を使用（`nativeZoneLabels`、`nativeWriterExit`） | 固定した名前を読む時点 | 同時に改名中の参照先 | P1 同じ評価で改名する参照先の変更前と変更後、どちらが表示されるか |
| [CODE ID](https://support.hudl.com/s/article/code-id-sportscode?language=en_US) | 保存名 → 宣言 ID。自動付与元にも対応。重複・欠落は拒否（`nativeWriterExit`） | 重複時の拒否表示 | 重複名からの ID 選択 | P1 同名の2ボタンの順を逆転したときの ID かエラー表示 |
| [$THIS_BUTTON](https://support.hudl.com/s/article/code-report-events?language=en_US) | 自分の名前 → 表示・付与する文字列。改名しない記録元の定義を読む（`nativeWriterExit`） | 自動付与中の自己名 | 改名直後の自己名の再読込 | P1 自身の改名の前後にこの変数を評価する一連の式と出力 |
| [$BUTTON_ID](https://support.hudl.com/s/article/button-id-sportscode?topic=Glossary) | 自身の宣言 ID → 表示・付与。内部 UID で埋めない（`nativeWriterExit`） | 不在時に付与を停止する扱い | 未指定 ID の代替値 | P1 ID 空欄のまま表示した結果と、その値を使ったラベルの有無 |
| [STATE](https://support.hudl.com/s/article/state?language=en_US) | 押下・解除 → 1・0。記録コードの状態を後続の付与を止める条件にも使用（`nativeWriterChoice`） | 記録開始時の状態の取得時点 | 未同定の純正 Toggle とリンク端点 | P1 Action Toggle の保存クラス、設定画面と押すたびの表示。数値だけでは対応付け不能 |
| [STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window) | コード名と窓名 → 指定窓の状態。閉じた窓は未解決（`linkedLabels`） | 窓を閉じた直後の再評価 | 別試合や同名の窓をまたぐ自動選択 | P1 別試合で同名の窓を開いた場合の選択先、同時操作の評価順 |
| [AND](https://support.hudl.com/s/article/and-sportscode?topic=Glossary) | 自己と相手の条件が両方成立 → ラベル付与。付与前の EXIT でも同種の複数条件を判定（`nativeWriterChoice`） | AND 列での中断と書込の組合せ | AND と OR が混ざる条件の優先順位 | P1 A のみ真のとき A OR B AND C の結果が分かる式と表示 |
| [NOT](https://support.hudl.com/s/article/not-sportscode?topic=Glossary) | 指定ラベルがない場面を数える。無ラベルも含む（`instanceCount`） | 無ラベルの区間を含む補集合 | 任意の状態式に対する NOT | P1 STATE 自体を否定する実構文と作用域。検索の NOT とは分ける |
| [ADD LABEL](https://support.hudl.com/s/article/add-label?topic=Glossary) | 値と追跡 ID → 開いている区間に初回付与。自己起動時に別コードの状態から二択の値も選択（`nativeWriterChoice`） | 条件切替後に開いたままの区間の初回値 | 他の状態変更だけによる付与の再実行 | P1 付与後に別の起動元だけを切り替えたときの再評価時点と同じ ID の値 |
| [group:"label"](https://support.hudl.com/s/article/grouplabel-sportscode?topic=Glossary) | 組で出現を数える。2組の AND を同一行の各場面内で判定（`nativeZoneLabels`） | 同一場面に同じ組が重複したときの保留 | 直接リテラルを値とする書込全般 | P1 変数を介さない組の直接付与の構文と記録結果。検索と書込を区別 |
| [RENAME](https://support.hudl.com/s/article/rename-sportscode?topic=Glossary) | 文字列 → 表示・記録する名前。静的な参照先の名前・ID を連結可能。[時間ラベル](sportscode-timer-controls.md#区間数で変わるラベルの記録)は排他的な前後半の条件を合成文書で検証（`nativePeriodLabels`、`nativeWriterChoice`） | 変数の選択と手動付与の評価時点 | 複数改名の同時成立時の上書き | P1 同時に真になる2行の順を入れ替えた際の表示と自己参照値 |
| [EXIT](https://support.hudl.com/s/article/exit-sportscode?language=en_US) | 真 → 後続行を中断。自動付与前の他コードの状態を単独、AND 列、OR 列で判定（`nativeWriterChoice`） | OR 列で中止しても自己の区間は残ること | 他の副作用を実行した後の中止 | P1 改名、書込、他ボタン操作を行った後の中断で何が残るか。後続の未知行も含め部分実行しない |
| [PUSH BUTTON DOWN](https://support.hudl.com/s/article/push-button-down-sportscode) | 条件成立 → 受け手を起動。重複開始を抑制（`nativePushGroups`） | 受け手が既に記録中の場合の抑止 | 未分類リンクとの混合実行 | P1 リンクでも同じ受け手を動かす場合の順序が分かる設定と開始位置 |
| [PUSH BUTTON UP](https://support.hudl.com/s/article/push-button-up-sportscode) | 条件成立 → 対応する記録を停止。同名の別区間を維持（`nativeSharedPush`） | 共有する受け手の停止条件 | 競合する複数の停止要求の順序 | P1 2起点が同じ受け手を共有する場合、片方ずつ解除したときの終了位置 |
| [PUSH BUTTON DOWN WITH DELAY](https://support.hudl.com/s/article/push-button-down-with-delay-sportscode) | 3秒指定 → 遅延開始。取消・再起動で予約を破棄（`nativePushClock`） | シーク・取消後の予約の扱い | 純正時計の変速・逆再生への追従保証 | P2 一時停止、2倍速、期限を越すシーク、逆再生を別々に行い経過時間と開始位置を比較 |
| [PUSH BUTTON UP WITH DELAY](https://support.hudl.com/s/article/push-button-up-with-delay-sportscode?language=en_US) | 秒指定 → 予約した区間を終了（`nativePushClock`） | 取消時に保留中の停止を消す扱い | 同一対象への競合予約の優先順 | P2 期限前の再停止や手動再開で新旧どちらの終了時刻が変わるか |
| [BUTTON OPACITY](https://support.hudl.com/s/article/button-opacity-glossary-sportscode) | 状態 → 不透明度。0 は入力を持たない表示用画像だけ（`buttonPresentation`） | 非表示画像の描画と当たり判定 | 完全透明な操作ボタンの入力 | P3 不透明度0の操作ボタンと背面ボタンでクリック・割当キーの受け手を比較 |
| [MOVE BUTTON BACK](https://support.hudl.com/s/article/move-button-back-sportscode) | 条件成立 → 背面へ。条件で隠す対象を入力候補から外す（`buttonPresentation`） | 背面にある条件付きラベルの無効化 | 複数の同時移動の最終順序 | P3 2枚同時に背面へ動かす前後の積層と実際のクリック先 |
| [MOVE BUTTON FRONT](https://support.hudl.com/s/article/move-button-front-sportscode) | 条件成立 → 前面へ。対象ラベルをクリック・キーで選択（`buttonPresentation`） | 前面ラベルへの入力の優先 | 複数の同時移動の最終順序 | P3 2枚同時に前面へ動かす前後の積層と実際のクリック先 |
| [TEXT COLOR](https://support.hudl.com/s/article/text-color-sportscode?topic=Glossary) | 100,0,0 → 赤いタイトル。出力色とは独立（`presentation`） | 文字色と出力色の同時描画 | 色順の証拠が矛盾する組合せ | P3 第2・第3成分が異なる設定と描画を同時に示す例。記述差が影響する値は保留 |

## 20項目のうち今回扱う操作と残る判定

[編集のリンク操作](code-window-settings.md#編集でコードを連動させる)を入口に、[STATE](https://support.hudl.com/s/article/button-state-sportscode) で読んだ 1 と 0 をラベルの RENAME に渡す。新設した STCW v7 の開始リンクのみ、検証済みの両端を宣言 ID で読める。数値リンク、無指定の ID、旧版のコピー先はここに含めない。

| 優先 | 合成で判定できる操作 | 純正実行との照合待ち | 実装していない境界 |
| --- | --- | --- | --- |
| P1 参照・記録 14項目 | `e2e-link-editing` で編集、別名保存、別プロセスから開き、キーで開始、起点をクリックで終了。独立した受け手を STATE で参照してラベルを記録し、第3のコードで停止、排他切替。受け手を開始する順番で値を推測しない | 同じ入力での純正状態の評価時点、停止前のラベルの順序 | 不明な純正端点の状態、同一行への同時書込、開始をさらに伝える連鎖と競合時の優先順位 |
| P2 時計 2項目 | 同ファイルを追いかけと Capture で開き、同時開始・停止時点に対する受け手の先取りと後送りを検査。`recordingLinkEdges` で固定長の期限前の重複抑制、期限と同時の再開を区別 | 遅延命令でシーク・変速したときの純正時計 | 競合する予約の任意の優先付け。固定長の期限と PUSH の遅延は別の操作 |
| P3 描画 4項目 | 編集時はマウスを離した表示面でリンク先を決定。保存時に位置を維持 | 実行時の積層と透明度は上表の合成範囲のみ | 同時移動の優先順位、透明な操作面、TEXT COLOR の成分順が結果を変える値 |

各行の件数は照合対象の用語数。リンク操作で20項目が完了するわけではない。新しい実行経路も原本の保存値を同定する根拠には使わない。

### Report の絞り込みと表示の照合

[件数系列の合成検査](sportscode-acceptance.md#chart-の確認範囲)では、P1 の AND と静的 ID で場面を選び、条件に含めた開始・終了時刻を根拠再生にも渡す。P2 の遅延命令とシーク時の時計には適用しない。P3 の表示では既存の確定色を使い、グラフ形式は作業文書で明示した場合だけ変更する。これによって純正の積層順・不透明度・TEXT COLOR の成分順を確定できるわけではない。20項目の照合判定は維持する。

## 原本による確認が必要な境界

- [コードとアクションのリンク](https://support.hudl.com/s/article/links-code-action-buttons?language=en_US&topic=Common_Workflows_Scripting) と [局面の切替](https://support.hudl.com/s/article/game-phase?language=en_US) は設定の比較先。必要なのは操作図と対応する未変換の教材、保存クラス・版、両端の役割、方向・種類、ラベルを停止より前に付ける設定と出力の組。無リンクと1辺だけ異なる比較例なら値の意味を分離しやすい。内部文書版だけでは作成アプリの版や数値表を特定できない。
- 同じ見た目の旧教材、編集済み JSON、ローカルの明示的な型を同一の保存形式として扱わない。未確定の端点を STATE で読む場合も未知を 0 にせず停止する。公開時は同一構造の原本でこの判定を別に確認する。
- 物理入力は OS・配列・入力ソースを記録し、動画・タイムライン・浮動窓の順にフォーカスを移す。日本語変換中の Space・割当文字・Return ではタグや保存を発生させず、変換確定とメモ保存を分け、保存後の最初の Space が対象試合だけで一度効くことを確認する。自動イベントではこの項目を閉じない。

## 原本から映像確認までの受入範囲

既存の90命令・必須32項目の表に対し、[ボタン種別](https://support.hudl.com/s/article/button-types-sportscode) と [モード](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US) を組み合わせて判定する。文書の定義、集計結果、記録を変更する権限を区別する。

| 操作 | 実装と検査 | 未確認または対象外 |
| --- | --- | --- |
| 純正を直接開く → 編集 → 原本から再開 | 同一原本の同一ボタンに限り、原本のキー、録画時間、適用順を再取得。編集名や位置は維持。reconcileArchivedControls.test.ts | 原本なしで古い作業コピーの欠落値を復元すること |
| Code / Capture | 記録位置と収録時計を使い分ける。追いかけも含め従来の明示した記録設定を維持 | 実際の入力機器・純正アプリとの時刻比較 |
| Label | 選択場面を扱い、Code の開始は行わない。Report の選択条件をラベル付与先に流用しない | 複数の最終アクティブ候補がある場合の純正順序 |
| Action / Inactive | 明示した Movie の同一集合による件数・場面と、表示専用の2組のイベント集計を分離。Report では記録しない | 保存された数値のみからの Toggle・Movie・Inactive の自動分類 |
| Chart / Report | 行をまたぐ条件、除外行、グループ、時刻から系列を作り、同じ変数を明示した系列の場面を再生。reportChart.test.ts、e2e-report-authoring.mjs | 純正の外観・保存型全般、複数タイムラインを合算した系列 |
| キー・リンク | 手動の型付き連動と純正の未分類端点を区別。今回の集計変更は未分類の記録や状態参照を許可しない | 純正の型・向きの同世代照合、物理キーと日本語変換 |

[CHART](https://support.hudl.com/s/article/chart?language=en_US)、[ROW](https://support.hudl.com/s/article/row-sportscode?language=en_US)、[GROUP](https://support.hudl.com/s/article/group-sportscode?language=en_US) の組合せを自作データで照合する。色や表示設定から操作種別は決めない。表示用の既知4項目は読み取りに成功した場合だけ集計から切り離し、値と未解釈の印を残す。正規表現フラグだけが未解釈リストにある文書では全純正ボタンの明示 false を要求する。不明な設定があれば新しい解釈を行わない。

## 現在のタイムラインの行順を使う操作

[ROW](https://support.hudl.com/s/article/row-sportscode?topic=Glossary) の先頭3行の件数と [Find Row Name](https://support.hudl.com/s/article/find-row-name) の3行目の表示は同じ行一覧を参照する。確定した場面の発生順や名前順で番号を振らない。先頭を1として空行も数え、引用した数字は行名として扱う。これは集計と映像参照に限定した対応で、数値条件から記録権限は発生しない。

| 操作 | 対応の境界 | 今後必要な確認・実装 |
| --- | --- | --- |
| Code / Label | 既存の記録、ラベル制限、明示した連動を維持。行番号による Report の変更は記録先を変更しない | 未分類の保存リンクの端点・方向と操作結果を同世代の資料で照合。依存する条件から状態を捏造しない |
| Inactive / 純正の表示専用候補 | 単独の SHOW ROW_NAME (n) と SHOW COUNT の行番号条件。操作キーを持たない独立した対象に限る | 動的な行番号、指定タイムライン、他命令への文字列受け渡し。未知の保存種別に記録・キー操作を許可しない |
| Action / Movie | 明示した Movie は同じ集合を数えて再生。現在の行順で再評価し、行一覧がない場合や行名重複時は数値条件を停止 | 純正 Action の保存型、他文書への切替と出力連鎖、複数命令の副作用順。任意の命令実行はしない |
| Report / Chart | 件数系列は数値行の6比較、ラベル・時刻またはグループとの組合せ、同一変数で指定した根拠映像に対応。存在しない行の場面は不等比較でも含めない | LENGTH、LIMIT、複数タイムラインを横断する式には適用しない。純正 Chart の種別・座標・外観は別判定 |
| 編集と保存 | 式の試算、適用、別名保存、別プロセスで再読込。式を保持して行順を再解決する | Sportscode への書き戻しは対象外。純正生成文書での同等性、Finder と物理入力・IME は別の受入 |

自作の `instanceCounts.test.ts`、`reportChart.test.ts` と `e2e-report-authoring.mjs` が対照。後者では行順と時系列が異なるタイムラインから、再開後に第2行の早い場面（5.5–6.5秒）と第3行（6–7秒）を別々に再生する。実ファイルに対する合格数には加算しない。

## 純正の条件式を読み取る際の受入計画（292e97e1 からの差分）

[BUTTON STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary) の 0 と 1、[IF](https://support.hudl.com/s/article/if-sportscode) の比較を組み合わせる。対応する保存値は m_scriptData 内の script_code 文字列と m_identifier、割当は m_hotkey。リンクの数値はこの根拠に含まれない。

| 対象 | これまでの不足 | 受入操作と保存 | 検査の境界 |
| --- | --- | --- | --- |
| 記録コード | 起動時ラベル・別コードの開始終了の条件が等号に限定 | 有効な自己状態と参照先を区別し、同一追跡 ID の重複を防ぐ | 合成プログラム。遅延時刻や純正リンクは別 |
| ラベル | 改名・グループ・色・透明度が等価条件でも使用不可 | 原形式から読み込み、状態切替でキーの可否と出力が同時に変化。式と秒数を再開時も保持 | 自作アーカイブ、録画済み・追いかけ・Capture |
| 別窓 | 明示された窓の条件も等号のみ | 未接続は解除と見なさず、変数と直接参照を同じ判定にする | 合成。窓をまたぐ副作用は含めない |
| Action / 表示 | 自己色変更・フェーズ名の選択・Report フィルターに別々の等号制限 | 押下条件だけを許可する機構では解除条件を拒否。文字列中の記号を変更しない | 合成。Action の保存番号は未分類 |
| ファイルとキー | 書換えによる条件の損失を防ぐ | 原本バイト、保存式、ID、キーを比較。未知値と未解決リンクを引き続き停止 | 個人原本、物理キー、IME は別途 |
| 他の残件 | 既存32項目の同時書込順、シークをまたぐ遅延、別窓連鎖、Chart 外観 | 純正同世代での保存型と操作の対応、期待時刻・出力の比較が必要 | 上の比較式から推定しない |

## 22357c73 を基準にした必須32項目の残条件

各行は上の12項目・20項目の原典と試験に対応する。A は純正生成文書で読込から結果まで照合したもの。現時点では0。B は機構があるが保存値との対応待ち、C は実装不足、D は記載した限定動作の実装があり純正実測や正式なOS検査待ち。D に未定義の順序や未知の型の実装を含めない。主な残条件ごとに一度ずつ数える。

| 区分 | 項目 | 実行済みの範囲と残条件 |
| --- | --- | --- |
| B | STATE、BUTTON STATE | 既知コードで押下解除を読む。未分類のリンク端点・Toggle の保存値が必要 |
| B | PUSH BUTTON DOWN、PUSH BUTTON UP | スクリプトの明示命令は動作。未同定の辺が同時に働く場合の方向と発火の照合待ち |
| B | BUTTON OPACITY、TEXT COLOR | 明示された表示命令を実行。透明時のヒット判定や純正の属性優先順位を実測する |
| C | IF、AND、OR | 起動時の二択が単一状態・固定文字列限定。平坦な同一演算とテキスト式へ拡張する |
| C | ADD LABEL、ADD LABEL_IN_GROUP、group:"label" | 追跡 ID とグループを維持して上の選択値を開いた区間へ付与する |
| C | RENAME、RENAME GROUP | 手動ラベルの値・グループを同じ条件式で作り、作業保存後も再評価する |
| C | NOT | ラベル集合の補集合に対応。任意状態式の否定は公開例に構文・優先順位が必要 |
| C | SHOW、OUTPUT COLOR | 単一出力と色に対応。同時に複数の出力が成立する時の配置・上書き規則が必要 |
| C | IN WINDOW、STATE IN WINDOW | 明示窓で状態を参照。同名の複数窓を選ぶ規則や自動再接続時の所有権が必要 |
| D | BUTTON、@BUTTON_ID、CODE | 一意な参照と循環拒否。別プロセス再開時の表示を純正と比較 |
| D | BUTTON NAME、CODE ID、$THIS_BUTTON、$BUTTON_ID | 保存名・宣言 ID の固定参照。改名直後の再読込や重複時の動作は対象外 |
| D | EXIT、BUTTON COLOR | 書込前の中断と静的配色。副作用後の中断は未確認 |
| D | PUSH BUTTON DOWN WITH DELAY、PUSH BUTTON UP WITH DELAY | 単一予約と取消。シーク・逆再生の純正時計を比較 |
| D | MOVE BUTTON FRONT、MOVE BUTTON BACK | 単一対象の移動。複数移動の最終順序は未確認 |

計 A 0、B 6、C 13、D 13。C の先頭8項目は [IF](https://support.hudl.com/s/article/if-sportscode)、[テキスト連結](https://support.hudl.com/s/article/text-commands-sportscode?topic=Glossary)、[グループ付与](https://support.hudl.com/s/article/add-label-group-sportscode) の組合せを扱う。命令の複合例は自作であり純正実行証拠には含めない。

旧教材の17辺の図と UID は [原本別の比較](sportscode-acceptance.md#公開図と保存された個別辺の再照合) に記録済み。4標本の内外のアーカイブ版 100000 と外側クラスは共通。m_type と端点、停止前フラグは保存されるが、製品の保存版を特定する値ではない。現行の documentVersion 1.0.1 と照合するには、同じ内側クラス・フィールド構成で起動、停止、排他を操作と結び付けられる原本または公式の列挙型定義が必要。

### 098793dd の判定

上表の C の先頭8項目を、次の限定操作に対して D に移す。**A 0 / B 6 / C 5 / D 21**。これは命令全体の達成数ではない。

- 自作の writer-branches.synthetic.b64 を読み込む。自動付与では単一の AND または OR で結んだ状態条件を互いに重ならない分岐にし、既に決まった文字列と定数を連結する。手動ラベルは値とグループを別々に判定する。未知の状態・競合する追跡 ID・演算子混在は実行しない。
- nativeWriterChoice.test.ts で2状態の全組合せを比較。Linux Electron の e2e-live-capture.mjs で再生位置10秒・収録時計・保存再開後16秒を検査。各6区間、2種類の値、1回の付与抑制、原本不変と再開後の収録 ID・時刻・ラベル一致を確認。実ファイルへの適用件数は未確認。
- 並列実行時の非シーク待ち1件とショートカット編集の時間切れは独立実行では再現しなかった。閾値は維持。重複した編集パネルの React キーを修正。正式な両 OS の検証を代替しない。
- 残る C は NOT の状態式、SHOW・OUTPUT COLOR の同時出力、IN WINDOW・STATE IN WINDOW の同名窓の選択。構文例、同時出力の順序、同名窓を開閉した際の参照先の実例が必要。数値リンクの解釈を根拠にこれらを補わない。

### 763f77a7 の判定

対象は文書に明示した命令と同じ試合内で開いた窓。前表の**全条件での判定は A 0 / B 6 / C 5 / D 21**。一部の動作が実行可能になっても、同一項目の未実装条件は残す。B の内訳と純正リンクの扱いは変更なし。

| C の対象 | 今回の実行範囲 | 保留した操作と次に必要な証拠 |
| --- | --- | --- |
| [NOT](https://support.hudl.com/s/article/not-sportscode?topic=Glossary) | COUNT、対象映像、抽出条件の表示で複数のラベルを AND NOT で除外。演算子を混在させずリテラルだけを連結。状態の逆判定には従来の STATE=0 または !=1 が使える | 単項 NOT を状態式に適用した純正の有効例と作用域が未確認。ラベルの集合差から推定しない |
| [SHOW](https://support.hudl.com/s/article/show-sportscode?topic=Glossary)、[OUTPUT COLOR](https://support.hudl.com/s/article/output-color-sportscode?topic=Glossary) | 公式例の表示値と条件色を分離する考え方を使用。操作不可の表示面で SHOW と条件による1色を同時に反映。役割、入力、他の式の参照権限は追加しない | 同じ表示先に複数の SHOW または色が同時成立した場合の純正の配置・上書き結果が必要。競合する書込は採用しない |
| [IN WINDOW](https://support.hudl.com/s/article/in-window)、[STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window) | 連動ラベルが参照する記録窓の同名競合を通知。影響する参照を止め、1枚に戻ると再解決。前の入力を再送しても記録しない | 同名の窓に異なる値と状態を置き、開く順・前面・閉じた直後にどれを選ぶかを示す一次例が必要。自動選択や他窓への SEND は追加しない |

**検証の範囲**　自作の writer-branches.synthetic.b64 を Linux Electron で開き、再生位置10秒・収録時計でのキー操作、再起動後16秒のクリックで出力が青→赤→青に変わること、各6区間・ラベル・抑制・原本不変を確認。収録 ID・時刻・ラベルを再起動後に照合。同名参照の停止・復帰は CodingPanelRuntime.test.tsx、抽出は instanceCount.test.ts と instanceCounts.test.ts。実機入力や純正実物の結果は未確認。既設依存環境のロックは候補と異なるため正式判定には含めない。

**並列時の未解決事象**　前回の非シーク待ちでは通知時に readyState 2、バッファ先行6904ms、供給先行6373ms、直前のシーク終了から11896ms。フレーム間隔345ms、通知処理まで8ms、168ms後に playing。通知時に空ではなかったが、発生瞬間の音声・映像キューと実行待ちは記録されていない。今回の単独の拡張 Capture では待ちなし。編集試験はビルド・型検査と並行して2920msで完了し、CPU制限が掛かった周期は28/116。全体回帰は2ワーカーで実アプリと分離して合格。前回の3系統同時実行と負荷が異なり、両事象とも原因確定・解消には数えない。次の再現時は同時ジョブ、CPU制限、フレーム提示、音声キューを同一時刻で比較する。待ち0件と5秒の制約は変更していない。

### D の21命令を通す操作と判定根拠

D は下表の限定操作を指す。各行の最初の列は Hudl ヘルプ、中央の列はリポジトリで作った入力と期待結果。例の固有名や数値は試験用に変更している。公式例を組み合わせたときの評価順や画面の完全一致は保証しない。実行の成否は候補 SHA と同じ検査ログで判定する。

| 命令・原典の節 | 入力 → 期待する観測結果 | 合成アーカイブからの検査 |
|---|---|---|
| [BUTTON](https://support.hudl.com/s/article/button-sportscode?topic=Glossary) 例1 | ID readout → 保存名ではなく East attack play | document-output の summary、記録中 |
| [@BUTTON_ID](https://support.hudl.com/s/article/button-id?topic=Glossary) Format | caption → East attack。引用 ID はこの試験の記法 | 同上、前項と連結 |
| [CODE](https://support.hudl.com/s/article/code-sportscode?topic=Glossary) 例1 | 名前 TOTAL の出力 → East attack play | 同上、token と手動・自動ラベル |
| [BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode) 例2・ID参照 | side → East。コピーで West に改名 → West | 同上、改名と並び替えは buttonText.test.ts |
| [CODE ID](https://support.hudl.com/s/article/code-id-sportscode) 名前による逆引き | TOTAL → channel。ID を消した場合は付与不可 | 同上、group と停止時表示。欠落は単体 |
| [$THIS_BUTTON](https://support.hudl.com/s/article/code-report-events) 自己の名前 | Identity → Identity、Mark → Mark | document-output の token と writer-exit の値 |
| [$BUTTON_ID](https://support.hudl.com/s/article/button-id-sportscode?topic=Glossary) 例1 | 表示名 Identity の ID は token。内部 ref を使わない | 同上、IDと出力を連結 |
| [IF](https://support.hudl.com/s/article/if-sportscode) 真偽分岐 | Track 開始・終了で表示を切替、未選択側の参照切れでも無効化 | document-output、負例は単体 |
| [AND](https://support.hudl.com/s/article/and-sportscode?topic=Glossary) 例1・積集合 | 同じ場面に2組のラベルがそろう行だけ1件 | zone-labels の Report。状態の積は writer-branches で別検査 |
| [OR](https://support.hudl.com/s/article/or-sportscode?topic=Glossary) 例1・和集合 | どちらかのラベルを含む場面。両方あっても1場面 | Play、instanceCount.test.ts。状態の和は writer-branches |
| [ADD LABEL](https://support.hudl.com/s/article/add-label?topic=Glossary) tracking_id | Mark にグループなしの Mark / mark を1回 | writer-exit、区間の全ラベルを比較 |
| [ADD LABEL_IN_GROUP](https://support.hudl.com/s/article/add-label-group-sportscode) 例1 | Mark に Phase と East attack play を組で保存 | document-output。全記録コードへの一斉付与は未照合 |
| [group:label](https://support.hudl.com/s/article/grouplabel-sportscode?topic=Glossary) 例 | Side と Inside を組で照合。行条件と2組目の指定で Inbound 1件 | zone-labels。出現数と場面数は別 |
| [RENAME](https://support.hudl.com/s/article/rename-sportscode) 例1 | 表示値と保存値を East attack play check に更新 | document-output の receiver |
| [RENAME GROUP](https://support.hudl.com/s/article/rename-group-sportscode) 例1 | 前項のグループのみ channel に更新 | 同上、Track の保存値 |
| [EXIT](https://support.hudl.com/s/article/exit-sportscode) 条件成立時の中断 | 3回の起動で2回は後続の付与だけ抑止、区間を削除しない | writer-exit。数値比較の例を状態条件に置換 |
| [BUTTON COLOR](https://support.hudl.com/s/article/button-color-sportscode) 例1 | RGB百分率 100,0,0 → 赤い背景。Track 停止時は青 | document-output の summary、CSS 実値 |
| [PUSH BUTTON DOWN WITH DELAY](https://support.hudl.com/s/article/push-button-down-with-delay-sportscode) 遅延開始 | 1秒指定と0.25秒の Lead → 起点から0.75秒後の開始、次段は2秒後 | push-clock、永続化した区間 |
| [PUSH BUTTON UP WITH DELAY](https://support.hudl.com/s/article/push-button-up-with-delay-sportscode) 例2 | Signal 開始から3秒後に Timed interval 終了 | 同上。逆再生時の取消は製品側の検査 |
| [MOVE BUTTON FRONT](https://support.hudl.com/s/article/move-button-front-sportscode) 例1 | 重なったラベルを前面に移して対象を選択 | Play、e2e-linked-labels.mjs |
| [MOVE BUTTON BACK](https://support.hudl.com/s/article/move-button-back-sportscode) 例1 | 同じ面を背面へ移し、反対側の選択と記録結果を確認 | 同上。複数の同時移動順は含めない |

実アプリは scripts/e2e-live-capture.mjs の --native-recording-fields --state-text --capture-clock を使用。document-output.synthetic.b64 は生成スクリプトで作った文書で、表示専用の種別は架空。原本を直接開き、キーとクリックで記録、編集から別名保存し、再起動時に設定・原本バイト・区間を照合する。保存後のタイトル編集と参照切れは別の単体試験。表示専用の読み取り結果は記録・改名・状態判定に渡さない。

この試験に純正生成ファイル、本人の文書、物理入力、純正アプリでの比較は含まれない。B6、C5 の残条件と前回の非シーク待ちの判定は維持する。

### 収録試験の実行単位

[旧ベースの Mac 実行](https://github.com/Kou-ISK/sportaglytics/actions/runs/50992474790/job/157443578635) は収録試験開始から195秒で入力を切断し、274秒で再開後まで完了。[候補 b04f48f5](https://github.com/Kou-ISK/sportaglytics/actions/runs/51231066329/job/158244289789) は同じ非シーク待ち検査を47秒で通過し、document-output は追いかけ115秒、Capture 319秒時点で合格。切断366秒、再接続370秒の後にステップの6分制限で中断した。新しい文書群の操作中も保存・照合の完了が続いていた。再接続失敗や、過去の並列実行の再生待ちと同じ原因とは判定していない。

Mac の収録試験は次の3組をすべて必須とする。各組で入力、再生、非シーク待ち0件、追いかけとリアルタイムでの切替、切断・再接続、書き出し、再起動と保存済み区間の再照合を行う。各6分、ジョブ全体58分。1組の成功だけでは合格しない。Windows インストール版と通常のコマンドは全操作を同一試合で通す。Mac の3組は別々の試合であり、組をまたいだ単一試合の連続動作を証明しない。

- `--state-suite=references` は出力参照、別窓、統計、分岐と遅延起動。
- `--state-suite=writers` は記録連動、保持切替、条件付き自動ラベル、期間とゾーン。
- `--state-suite=settings` は明示リンク・自動メモ、色と保存名、録画時間、重複結合、終了保護と受け渡し。

### 同じ文書内の表示間参照

[CODE 例1](https://support.hudl.com/s/article/code-sportscode?language=en_US&topic=Glossary) の名前参照と [BUTTON 例1](https://support.hudl.com/s/article/button-sportscode?language=en_US&topic=Glossary) の ID 参照を、表示に限定した別の評価段階でも解決する。自作の document-output では Readout の結果を Relay が ID で取得し、別の表示が Relay の名前または ID で読み取る。値を渡す側はリンクと操作割当のない表示で、無条件の代入と末尾の SHOW に限定する。表示間の受け渡しは最大7段で、循環・曖昧な参照は不成立。これはアプリ内の上限である。値は評価ごとに作り直し、保存名や記録用の参照表に混ぜない。純正保存種別の同定と実ファイル比較は未完のため D の区分を維持する。

### 83e2e299 での純正原本の静的監査

| 証拠 | 結果 | この検査で判定できないこと |
| --- | --- | --- |
| Mac 隔離環境、監査 CLI の対照 | 7/7 合格 | ユーザー入力、純正アプリ上の結果 |
| 同じビルド元の読み取り処理、純正原本10件 | 832ボタン・71割当中、Code の実行候補25、未分類リンク45、依存スクリプト1、時間設定による停止0。前回と同じ集計、原本バイト不変 | クリックと実キーの発火、IME、生成区間、ラベル、保存再開、純正との比較 |

後続候補の正式 OS 検査は合成素材を使用する。この静的監査から A 判定への変更は行わない。リンク型は保存世代と意味が対応するまで無効のままとする。

### 空の命令欄と保存済みの参照先

入力の欠落と空文字は別々に保存する。実行時だけ、純正由来のボタンで
`script_code` が長さ0のときに命令なしとして評価する。未解析のスクリプト項目がないか、
唯一の項目が `script_regular_expression` で対象の直接値が false の場合に限る。
各機能の文書単位の制限も残す。空白だけの命令やコメントをこの方法で除去しない。

| 操作・資料 | 以前の差と修正 | 判定に使う標本 |
|---|---|---|
| [開始](https://support.hudl.com/s/article/push-button-down-sportscode)・[停止](https://support.hudl.com/s/article/push-button-up-sportscode) と STATE、[自動ラベル](https://support.hudl.com/s/article/add-label?topic=Glossary) | 起点の空文字で受け手の組全体が無効になっていた。明示命令の受け手が共通の開始・別の開始・共通の終了を認識し、2区間の状態と保存名をラベルに反映する。未知辺を含む端点は引き続き不可 | 自作 empty-push と命令欄なしの push-switch。旧版の記録・手動リンクの意味を変更しない |
| [色と名前](https://support.hudl.com/s/article/dynamic-button-color-name-change?topic=Common_Workflows_Scripting)・[Lag](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode) | 色見本の空文字、付与順の明示 false、無効 Lag に保存された再押下フラグが静的な色の取得を妨げていた。画像のない不透明な保存色だけを参照し、役割や押下権限を付与しない。Lag が欠落して再押下だけが真なら許可しない | 自作 empty-palette。画像つきの名前参照2個と色見本2個は区別。状態による名称・色・区間と原本不変を照合 |
| 保存再開 | 作業コピーの空文字・直接フラグを保持して再評価。原本には書き戻さない | nativeScriptFlags.test.ts、下記実アプリ検証 |

Linux での補助実行は `node scripts/e2e-sportscode-window-editable.mjs --expanded-keys --state-text --empty-controls` と
`node scripts/e2e-live-capture.mjs --native-recording-fields --state-text --capture-clock --state-suite=settings --report-capture-phases --empty-controls`。
通常の標本も残す。これは保存状態の異なる自作データの比較で、純正アプリでの実測を含まない。

未分類の数値リンクについて必要なのは、同一保存世代を識別でき、同じ辺の送受信側と
操作種別を設定画面または説明と照合できる原本。書類の内部版だけでは保存アプリの版は決まらない。
上記の変更で未分類45割当と、それらに依存する4状態読み出しを含む1式を許可しない。
実原本の再監査時は、空文字の起点と色参照先、Lag 無効で再押下のみ真の色参照先を
区別して匿名件数を取り、参照不可から変化した対象についてのみ記録先・色・名前を照合する。

## 旧作業コピーと原本の再照合

初期の v4 読み取り（94fa51e5）では割当、録画時間、外観を未解析の項目名で保持していた。後続の読み取り（5738aa52、c7a98392、25732ede）で値を取得できても古い診断が残り、割当のないラベルや連動記録、保存色の参照が停止する場合があった。

- 原本を直接開き、文書 ID と純正ボタンの ID・参照・種別・役割がすべて一対一で一致した場合に限り、再取得できた項目の古い診断を解除する。ゼロと false は明示値として扱う。現行の読み取りエラー、矛盾する保存色、未知項目は保護する。作業コピー単体からの補完はしない。
- 合成アーカイブでの受入は、編集名を残してキーで開始、未割当ラベルをクリック、コードをクリックして終了、区間・ラベル・別名保存内容・原本と旧コピーの不変を確認する。連動と色の対照は recoveredObservations.test.ts に置く。
- #657 の df6a63ae での Mac 静的監査は原本10件・832ボタン・71割当のうち通常候補25、純正リンク保留45、依存する式1、録画時間の停止0。原本のバイト列は不変。今回の再照合後の実機操作は未検証。
- リンクの確定には、同じ保存形式で両端と方向・種別が分かる Inspector の設定または公式図と、その設定に対応する保存レコードが必要。文書版と端点の一致だけでは動作を識別できない。依存する式の4参照は2個の状態源が確定するまで停止を維持する。

## 統合候補の操作範囲と未達

判定は必須32項目の A 0 / B 6 / C 5 / D 21 を維持する。次の操作は匿名の自作アーカイブで検証する。[Filter Labels](https://support.hudl.com/s/article/dynamic-filtering-label?language=en_US&topic=Common_Workflows_Scripting) のラベル選択と行指定の集計、[CHART](https://support.hudl.com/s/article/chart?topic=Glossary) の系列に対応する映像を別に確認する。純正アプリの同一バージョンとの比較は未実施。

| 操作 | 対応範囲 | 未対応・確認待ち |
| --- | --- | --- |
| 原本から旧 v4 の編集を再開 | キー、時間、配色に加え、同一文書で未読だった背景色を再取得。保存済みの背景色やユーザー編集を維持 | 原本がない旧コピーからの欠落値の推定 |
| 参照 ID を使う Report | 読み取れた表示設定4種が残る文書と、純正ボタン全件で直接 false の式フラグだけが残る文書を対象に、チャートと同じ条件で絞り込みを許可。映像・時間・範囲指定も静的な行・ラベル ID を照合 | 未読の窓設定やリンク、欠損混在、重複 ID、動的な選択名では絞り込みを有効にしない。ボタン種別やリンク型の推定、任意の式評価は行わない |
| Code → Report → 映像 → 別名保存 → 再起動 | observed-report.synthetic.b64 を直接開く。未分類の表示ボタンはクリックと割当キーで記録しない。該当なし、指定行2場面、全行5場面を区別。4〜6秒の再生、比率75%、各系列2件、保存後の再現と試合不変を確認 | Report の一時的な選択を純正 Toggle 状態として保存しない。実入力、物理 IME、実原本での発火は別判定 |
| 録画・状態・窓間の連動 | 既知の明示設定と従来の実行条件を維持。絞り込み用の参照 ID は記録やキー処理に供給しない | B の6項目は保存値や挙動の証拠待ち。C は状態への NOT の作用域、複数 SHOW と OUTPUT COLOR の競合、IN WINDOW と STATE IN WINDOW の同名窓選択の5項目。純正の競合解決を推測しない |

再現用の入口は observedReport.test.ts、recoveredObservations.test.ts、scripts/e2e-label-mode-removal.mjs、scripts/e2e-sportscode-window-editable.mjs。正式な OS 検査は統合ツリーで別途必要。

## 検索置換から記録・再開までの検査

[Hudl のリリースノート](https://www.hudl.com/releases/sportscode)の検索置換対象（コード、ラベル、ラベルグループ、ボタン ID、スクリプト、Inactive）を区別する。以下は製品側の対応範囲であり、未知の純正ボタン種別やリンク番号を定義しない。

| 操作 | 確認方法と制限 |
| --- | --- |
| 条件付きラベルが読むボタン ID を変更 | 合成アーカイブを「開く」で読み、ID を変更して STATE の参照先を維持する。同じ綴りの名前参照は ID として置換しない。式全体を再解析し、意図した変更以外の構文差があれば適用しない。 |
| STATE による表示文字列と固定グループを編集 | 条件付きの直接出力を置換し、コード起動中のクリックで記録値を確認。固定グループを二回変更し、その間にラベル値も変更する。作業コピーの現在のグループを再検索し、原本の保存値は保持する。複合式のグループを固定文字列で上書きしない。 |
| 表示専用ボタンの名前 | 明示的な Inactive の静的な見出しをコードと別に検索する。数値型だけで Inactive に変換しない。読取専用文書の一括編集を拒否する。 |
| 保存・再開 | scripts/e2e-native-batch-names.mjs を通常の編集試験から実行する。クリック・割当キーによる区間、グループ、条件付きラベルを保存し、別プロセスで原本から再度開いて区間 ID、時刻、ラベル、作業文書と原本バイトを照合する。条件式の再実行は単体試験で別に照合する。 |

### 別の受入条件

- Report は個別に選んだ別試合のタイムラインと根拠映像を参照できる。フォルダー直下の対応試合は末尾の範囲で参照できる。
- 編集コピーの明示保存と再開を対象とする。純正と同じ自動保存の契機、障害後の復旧、既存ファイルの上書き許可をこの試験から導かない。
- 明示した Make Movie の集計対象の照合と、純正 Action の保存型の読み取りは別判定。全画面再生時のフローティング窓と物理キーの入力は通常画面の自動操作では証明できない。

## 別試合の参照、復旧、全画面の入力

[Hudl のリリースノート](https://www.hudl.com/releases/sportscode)の Report（未オープンのタイムラインの選択）、Code Window の自動保存、Fullscreen Coding（Code モードのボタンと割当キー）を操作の根拠とする。次の境界と保存方法は本アプリの仕様。純正の保存クラス、数値リンク、保存周期や復旧方法についての証拠にはしない。

| 入口 | この候補で確認する結果 | 残る境界 |
| --- | --- | --- |
| Report → 別の試合を選択 | 1～16件の保存済み .stpkg と .SCVideo を混在して選び、試合とタイムラインを切り替えて同じ集計式を評価。v2 の単一文書と v3 の複数文書を読み、同じ区間 ID でも選択中の出典だけを再生。現在の試合へ位置移動、選択、プレイリスト追加、再生キーを転送しない。 | フォルダーは直下の対応試合のみ。複数試合の集計範囲は下記の「複数試合のチャートと個別場面の確認」を参照。参照は選択時点のスナップショット。タイムラインと設定の合計上限は既存のパッケージ JSON 制限。時刻が確定したローカル映像は分割・時差・別アングルも参照できる。対応する映像がない場合は集計のみ。純正の対象は直下に対応する JSON .SCTimeline がある .SCVideo。XML 同梱 .scpkg や外部映像は対象外。 |
| 編集 → 変更確定 → 保存前の終了 → 同じ文書を開く | 確定したレイアウトをアプリ内のローカルストレージに退避。作業パス、正規化した保存時点の内容、レイアウト ID、元の nativeDraft が合うとき、編集または Report で「編集を復元」か破棄を選択。手動保存の成功時に退避を解除する。 | 文書の自動上書きは行わない。入力途中の IME、未確定の区間、映像は復旧対象外。保存容量不足は警告し手動保存を促す。再起動検査は通常終了によるプロセス交換で、電源断の耐久試験は未実施。 |
| 再生画面 → 全画面表示 → Space と割当キー | ポインターで表示を切り替えたボタンからフォーカスを外す。キーボードによるボタン操作は維持。合成映像で Code と Label のキーを送り区間とラベルを検査。 | 実機のキーボード配列、実 IME、macOS の別 Spaces 上の窓表示は別試験。 |

再現には `node scripts/e2e-label-mode-removal.mjs` と `node scripts/e2e-sportscode-window-editable.mjs --expanded-keys --state-text --empty-controls --recovery --fullscreen-code` を使う。合成素材に限る。上の受入条件は試験設計であり、OS ごとの結果は候補 SHA ごとに別記する。

### 別試合の Report で集計の根拠を確認する

[Hudl リリースノート](https://www.hudl.com/releases/sportscode) の Report による未オープンのタイムライン選択と、12.95.0 の Align Angles で説明される中断・再開時の空白を判定根拠とする。以下は保存済み STPKG の試合時計を利用した動作。純正ファイルの時刻符号化と同一であるとは判定しない。

| 操作 | 合成入力で判定する結果 | 未確定の境界 |
| --- | --- | --- |
| 同じ ID を持つ2試合の参照切替 | 1試合目は Won 3、Pass 2 で緑。2試合目は各1で赤。SHOW と条件色、時間条件付き抽出、CHART の対象が一緒に替わる | 複数の出力が競合する C の優先順には適用しない |
| 個別場面と系列から再生 | 2試合目の4～6秒を選び、4.7～5.3秒は空白。再開クリップに移り終了。停止したまま副映像を選ぶと同じ試合時刻に1.25秒を加えた映像時刻になる。主窓の再生と元試合の内容は維持 | 切替は逐次。並列表示、未確定のシーク、外部 URL の読込を含まない |
| 映像欠落・時刻矛盾 | 映像ファイル欠落、クリップ重複、時刻不整合では該当アングルを除外。同期値は除外前の主・副順で解決。不正な参照経路は選択を拒否 | 撮影時刻やファイル名から時差を推定しない |

試験入口は `scripts/e2e-report-packages.mjs`、`reportPackage.test.ts`、`reportSpan.test.ts`。自作のキー付きアーカイブと生成映像を使用する。A 0 / B 6 / C 5 / D 21 の分類は維持。B の保存型、C の状態式 NOT と同名窓の選択、D の純正実機照合は別に必要。

旧候補 df6a63ae の親側静的監査では原本10件の71割当のうち45件がリンク未同定、1件は2つの参照元への状態読取4か所が依存する。今回の合成試験でこれを解除しない。同一保存世代を識別する外側クラス・文書版・内部構造と、始点と終点の ID、保存型、起動・停止・排他とラベル適用順が分かる公式の比較例を対応付ける必要がある。旧教材の色、値の頻度、拡張子だけでは決定しない。


### Report から .SCVideo を直接参照する

[Hudl の Report の説明](https://www.hudl.com/releases/sportscode)で示された未オープンのタイムラインの個別選択を対象とする。保存形式の判定には既存の Sportscode 読み取り処理を使う。Report → 別の試合を選択 → 参照する試合とタイムライン → 元の場面を確認 → 場面を再生。現在の試合と独立し、変換・作業コピー作成・保存は行わない。チーム名をファイル名や現在の試合から補わない。

| 入口 | 確認範囲 | 境界 |
| --- | --- | --- |
| 未変換の複数タイムライン | 同じ区間 ID の別タイムラインを切替。行、ラベル、メモ、区間、条件色、映像出典を選択先に限定 | 合成 .SCVideo と .stpkg の混在。実原本と純正アプリの比較は未確認 |
| 連続映像 | 各アングルに1本ずつ、開始位置0が明示されたパッケージ内の映像 | ミュート指定や時刻不明では集計のみ。保存された外部パスをたどらない |
| 分割映像 | 既存の QuickTime コンテンツ作成日時の検査を通過し、時計と起点を利用者が確認した場合のみ時差と空白を保持 | 既定は集計のみ。数値 offset の単位を仮定しない。全カメラ同時欠落や時計矛盾は再生対象外 |
| 入力の拒否 | 主なメタデータのリンク、範囲外パス、不正なタイムライン、混在した不正選択を拒否 | 映像フォルダーがない場合は有効なタイムラインを集計のみで参照 |

試験入口は `reportPackage.test.ts`、`sportscodeContentClock.test.ts`、`node scripts/e2e-label-mode-removal.mjs` 内の `verifyReportPackages`。分割映像の時刻確認ダイアログは単体試験のコールバックで代替し、連続映像の出典は Electron の再生中の URL と時刻で照合する。

#### 場面を複数の視点で順番に共有する

1. 選択した試合を検索するか、Report で集計値の元映像を開き、必要な場面を選ぶ。
2. 試合ごとに「全映像をアングル別に順番に追加」を選ぶ。分割素材だけの1視点なら「連続する素材を分割して追加」を選ぶ。通常の主・副映像の選択はこの間使わない。
3. 確認画面で追加される項目数を確認する。各場面は全視点の表示順に並ぶ。SCVideo は撮影時計で連続するファイルの境界でも分ける。場面の試合時刻と区間 ID を保ち、各項目には元のラベルとノートも付く。
4. Playlist で参照として保存する。元映像は同じ場所に残しておく。例えば1秒の場面を3視点で追加すると、連結した動画は計3秒になる。順次追加には全視点の時刻と選択区間の映像が必要。欠落があれば全件を止める。

#### 同じ場面の全視点を並べて見る

1. 検索や Report の根拠映像で場面を選び、「全視点を1場面として同期再生」を選ぶ。3〜8視点の同期済み STPKG、または全視点が各1ファイルで同じ起点を確認できる SCVideo が対象。再承認が必要な SCVideo の分割時計は順次追加を使う。
2. 転送を確認し、Playlist を参照形式で保存する。1場面が1項目になる。通常の再生と書き出しには先頭の主・副映像を使う。「主・副を別々に出力」も3本目以降は含まない。[表示中と既定の区別](https://support.hudl.com/s/article/export-video-from-a-playlist-sportscode?language=en_US)に沿い、主または副だけを表示している場合は「表示中のアングル2を全対象に指定」などで同じ番号を指定できる。「各クリップの既定アングル」は現在の表示を切り替えても Inspector の指定を使う。
3. Playlist を開き、場面を選び、Inspector の「3映像を同期再生」などのボタンから再生する。比較画面では音声を出さず、スライダーで全視点をまとめて移動できる。
4. 同期比較の全視点を含めるには、MP4 書き出しの「1ファイル」で「同期比較の全視点を順に結合」を選ぶ。選択範囲の同期比較項目だけを、元のアングル順で展開する。0.75秒の3視点なら2.25秒になる。ほかの項目はクリップの既定アングルを使う。同期比較の描画を他の視点に転用できないため、描画があればエフェクトを外す。元の Playlist の順序・既定設定や項目数は変わらない。これは Sportaglytics の出力方法で、純正の画面配置は未確認。
5. 映像の不足、区間中の空白、時差の変更などで比較や書き出しが停止した場合は、元のパッケージと設定を確認して Report から選び直す。参照情報だけで新しい素材や時計は指定できない。

#### 複数試合同時選択の境界

- 選択全体でメタデータ入力と返却 JSON にそれぞれ 16 MiB の上限を適用する。後者は行名の展開、重複 ID のタイムライン別変換、映像 URL を含む UTF-8 バイト数で判定する。超過した場合は選択全体を拒否する。
- 分割映像の撮影日時は試合ごとに確認する。同名の試合は選択順と選択パスで区別する。キャンセルした試合は集計に限り、他の試合への同意に流用しない。確認画面を表示した場合は返却前に読み込んだファイルの同一性と更新情報を再確認する。返却後のファイル監視や再生中の変更検知は含まない。
- 保存済み .stpkg は読み取れないローカル映像のアングルのみ除外する。.SCVideo は宣言された映像の欠落・読み取り不可があれば試合全体を集計に限定し、未宣言映像に差し替えない。必須メタデータの読み取りエラー、リンクを経由した参照や形式異常は選択を拒否する。通常取り込みの映像要件は維持する。

確認対象は `reportPackage.test.ts`（混在時の上限・間接参照・欠落）、`reportMediaAccess.test.ts`（権限エラーを模擬）、`sportscodeContentClock.test.ts`（同名試合の同意・確認中の差し替え）。純正アプリとの比較や本人原本を用いた試験とは区別する。

#### Report で未オープンの試合をまとめて比較する

[Hudl 公式のリリースノート](https://www.hudl.com/releases/sportscode) の Report mode は、未オープンのタイムラインを個別選択またはフォルダー単位で参照できる。今回の対応範囲は次のとおり。

- 「フォルダー直下の試合を参照」は選択したディレクトリ直下の .SCVideo と .stpkg 全件を対象にする。先頭がドットの名前を除く。再帰探索はしない。上限は直下4096項目、対象16試合。該当名の間接参照、不正な試合、上限超過があれば部分的な選択を返さない。キャンセルや失敗時は元の参照を保持する。
- 「試合別の件数を比較」で場面件数の式を選ぶ。集計はタイムラインごとの行順・チーム名で行う。自分の行に必要なローカルチーム名が欠ける場合は判定不可とする。純正の文字列はそのまま使う。各結果を押すと該当タイムラインの詳細と根拠映像に切り替わる。この件数欄ではラベル延べ数の合算や異なる試合の時刻結合は行わない。割合には別の指標欄を使う。
- scripts/e2e-report-packages.mjs は合成した3試合4タイムラインを個別選択とフォルダーで読み、同じ区間IDでも件数と再生元を区別する。純正アプリでの観測を示すものではない。

純正リンクは、保存世代を識別できる未変換文書と同じ端点の設定画面または公式保存仕様が必要。起動・停止・排他の向きと発火条件に対応しない数値分布だけでは、状態参照を含む実行可否を変更しない。

### 条件によるラベル付与と複数試合の比較

- [Hudl の Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US&topic=Common_Workflows_Scripting) にある Time の例に合わせ、ローカル STCW の Inactive の Script で、ラベル値を変数に格納し、一意なボタン ID の STATE が 1 なら ADD LABEL … WITH ID を実行できる。単独条件と、同じ文書内の正の条件を AND で結んだ式が対象。区間を開始した時と Action Toggle をオンにした時に評価する。Inactive 自体はクリックしても区間を作らない。
- 書き込み先はその窓で記録中の通常コード。無効、期限到達、ラベル拒否、別の記録窓、コピー由来のコードは対象外。同じ追跡 ID は同一区間につき最初の値を保持する。独立式と既存の開始処理の追跡 ID が重なると独立式を停止する。再開時は押下状態を復元せず、確定したラベルを通常のタイムラインから読む。純正の未同定種別にこの役割を割り当てない。
- 同じ記事の局面別連番は既存の START / LIMIT の対応式を使用。局面開始が 2 秒と 12 秒、イベントが 5・8・14 秒なら、最新局面の対象は 14 秒の 1 件で次番号は 2。両局面同時または未選択なら付与しない。
- [Hudl の複数試合からの集計とグラフ](https://www.hudl.com/blog/hudl-pro-suite-update-sportscode-xml) に対応する範囲は、Report → 別の試合を選択 → 試合別の件数を比較。通常の件数式を合算し、設定済みのラベル割合カードはタイムラインごとの分子と分母を足してから割合を計算する。6/8 と 1/4 は合計 7/12。グラフから分子の映像を、分母ボタンから母集団を参照する。各タイムラインは独立した集計対象で、同じ試合で重なる時間も別々に数える。未解決の行やラベルがある場合は合計を表示しない。映像なしのデータは集計だけに使用する。
- 確認先は passiveLabels.test.ts、nativeZoneLabels.test.ts、ReportPool.test.tsx、e2e-action-toggle.mjs、e2e-report-packages.mjs。未同定の純正 Chart 種別、軸の方向、グリッド、系列の割り当ては自動復元の対象外。既存の明示式で復元可能な系列だけを表示する。

### 複数試合のチャートと個別場面の確認

[Hudl の未オープンの試合の選択](https://www.hudl.com/releases/sportscode)、[複数試合分析](https://www.hudl.com/blog/multi-game-analysis-hudl-sportscode)、[チャートからの映像確認](https://www.hudl.com/blog/charts-released-in-latest-version-of-hudl-sportscode) に対応する操作。

1. Report → 別の試合を選択、またはフォルダー直下の試合を参照。候補が複数あれば「集計対象を選択」で試合ごとにタイムラインを選ぶ。解除した対象は個別参照と比較の両方から外れる。空の選択は適用できず、キャンセルで元の選択を維持する。選択は参照中だけ有効で STCW や参照先には保存しない。
2. 「試合別の件数を比較」で件数・割合カード・チャート・「合算する指標」を確認。対応する計算式はタイムラインごとに元の件数・秒数を求め、各項を合計した後で除算や丸めを行う。各項の場面を別々に再生できる。未対応の統計量・行番号などは指標から除く。
3. チャートの映像付き系列をクリックまたは Enter で選ぶと、対象をまたいで連続再生する。セルは選択後「セルの全場面を連続再生」。前の場面で前の試合にも戻れる。個別参照先は変わらない。試合とタイムラインを固定して元 ID・行・開始と終了を照合し、対象映像の欠落や件数超過時には一部のみを再生せず警告する。映像のある個別の試合は引き続き選べる。

- Report で別の試合を複数選択し「試合別の件数を比較」を開くと、集計可能な [CHART](https://support.hudl.com/s/article/chart?language=en_US) を選べる。対象は件数系列と同じ分母を使う複数行の時間割合。タイムラインごとに条件を評価し、元の件数と秒数を合計してから割合を計算する。時刻や場面 ID の一致だけで試合を結合しない。行番号や統計量を使う系列は合算対象外。グループとヒートマップは明示された軸を使ってセル別に集計する。
- 第4引数が集計対象の集合と一致した系列だけに、参照先別の再生ボタンを表示する。映像がない試合のデータも集計に含む。行が特定できない場合や1タイムライン内に ID 重複がある場合は合算しない。
- 明示した Inactive ボタンは単色の参照先や Report の式に利用できる。入力や記録の権限は与えない。純正の種類不明ボタンは、読み取り可能な式の結果と保存されたボタンの役割を区別する。
- [INDEX OF](https://support.hudl.com/s/article/index-of?language=en_US) の左辺はラベル、右辺は全場面または指定行に限定。例えば `SHOW INDEX OF "Won" IN INSTANCES WHERE ROW = "Set" LIMIT 1,-1` は先頭1件を除いて最初に一致する位置を返し、その1場面だけを確認できる。開始時刻が同じで対象が決まらない場合は再生しない。
- 確認先は ReportPool.test.tsx、reportMetrics.test.ts、reportMetric.test.ts、e2e-report-packages.mjs。小数の合算・丸めは有限の十進精度で表現できる入力を対象にする。純正アプリでの比較は未実施。

### 純正由来の表示式と記録の境界

[Hudl の割合バー](https://support.hudl.com/s/article/percentage-ball-possession-bar-sportscode?language=en_US)に沿って、2行の時間合計、割合、整数への丸め、セル名と出力値の比較、保存色の参照をまとめて評価する。純正由来では未分類の保存形状 2/0 のうち、式がリテラルと明示され、キーやリンクがない表示面に限定する。色は一意なIDで参照する不透明な固定色だけが対象。式や参照先を特定できなければ該当セルを描画しない。

[Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US) の条件付き ADD LABEL WITH ID は、純正由来の未分類表示面では直接記録できるコードの状態条件の一致数を示す。ボタン種別の対応は未確定で、自動付与とキー操作は無効のまま。明示的に作成した Inactive の自動付与と区別する。[ボタン種別](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)の説明だけでは Action や Chart の保存番号は確定できない。CHART 式の合算と、純正 Chart の種類や外観の復元も別の検証項目となる。

### タイトルと出力欄

[Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US) のゾーンラベルと
[Change Button Color using Scripted Variables](https://support.hudl.com/s/article/dynamically-change-button-color-using-scripted-variables-sportscode?language=en_US)
の Show Output を参考に、出力欄とタイトルを別に描画する。

- 純正の直接保存された真偽値 `m_showOutput` が false なら出力欄を隠す。true でスクリプトが空なら文字列 `m_defaultOutput` を表示する。未解釈の式の代わりに保存文字列を計算結果として出さない。指定のない従来文書は従来どおり計算結果を表示する。
- `m_outputStringAttributes.cw` は既存の文字色、フォント、サイズ、下線の読取範囲に限る。保存文字列はボタン名、記録値、スクリプトの入力やボタン種別の決定には使わない。対応する原本を再び開くと、照合できた旧作業コピーの未読属性を補う。
- 表示設定とクリック・キーの分離を合成アーカイブと描画試験で確認する。純正アプリの表示位置やフォントの完全一致は未確認。

録画画面と独立したコードウィンドウでは、対応する出力専用の集計式を現在のタイムラインで計算する。例えば [DECIMAL](https://support.hudl.com/s/article/decimal-sportscode?language=en_US) による小数部末尾の 0 は文字列のまま保持する。純正由来の受動表示は出力表示が明示された、割当・未解決リンクのない対応形に限る。画面間で渡す値は検証した数値表示と不透明色だけに限り、クリックや記録状態の参照には使わない。

### 純正由来の映像確認と操作範囲

[Button Types](https://support.hudl.com/s/article/button-types-sportscode?language=en_US) が説明する Make Movie と Toggle は異なる操作です。保存番号だけで役割を決めません。以下は [Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US) の期間別イベントと [Filter Labels](https://support.hudl.com/s/article/dynamic-filtering-label?language=en_US) に基づく限定対応です。

| 操作 | 対応条件 | 検査と制限 |
| --- | --- | --- |
| コード画面から該当映像を確認 | 非圧縮の文書版 1.0.1 で既知のクラス・属性を持ち、録画、キー、リンクと独立した表示面が対象。保存値 3/0 に加え、件数と映像が同じ場面集合を指定する完結した式または後述の時間ラベル式が必要。変数で件数を出し、同じ行・グループ・値・任意の期間ラベルを SHOW する形も対象 | NativeOutput.test.tsx で Code のクリック、Label の抑止、同じ場面内の別グループ・別期間・重複を照合。収録・記録・同期調整中は再生しない。単なる件数表示からは再生できない |
| Report で条件を選ぶ | 既知のフィルター式がスクリプトを持たない 3/1 の選択肢を一意に参照する場合。元のボタン名の自動読込が宣言された文書では、明示的に無効と確認できる場合に限る | nativeLinks/contract.test.ts で対象行と選択肢を確認。選択は一時的で、記録状態や他の式の STATE を変更しない。参照先 URL を取得しない |
| ラベル条件を確認 | 見出し側の ID が省略されても保存名があり、条件側のコード ID を一意に解決できる場合は一致数を表示 | 記録開始時の既知の Code 自身の式、自作 Inactive、原本照合済みの独立した条件式が対象。条件一致の表示だけでは書き込まない。適用条件と拒否条件は [受入表](code-window-contract.md) を参照 |
| グラフの保存設定を確認 | 読み取れる chart の整数、座標範囲、向きだけを参考表示。元のボタン ID と参照が一致した場合に作業コピーへ復元 | chart は別種のボタンにも保存される。番号から系列・座標系や外観を生成しない。明示された CHART 式の集計とは独立 |

上記の保存属性と操作の組合せは合成アーカイブで検査します。製品版の番号表や純正アプリでの動作比較は未確認です。

### 集計対象と再生対象が異なるとき

時間ラベルを指定する Make Movie では、行を指定した件数と、その時間ラベルを最終 SHOW で指定した映像の対象が異なることがある。Report の行の再生は集計に一致する場面だけを開く。「映像の対象」を展開すると全行の対象を確認でき、コード画面からも同じ全行の場面を再生できる。記録中の書き込みや自動再生は行わない。

Report のグラフを編集するときは、ヒートマップの X 軸と Y 軸にそれぞれ別のグループを選び、座標の原点を指定する。上限、下限は有限の数値で、小数は6桁まで。範囲外の場面は除外し、最大値は最後の区画に含める。既存の作業文書で下限の指定がなければ 0 とし、原点を変更しても範囲は変えない。純正の保存番号から座標の向きは決めない。

[統合受入表](code-window-contract.md#code-window-の統合受入表)に、各機能の操作条件と純正保存形式の未確認範囲を記載する。

#### 時間割合と参照先の確認

ポゼッションの数値とグラフを比べるときは、分母に含める行を各一度だけ足し、すべての行に同じ時間帯のラベルを指定します。ラベルをすべて省略すると通算です。数値表示では末尾の `SHOW $rate + " %"` の空白を維持します。該当時間が合計ゼロのときは「分母なし」と表示します。

Report で `IF ("Review" NOT OPEN, SHOW "参照先を確認")` と書くと、開いている試合のタイムライン一覧に Review が存在しない場合にメッセージを表示します。非表示でも同じ試合で読み込まれたタイムラインは一覧に含みます。一覧を確認できないときは「算出不可」です。条件から別のファイルを自動で開くことはありません。

### 記録中の選択によって次のボタンの名前を変える

自作の単一キャンバスで Code に ID を付ける。次に Toggle を作成して ID を設定し、条件・表示・記録の式をまとめて保存する。以下は Code の ID が Player、Toggle の ID が Side の例。

```text
IF (BUTTON #"Player" STATE=1, BUTTON OPACITY 100, BUTTON OPACITY 15)
$title=""
IF (BUTTON #"Player" STATE=1, $title="Left")
RENAME $title
SHOW $title
$value="Left"
IF (BUTTON #"Side" STATE=1, ADD LABEL "Location":$value WITH ID "side1")
```

Code を開始すると Side が選択可能になる。クリックまたは割当キーで押すと、同じ窓で記録中の付与可能な区間に値が入る。再度押して解除しても付与済みの値は消えない。選択式の構成は保存できる。押下状態は文書を開き直すと解除される。

複数の候補から選ぶときは親の Toggle 同士に排他リンクを設定する。子の不透明度条件では親の状態を OR で結び、各親の条件でタイトルを代入する。各付与行は親と子の状態を AND で結び追跡 ID を分ける。親を特定できない間は押せない。循環参照、重複 ID、競合する書込み、未知の純正役割はこの操作を有効にしない。

#### 記録中の系列と試合別の映像

対応する CHART 式で出力表示を有効にしたボタンには、色付きの印、系列名、件数または割合が並びます。記録中の確認用です。元の図種や座標原点を保存番号から復元できない場合も、式から確定した値を確認できます。

Report で複数のタイムラインを参照して「試合別の件数を比較」を開くと、軸を設定したヒートマップと積み上げグラフも合算できます。軸の値が欠ける、複数の値が競合する、または座標が範囲外の場面は除外数に入ります。映像の対象が指定されたセルを選び、「セルの参照先」で再生する試合とタイムラインを選んでください。映像がない場合も件数は合計に入ります。

#### 作業コピーにグラフの表示方法を保存する

Report の該当するグラフで「式を編集」→「試算する」を選び、「グラフ形式」を指定します。積み上げ棒では軸名も入力できます。「式を適用」したら作業文書を保存してください。出力を表示する対応ボタンには、コード・ラベル画面にも指定した棒・円・ドーナツの縮小図が表示されます。ラベルグループ別の棒とヒートマップは Report で確認します。

純正の原本を開き直すと、保存した表示設定を使いながらリンクとキーを再照合します。グラフの表示設定を変えても、表示専用ボタンのクリックで記録は開始されません。式そのものやリンク情報を変更した文書では元の連動を利用できない場合があります。

### 期間と局面を組み合わせて記録する

対応する原本で期間のスイッチを選び、対象コードの記録を開始します。ラベルに表示された値を確認して、クリックまたは保存されたキーで付けます。期間によってグループ名だけが変わる設定では、ラベルの値はそのままです。記録先がないときや記録先が全てラベルを拒否しているときは、期間を選んでもこの条件付きラベルは待機し、キーを占有しません。

局面を排他切替すると、対応する連番ラベルは新しい局面の名前と件数を参照します。連番は直近の境界から数えます。ラベル画面でも対応する割合やグラフを確認できます。表示だけのボタンから記録操作はできません。

### 排他コードと同じ名前のラベルを使う

対応する原本では、コードの名前や状態を参照するラベルがあっても、排他切替と自動ラベル、割合表示を併用できます。期間と局面の両方を条件にしたラベルは、条件成立後に表示されたグループと値で記録します。表示名を変更した場合も参照先の特定にはボタン ID を使います。

出力表示を指定した対応ボタンでは、記録中のコードや選択中の切替の状態を 1、オフを 0 で確認できます。表示ボタン自体は区間を作成しません。参照を解決できない場合は 0 として扱いません。

### 選択した試合の条件抽出

Report → 別の試合を選択 → 試合別の件数を比較 → 試合ごとに適用する条件。
読み取れた式だけを一覧に表示する。以下の複数試合への適用は Sportaglytics の分析機能であり、純正アプリとの比較は未実施。

- [Filter Labels](https://support.hudl.com/s/article/dynamic-filtering-label?language=en_US) の対応式では、ラベル選択で指定行の出現回数・区間数と、行を限定しない SHOW の区間数を分ける。指定行と全行は別々に連続再生できる。選択は Report 内だけで、再度押すと解除される。
- [OVERLAP](https://support.hudl.com/s/article/use-overlap-command?language=en_US)、UNIQUE、基準場面終了後の時間条件、LIMIT、[INSTANCE の位置指定](https://support.hudl.com/s/article/instancesx-sportscode?language=en_US)、INDEX OF は各タイムライン内で評価する。時刻が重なる別試合を混ぜず、位置や長さは個別に表示する。根拠映像は元区間を使う。
- 必要な行を欠く場合や、指定位置の境界で同時刻の区間を区別できない場合は合算・一括再生を止める。OPEN や全タイムライン指定をこの選択で代用しない。保存元には書き込まない。

### ローカルの試合横断検索

Report で「別の試合を選択（複数可）」または「フォルダー直下の試合を参照」から対象を開き、必要ならタイムラインを選ぶ。「選択した試合を検索」で、行名の完全一致と、Find と同じ行名・ラベル・ノートの検索、ラベルのグループと値、AND・OR・除外を組み合わせる。`flag:名前` は保存された対応フラグを探す。ラベル候補が多い場合はグループ名や値で候補を絞る。

検索結果を一括再生するか、別々の検索で見つけた場面をチェックして再生する。順序は参照先の順、同じタイムラインでは開始時刻順。複数アングルは場面の件数を増やさない。映像がない場面は件数に含め、全件を再生できない場合は選択して再生する。チェックは一時的なもので、参照する集合の変更や検索の終了で消える。検索と再生は読み取り専用で、元試合の選択と記録を変更しない。

検索以外に、参照先のグラフや式から「試合の場面を再生」を開いた場合も「Playlist用に選択」を使える。再生を止め、表示中の場面だけが選ばれた状態で開く。試合名、タイムライン、開始・終了、ラベル、ノートを確認し、必要な場面にチェックする。「全件を選択」は再生リスト全体、「フラグありのみ」はその中で保存済みの確認フラグがある場面を選ぶ。20件ごとにページを移動しても選択は残る。「映像に戻る」で選択を閉じ、必要なら再生を再開する。参照アングルの切替は保存する映像の指定には使わない。

[Hudl の Chart と映像の対応](https://www.hudl.com/blog/charts-released-in-latest-version-of-hudl-sportscode)を起点に、ここからローカルの Playlist へつなぐのは Sportaglytics の拡張。純正の未確認のフラグやボタン種別を判定する機能は含まない。

「チェックした場面をPlaylistに追加」を押し、確認画面で「参照として追加」を選ぶ。追加先が複数なら対象を選ぶ。Playlist 側で順序と映像を確認して保存する。参照形式には映像のローカルパス、ラベル、ノートが含まれるため、共有前に確認する。参照先を閉じても保存した Playlist は独立して開けるが、参照映像の移動や削除で映像が見つからなくなることがある。

映像が1〜2アングルなら元の順序で転送する。3〜8アングルの試合では主映像を選び、必要なら別の副映像を指定する。STPKG は既存のパッケージ ID と再生・書き出しと同じ分割時刻を使う。SCVideo の分割映像では撮影日時による配置を確認し、各場面が選択した各アングルの1本に収まり、主副の起点が一致する場合に転送できる。区間をまたぐ場面を自動で切り詰めない。Playlist の時刻は各ファイルの先頭からの秒数になり、元の時刻も参照情報に残す。参照専用の試合に ID を新設しない。不明な時刻、欠落、文書の切替、選択の失効などで全件の転送を検証できなければ中止する。元の保存情報を変更せず、対象を選び直す。

[Hudl の参照先選択](https://support.hudl.com/s/article/custom-source-selection-sportscode) と [Find のソース](https://support.hudl.com/s/article/use-the-find-window-sportscode) に対応する利用目的。Hudl Library の検索や同期は行わない。[P0-07 の受入条件](analysis-acceptance.md)を参照。
