# Code Window 一方向互換の判定

Sportscode 原本は読取専用。STCW に作業状態を保存する。原本への書き戻しは対象外。既存の[命令別の受入表](sportscode-code-window-operations.md)と併用し、下表の各行で入力の証明と操作の証明を分ける。

|要求|保存構造|共通処理|試験条件・未確定境界|
|---|---|---|---|
|直接開く・再開|外側と内側の archive、圧縮、文書版、オブジェクト参照|生の構造を読み、作業コピーとの整合を確認|直接値/UID・省略・不正、旧プロファイル、辺の変更拒否。版は製品ビルドの証明に使わない|
|ボタンと表示|kind、位置、色、名前、ID、表示式|Code と Label を投影。未知役割は自動記録しない|表示と入力許可を分ける。Toggle、Chart 等の未同定番号は保持のみ|
|入力|割当のキーと修飾、所属窓|同じ押下経路にクリックとキーを渡す|重複・キーリピート・入力欄・IME・通常 Space・窓間移動。物理入力は実機でのみ判定|
|時間と記録|個別または窓既定 Lead、Lag、再押下、全停止除外|録画済み・追いかけの再生位置と Capture 時計を区別して一回だけ採時|手動/固定長/延長/無効値、取消、保存再開、独立した同名区間。遅延時の逆再生・シーク規則は未照合|
|リンクとラベル|辺と両端の参照・種別、停止前フラグ、付与制限|全辺が証明された成分のみ評価。ラベルを付ける範囲も証明が必要|混在/衝突/欠落を拒否。同時記録の他区間を保護。保存数値から自動分類する証拠は未入手|
|状態・スクリプト|名前と ID、STATE 変数、PUSH、通常式フラグ|曖昧な参照を拒否し、状態不明を解除済みとみなさない。明示的な通常式の記録処理と表示計算を分離|条件付きラベル・連鎖・停止・循環・失効、空文字と不明値、再開後の再束縛。NOT の範囲、複数出力優先、同名窓選択は保留|
|複数窓と保存|所有窓、タイムライン、安定ID、編集済み名前|区間・ラベル・Undo 履歴を所有者で分離|同時記録と窓閉鎖、編集後の原本再開、既存 STCW、元バイト保持。Report 拡張は対象外|

