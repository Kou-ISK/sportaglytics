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
