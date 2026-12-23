# 純正リンクと映像時刻を切り分ける対照試験

この手順は、記録の起動・終了が合わないときに、ボタンの接続、記録時計、映像の配置のどこまでを比較できるか確かめるためのものです。記録時間は合成試験用です。製品のキーや判定規則には使いません。

## 何を根拠にするか

| 対象 | 公開された説明 | ファイルでの確認状況 |
| --- | --- | --- |
| 起動と停止 | [起動](https://support.hudl.com/s/article/create-an-activation-link-sportscode)と[停止](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)は異なる接続。[タイマーの例](https://support.hudl.com/s/article/run-timer-count-instances)にはコードからの起動と、別々のアクションからの起動・停止がある | [旧公開標本の照合記録](sportscode-acceptance.md#公開図と保存された個別辺の再照合)では緑の矢印17本の保存上の向きと種類を照合できた。同じ世代の無接続対照、現行の世代識別子、停止と Toggle の保存値は確定していない |
| Action Toggle | [ボタンの種類](https://support.hudl.com/s/article/button-types-sportscode)では操作元の状態が影響する。[複数のボタンを介する例](https://support.hudl.com/s/article/links-code-action-buttons)もある | 操作元の上下状態、押す回数、対象の記録状態を分ける。単一の辺の有無から連鎖や再押下の順序を決めない |
| パッケージ | [映像の取り込み](https://support.hudl.com/s/article/import-a-video-file-sportscode)と[複数のタイムラインの結合](https://support.hudl.com/s/article/combine-multiple-movie-packages-with-combine-timelines-sportscode)は別操作 | 複数タイムラインを保持して切り替える操作は結合に相当しない。ファイル名・列挙順から映像の連結順を決めない |

## 端末内で比較する手順

許可済みの合成記録がある場合に限り、同じ作成版・最終保存版の、接続なしの対照と、1接続だけ変えたコピーを使います。4個の合成 ID は C1・C2（コード）、T1・T2（アクション）です。これは試験の役割を区別するための約束です。保存された型を証明するものではありません。

```sh
python3 scripts/inspect-sportscode-window.py baseline.CWcode2SC \
  --compare-with single.CWcode2SC --probe-timer-link "$SAVE_VERSION"
```

保存版は申告値です。アーカイブの参照番号が変わっても ID で照合し、向きは保存順のまま読みます。ボタンの種類や停止前ラベル設定が同時に変わった場合は比較をやり直します。スクリプト付きや比較不能な入力は対照に使いません。成功しても `behaviorVerified` は false のままです。元データ、ボタン名、キー、スクリプトを共有する必要はありません。

## 通常の「開く」からの受入条件

1. 作成版・最終保存版・読込版を別々に記録。合成の無接続版と C1→C2、T1→C2、T2→C2 の3つのコピーをそれぞれ直接開く。各コピーを初期状態からクリック、ファイルに保存したキーの順で独立に試す。同名で ID の違う過去の記録 [1, 2] は固定する。
2. 前後に余白のない条件で C1 または T1 による開始を4秒、C2 の手動終了を7秒とする。T2 による終了は C2 を4秒で手動開始し、T2 を7秒で操作する。C2 の [4, 7] が1件、T1/T2 自身の記録は0件、対照の [1, 2] は不変。無接続、逆向き、対象が既に記録中または停止中の条件を分ける。再押下とスクリプト併用は別々に比較する。
3. 録画済み映像と収録中の追いかけは再生位置、明示した Capture は収録位置で試す。両位置が違う状態で開始・終了の時刻を照合する。元のバイト、作業コピーの再起動後の ID・時刻・件数、別試合に記録がないことを確認する。未知の接続は両端を停止したままにし、無関係の対応ボタンだけが動くことを確認する。
4. 合成映像の2アングル・2タイムラインで片方だけ同名の行を更新し、切替、シーク、保存、再起動後も他方が不変か照合する。次の差分は副アングルのみミュート、開始位置が0以外、分割映像の順に1条件ずつ追加する。ミュートは個別の識別音で再生と書き出しを別々に測る。現在は音声を引き継げない場合の明示確認を維持し、分割や開始位置の単位が不明なら自動連結・補正を行わない。

現状の合格範囲は [受入表](sportscode-acceptance.md) に記載しています。上の3種類の純正リンクを読み取って実際に動かす試験は未実施です。合成の記録処理、公開標本の構造、現行版の動作比較は別々に判定します。

## 未解明の接続が記録に混入しないことを確認する

`electron/src/testing/timer-controls.synthetic.json` は本リポジトリの試験用に Python 標準ライブラリだけで生成した6件の合成アーカイブです。外部の文書・映像は含みません。生成元は `scripts/tests/inspect-sportscode-window.py` の `runtime_timer_controls`、JSON の SHA-256 は `ef3cf158fd52d1260b1700f34e9c22cdb8fc72ad61310a763534532921a15ac8` です。T1・T2 は不明な種別の対照で、571 を Action Toggle の番号とはみなしません。

1. `python3 scripts/tests/inspect-sportscode-window.py` で全件の保存構造を生成元と比較し、無接続との比較で4ボタンの値が同じことを確認します。
2. `pnpm exec vitest run src/features/videoPlayer/components/Controls/hooks/nativeTimerControls.test.tsx` で同じバイト列を製品のデコーダーに渡します。タイマー用の5件では全4ボタンを同名にし、無接続では C1・C2、T1→C2・T2→C2・C2→T2 では C1 だけが操作可能で、C1→C2 では全ボタンを止めたままにします。未対応ボタンのクリック・割当キー・遅れて届く操作命令で同名の記録が変わらないことを検査します。C1 はクリックで開始して割当キーで終了し、再生位置では4〜7秒、収録時計では44〜47秒になります。

この検査は合成のウィンドウ間通信と時計を使い、保存要求の引数までを確認します。実録画、ディスクへの保存、OS での起動、純正アプリでのリンク効果は上記の別の試験で確認します。

## STATE と BUTTON OPACITY の表示対照

[Hudl の STATE の例](https://support.hudl.com/s/article/state?language=en_US) に合わせ、純正ファイルで操作可能なラベルの単独の `IF (button #'C1' state = 1, button opacity 100, button opacity 40)` を扱います。条件は同じ文書の一意なコード ID 一つ、状態は 0 または 1、両分岐とも整数 1〜100% に限ります。表示だけを切り替え、名前・グループ・キー・保存済み外観には書き込みません。0% の操作可否、複合命令、Action Toggle、リンク付きやスクリプト付きの参照先、ID の重複や欠落は対象外です。解釈できない命令を取り除いてボタンを有効にすることもありません。

上記の Python と Vitest には追加の合成アーカイブ `opacity` があります。C1 と同名の C2 の記録では 40% のまま、C1 の記録では 100%、停止後は 40% です。クリックと保存キーのどちらでも同じグループ Play の Pass を各1件記録することを、録画済み・追いかけ・収録時計で比較します。後二者は作業文書を JSON から読み戻します。検証範囲は製品デコーダー、キャンバス、コントローラー、保存要求までです。実ファイルの再起動試験や Hudl 実機との対照は含みません。

## 純正ラベルの色と記録条件

[Hudl の BUTTON COLOR](https://support.hudl.com/s/article/button-color-sportscode?topic=Glossary) と[色・名前の変更例](https://support.hudl.com/s/article/dynamic-button-color-name-change?topic=Common_Workflows_Scripting) を参照します。対象は同じ文書内の操作可能な純正ラベル自身の背景色です。単独の `BUTTON COLOR (100,0,0)`、または次のように両方の色を指定した条件式を読み取ります。

```text
IF (button #"C1" STATE = 1, BUTTON COLOR (100,0,0), BUTTON COLOR (0,0,100))
```

- 各成分は整数 0〜100% です。表示時に 255 倍して 100 で割り、最も近い整数に丸めます。保存済みの色、画像、識別子、キー、記録内容は書き換えません。
- 条件式は同一文書で一意に特定できるコードの STATE 0 / 1 を OR または AND のどちらかで結合できます。先頭に色と不透明度の条件式を各1回まで置き、対応済みの条件付き名称・グループ設定を続けられます。色だけでは記録条件を満たしません。色の片側省略、重複指定、未知の命令、リンク依存、Action Toggle などを含む場合は部分実行しません。
- 合成 `state-text.synthetic.b64` の SHOT は前後で青・15%・空欄、条件成立中は赤・100%・名称表示です。キャンバスと製品デコーダーの単体試験に加え、`--state-text` の録画済み、追いかけ、収録時計の各シナリオで表示・クリック・割当キー・記録区間を照合します。別名保存と再起動では ID と定義、原本バイトも比較します。実際の Hudl アプリとの画素一致や独自文書での同名命令は検証対象外です。

### パレットの保存色を ID で参照する範囲

Hudl の[色と名前の切替例](https://support.hudl.com/s/article/dynamic-button-color-name-change?topic=Common_Workflows_Scripting)と[パレットの作成手順](https://support.hudl.com/s/article/dynamically-change-button-color-using-scripted-variables-sportscode?language=en_US&topic=Common_Workflows_Scripting)には、インスペクタで色を設定した非アクティブなボタンを ID で参照する例があります。この役割に対応する保存形式上の数値は未確認です。役割が未確認の場合、入力は無効のまま、以下の条件で保存された値だけを参照します。

Sportaglytics では同じ文書内の既知の純正ラベルに保存された単色を読み取る範囲で、`BUTTON COLOR #'color11'` と二重引用符の表記を扱います。上記の色指定と同様に単独または IF の両枝で使えます。参照元のラベルとしての役割は維持します。英数字だけの一意な ID が必要で、大文字と小文字を区別します。コード、画像、半透明、スクリプト、リンク付きの参照先や、外観の関連項目に読取漏れがある文書では色を推測しません。使わない側の分岐で参照が解決できない場合も、対象の命令全体と割当を無効にします。

合成 `state-text` の対照では、同じ表示名を持つ二つのラベルから別々の色を読みます。記録外では茶色（RGB 102, 51, 0）、記録中では緑（RGB 0, 204, 102）に切り替わります。製品デコーダーと作業コピーの読み戻しは `nativeExecution.test.ts`、実画面の背景色、名称、キー、クリック、記録区間、原本保持は既存の `--state-text` 操作で確認します。純正の非アクティブボタンの再現や変数による統計計算は含みません。

### 操作できないボタンの保存値を参照する

[Hudl の BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?language=en_US) は宣言 ID から別ボタンの名前を読みます。[BUTTON COLOR](https://support.hudl.com/s/article/button-color-sportscode?topic=Glossary) は背景色を変更します。この二つの役割を分け、同じ文書の保存名を条件付きの記録名や[自動ラベルの値](https://support.hudl.com/s/article/add-label-group-sportscode)に使えます。

- 保存された主名称が空でなく、宣言 ID が一意で、リンク・キー・記録中の状態がなく、未読のスクリプトやリンク項目がないことを確認します。命令がなければ保存名を読みます。命令がある場合は、整数の色指定、または静的な色見本 ID を使った単独の `BUTTON COLOR` と全文が一致する場合だけです。式から背景色を計算して参照先に転用することはありません。
- 保存色は命令のないボタンに限ります。副名、ラベルの適用順、有効な個別時間指定、画像、半透明、外観項目の読み取り漏れがある場合は参照しません。保存色が対象外でも、名前の条件だけを満たす場合があります。
- 読み取った名前をコード ID や記録中の状態の代わりには使いません。参照元のボタンをクリックしてもコードやラベルを作らず、キーを追加しません。別の記録条件が未確認のリンクに依存する場合、名前が読めてもその記録は止めます。

#### 原本で読めた真偽値と旧作業文書

原本の `m_scriptData.script_regular_expression` はボタンごとに直接格納された真偽値を保存します。Hudl の公開資料ではこの保存キーの意味は確定できません。パターンの評価や命令の追加は行わず、一般の実行経路と以前の読み込み処理向けに `omittedScriptFields` にも項目名を残します。

- この項目だけが未解釈で、全ての純正ボタンから明示的な `false` が読めた文書では、上記の不変な名前と単色の条件を個別に適用します。画像の画素や別の描画結果から色を取りません。条件付きの改名と色変更の組でも、参照先の状態が不明なら記録しません。
- `true`、型不明、混在する欠落、別の未解釈項目があれば、この例外は適用しません。整数の0や別オブジェクトへの参照は真偽値に変換しません。フラグが `true` または未読の操作ボタンは起動しません。従来のフラグを含まない文書には従来の規則を使います。
- 項目名だけを保持した旧 v4 の作業コピー単体では値を復元しません。同じ原本を直接開くと、内部 ID、オブジェクト参照、保存種別、役割が一致するボタンの観測値を原本から読み直します。作業中の名前や配置は保ち、原本への書き戻しは行いません。

### 記録名と背景色を別々のボタンから読む

[BUTTON NAME の短縮形](https://support.hudl.com/s/article/button-name-sportscode?language=en_US)は別ボタンの名前を返します。上記の色指定と組み合わせるとき、名前だけを読むラベルに背景色は不要です。次は異なる ID を使った合成例です。

```text
$left = "View " + #"northLabel" + "!"
$right = "View " + #"southLabel" + "!"
IF (BUTTON #"northRun" STATE=1, RENAME $left)
IF (BUTTON #"southRun" STATE=1, RENAME $right)
IF (BUTTON #"southRun" STATE=1, BUTTON COLOR #"blue")
IF (BUTTON #"northRun" STATE=1, BUTTON COLOR #"gold")
```

- このコードでは、先にある改名と後の色指定を同じ記録条件で一対一に照合します。名前は同じ文書の一意な静的ラベルからも読めます。色を読むには従来の単色・不透明などの条件を満たす必要があります。
- 状態の読み取り元には、検証できた自動ラベル付与コードの ID も使えます。名前や色を読むだけではラベルを付けません。改名結果から自動付与を再実行することもありません。
- 片方だけが記録中なら、対象をクリックするか割当キーを押してその名前で記録します。記録中は開始時の条件を保持します。両方停止中は条件待ちです。同時成立、参照先の重複、未知のリンク、対のない色指定では優先順位を推定しません。

### 同じ記録条件でラベル名と色を切り替える

[Hudl の色・名前の変更例](https://support.hudl.com/s/article/dynamic-button-color-name-change?topic=Common_Workflows_Scripting)と[状態に応じた名前の変更](https://support.hudl.com/s/article/dynamic-button-name-change?topic=Common_Workflows_Scripting)を参考に、純正ラベルで次の組を読み取ります。これは合成例です。

```text
$a = "From " + #"X" + "!"
$b = "From " + #"Y" + "!"
IF (button #"X" state = 1, RENAME $a)
IF (button #"X" state = 1, BUTTON COLOR #"p1")
IF (button #"Y" state = 1, RENAME $b)
IF (button #"Y" state = 1, BUTTON COLOR #"p2")
```

先頭の各変数は同じ文書内の記録コードの名前に、前後または片側だけに定数文字列を付けます。コードごとに、その ID の STATE = 1 を条件とする RENAME と BUTTON COLOR がこの順に隣接し、対応する変数と上記の静的な色を参照する必要があります。どの名前も、パレットも、使わない分岐を含めてすべて解決します。リンク、別スクリプト、未知の役割、ID の重複、条件の不一致、片方だけの指定を含む組は実行しません。

Sportaglytics では、1件だけが記録中ならその名前と色を同時に表示し、クリックまたは割当キーで元のグループにその値を記録します。全件停止中は条件待ちで、合成例では空欄と保存済みの背景色に戻ります。同時に複数が該当したときは優先順を決めず、記録できない状態にします。これらは安全のための扱いであり、Hudl 実機での停止時の表示や同時成立時の評価順は未確認です。記録中のコード自体の改名は対象外です。

`state-text` の合成試験では二つの記録コードを切り替え、片方だけ、両方、どちらも記録していない状態と作業コピーの再読込を比較します。実画面の試験では、既存の5ラベルに加え、録画済み・追いかけ・収録時計のいずれでも、同じ式を持つ2つのボタンを割当キーとクリックで別々に操作します。Result と Pointer に同じ値が1件ずつ残ることと、元の区間、停止後の待機、原本のバイトが保たれることを検査します。

### 記録条件ごとにグループと値と背景色を切り替える

[Hudl の STATE](https://support.hudl.com/s/article/state?language=en_US) は記録中のコード ID に応じた RENAME GROUP を説明し、[BUTTON COLOR](https://support.hudl.com/s/article/button-color-sportscode?topic=Glossary) は背景色を百分率で指定する例を示しています。下記はこれと [動的な色と名前](https://support.hudl.com/s/article/dynamic-button-color-name-change?topic=Common_Workflows_Scripting) を組み合わせた Sportaglytics の合成例です。公開標本からの転記や純正アプリでの実測ではありません。

```text
$a = "Via " + #"A"
$b = #"B" + " via"
IF (button #"A" state = 1 AND button #"B" state = 0, RENAME GROUP "Area")
IF (button #"A" state = 1 AND button #"B" state = 0, RENAME $a)
IF (button #"A" state = 1 AND button #"B" state = 0, BUTTON COLOR (100,40,0))
IF (button #"A" state = 0 AND button #"B" state = 1, RENAME GROUP "Area 2")
IF (button #"A" state = 0 AND button #"B" state = 1, RENAME $b)
IF (button #"A" state = 0 AND button #"B" state = 1, BUTTON COLOR (0,20,100))
```

- 対応済みの純正ラベルが対象です。名前と色の組の直前に、同じ条件のグループ指定を追加できます。値は空白だけでない文字列リテラルに限ります。全組でグループを指定するか、全組で保存済みのグループを維持します。色は全組で静的パレット ID、または全組で整数 0〜100 の RGB 百分率を使います。
- [Hudl の AND](https://support.hudl.com/s/article/and-sportscode?topic=Glossary) と STATE の説明に基づき、記録中のコード1つに、他のコードが停止中という条件を追加できます。名前に使う ID は記録中のコードと一致させ、グループ・名前・色は同じ順序で全く同じ条件を使います。例では A だけなら Area、B だけなら Area 2 です。両方とも記録中または停止中なら条件待ちです。この式が他のコードを停止させることはありません。
- 独立した両枝の色と不透明度にも AND を使えます。表示の成立だけでは条件付きラベルの記録を許可しません。欠落した参照や種類不明のリンクを持つ参照は停止中とみなしません。Code 自体の開始条件や旧形式のローカル文書に対する解釈は従来どおりです。
- どれかが不完全、記録中のコードが複数該当、ID が不一致、未対応命令ありの場合、命令の一部だけを採用しません。他の独立したボタンは使えます。複数成立時の優先順、記録コード自体の改名、未分類の接続や Action の状態は未確認です。
- 合成の `state-text` に同じ値を別グループに記録する2ボタンを追加しました。ファイルの通常オープン、保存キーとクリック、再読込で、従来の7ラベルに加えて2グループが区別されること、非該当時には元の表示に戻り記録しないことを確認します。収録時刻を選んだ試験ではクリックとキーの担当を逆にします。元のグループ、式、色は保存データに残します。

## 手動終了・自動終了する Code の条件付き行名と色

[Hudl STATE](https://support.hudl.com/s/article/state?language=en_US)、
[Dynamic Button Color/Name](https://support.hudl.com/s/article/dynamic-button-color-name-change?topic=Common_Workflows_Scripting)、
[RENAME](https://support.hudl.com/s/article/rename-sportscode?topic=Glossary) を命令の根拠とします。
下記は同じファイルに保存した静的な名前、記録中のコード、色をそれぞれ別の ID で参照する合成例です。

```text
$a = "Phase " + #"N1" + "."
IF (BUTTON #"A" STATE = 1, RENAME $a)
IF (BUTTON #"A" STATE = 1, BUTTON COLOR #"P1")
```

- 通常の「開く」から Code モードを選び、参照元を記録中にすると条件付きの Code の名前と色が変わります。クリックと保存済みの割当キーは同じ記録処理を使用します。名前には静的な適格コード、静的ラベル、または前述の読み取り条件を満たすボタンの保存名を使います。
- 開始前は条件が一つだけ成立する必要があります。未成立は条件待ち、複数成立や未対応の依存先は使用不可とします。時刻の解釈が未確定の自動終了、型未確認のリンク、変更される可能性のある名前、グループ変更との混在はこの対象外です。判定には未選択の分岐も含めます。
- 先に参照元が終了しても開始した行を終了できるよう、Sportaglytics は開始時の分岐を記録中だけ同じ文書と同じボタン ID に保持します。他のラベルは現在の状態を参照します。この途中切替時の表示は Sportaglytics 側の安全策で、純正の再評価時点は未照合です。保存文書に条件の成立状態や計算後の値は書き込みません。

| 受入対象 | 確認方法と限界 |
| --- | --- |
| 合成アーカイブと作業用コピー | `state-text` で未成立、成立、同時成立、参照元の先行終了、位置と寸法、重なりの中心でのヒット、色、キー表示を確認。再生位置と追いかけではキーで開始しクリックで終了。Capture では逆順。書き出したタイムラインで区間、既存 ID 保持と余分なラベルなしを比較。再起動で Capture 区間とコピーを再確認。 |
| 実文書の旧版と候補 | まず同じ文書のボタンの安定 ID と参照先を読み取りで照合。警告の件数や表示名だけで録画時間とスクリプトの対象を同一視しない。録画時間の診断、命令の診断、各時計での開始・終了区間は別に判定。未照合。 |
| 物理入力 | 合成入力でのクリックとキー、実機の入力配列・IME、純正アプリの発火順序を別に扱う。 |

## 保存名または ID を指定する BUTTON STATE

[Hudl BUTTON STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary)
では、ボタン名による状態の読み取りと、ID で読んだ状態を変数に入れる例があります。
[STATE](https://support.hudl.com/s/article/state?topic=Glossary) と
[IF](https://support.hudl.com/s/article/if-sportscode) の条件を使い、
次のように純正ラベルの値とグループを同じ記録条件で切り替えられます。

```text
$active = BUTTON #"phase1" STATE
IF ($active = 1 AND BUTTON "Break" STATE = 0, RENAME "Entry")
IF ($active = 1 AND BUTTON "Break" STATE = 0, RENAME GROUP "Transition")
```

- `#` 付きはスクリプト ID、なしは同じ文書の保存名を完全一致で参照します。互いに補完しません。名前参照は ID を持たない通常の Code でも使えます。重複、欠落、未対応リンク、スクリプトで決まる状態は診断を表示し、条件の一部だけで記録しません。
- 状態変数は先頭に最大32個まで宣言でき、IF 内の 0 または 1 との比較に限ります。変数の再代入、文字列への変換、任意式、未確認の Action Toggle は対象外です。Code の開始から終了まで保持する分岐には、引き続き確定できる ID を要求します。
- 合成 `state-text` は同じ割当のラベルに対し、一方の Code で Entry / Carry、他方で Stage / Jump を期待します。両方停止中は第三の Code が記録中でも付与しません。保存名が重複する別ボタンはクリックとキーを両方試し、ラベルが増えないことを調べます。
- 通常の開く操作から録画済み、追いかけ、収録時刻、再起動後の保存コピーでグループと値、記録先 ID、区間、原本を比較します。純正生成の実ファイルでの保存版差、物理キー・日本語 IME と純正アプリ内での発火順は別試験です。

## 条件付き Code の開始前時間と終了時刻

Hudl の [Lead Time](https://support.hudl.com/s/article/add-lead-time-to-a-button-sportscode?language=en_US)
は開始前の時間を、[Lag Time](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode?language=en_US)
は一度の操作による自動終了と再押下時の延長設定を説明します。以下は、その時間設定と既存の対応済みの条件付き行名・色を組み合わせた Sportaglytics の受入条件です。

- Code モードで、参照先が成立したボタンにポインタを合わせると、使用する開始前時間、手動終了または自動終了と延長の有無を確認できます。自動終了は明示した開始前時間（0を含む）、正の終了秒数、延長の真偽が全て読める場合のみ有効です。作業コピーに別のローカル設定があっても純正設定を使用します。
- 開始時の行を維持し、条件が変化・失効した後の再押下では終了予定を延ばしません。これは誤記録を防ぐ本アプリの制約です。純正アプリで途中の条件変化とタイマーが重なった場合の処理順は未確認です。未確定のリンク型・条件・継承値には診断を残します。
- 合成アーカイブで基準を t 秒とし、手動 Code を t で開始、t+1.875 で停止します。別の2ボタンを t+0.5 と t+1.5 で押し、延長可能なボタンは参照元の停止後 t+2.5 でも押します。保存区間は手動 [t−0.375, t+1.875]、固定 [t−0.125, t+3.5]、延長 [t+0.5, t+4.5] が各1件です。追いかけと録画済みでは再生位置を、Capture では停止中の再生位置から独立した収録サンプルを使い、後者は操作時刻の実測範囲と比較します。再起動後に収録区間を ID ごとに照合し、別名保存した文書も開いて再試行します。
- 診断欄をキーボードで操作する場合は Space で開閉します。マウスで閉じた直後は Space が再生・一時停止に戻ります。入力欄では割当文字も Space も文字として扱います。

### 保存された秒数と有効設定の区別

`m_customLeadTime` と `m_lagTime` は各々 `m_hasCustomLeadTime` と `m_hasLagTime` を照合します。Hudl の説明はボタンの操作仕様です。欠落時の扱いは Sportaglytics の誤記録防止策です。

| 保存された時間設定 | コードモードの扱い |
| --- | --- |
| 時間指定なし、または個別開始前・自動終了とも明示的に無効で延長なし | 従来の手動開始・停止。無効な項目に残った秒数は使わない |
| 個別開始前が有効で 0 以上、自動終了は無効、延長なし | 開始前を適用し再押下で停止。0 秒も明示 |
| 個別開始前が有効で 0 以上、自動終了が有効で正の秒数、延長の真偽あり | 押下からの固定長。延長有効時のみ期限前の再押下で延長 |
| 秒数の有効設定が欠落、個別開始前が有効で自動終了の設定が不明、自動終了で継承時間不明・終了秒数が 0・延長設定不明、延長だけ有効 | 動作を決めず、理由を表示。元の設定は保持 |

`e2e-sportscode-window-editable.mjs --expanded-keys --state-text` は、合成アーカイブから有効フラグだけを未知のフィールドに変え、普通に開いた直後と作業文書からの再開後に、秒数保持、警告、クリック・キーでの誤記録なし、原本不変を確認します。元の合成設定では開始前 1.25 秒・自動終了 1.5 秒とラベルを保存します。旧警告の対象と後日のスクリプト警告は、同一文書版のボタン ID とアーカイブ内の参照、時間設定、リンク、命令を照合できるまで別の未確認項目です。

### 許可済みの編集文書による実機確認（未実施）

隔離可能な Mac と候補のパッケージ版で、既存の作業コピーと使い捨てタイムラインだけを使います。初回に開き、文書に名前参照があれば参照元を操作し、クリックと割当キーで同じ行・時刻・ラベルとグループを確認します。タイムラインと浮動 Code Window の双方で Space を確認します。日本語変換中の Space・割当文字・Return では再生・記録・メモ保存が起きず、変換確定後に別操作で保存し、最初の Space で該当試合だけが一度再生されることを確認します。保存・再起動後の ID と内容、原本不変を比較し、同じ文書で収録時刻の試験を別途行います。旧録画時間警告、リンク5件、スクリプト1件はそれぞれ安定 ID と版で対応づけ、確認できないものは未照合のままにします。

## 手動コードの開始時に付けるラベル

[Hudl の Change Dynamic Button Name](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US&topic=Common_Workflows_Scripting) にある Code ボタン自身の状態を使う例と、[ADD LABEL_IN_GROUP](https://support.hudl.com/s/article/add-label-group-sportscode?language=en_US) の記録中のコードへの付与、コードごとの追跡 ID を参照します。次は試験用の独立した例です。

```text
$entry = "North"
IF (BUTTON #"marker7" STATE = 1, ADD LABEL "Zone":$entry WITH ID "Z9")
```

- 元の Code Window を開き、コードモードでこの手動コードをクリックするか、保存されたキーを押します。開始時に、同じ文書で記録中の純正コードと今開始したコードに Zone / North が付きます。ボタンにポインタを合わせると付与する内容を確認できます。
- 同じ場面に同じ追跡 ID が来たら最初の値を維持します。別の場面では再び使えます。通常ラベルと同じグループ・値は重ねず、別の値は消しません。取り消した区間の追跡状態は残りません。文書を開くだけ、編集、描画、停止、再開だけでは付与しません。
- [Hudl の条件付きラベル例](https://support.hudl.com/s/article/dynamic-button-name-opacity-change-report) で使う2つの STATE の AND、[グループなしの ADD LABEL](https://support.hudl.com/s/article/add-label?topic=Glossary)、[BUTTON STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary) を組み合わせられます。次の合成例では、pilot が記録中に marker7 を開始したときだけ、Phase / Open とグループなしの Review も付きます。

```text
$entry = "North"
$phaseName = "Open"
$flag = "Review"
IF (BUTTON #"marker7" STATE = 1, ADD LABEL "Zone":$entry WITH ID "Z9")
IF (BUTTON #"pilot" STATE = 1 AND BUTTON #"marker7" STATE = 1, ADD LABEL "Phase":$phaseName WITH ID "A1")
IF (BUTTON #"marker7" STATE = 1 AND BUTTON #"pilot" STATE = 1, ADD LABEL $flag WITH ID "C1")
```

- ボタンのヒントには、各ラベルのグループと値、参照する ID と記録状況が表示されます。判定には、キーまたはクリックで開始する瞬間の同じ文書の記録を使います。先に pilot を終了しても、付いたラベルは残ります。あとから別のコードを開始しても、その操作で marker7 のスクリプトを再実行しません。
- 別の純正ラベルから marker7 の記録状態を読むと、通常の条件付き名称・グループ・不透明度を使えます。ラベルの操作と自動付与は別です。未成立の名称を使って直前の場面を変更しません。
- 文字列定数と IF は各32個まで。自分の記録開始を示す STATE = 1 を各条件に1回含めます。保存名と ID が同じ参照先を指す重複、未確認の参照先や命令、同時に成立し得る追跡 ID の重複が一つでもあればボタン全体を保留します。同じ追跡 ID の複数行は、全ての組で同一のコードについて記録中と停止中をそれぞれ要求する場合に使えます。ボタン名と ID は同じ保存先に解決してから比べます。
- [ボタンの種類](https://support.hudl.com/s/article/button-types-sportscode) と [連動操作](https://support.hudl.com/s/article/links-code-action-buttons) にある Action Toggle、連鎖・排他、非アクティブボタンは別の判定です。純正の保存世代と数値の対応、複数スクリプトの実行順、公式例全体の再現は未確認です。
- `scripts/e2e-activation-label.mjs` は合成 .CWcode2SC の取消後、先行1区間と重なる2区間でそれぞれ3ラベルを検査。続く単独区間では Zone / North と、割当キーで手動付与する Check / Seen のみを期待します。開始順を反転した2区間では、先に開始した marker7 には Zone / North のみ、後から開始した pilot にはラベルなしを期待します。収録の6区間は新しいプロセスでも ID・時刻・値を比較します。純正生成物・物理入力とは区別します。

### 連動した区間に、二つのボタン名を組み合わせて記録する

[文字列の連結](https://support.hudl.com/s/article/text-commands-sportscode?topic=Glossary)と[グループ付きの付与](https://support.hudl.com/s/article/add-label-group-sportscode)を組み合わせた例です。受け手の手動コードで開始・終了を連動させ、別のコードに次のような定義を保存します。

```text
$from = BUTTON NAME "entry_1"
$pair = $from + " / " + #"finish_2"
$on = BUTTON #"observe_1" STATE
IF ($on=1 AND BUTTON #"lane" STATE=1, ADD LABEL "Route":$pair WITH ID "j2")
IF ($on=1, SHOW $pair)
```

`observe_1` をクリックまたは保存キーで開始すると、二つの保存名をつないだ値が表示されます。`lane` の記録中なら同じ値が開いているコードの Route に付きます。名前を編集した後は新たな開始から反映し、既存の場面は書き換えません。

- 先に宣言した文字列、同じ文書の保存名、確定した文字列出力と ID を使います。状態を文字列に変換したり、結果をもう一度命令として読んだりしません。未定義の変数、循環、曖昧な参照、未対応の命令があれば一部だけ付与することもありません。
- ID の区切りは保持します。公式の文字列例では式中の `team1` と解説の `team_1` が異なります。Sportaglytics は両者を別の ID として扱い、片方からもう一方を補いません。色見本の ID と追跡 ID は従来の制限を維持します。

## 保存名と文字列出力の使い分け

同じウィンドウ内の一意な ID から [BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?language=en_US) または `#` で保存名を、[BUTTON](https://support.hudl.com/s/article/button-sportscode?topic=Glossary) または [@](https://support.hudl.com/s/article/button-id?topic=Glossary) で別ボタンの SHOW が返す文字列を読みます。たとえば ID が `side` のボタンに「North」を保存し、ID が `caption` のボタンに次の式を設定します。

```text
SHOW #"side" + " attack"
```

ID が `play` の純正手動コードが次の設定なら、開始時に記録中のコードに「Phase / North attack」を付けます。これは命令を組み合わせた合成例です。

```text
$active = BUTTON #"play" STATE
$value = @"caption"
IF ($active = 1, ADD LABEL "Phase":$value WITH ID "p1")
```

一括改名の確認画面で自動ラベルの変更を確認できます。変更は作業文書に保存します。同じ由来のボタン間で、固定名・文字列・変数を使い、各ボタン末尾の単一の SHOW の結果を最大8段まで渡せます。保存名から出力を得る CODE と、ID を得る CODE ID を区別します。出力先の保存名で代用したり、表示結果を命令として読み直したりしません。明示していない別ウィンドウ、重複 ID、重複した保存名による参照、循環、計算途中に未知の命令や未分類のリンクがある場合は、その値を必要とする操作を保留します。

## ボタンを探して記録名を修正する

編集モードで「ボタンを検索・置換」を開きます。Mac では文字入力中やダイアログ表示中を除き [⌥⌘F](https://support.hudl.com/s/article/keyboard-shortcuts-sportscode) も使えます。試合中の場面検索はこれまで通り専用の Find から行います。

- 保存名、ID、スクリプト、キー割当を大文字・小文字を区別して探します。「純正リンクと状態参照」では保存順と型の値、判別できた STATE の行が表示されます。「参照を開く」は相手のボタンだけを Inspector で開きます。参照が曖昧なときは相手を選びません。検索でリンクが有効になることはありません。
- コード名、ラベル値、ラベルグループのどれかを選び、対象を1件ずつ、または全件まとめて確認します。部分一致を文字通りに置換します。スクリプトやリンクのある対象を含む場合はまとめて変更できません。ほかのボタンの記録名に影響する場合は、記録開始前の結果も確認します。
- 純正ラベルの元のグループは保持します。確認欄で同意したときだけ、作業文書に固定文字の [RENAME GROUP](https://support.hudl.com/s/article/rename-label-group?topic=Common_Workflows_Scripting) を追加します。以降の変更は Inspector で行います。これは Sportaglytics の作業保存方法です。
- 取り込んだ文書では [12.2.39 の検索対象](https://www.hudl.com/releases/sportscode) のうち「ボタンID」と「スクリプト」も選べます。対象を選んで「すべて確認」または「この置換を確認」を押し、差分と記録名を確認します。
- IDは英数字とアンダースコアで128文字以内です。同じ作業文書の `BUTTON NAME`、`#`、`BUTTON`、`@` の名前・出力参照も一緒に更新します。これは参照切れを防ぐ Sportaglytics の動作です。別の窓やファイルからの参照は変更しません。重複や判別できない参照があるときは適用を止めます。IDを値として読む `CODE ID` や `$BUTTON_ID` は、コメントや表示文字に含まれる場合も安全のためID変更を止めます。
- スクリプトでは条件なしの `RENAME`、`RENAME GROUP`、`SHOW` の引用符内の固定文字を変更できます。例として `RENAME $side + " Lineout"` の `Lineout` を変えても変数はそのままです。命令、変数定義、コメント、参照先にも一致する場合は一括変更できません。
- 「置換を適用」後は一度の Undo で戻せます。保存して同じ原本を開き直すと、作業コピーを再開します。元のファイル、過去の記録は変わりません。

## 記録中の状態によって別のラベルの値とグループを切り替える

[Hudl の条件付き改名](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US&topic=Common_Workflows_Scripting)と [BUTTON の出力](https://support.hudl.com/s/article/button-sportscode?topic=Glossary)を組み合わせた合成例です。両方とも同一文書に置いたラベルで、出力側のボタン ID を flow とします。A と B は状態を読み取れる一意なコード ID です。

```text
$title = ""
IF (BUTTON #"A" STATE=1 AND BUTTON #"B" STATE=0, $title="Solo")
IF (BUTTON #"A" STATE=1 AND BUTTON #"B" STATE=1, $title="Pair")
RENAME $title
SHOW $title
```

受け手の設定例です。

```text
RENAME "Review " + @"flow"
RENAME GROUP BUTTON "flow" + " phase"
```

A だけのときに受け手を押すと Solo phase / Review Solo が付きます。A と B の両方が記録中なら Pair phase / Review Pair が付きます。状態の変更だけでは以前のラベルは変わりません。A の停止後は文字列の固定部分や以前の結果を付けずに条件待ちとなります。保存するのは式と記録結果です。再開時には同じ文書内の記録状態から出力を再計算します。

出力側は空文字で初期化した変数に、ID ごとの状態条件で固定文字を代入し、同じ変数を RENAME と SHOW に渡す形です。受け手は同一出力と固定文字による改名・グループ指定に限ります。参照の重複、未確認リンク、未知命令、未接続の別文書、出力からの記録開始は対象外です。純正 Action Toggle をラベルに読み替えることはありません。

## スクリプトで別コードの開始と停止を連動させる

Hudl の [PUSH BUTTON DOWN](https://support.hudl.com/s/article/push-button-down-sportscode) と [PUSH BUTTON UP](https://support.hudl.com/s/article/push-button-up-sportscode) の各例2は、条件に書かれたボタンから、命令を持つボタンへの起動・停止リンクと同じ効果を説明しています。コードウィンドウの保存済み条件式を読みます。例えば2つの独立した手動 Code の組を用意します。

| 操作元のスクリプト ID | 受け手の Code に保存する式 | 期待する結果 |
| --- | --- | --- |
| A | `if (button #"A" state = 1, PUSH BUTTON DOWN )` | A の開始時に受け手も開始する。先に開いていれば開始をやり直さない。A を閉じても受け手は続く |
| release7 | `IF (BUTTON #'release7' STATE=1, PUSH BUTTON UP)` | 操作元の開始と同じ時刻に受け手だけを閉じる。停止中なら空の場面を作らない |

- 「コードウィンドウを開く」から開き、コードモードで操作元をクリックするか文書の割当キーを押します。動作は操作元を開始した時だけです。停止・再描画・ファイルを開き直す操作では再発火しません。開始前秒数は各コードの値を使います。受け手の記録状態は別のラベルから STATE で参照できます。
- PUSH の状態参照では英数字とアンダースコアを含む ID を同じ文書内で完全一致で照合します。基本は表示名が異なる手動 Code の対です。複数の受け手、変数、遅延と連鎖の条件は下記を参照してください。ボタン、画面、スクリプト、リンクに未読のフィールドがある文書は対象外です。異種の受け手、複数の経路が合流する遅延連鎖、自己参照、未分類リンクの端点、既存のローカル接続、タイマー、計算式による遅延、別文書、Toggle、条件分岐の混在には適用しません。部分実行や名前による代用はしません。
- `m_scriptData.script_code` と `m_identifier` を読み、`.stcw` 再開時も保存された式と ID から関係を検査し直します。操作に用いる接続を作業ファイルに足しません。統計ウィンドウ用の [PUSH BUTTON](https://support.hudl.com/s/article/push-button?language=en_US&topic=Glossary) は対象外です。
- 再現は `node scripts/e2e-sportscode-window-editable.mjs --expanded-keys --state-text` と `node scripts/e2e-live-capture.mjs --native-recording-fields --state-text --capture-clock --report-capture-phases 3`。合成 push-pair を開き、取消、開始、操作元だけの停止、受け手へのラベル記録、停止連動、保存した5区間、原本バイトを照合します。追いかけで別名保存した文書を録画終了後の新プロセスで開き直します。純正製品で保存した同じ構成の標本や物理入力は別に確認が必要です。

## コード開始時にラベルを連動させる

[PUSH BUTTON DOWN の例2](https://support.hudl.com/s/article/push-button-down-sportscode)、[ラベルの付与先](https://support.hudl.com/s/article/button-types-sportscode)、[停止前適用の違い](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes)に基づく限定対応です。

- 上記と同じ独立した1組で、受け手が静的な Label、停止前適用は明示的にオフ、時間設定なし、値とグループが確定する場合に限ります。空グループの明示保存も扱います。停止命令、停止前適用オン、設定欠落は実行しません。
- 合成例では受け手に `IF (BUTTON #"phase2" STATE=1, PUSH BUTTON DOWN)` を保存しています。開始時に同じ文書で記録中の純正コードと今開いたコードに「Play / Started」を付けます。別のラベルで同じグループを選び直すと、通常の手動入力と同じく最後に選んだ値を保存します。停止や再開で再適用しません。
- [旧図の9辺](sportscode-acceptance.md#図から検証した動作と形式識別の限界)は分類を渡した試験だけで起動します。通常のファイルオープンでは、有向辺の見た目や数値をこの条件式に変換しません。

## 同じ開始操作から複数の記録を扱う

同じ Code ID の開始を条件に、複数のボタンが独立して [DOWN](https://support.hudl.com/s/article/push-button-down-sportscode) または [UP](https://support.hudl.com/s/article/push-button-up-sportscode) を持つ場合に使えます。以下は [STATE](https://support.hudl.com/s/article/state?language=en_US) と各命令の合成例です。2行を一つのボタンにまとめて書くのは変数の例だけです。

| 受け手の定義 | 使用する操作 |
| --- | --- |
| `IF (BUTTON #"begin7" STATE=1, PUSH BUTTON DOWN)` | 記録開始時に別の手動コードも開始。それぞれの開始前秒数を使います |
| `$gate = BUTTON #"begin7" STATE` の次の行に `IF ($gate=1, PUSH BUTTON DOWN)` | 同じ開始を変数に束縛。再生位置やボタンの描画順に依存しません |
| `IF (BUTTON #"close4" STATE=1, PUSH BUTTON UP)` | 複数の受け手のうち開いている記録だけを同時に終了。操作元は記録を開始します |
| 同じ ID から別グループの静的 Label へ DOWN | その文書で記録中の各コードに対応するグループと値を付与。停止前適用が明示的にオフの場合のみ |

コード同士の操作元はスクリプトなし、または自分の件数だけを表示する手動コードです。操作元を停止しても受け手は再操作されません。複数の操作元を持つ手動コードには次節の条件を適用します。開始中の受け手の開始時刻は変えません。

単一の操作元にだけ結び付いた受け手は同種32個までです。同名の行、同一グループの競合、開始と停止の混在、連鎖、未分類の接続、固定長の受け手を含む組を実行しません。開始先の行が別のボタンに占有されているときは操作元も開始しません。未知の命令を含む個別スクリプトは全体を停止し、対象の組を推定しません。独立した解釈可能な命令はそのまま使えます。

合成 push-group の9ボタンから7区間を作り、開始前0.25秒と0.5秒、停止2件と操作元の同一時刻、別グループの2ラベル、取消、件数、作業コピーの保存再開、原本不変を上記の録画済みと収録の試験で確認します。純正の同時実行順や生の数値リンクを特定する試験は含みません。

### 自動終了するコードからラベルを付ける

[開始前時間](https://support.hudl.com/s/article/add-lead-time-to-a-button-sportscode)と[自動終了](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode)の設定を両方読み取れるコードでも、上記の即時 DOWN を静的ラベルに使えます。ラベル側の例は `IF (BUTTON #"event_1" STATE=1, PUSH BUTTON DOWN)` です。名前による参照には一意の名前が必要です。ID なら同じ表示名の別ボタンと区別します。

- 操作元の開始時に、その文書で記録中の各コードへラベルを付けます。期限に達した区間は対象外です。再押下で延長する設定でも、延長しただけでは付け直しません。
- グループごとに1つ、グループ名が明示的に空なら異なる値を複数付けられます。未保存のグループ名や停止前適用の指定が不明な場合は連動させません。
- 操作元から別のコードへの起動・停止、遅延や停止前適用をこの自動終了の組に混ぜません。保存された数値リンクの分類を行う機能でもありません。

### 同じラベルを複数の開始元で使う

例えば手動記録にも自動終了する記録にも同じラベルを付けるには、そのラベルのスクリプトに次の2行を保存します。最初の行は宣言 ID、次の行は一意な保存名を参照します。

```text
IF (BUTTON #"phase" STATE=1, PUSH BUTTON DOWN)
IF (BUTTON "Restart" STATE=1, PUSH BUTTON DOWN)
```

どちらかの記録を開始すると、記録中の各場面にラベルが付きます。別のグループに属するラベルを一方の開始時だけ付けることもできます。操作元と受け手が複数つながっている場合、全体を確認できたときだけ有効にします。ラベル側の条件に停止・遅延・不明な命令を混ぜると共有できません。

## 開始と終了を別のコードで操作する

[DOWN の例2](https://support.hudl.com/s/article/push-button-down-sportscode)と[UP の例2](https://support.hudl.com/s/article/push-button-up-sportscode)のように、受け手に操作元の状態と命令を明記します。次はそれぞれの例を組み合わせた合成例です。

```text
$a = BUTTON #"entry" STATE
$b = BUTTON "Finish" STATE
IF ($a=1,PUSH BUTTON DOWN)
IF ($b=1,PUSH BUTTON UP)
```

1. ID が entry のコードを開始すると受け手も開始します。別の開始操作で記録中の受け手の開始時刻を上書きしません。
2. entry を閉じます。受け手は記録中のままで、その状態を表示や別コードの自動ラベルの条件に使えます。
3. 保存名 Finish のコードを開始すると、同時刻に受け手を閉じます。開いていなければ空の記録を作りません。

文書の一意な参照を使用し、全行を検証します。1受け手に最大32条件、各組に操作元と受け手がそれぞれ最大32個です。下記の独立した区間の切替を除き、同じ操作元からの命令は同方向に限ります。Code を受け手として共有する組には、遅延、連鎖、固定長、ラベルへの PUSH、未解明の接続を含められません。開始と終了が同時に成立する操作は優先順を決めずに拒否します。これはアプリの保護動作で、純正での競合時の結果は未確認です。

合成 push-switch は上記2条件に別の開始元を足し、2つの受け手を同時に開閉します。保存済みキーとクリックで同じ経路を通り、ラベルを付けた3場面とそれ以外の3場面の時刻・内容を確認します。条件式から実行先を毎回読み直すため、保存した文書を開いただけでは記録しません。

### 同じ操作で前の区間を閉じて次を開始する

[UP](https://support.hudl.com/s/article/push-button-up-sportscode) と [DOWN](https://support.hudl.com/s/article/push-button-down-sportscode) の各例2を別の手動 Code に保存した場合に対応します。例えば次の組は操作元が3つ、記録先が2つです。

| 記録先 | 1行目 | 2行目 |
| --- | --- | --- |
| 前半 | `IF (BUTTON #"a" STATE=1, PUSH BUTTON DOWN)` | `IF (BUTTON #"b" STATE=1, PUSH BUTTON UP)` |
| 後半 | `IF (BUTTON #"b" STATE=1, PUSH BUTTON DOWN)` | `IF (BUTTON #"c" STATE=1, PUSH BUTTON UP)` |

1. ファイルを開き、コードモードで a を開始・終了します。前半だけが記録を続けます。
2. b を押すと、前半の終了と後半の起動に同じ時刻を使います。後半の開始前時間が0.25秒なら、書き込む開始位置はその分だけ前になります。b を終了してから c を開始すると後半も閉じます。操作元3つにもそれぞれの区間が残ります。
3. 同じ操作は各ボタンに保存したキーでも使えます。別名保存した文書は元の式を読み直し、起動中の状態を復元しません。

切替は、ひと続きの組の全受け手に開始と停止の条件が各1つあり、受け手が互いを操作しない場合に限ります。切替前に記録先・操作元の競合を検査し、対立する操作元が記録中、または次の行が別ボタンの記録中なら、進行中の区間を閉じません。すでに開始済みの同じ受け手は開始時刻を保持します。この組合せは独立した命令に限った本アプリの処理です。純正の数値リンクや排他の保存値、同一ボタンへの反対命令の優先順は決めません。

## 遅延と連鎖

受け手に保存した [PUSH BUTTON UP WITH DELAY の例2](https://support.hudl.com/s/article/push-button-up-with-delay-sportscode?topic=Glossary) は `if (button #"A" state = 1, PUSH BUTTON UP WITH DELAY 3)`。操作元 A を開始したときに受け手が記録中なら、3秒後にその区間だけを閉じます。[DOWN WITH DELAY](https://support.hudl.com/s/article/push-button-down-with-delay-sportscode?topic=Glossary) は開始を遅らせます。英数字の一意な ID と、その状態だけを読む変数に対応します。

- 手動 Code の開始に対して、複数の区間を時間差で停止できます。開始は即時と遅延を含む複数の経路が使えます。起点を除く受け手は合計32個までで、各受け手には操作元が1つ必要です。各段の起動時刻は直前の起動時刻に指定秒数を足します。開始前秒数で行の先頭を早めても次の起動時刻は変わりません。
- 遅延は固定整数の1〜86400秒です。これは本アプリの対応範囲です。循環、同名行、固定長、遅延を含む合流、起動と停止の混在、停止からの連鎖、未分類の数値リンクは対象外です。
- Code と追いかけでは再生位置で進みます。一時停止中は進まず、速度を変えても映像上の期限は同じです。シーク、逆再生、時刻の後退では残りを取り消します。明示的に選んだ Capture は収録時刻で進み、映像のシークに追従しません。
- 操作元や途中の区間を閉じると、そこから先の予約を取り消します。手動操作で受け手を上書きしても、別の経路の予約は残ります。文書・モードを替える、収録が終わる、時計の欠落が起きると、残りをすべて破棄します。再開した別区間を古い予約で終了しません。自動終了が開始以前の時刻になる場合は警告し、その区間を閉じません。ネイティブ再生でシークが確定するまで新規の連動開始は保留します。作業文書には式を残し、実行途中の予約を保存しません。

秒単位の指定と公開例をもとにした限定対応です。時計の選択や中断時の規則は Sportaglytics の誤記録対策で、純正実機での同等性は未確認です。合成アーカイブ push-clock の合格条件は起点から1秒後の開始（開始前0.25秒）、2秒後の同時開始2件、別の起点から3秒後の終了、保存した計6区間の ID と時刻、元バイトの一致です。

### 例として二つの経路で同時に記録する

合成 push-fork の復号後 SHA-256 は `ef00f6b1e9d36bf9724f9dd53f4a27b39bf25d975b8053392245fc3bcf4e8c86`。各ボタンに保存した命令の参照先を ID、保存名、状態変数から読み直します。位置・キー・入力ファイル名から役割を決めません。

| 操作 | 照合する結果 |
| --- | --- |
| Open review を開始 | Wide が同時に、Phase が1秒後に開始。Wide の1秒後に Segment、Phase の1秒後に Detail が開始。Phase の行頭を0.25秒、Segment の行頭を0.5秒早めても Detail の期限は変わらない |
| Early と Late の記録中に Close review を開始 | Early を2秒後、Late を3秒後に終了。途中で手動で閉じて開き直した区間は対象外 |
| Detail の状態で名前が決まるラベルを適用して一括確定 | 開いている6区間だけに Review / Checked を付与。確定済みの2区間は変更しない |
| 作業文書を別名保存し収録を終了、新プロセスで再開 | 保存定義、元文書のバイト列、8区間の ID・時刻・ラベルを比較。予約は再開しない |

試験はファイルメニューから合成アーカイブを開きます。手動で途中の起点を操作した場合の予約取消、開始済み区間の再利用禁止、逆行・シークは別途自動試験で確認します。純正で同じ設定を保存した実物や、同時に発火する条件の優先順位を立証する試験ではありません。

## 保存名で状態を読む

[BUTTON STATE の例1](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary) の `SHOW BUTTON "name1" STATE` は、記録していないときに 0、記録中に 1 を表示します。[DOWN](https://support.hudl.com/s/article/push-button-down-sportscode)・[UP](https://support.hudl.com/s/article/push-button-up-sportscode) の例2は ID で条件を指定します。開発版では同じ状態読み取りを、保存名・ID のどちらでも、明示的な手動 Code を起点とする既存の連動処理と [ADD LABEL](https://support.hudl.com/s/article/add-label-group-sportscode?language=en_US) の開始条件に使えます。名前でこれらの命令を組み合わせた動作は合成試験の対象です。純正アプリとの比較は未実施です。

合成原本 `push-name.synthetic.b64` のデコード後の SHA-256 は `b65740de5a819f9ec5c683e1ed318a02e7126b106baef55b57f0087f41da2c33` です。数値リンクは含めていません。

| クリックと割当キーで同じ文書を操作 | 判定する結果 |
| --- | --- |
| Open phase を開始し、Mark point を開始・終了、Open phase、Pursuit の順に終了 | Pursuit は 0.25 秒前から記録し独立して終了。両状態表示はそれぞれの開始・終了で変化。Mark point 開始時に開いている3件だけに Phase / In play を各1件記録 |
| Previous の記録中に Boundary line を開始 | Previous の終了と Boundary line の開始が同時 |
| Flag を開始、終了 | Place / Inside は Flag に1件だけ。6件の区間・ラベル・識別子を照合 |

記録側の参照は文書全体の保存名とスクリプト ID を別々に完全一致で検査します。名前の重複、未分類のリンク端点、解釈できない式から代わりの操作を選びません。CSV で参照名が変わる場合は置換を止めます。条件の一致は閲覧・再開による自動書き込みを許しません。

## 改名したコードと時間指定の連動

[BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?topic=Glossary)、[記録状態の読み取り](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary)、[状態に応じた名前と色の変更](https://support.hudl.com/s/article/dynamic-button-color-name-change?topic=Common_Workflows_Scripting)、[終了時間](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode) を同じ文書で使う場合の対応です。以下は公開された命令を組み合わせた独自の合成例です。純正の保存例や、他のコードが切り替わる瞬間の純正アプリでの試験結果ではありません。

1. 保存名から作った2つの記録ボタンを ID で参照します。片方だけを開始すると、対応する行名と色が時間指定コードに現れます。両方を開始した場合と両方を止めた場合は新規開始を抑止します。
2. 一方だけが記録中のとき、時間指定コードを開始します。先に停止条件を記述していても、開始時に記録中だった側の ID を終了まで保持します。別の行へ途中で付け替えません。
3. 元のコードを止め、時間指定の区間だけが開いている間に条件付きラベルを押します。表示は 1、終了後は 0 です。反対側を開始しても元の行を開始前 0.25 秒と開始後 3 秒で保存します。
4. 通常の「開く」、作業保存、追いかけと Capture、再起動後を検査します。合成原本 guarded-flow のデコード後 SHA-256 は `85d00939ef2945a10dbb074ac5cb724353e618a448f8eb064938eee81bf395a6` です。

参照先が改名される場合、状態は一意な ID でのみ参照します。保存名や変更後の表示名では別名を作りません。読み取れない参照先を 0 として扱いません。数値リンクの解釈は追加せず、未確定のリンクに依存する命令は引き続き無効です。

## 複数の状態と時間指定を組み合わせる

[Hudl の STATE](https://support.hudl.com/s/article/state?topic=Glossary)、[AND を使ったラベルの例](https://support.hudl.com/s/article/dynamic-button-name-opacity-change-report)、[記録中のコードへの付与](https://support.hudl.com/s/article/add-label-group-sportscode) を組み合わせた開発版の例です。

```text
$value = #"position"
IF (BUTTON #"marker" STATE=1 AND BUTTON #"clock" STATE=1 AND BUTTON #"paused" STATE=0, ADD LABEL "Route":$value WITH ID "r1")
```

marker を開始するとき、clock が記録中で paused が停止中なら、同じ文書で開いている純正コードと marker に position の保存名を付けます。クリックと保存キーで同じ処理を使います。AND は自分を含めて32項まで。表示名が変わるコードは、検証できた改名と色の条件を含めてスクリプト ID でのみ参照します。未分類のリンク、自動付与の循環、参照不明の条件は、停止中とみなさず保留します。

開始側と参照側の両方で、手動終了と明示された時間指定を扱います。記録開始時に一度だけ判定し、延長時や再開時に再付与しません。時間指定の終了時刻に達した区間は判定と付与から同時に外します。再生時計では映像終端を上限にし、Capture では追いかけ映像の長さを上限にしません。

合成 guarded-flow では、改名元・改名と色が変わる時間指定行・自動付与元の3区間に同じ値を記録し、終了後の独立区間にはグループなしの別の値を記録します。別プロセスで従来の4区間を含めた8区間を照合します。純正生成文書での命令の同時評価順、物理入力、未同定リンクに対する検証は含みません。


### 記録を残して自動ラベルだけを止める

次は [EXIT](https://support.hudl.com/s/article/exit-sportscode?language=en_US) と [BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?language=en_US)、[CODE ID](https://support.hudl.com/s/article/code-id-sportscode?language=en_US) を組み合わせた合成文書 `writer-exit` の操作例です。保存名 Lead、宣言 ID source のコードは開始時に独自のラベルも付けます。Mark 側からはその名前と ID を読み取ります。

```text
$from=BUTTON NAME "source"
$ref=CODE ID "Lead"
$owner=$THIS_BUTTON + " / " + $BUTTON_ID
$locked=BUTTON #"hold" STATE
IF ($locked=1, EXIT)
IF (BUTTON "Lead" STATE=0, EXIT)
IF (BUTTON #"mark" STATE=1 AND BUTTON #"session" STATE=1, ADD LABEL "From":$from WITH ID "p1")
IF (BUTTON #"mark" STATE=1 AND BUTTON #"session" STATE=1, ADD LABEL "Ref":$ref WITH ID "p2")
IF (BUTTON #"mark" STATE=1 AND BUTTON #"session" STATE=1, ADD LABEL $owner WITH ID "p3")
```

Session を記録中に、同じ Mark をクリックまたは保存キーで開始・終了します。

1. Lead の開始前は、Mark の区間だけが増えます。
2. Lead を開始し、Hold も記録中にすると、Mark の区間は増え、自動ラベルは付きません。
3. Hold を停止してから Mark を開始すると、Session、Lead、今回の Mark に From の Lead、Ref の source、グループなしの Mark / mark が付きます。前の2区間にはさかのぼりません。

変数定義は先にまとめ、他のコードの単一状態による EXIT をすべての付与より前に置きます。自分の改名や、途中まで書いた後の EXIT は適用外です。未解決の参照や未対応命令があれば、条件が成立しない行も含めてスクリプトを保留します。

## 動的な出力と別窓の受入

記録窓の表示名が Play なら、連動ラベル窓の `SHOW BUTTON "relay" IN WINDOW "Play"` は識別子 relay の出力を表示します。`IF (BUTTON "Drive" STATE IN WINDOW "Play" = 1, RENAME "Checked")` は保存名 Drive の独立したコードが記録中のときに使えるラベルを作ります。別窓の出力からコードを起動せず、データを再解釈しません。

独立した純正由来ラベルで、同一変数を改名と表示に使う既存の動的出力から、固定文字と変数を使った SHOW を経て改名とグループを決められます。1回の計算につき各文書で最大8段、各プログラムで1種類の出力を読みます。条件が閉じたら接頭辞や保存名だけでは記録せず、待機に戻します。出力と改名を混在させた任意の命令列、未判定の数値リンク、循環依存は実行しません。連動ラベルから参照できるのは同じ試合の記録窓のみです。作業ファイルに窓への接続や実行中の値を書き込みません。

## 記録状態による絞り込みと別窓の件数

参照先で独立した Code を2個開き、片方だけを開始したときにラベルが有効になる例です。状態は保存名で、表示する固定名は ID で指定します。条件中の文字列は実際の文書に合わせます。次は [STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window)、[条件](https://support.hudl.com/s/article/dynamic-button-name-change?topic=Common_Workflows_Scripting)、[BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?language=en_US) を組み合わせた合成例です。

```text
$on = BUTTON "Drive" STATE IN WINDOW "Play"
IF ($on = 1 AND BUTTON "Timeout" STATE IN WINDOW "Play" = 0, RENAME "Checked")
RENAME GROUP BUTTON NAME "section" IN WINDOW "Play"
```

同じ試合で開いた2枚までの記録窓の状態を合計最大8個、AND または OR で指定できます。未知・重複・未分類の参照が1つでもあれば、OR の他の条件が真でもラベルを確定しません。値とグループは一緒に解決します。グループの変更だけを指定した場合は元のラベル値が必要です。表示名を検索し直すことはありません。動的な出力は1種類に制限し、2枚の窓の保存名を組み合わせられます。

記録元のカウンターには、静的なラベル2件と行1件までの変数を使えます。下記は BUTTON NAME の例2を応用し、行の名前も ID から取得します。行とラベルを取り違えた参照、未使用・再定義した変数を含む式は解釈しません。

```text
$a = #"player1"
$b = BUTTON NAME "player2"
$row = #"start"
$total = COUNT $a OR $b WHERE ROW = $row
SHOW $total
```

このボタンの保存名が Score なら、連動窓で `SHOW CODE "Score" IN WINDOW "Play"` と書いて確定件数を表示できます。ID 指定は `SHOW BUTTON "score" IN WINDOW "Play"` です。未接続と0件を区別します。両ラベルが同じ場面に付いても1件で、カウンター自体の数値をラベルや操作命令に変換しません。Report で同じ条件の選択変数を SHOW COUNT と SHOW に渡したときも同じ区間を返します。

合成 Play、Assist、Joint の受入は `scripts/e2e-linked-labels.mjs`。両方の窓で件数を確認し、クリックと保存キーで8組を付与、停止後の増分1件、原本バイト、再開時の ID と時刻を照合します。Report の2つの集計には同じ行、条件、件数が必要です。OS の物理入力や、純正アプリが同じ構成を保存した文書の証明は別途必要です。

### 複数の記録窓を使う

主窓の「記録窓を追加」で、異なる文書を3枚まで追加できます。追加窓でも編集と Report を開けます。集計を含む文書は Report から始まるので、記録には「コード」を選びます。各窓の「別名保存」でコピーを作ると、次の「保存」はそのコピーに反映されます。純正原本へは書き戻しません。未保存のまま追加窓を閉じた場合は「記録窓に戻る」で編集内容を確認し、試合を閉じる前に保存してください。記録中に窓を閉じたときは、主窓にある該当の「記録窓に戻る」で区間を確定または取り消してください。追加窓を開いたまま同じキーを使うと、そのキーを押した記録窓にだけ届きます。映像・タイムラインからは主窓を操作します。

試合で Play を開き「コード」に切り替えます。「連動ラベルを開く」でラベル文書を、「記録窓を追加」で Assist を開きます。下記の合成例は両方で Drive が記録中のときだけ、Assist の出力と保存名でラベルを作ります。ラベルを押すと Play の記録中の区間にだけ付きます。Assist のラベル窓から操作する場合は Assist に付きます。

```text
$held = BUTTON "Drive" STATE IN WINDOW "Play"
IF ($held=1 AND BUTTON "Drive" STATE IN WINDOW "Assist"=1, RENAME "Both " + BUTTON "relay" IN WINDOW "Assist")
RENAME GROUP BUTTON NAME "break" IN WINDOW "Assist"
```

別ボタンの `SHOW CODE ID "Drive" IN WINDOW "Assist"` には保存名 Drive の識別子を表示します。窓名が重複した場合や該当コードが見つからない場合は付与しません。閉じた窓の最後の値は引き継ぎません。開いた文書のスクリプトだけで参照先を決め、パスの探索や外部アクセスは行いません。

純正由来の文書同士とローカルの STCW 同士は分けて扱います。ローカルの参照元は明示 Toggle と独立した手動コードに限り、リンク付きのコードや動的な名前は対象外です。記録窓をまたぐ起動・停止・排他を行う機能はありません。

## 区間数で変わるラベルの記録

[タイマーのラベル例](https://support.hudl.com/s/article/run-timer-count-instances?language=en_US)と[前後半の時間ラベル](https://support.hudl.com/s/article/add-time-as-a-label-sportscode?topic=Common_Workflows_Scripting)のうち、ラベル自身に保存された式を解釈します。集計は現在のタイムラインに確定した行の開始時刻を使います。時計の自動操作やリンクの発火は別に判定します。

| ラベル側の式 | クリックと割当キーの共通動作 |
| --- | --- |
| 先頭の開始が 0 より大きい場合だけ改名 | 対象行の全件数に式の定数を加え、接頭辞と結合して記録 |
| 先頭と末尾の開始を比較して改名 | 同じ時刻なら全件、末尾が後なら末尾より**後に開始**した件数に各分岐の定数を加算。同時刻の区間は後半に含めない |

行名・変数・文字列・初期値は文書から読みます。先頭と末尾の選択はそれぞれ `LIMIT 0,1` と `LIMIT -1,-1` に限定します。新しい区間を確定した時点で表示を再計算し、記録済みのラベルやファイル内の保存名は改名しません。巻き戻して記録しても、追加した順番で前後半を決めません。

開始行なし、条件不成立、行の開始時刻不明、浮動窓の表示と記録側の値がずれた押下は、誤記録を避けるため使いません。これは Sportaglytics の保護動作です。全行を解釈できる単独の純正ラベルだけが対象です。不明なリンク端点、未読のスクリプト属性、任意の計算式や命令の混在は有効にしません。公開例の Action Toggle、イベントからの自動起動、稼働中の区間を数える時点、同時に成立する複数の改名の実行順は未確認です。

`period-labels.synthetic.b64` は生成した合成アーカイブです。別名の 3 行と 2 グループで、境界を記録 → 数える区間を確定 → 対象を記録しながら各ラベルをクリックまたはキーで付与 → 次の境界でもう一度実行します。`scripts/e2e-native-period-labels.mjs` は開始・終了の時計、ラベル値、グループ、既存区間、原本バイトを照合します。保存後は文書の元の命令から再計算します。