[Hudl 用語集](https://support.hudl.com/s/topic/0TOVY0000000MoY4AU/glossary?language=en_US)と[起動リンク](https://support.hudl.com/s/article/create-an-activation-link-sportscode)は操作の資料。[旧 Passing Matrix](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes)の停止前適用例は他世代の保存値の証明にはならない。必要なのは同世代で設定画面と保存辺を端点ごとに対応付けられる原本または公式スキーマ。直接・圧縮の違い、画面上の近さ、型の出現頻度だけで動作を決めない。合成文書に注入した意味は製品の自動分類に使わない。

## 同じ候補で行う判定

- 通常式フラグが全ボタンで明示的に無効、または従来どおりフィールド自体のない文書のみ、保存された PUSH を解釈する。部分欠落、別の未解析命令、未確認リンクでの代用は禁止。直接開く際に旧コピーで失われた版を原本から復元する。旧コピー単独では補完しない。
- 参照元名と ID は [BUTTON STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary) の読み取り単位で区別する。変数経由でも端点を追えることを検査し、衝突を理由に別のボタンへ振り替えない。[STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window) の窓名選択は同名解決を保証しない。[OUTPUT COLOR](https://support.hudl.com/s/article/output-color-sportscode?topic=Glossary) の単一出力例から複数出力の優先則を推測しない。
- source-label は独立に対象範囲まで分類した場合だけ使える内部契約。テストから渡す分類は入力ファイルにも保存しない。原本の数字だけからこの経路へ入ることはない。グループ競合、停止前の指定、同時記録、部分的な証明を classifiedRecordingEdges.test.tsx で区別する。
- 自作 archive は scripts/tests/generate-authoring-fixture.py の versioned 系。nativeScriptFlags.test.ts で直値と UID、異常型、作業コピーの再読込、混在フラグを試す。実アプリは既存の e2e-sportscode-window-editable.mjs --expanded-keys --state-text と e2e-live-capture.mjs --native-recording-fields --state-text --capture-clock --state-suite=references に --versioned-controls を追加して、同じ操作のまま入力だけを切り替える。録画中もタイムラインの位置と収録時計を混同しない。
- 32項目の内訳は A 0、B 6、C 5、D 21 を維持する。B は保存値や効果の照合、C は未確定の操作規則、D は実装済み範囲に対する実ファイル・純正比較・実機の追加検証が残る。合成結果だけでは A に移さない。

## 通常式を明示した文書の通し判定

| 操作 | 同じ保存値を利用する場所 | 合否を分ける条件 |
|---|---|---|
| [名前参照](https://support.hudl.com/s/article/button-name-sportscode)とコード記録 | 静的な行・ラベル ID の束縛、ラベル件数、自己行の割合、窓をまたぐ表示 | 通常式が全件で明示され、未解析の窓・ボタン欄がない文書にも同じ ID 規則を適用。重複、未確認リンク、混在する式を代替値で実行しない |
| [画像の前面移動](https://support.hudl.com/s/article/move-button-front-sportscode)・[不透明度](https://support.hudl.com/s/article/button-opacity-glossary-sportscode) | 同じ式判定を画像の表示用命令に適用 | 画像の役割を推定しない。入力を持たない画像に限定し、作業コピー上の追加キーも検査。画像自体は記録不可 |
| 編集・再開 | 合成 Play / Stats と、同じアーカイブに版・全ボタンの明示 false を加えた対照 | 表示・選択・集計・記録可否を保存前後で比較。原本の拡張子や題名に分岐しない。実アプリでは --versioned-controls でこの対照を選ぶ |

公開教材は操作の根拠であり、合成入力で変えた設定が特定製品の版を指す証拠には用いない。実機間の表示順、同名窓の選択、複数同時出力、リンクの数値対応の判定は維持する。

## 機能の利用可否と純正形式の判定

[受入表の必須32命令](sportscode-code-window-operations.md#d-の21命令を通す操作と判定根拠)の分類は純正比較の残条件を示す。以下は、利用者が明示した設定で実行できる範囲と、読み取りに必要な情報を分けたもの。実物欄の「静的」は以前の原本監査を指す。原本のキーを押して結果を確認した記録はない。「合成」は自作アーカイブまたは自作 STCW の操作を指す。

|要求・区分|機能の実装範囲|純正形式の読取|実物・残条件|
|---|---|---|---|
|開く、編集、保存、再開|直接開く、別名保存、編集、Undo、復旧。参照先の一時番号は保存しない|原本と作業版を分離。文書版と未分類の情報を保持し、欠落した値を推定しない|静的。Finder と本人文書での再開は要確認|
|ボタン、リンク、入力|明示的な Code、Label、Toggle、Inactive、Movie、Chart の役割、開始・終了・排他とラベルの制限。クリックとキーを共通の対象へ配送|確認済み Code / Label、キー・修飾、時間、除外・ロック等。未知の役割と未分類辺には記録権限を与えない|静的。45割当と依存式1件は未確認。物理キーと日本語変換は別試験|
|時間、窓、モード|録画済みと追いかけは再生位置、明示 Capture は収録時計。記録窓ごとの区間、作業版と編集権限を分離|個別・窓既定 Lead、Lag と再押下等を明示値から読む|静的。実測の時計・再生待ちの合否を機能試験から推定しない|
|B 2　STATE、BUTTON STATE|既知の開閉状態を ID または一意な名前で読む。未知は false に変換しない|対応する Code と既知の記録経路のみ|未分類端点に依存する4参照は不明。2参照元の状態遷移が必要|
|B 2　PUSH BUTTON DOWN / UP|明示した対象を起動・解除。循環、競合と入力不能を拒否|通常式と対象を検査。未知リンクの代用にしない|同じ状態に数値辺が同時に作用する順序は未確認|
|B 2　BUTTON OPACITY、TEXT COLOR|明示した不透明度と文字色。無効値を無視して部分実行しない|色順が一致する範囲の式と静的属性|透明時の当たり判定と優先順位、非対称色は未確認|
|C 1　NOT|集合差に加え、STCW の状態比較を括弧単位で否定。未解決は反転しない|純正の状態 NOT は許可しない|純正構文と作用域の例が必要|
|C 2　SHOW、OUTPUT COLOR|状態により表示値と色を独立選択。別窓の件数にも着色。重なる同一出力は拒否|通常式の連動ラベルで IF の両分岐と RGB 百分率を検査|合成。複数出力の同時成立時の配置・優先は未確認|
|C 2　IN WINDOW、STATE IN WINDOW|一意な名前で参照。同名の外部記録窓は手動選択。変更直前の入力と切断後の自動振替を拒否|明示した窓名と参照名を読み取る。手動選択は本アプリの補助操作|合成。同名窓の純正自動選択順は未確認|
|D 3　BUTTON、@BUTTON_ID、CODE|名前または ID で表示値を読み、閉路・参照切れを拒否|既知の出力元の式。件数は表示専用|合成。純正再開時の再束縛を比較する|
|D 4　BUTTON NAME、CODE ID、$THIS_BUTTON、$BUTTON_ID|保存名、明示 ID、自己参照を表示・連結。別窓でも両分岐を検査|対応式から参照先を解決。重複・変動名を固定名として使わない|合成。実物の改名直後と重複時を比較する|
|D 3　IF、AND、OR|同種演算の状態条件により同じ書込先を二択。引用内カンマ・色の組を保持|両分岐の名前・状態・ID を検査。混在演算を推定しない|合成。純正の演算優先は未確認|
|D 3　ADD LABEL、ADD LABEL_IN_GROUP、group:label|記録時の単独・グループ付与と検索条件|確認済みの式、追跡 ID、区間の所有元を検査|合成。複数コードへ同時に付く条件は未確認|
|D 2　RENAME、RENAME GROUP|値とグループを同じ状態から別々に選択。値・グループ・表示の未成立時は記録不可|明示した参照と文字列式を作業版再読込後も評価|合成。元文書での対象区間・保存値は未確認|
|D 2　EXIT、BUTTON COLOR|付与前の中断、背景色の変更。条件に無関係な命令も検査|既知の式、パレットとRGBの検査|合成。副作用後の中断順は未確認|
|D 2　PUSH BUTTON DOWN / UP WITH DELAY|予約・取消、停止したセッションへの遅延送信を防止|明示した単一の予約式|合成。純正シーク・逆再生・速度変更の時刻基準は未確認|
|D 2　MOVE BUTTON FRONT / BACK|名前や状態に応じた前後移動|表示専用を含む対象の式を検査|合成。複数の同時移動の最終順は未確認|

### 同じ状態から表示と記録を作る手順

1. 試合で記録窓を開き、「記録窓を追加」から参照する窓を開く。記録先の窓から「連動ラベルを開く」を選ぶ。[STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window) と [IN WINDOW](https://support.hudl.com/s/article/in-window) の参照は、同じ試合で開いた名前の一致する窓に限る。
2. 同名の外部記録窓が複数ある場合は、対象窓の「窓番号」を見て記録先の「参照先」で選択する。窓を閉じた後は残った同名窓を改めて選ぶ。受取窓・記録先自体と同名の参照先は使わない。別の試合、再起動後や別の文書に選択を引き継がない。
3. [IF](https://support.hudl.com/s/article/if-sportscode) の両分岐で同じ種類の命令を指定する。例えば以下は表示専用。件数や色をラベル名に変換しない。[OUTPUT COLOR 例2](https://support.hudl.com/s/article/output-color-sportscode?language=en_US&topic=Glossary) の表示と条件色を使い、試験用の条件を別窓の記録状態に置き換えた。

```text
$on = BUTTON "Phase" STATE IN WINDOW "Play"
IF ($on=1, SHOW "Recording", SHOW "Ready")
IF ($on=1, OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))
```

4. 連動ラベルには RENAME と RENAME GROUP を指定できる。押下時に記録先が動作中か、参照窓と表示世代がまだ有効かを再検査する。STCW のラベルでは明示的な NOT ($on=1) も使用できる。純正の未知の命令順や数値を補うものではない。

試験入口は localStateNot.test.ts、linkedLabels.test.ts、CodingPanelRuntime.test.tsx と e2e-linked-labels.mjs。Joint.synthetic.b64 は generate-authoring-fixture.py の自作文書。ラベルの受付と表示のみの出力を区別し、同名窓の識別・閉鎖後のキー・切替・取消・原本不変・再開を検査する。B 6、C 5、D 21 の本来の純正照合条件は維持する。

閉鎖後の負例は scripts/e2e-code-window-reference-isolation.mjs --versioned-controls で確認する。既に同じタグがあると上書きに気付けないため、未付与の区間で同名窓の選択解除後にキーを押して保存し、次の区間で残った窓を明示選択して同じキーを押す。最初のラベルは0件、次は指定したグループと値が1件。接続が切れたラベルは診断を残し、元の保存名を記録候補として表示しない。
