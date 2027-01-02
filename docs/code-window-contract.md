# Code Window 一方向互換の判定

[試合を開いてから映像を共有するまでの P0 受入表](analysis-acceptance.md)で業務全体を判定する。下記の操作例と版別の試験は個別の根拠として使う。

Sportscode 原本は読取専用。STCW に作業状態を保存する。原本への書き戻しは対象外。既存の[命令別の受入表](sportscode-code-window-operations.md)と併用し、下表の各行で入力の証明と操作の証明を分ける。

## 編集から記録・再開までの操作別受入表（#693）

公開操作例、[命令別の対象一覧](sportscode-code-window-operations.md)、下記の32操作と追加条件を、利用者の操作ごとにまとめる。「既存」はコードと既存試験で確認した範囲、「追加」は今回の設定変更、「限定」は実行できる入力に制限があるもの。右端は試験の判定条件または不足する証拠。下の旧版別の結果を今回の実機合格には算入しない。Hudl の UI 名やボタン番号だけでは、ファイルの型も命令の優先順も決められない。

|操作と根拠|利用できる機能|原本と作業文書の境界|合否を決める操作・残る確認|
|---|---|---|---|
|[新規作成](https://support.hudl.com/s/article/create-a-new-code-window-sportscode)・直接開く|既存。新規 STCW、通常のファイルメニューから原本を開く、保存、別名保存、作業再開|原本は読取専用。原本による裏付けが必要な動作は単独コピーだけでは許可しない|別プロセスで同じ原本を開く。変更・欠損した辺を同名ボタンで補わない。保存後も原本バイト一致|
|[Edit](https://support.hudl.com/s/article/edit-mode-sportscode)・[複製](https://support.hudl.com/s/article/copy-buttons-in-code-window-sportscode)|既存。追加、複製、削除、取り消し、グループ・値・キーの設定、名前・ID・式の検索置換|混在文書の追加領域は独立した共有 Code / Label に限定。原本の識別情報と書込み権限は複製しない|ID・式の変更や同名衝突で照合が崩れたら自動解釈停止。リンク先削除で全体付与に変えない|
|[Inspector と位置固定](https://support.hudl.com/s/article/lock-position-of-a-button-sportscode)|既存。位置、サイズ、固定、背景、枠、名前、画像、書体の対応範囲を編集・表示|元の矩形と作業用の見た目を分離。読み取れない固定は解除不可|移動後も参照先を維持。背景画像の配置・字体の完全一致には同じフォント環境と画面対照が必要|
|[モード](https://support.hudl.com/s/article/code-window-modes-sportscode)・[キー](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode)|既存。Code、Label、Report、Edit、収録、追いかけ。クリックと割当キー、解除・復元、通常再生 Space|入力欄・変換中・キー重複・モード違いを抑止。表示専用は記録しない|同じキーを別窓・画面移動後にも検査。物理入力と日本語 IME の実変換は別試験|
|[Code と Label](https://support.hudl.com/s/article/button-types-sportscode)・[Label モード](https://support.hudl.com/s/article/label-mode-sportscode)|既存。Code で区間を開始・終了し、記録中の対象へラベル。Label で選択済み場面へ追加・解除|群と値を区別。対象指定、拒否、対象なしの扱いは経路ごとに確認|並行記録で対象外の区間を変えない。既存場面の編集で新規区間を作らない|
|[Lead](https://support.hudl.com/s/article/add-lead-time-to-a-button-sportscode?language=en_US)・[Lag](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode?language=en_US)|追加。対応する純正 Code の実効開始前時間、手動終了、期限終了、再押下延長を Inspector で変更・復元|原本の個別指定と窓既定値は保持。v13 に明示秒数と手動・自動の区別を保存。未判定の元時間を補正しない|時刻5、Lead 1.25、Lag 2.5、時刻6で延長なら開始3.75、期限8.5。排他で時刻8に終了|
|[記録行と全終了](https://static.hudl.com/craft/SportsCodeManual-2.pdf#page=46)|追加。行の事前作成、全終了の対象外を自作 Code と照合済み Code で設定|既存の行作成と全終了の処理を共用。除外と個別の終了・排他・強制取消を分離|モードに入るときだけ行を作成。全終了で残る区間を個別に終了できること|
|[ラベルの受取範囲](https://static.hudl.com/craft/SportsCodeManual-2.pdf#page=46)・[停止前適用](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes)|追加。通常、最後に押したコードのみ、全拒否。対応する連動 Label は停止前・後を切替|記録設定の上書きは下記の対象限定。付与先の拡大や強制付与はしない|全拒否では0件。同じ群の異なる値が同じ段階で起きる編集を停止前・後とも拒否|
|[起動と停止](https://support.hudl.com/s/article/links-code-action-buttons?language=en_US)・[排他](https://support.hudl.com/s/article/create-an-exclusive-link-sportscode)|既存。作業用リンクを追加・編集・解除。照合済みの既存辺は可能な効果を変更・解除・復元|開始・停止は有向、排他は1辺で双方向。通常の Label 終点は起動・解除のみ。特殊な対象限定と通常リンクを区別|名前変更後も同じ参照先。循環・矛盾は拒否。保存世代をまたぐ対応には設定画面と両端参照の対照が必要|
|[メモ入力](https://support.hudl.com/s/article/add-notes-on-activation-or-deactivation-sportscode?language=en_US)|限定。作業文書で開始時・終了時と手動入力を区別|純正の自動メモ設定は未同定。文字起こし設定は代用しない|同一ボタンで開始時・終了時・オフだけを変えた保存差分が必要|
|[Action・Inactive](https://support.hudl.com/s/article/button-types-sportscode)・[局面別の自動ラベル](https://support.hudl.com/s/article/code-report-events?language=en_US)|限定。明示した Toggle、Make Movie、表示と条件付きラベル。単なる表示のクリックで区間を作らない|対応する式・連動だけを許可。役割番号から未確認のクリックや自動書込みを許可しない|同じ式と端点のまま役割、Action の種類、実行契機のみを変更した保存対照と押下結果が必要|
|[Chart](https://support.hudl.com/s/article/chart?language=en_US)・Report・映像|限定。系列、作業用図種、軸、ヒートマップ、対象試合と場面の選択|復元できる値と利用者が指定した表示を分離。純正図種・原点・方向・系列の汎用対応は未確定|角度で重複集計せず元区間を開く。既知の角と軸、2系列の順番を一つずつ変えた設定と保存値が必要|
|[STATE](https://support.hudl.com/s/article/state?language=en_US)・[IF](https://support.hudl.com/s/article/if-sportscode)・参照|限定。BUTTON STATE、NOT、AND、OR、BUTTON、@BUTTON_ID、CODE、BUTTON NAME、CODE ID、$THIS_BUTTON、$BUTTON_ID|一意な参照と解釈できる式だけを使用。解決不能を偽やゼロにしない|複合 NOT の作用域が異なる入力での公式出力が必要|
|[表示と書込み](https://support.hudl.com/s/article/code-report-events?language=en_US)・[群付き付与](https://support.hudl.com/s/article/add-label-group-sportscode)|限定。SHOW、OUTPUT COLOR、BUTTON COLOR、TEXT COLOR、BUTTON OPACITY、MOVE BUTTON FRONT / BACK、ADD LABEL、ADD LABEL_IN_GROUP、group:label、RENAME、RENAME GROUP、EXIT|表示、名称、対象区間への書込みを分離。解析に失敗した原文を部分実行しない|同じ出力先に複数回書く順序には、命令を入れ替えたときの出力対照が必要|
|[重なり](https://support.hudl.com/s/article/use-overlap-command?language=en_US)・[時間](https://support.hudl.com/s/article/overlap-length-sportscode?language=en_US)・[数値表示](https://support.hudl.com/s/article/decimal-sportscode?language=en_US)|限定。COUNT、LENGTH、OVERLAP、OVERLAP_LENGTH、START / LIMIT、OPEN、FROM、UNIQUE、NUMBER、ROUND、DECIMAL 等の対応形|選択された元区間と表示用数値・文字列を区別。単語の認識を任意の式の対応と数えない|行、時間帯、局面、分母、元映像を同時照合。接点のみの抽出と未確認の数値範囲は対照が必要|
|[PUSH と遅延](https://support.hudl.com/s/article/push-button-down-with-delay-sportscode)・[別窓の状態](https://support.hudl.com/s/article/button-state-sportscode)|限定。PUSH BUTTON DOWN / UP と WITH DELAY、IN WINDOW、STATE IN WINDOW。窓ごとに記録と予約を分離|閉鎖・取消で古い予約を破棄。同名窓や開始と停止が衝突する命令に暗黙の勝者を設定しない|同名2窓の前面順の入替、同時刻の逆順命令、予約中のシークと停止の時刻付き出力が必要|
|保存・再開・旧版互換（Sportaglytics）|既存と追加。作業用キー v11、リンク v12、記録設定 v13。元に戻したら必要な保存版に戻る|読取専用・壊れた設定の保存を制限。作業文書は原本への書き戻しではない|旧版番号に新設定を混ぜた文書を拒否。別プロセスで変更と復元を確認。実機・純正比較は別判定|

記録設定の編集対象は、書込み可能な作業文書のうち、原本照合済みの非圧縮文書版 1.0.1、対応する Code / Label のみ、通常式フラグが明示的にオフ、スクリプトなしで、元の条件を読める場合に限定する。リンクのある文書では該当ボタンに接する全辺が編集可能であることも必要。連動 Label の適用順は受け手側に元の真偽値が必要。リンク編集に対応する別の圧縮構造へ記録設定まで外挿しない。設定は実行時に投影し、元の属性は照合に残す。検査箇所は `nativeLinks/contract.test.ts` と `useEnhancedCodePanelController.test.tsx`。操作は[設定ガイド](code-window-settings.md)を参照。

## 読み取りと実行の設計条件

|要求|保存構造|共通処理|試験条件・未確定境界|
|---|---|---|---|
|直接開く・再開|外側と内側の archive、圧縮、文書版、オブジェクト参照|生の構造を読み、作業コピーとの整合を確認|直接値/UID・省略・不正、旧プロファイル、辺の変更拒否。版は製品ビルドの証明に使わない|
|ボタンと表示|kind、位置、色、名前、ID、表示式|Code と Label を投影。未知役割は自動記録しない|表示と入力許可を分ける。Toggle、Chart 等の未同定番号は保持のみ|
|入力|割当のキーと修飾、所属窓|同じ押下経路にクリックとキーを渡す|重複・キーリピート・入力欄・IME・通常 Space・窓間移動。物理入力は実機でのみ判定|
|時間と記録|個別または窓既定 Lead、Lag、再押下、全停止除外|録画済み・追いかけの再生位置と Capture 時計を区別して一回だけ採時|手動/固定長/延長/無効値、取消、保存再開、独立した同名区間。遅延時の逆再生・シーク規則は未照合|
|リンクとラベル|辺と両端の参照・種別、停止前フラグ、付与制限|全辺が対応条件に一致した成分のみ評価。ラベルを付ける範囲も証明が必要|混在/衝突/欠落を拒否。同時記録の他区間を保護。自動解釈は原本と再照合した2構造のみに限定。純正アプリとの同一性は未確認|
|状態・スクリプト|名前と ID、STATE 変数、PUSH、通常式フラグ|曖昧な参照を拒否し、状態不明を解除済みとみなさない。明示的な通常式の記録処理と表示計算を分離|条件付きラベル・連鎖・停止・循環・失効、空文字と不明値、再開後の再束縛。複合式全体の NOT、複数出力優先、同名窓選択は保留|
|複数窓と保存|所有窓、タイムライン、安定ID、編集済み名前|区間・ラベル・Undo 履歴を所有者で分離|同時記録と窓閉鎖、編集後の原本再開、既存 STCW、元バイト保持。Report 拡張は対象外|

[Hudl 用語集](https://support.hudl.com/s/topic/0TOVY0000000MoY4AU/glossary?language=en_US)と[起動リンク](https://support.hudl.com/s/article/create-an-activation-link-sportscode)は操作の資料。[旧 Passing Matrix](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes)の停止前適用例は他世代の保存値の証明にはならない。必要なのは同世代で設定画面と保存辺を端点ごとに対応付けられる原本または公式スキーマ。直接・圧縮の違い、画面上の近さ、型の出現頻度だけで動作を決めない。合成文書に注入した意味は製品の自動分類に使わない。

## コードウィンドウの対応範囲

対象は [#657](https://github.com/Kou-ISK/sportaglytics/pull/657) の製品コード 423751ce。ここでの「原本」は許可された文書のコピーを Sportaglytics に読ませた結果を指す。操作には合成イベントを使用した。実際の Sportscode との並行比較、物理キー、日本語 IME の実変換は未確認。後の表にある「可」は、記載した操作を自作の文書で設定できるという意味に限る。

|操作・根拠|製品機能と直接読取の境界|実ファイルで確認した範囲|正式OS試験の対象|純正アプリ比較|
|---|---|---|---|---|
|開く・編集・保存|対応する原本を読み、名前とキーの変更・解除・復元を作業文書に保存。リンク一覧と端点が不整合なら単独で記録せず警告|10文書、832ボタン。改名、保存、別プロセスの再開。原本不変|合成ファイル。表示名・割当変更と欠損時の拒否の専用試験は別途 Linux Electron|なし|
|[各モード](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US)・時間・入力|Edit、Code、Label、Report、Capture。個別と既定 Lead、Lag、再押下、フォーカスと入力中の抑制。読めない時刻を0で補わない|71割当のうち以下の45と1式を操作。ほか25は静的な候補。すべてのモードの直積は未確認|録画済み、追いかけ、収録、再開の登録済み合成シナリオ|なし|
|[リンクとAction](https://support.hudl.com/s/article/links-code-action-buttons?language=en_US)・ラベル|後述の2構造のみ。起動・停止・排他、停止前付与、限定先と付与拒否を区別。未知の構造・矛盾・未対応式は自動実行しない|4文書の1,308辺を構造照合。関連45/45割当をクリック・キーで操作。全対象が拒否する未割当ラベル50/50で誤付与なし|既知条件の合成回帰。実原本はCIに含めない|なし|
|状態と出力|一意な ID と既知の式。括弧付き単一 STATE 比較の NOT に対応。複合否定、競合する複数出力の優先順、同名窓の暗黙選択は保証しない|連動状態に依存する1式を再現。全構文の検査ではない|合成の状態参照、ラベル書込、表示|なし|
|[5種のボタン](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)、映像、フラグ|Code、Label、Inactive、Action（Toggle と Make Movie）、Chart を明示設定で使用。対応する抽出映像の場面へフラグを付ける。純正の未同定役割、グラフの系列・軸、フラグ定義の復元は保証しない|これらの個別設定すべてを検証した実物なし|Report 等の登録済み合成試験。フラグ専用の操作試験は Linux Electron|なし|

[品質](https://github.com/Kou-ISK/sportaglytics/actions/runs/51859368709)・[Windows](https://github.com/Kou-ISK/sportaglytics/actions/runs/51859368699)・[Mac](https://github.com/Kou-ISK/sportaglytics/actions/runs/51859368700/attempts/2) は上記コードのワークフロー単位の結果。署名済み配布物の検査とは別に判定する。長時間の収録と追いかけ再生を併用したときの待ちは既存版でも観測され、解消は未確認。

[用語集の対応表](sportscode-acceptance.md)の90項目は、以下の32項目、関連42項目（21部分対応、21保留）、統計窓15項目、見出し1項目。統計窓を要する参照も対象に含めて数えた全命令の成功率ではない。ボタン操作、連動、記録、編集の試験と、式で使用できる引数・組合せは別に判定する。

## 同じ候補で行う判定

- 通常式フラグが全ボタンで明示的に無効、または従来どおりフィールド自体のない文書のみ、保存された PUSH を解釈する。部分欠落、別の未解析命令、未確認リンクでの代用は禁止。直接開く際に旧コピーで失われた版を原本から復元する。旧コピー単独では補完しない。
- 参照元名と ID は [BUTTON STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary) の読み取り単位で区別する。変数経由でも端点を追えることを検査し、衝突を理由に別のボタンへ振り替えない。[STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window) の窓名選択は同名解決を保証しない。[OUTPUT COLOR](https://support.hudl.com/s/article/output-color-sportscode?topic=Glossary) の単一出力例から複数出力の優先則を推測しない。
- source-label は独立に対象範囲まで分類した場合だけ使える内部契約。テストから渡す分類は入力ファイルにも保存しない。原本の数値だけでは実行しない。別経路の bindDirect では後述の構造照合を必須にする。グループ競合、停止前の指定、同時記録、部分的な証明を classifiedRecordingEdges.test.tsx で区別する。
- 自作 archive は scripts/tests/generate-authoring-fixture.py の versioned 系。nativeScriptFlags.test.ts で直値と UID、異常型、作業コピーの再読込、混在フラグを試す。実アプリは既存の e2e-sportscode-window-editable.mjs --expanded-keys --state-text と e2e-live-capture.mjs --native-recording-fields --state-text --capture-clock --state-suite=references に --versioned-controls を追加して、同じ操作のまま入力だけを切り替える。録画中もタイムラインの位置と収録時計を混同しない。

## 通常式を明示した文書の通し判定

| 操作 | 同じ保存値を利用する場所 | 合否を分ける条件 |
|---|---|---|
| [名前参照](https://support.hudl.com/s/article/button-name-sportscode)とコード記録 | 静的な行・ラベル ID の束縛、ラベル件数、自己行の割合、窓をまたぐ表示 | 通常式が全件で明示され、未解析の窓・ボタン欄がない文書にも同じ ID 規則を適用。重複、未確認リンク、混在する式を代替値で実行しない |
| [画像の前面移動](https://support.hudl.com/s/article/move-button-front-sportscode)・[不透明度](https://support.hudl.com/s/article/button-opacity-glossary-sportscode) | 同じ式判定を画像の表示用命令に適用 | 画像の役割を推定しない。入力を持たない画像に限定し、作業コピー上の追加キーも検査。画像自体は記録不可 |
| 編集・再開 | 合成 Play / Stats と、同じアーカイブに版・全ボタンの明示 false を加えた対照 | 表示・選択・集計・記録可否を保存前後で比較。原本の拡張子や題名に分岐しない。実アプリでは --versioned-controls でこの対照を選ぶ |

公開教材は操作の根拠であり、合成入力で変えた設定が特定製品の版を指す証拠には用いない。実機間の表示順、同名窓の選択、複数同時出力、リンクの数値対応の判定は維持する。

## 編集画面から使える32操作

「編集」→ボタンをダブルクリック→「Script」でボタンIDと命令を入力し、別名保存した STCW を開いて「コード」で使う。表示は「コード画面に SHOW の出力を表示」で切り替える。スクリプトには対応文法を直接入力する。表の「可」は記載の操作を自作できる判定で、任意の式や組合せに対応するという意味はない。

「直接」は既知の純正ボタンと通常式を読み取った場合の実装判定。「条件付」は変換せず使える範囲があるが、未解明のリンク、役割、式フラグ、参照先などを含めば停止する。「実物比較」は同一ファイル・操作で純正アプリの出力と比較できたかを示す。合成アーカイブや実原本の静的集計はここに含めない。

|#|利用者の操作|自作|直接|実物比較|手順と境界|
|---|---|---|---|---|---|
|1|記録中かを条件にする STATE|可|条件付|なし|記録中1、停止0。読めない状態は不明のまま|
|2|指定したコードの状態を読む BUTTON STATE|可|条件付|なし|一意なIDで参照。未分類の辺に依存する状態は読まない|
|3|他のコードを開始する PUSH BUTTON DOWN|可|条件付|なし|連動先に起点を参照する IF を設定|
|4|他のコードを止める PUSH BUTTON UP|可|条件付|なし|停止先に指定。同時に成立する反対の操作を拒否|
|5|ボタンを薄くする BUTTON OPACITY|可|条件付|なし|例は35%。操作ボタンを完全透明にして押す設定は対象外|
|6|タイトル文字色を変える TEXT COLOR|可|条件付|なし|文字色と出力色は別。未知の色指定は不採用|
|7|状態比較を反転する NOT|可|条件付|なし|括弧に入れた単一の対応比較。未解決を反転しない。集合の除外とは別の処理|
|8|文字・件数を表示する SHOW|可|条件付|なし|一つの表示結果。二つの競合する書込の勝者を決めない|
|9|表示値に色を付ける OUTPUT COLOR|可|条件付|なし|SHOW と条件分岐を組合せる。競合色を合成しない|
|10|別窓の値を読む IN WINDOW|可|条件付|なし|連動ラベル窓から一意の窓を指定。同名窓の暗黙選択なし|
|11|別窓の記録状態を読む STATE IN WINDOW|可|条件付|なし|開いた参照元に限る。切断を停止状態に置換しない|
|12|IDで出力を読む BUTTON|可|条件付|なし|確定した SHOW 文字列を読む|
|13|IDで出力を短縮参照する @BUTTON_ID|可|条件付|なし|同一窓で @"id" を使う。循環不可|
|14|名前で出力を読む CODE|可|条件付|なし|重複のない保存名。別窓は窓名も指定|
|15|保存名を使う BUTTON NAME|可|条件付|なし|一意なID。動的な出力と保存名は別|
|16|保存名からIDを得る CODE ID|可|条件付|なし|表示名重複・ID未設定を拒否|
|17|自分の名前を使う $THIS_BUTTON|可|条件付|なし|開始時に渡す値の式や自身の行件数|
|18|自分のIDを使う $BUTTON_ID|可|条件付|なし|設定したID。内部の保存番号を流用しない|
|19|条件で値を決める IF|可|条件付|なし|両方の分岐を検査。未対応命令は片方だけでも停止|
|20|全条件の一致 AND|可|条件付|なし|同じ演算の列。暗黙の混在優先順なし|
|21|いずれかの一致 OR|可|条件付|なし|状態に応じた表示や値選択。不明を偽にしない|
|22|開始時にラベルを付ける ADD LABEL|可|条件付|なし|同じ窓で開いている区間に追跡IDごとに1回|
|23|グループ付きで付ける ADD LABEL_IN_GROUP|可|条件付|なし|ADD LABEL "群":$v WITH ID "side"。群はリテラル|
|24|群とラベルの組で絞る group:label|可|条件付|なし|同じ値を別の群と区別して抽出|
|25|記録名・ラベル値を変更する RENAME|可|条件付|なし|確定した文字列で変更。条件待ちの旧名を使わない|
|26|ラベルの群を変更する RENAME GROUP|可|条件付|なし|値と群がそろうラベルだけを記録|
|27|条件により後続処理を止める EXIT|可|条件付|なし|書込前の中断。書込の巻き戻しは保証しない|
|28|背景色を変える BUTTON COLOR|可|条件付|なし|明示したRGB等。未判定のパレットは適用しない|
|29|指定秒後に開始する PUSH BUTTON DOWN WITH DELAY|可|条件付|なし|手動コード1起点の予約。シークなどで無効化|
|30|指定秒後に終了する PUSH BUTTON UP WITH DELAY|可|条件付|なし|予約した区間だけを終了。再開始した別区間は対象外|
|31|重なりを手前に移す MOVE BUTTON FRONT|可|条件付|なし|状態または確定文字列で表示順を変更|
|32|重なりを奥に移す MOVE BUTTON BACK|可|条件付|なし|同時に複数のボタンが移動する場合の純正順序は未比較|

### 原本を照合した作業文書で同じ操作列を再生する

上の32操作は、命令を単独で使えるかを整理したもの。ここでは原本を直接開いた時と、同じ原本に結び付いた作業用 STCW を再開した時に、**どの行に何を記録し、どの場面を表示するか**を判定する。別名保存した独立文書に照合結果を移さない。

[ボタン種別](https://support.hudl.com/s/article/button-types-sportscode)、[局面と記録・集計](https://support.hudl.com/s/article/code-report-events)、[割合のグラフ](https://support.hudl.com/s/article/calculate-possession-chart)、[STATE](https://support.hudl.com/s/article/state) は操作と式の根拠。次の原本照合、追加行との分離、入力を破棄する条件は Sportaglytics の保存・安全設計。保存番号と純正操作の一対一の対応を示す資料には含めない。

|32操作の番号|直接開く時・作業文書で再確認する条件|結果と確認箇所|
|---|---|---|
|1・2・7・19〜21・27|有効な通常式、全参照が一意、NOT は比較、異種論理演算は明示した括弧の範囲。EXIT より前の書込を後から取り消さない|stateGroups、nativeLinks/program、textProgram。構造未確認や競合する出力は不明のまま。空の状態からの入力もシークや期間切替の前後で区別する|
|3・4・29・30|起動・停止の向きと排他の両端を保持。直接の橋渡しの再押下制限と、PUSH による予約は別に管理|nativeLinks/session、usePushSequence、useLinkedInput。別のコード開始だけでは制限を消さない。再生位置変更では前の予約と別窓の旧入力を失効させる。収録時計には再生位置変更を適用しない|
|5・6・8・9・28・31・32|可視の出力とタイトル、背景、透明度、前後関係は独立。連動ボタンの表示を単独の記録権限にしない|scriptedLayout、nativeDisplays、reportProjection。Inspector は現在の記録を使わず、同じ条件で表示・記録・自動付与を区別。複数の競合書込を並び順で選ばない|
|10〜18|同一窓・別窓とも保存 ID と保存名を照合し、動的な表示出力と区別する。追加したラベルのグループが元コードと同じ名前でも参照元にしない|writerSignals、useWriterReferences。原本内での重複は拒否。同名窓は明示的な選択が必要。閉じた窓や差し替え前の参照を使わない|
|22〜26|元の領域で確認した条件式に限り値とグループを解決。Inactive の自動付与は対象コードの区間ごとに追跡 ID を一度だけ使う|nativeRecordingEdges、passiveLabels、archiveActions。Toggle の根拠、Make Movie の選択条件、拒否設定を分離。追加した独立コードを元の自動付与先に含めない|

1. 合成した 1.0.1 の原本を通常のファイルメニューから開き、期間を切り替える。Edit で独立コードを追加し、管理中の STCW に保存してアプリを終了する。
2. その STCW を開き、Code で追加行を1秒から8秒まで記録する。期間を選び、元のキーで2秒から A、クリックで4秒から B に切り替え、キーで7秒に止める。A と B の両方に前半、A だけに条件付き結果、B だけに B の値が残る。3秒に割当キーで結果を付ける。B への切替後に元の結果が失効し、5秒に前半を解除して後半を選ぶと、B に後半が付き、結果をクリックで付けられる。追加行には手動の結果だけが1件残り、自動付与は0件。
3. 再終了後、原本から開き直し、Code と Label の表示が A 40%、B 60% になることを確認する。追加行の7秒を分母に入れず、両文書・保存済み区間を照合する。実行はビルド後に `node scripts/e2e-native-shortcut-display.mjs --direct-links --working-program`。
4. Report では同じ選択の行内件数と全行映像を区別し、表示順を入れ替えた系列、キーと名称の変更、別窓からの名前・ID の往復を `nativeLinks/contract.test.ts` で照合。Capture と追いかけの時刻・取消・切断は P0-02a の別試験を使う。上記の全操作を実機収録で再現したことにはしない。

リンクなしの追加領域は非読取専用の既知 raw 1.0.1 が対象。リンクありの状態観測は元の排他コード群を照合できた場合に限る。作業領域に原本と交差する辺、式、参照 ID、同名コードがある場合は分離できない。追加コード名がチーム名の展開後に元コードの記録行と重なる場合も、単独操作・連動開始・行の自動追加を止める。未確認の役割、未知の書庫、欠落した原本、照合情報のない旧混在文書から自動付与を新たに許可しない。

|未確定事項|判定に最低限必要な対照|
|---|---|
|未確認 Action、Inactive の一般識別|同じ版・同じボタン ID・同じ式のまま役割だけを切り替えた保存対と、押下後の状態、区間、出力、選択映像。空の式と同じ式を持つ異種ボタンも区別する|
|Chart の保存番号と外観|同一系列で図種、軸、原点、方向、系列順・色を一項目ずつ変更した保存対。四隅と非対称な中間点の座標、クリックで選ばれた元 ID を対応付ける|
|同名窓、同時・遅延命令、複合式の優先順|開始状態の異なる同名2窓で、開く順とフォーカスだけを交換した結果。時刻が同じ開始・停止・色・表示命令を逆順にした出力、シーク前後の予約先 ID、括弧の有無で結果が変わる真理値の対照|

### 再現手順と判定単位

自作のみの窓に手動コードを4個作り、ID を start、follow、writer、finish とする。start と writer にはそれぞれ任意の競合しないキーを設定する。連動先 follow に次の2行を入れる。

```text
IF (BUTTON #"start" STATE=1, PUSH BUTTON DOWN)
IF (BUTTON #"finish" STATE=1, PUSH BUTTON UP)
```

writer には次の2行を入れる。

```text
$v="Left"
IF (BUTTON #"writer" STATE=1 AND BUTTON #"follow" STATE=1, ADD LABEL "Wing":$v WITH ID "side")
```

保存して再起動。1秒で start、2秒で writer をキーで開始し、3秒で writer と start をクリックで止める。5秒で finish を押し、7秒で止める。follow は1〜5秒。最初の3区間に Wing / Left が1回ずつ残り、finish には付かない。検査入口は scripts/e2e-label-mode-removal.mjs からの authoredScripts。時刻指定は自作の検査条件。ネイティブ版と同じ操作を実測した例ではない。

- 自作の開始・終了式とラベル書込は通常の自作窓でリンクのない端点に設定する。純正混在窓、割当を写した窓、重複ID、未確定状態、循環を許可するための機能ではない。チーム名展開後の同じ行・同じラベル群は連動開始前に検査する。手動コードの遅延では、上記2行の代わりに1行だけの `IF (BUTTON #"start" STATE=1, PUSH BUTTON DOWN WITH DELAY 2)` 等を指定する。
- 別窓では自作の手動コードに設定した静的な SHOW の出力を ID または一意な名前で読む。読取側の窓はラベルだけにして「連動ラベルを開く」から使う。例は `RENAME BUTTON "next" IN WINDOW "Work"`。閉じた窓や動的な式から最後の値を再利用しない。
- 手順の根拠と制限は[命令別の資料](sportscode-code-window-operations.md)、[旧教材の図と保存端点](sportscode-acceptance.md)を参照。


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

[EXIT](https://support.hudl.com/s/article/exit-sportscode?language=en_US) は後続行の中断、[OUTPUT COLOR](https://support.hudl.com/s/article/output-color-sportscode?language=en_US&topic=Glossary) は表示文字の RGB 百分率、[グループ付き付与](https://support.hudl.com/s/article/add-label-group-sportscode) はグループ名と値・追跡 ID を根拠にした。これらの組合せは自作の比較例。数字の出力は記録名や起動条件に変換しない。条件選択に関連するテストは activationLabelBranches、localStateNot、windowOutputBranches、nativeWriterChoice。実アプリでは e2e-code-window-reference-isolation.mjs の末尾で、クリックだけ、表示キーだけ、ラベルキーだけの3区間を保存して比較する。

## 保存形状とリンクの判別範囲

直接開く際の対象は recordingProfile.ts でクラス・フィールド・端点などを照合した原本に限る。内側の非圧縮 1.0.1 と、文書版のない圧縮構造で判定が異なる。数字だけの変換表は使わない。後者ではラベル終点への制限・ラベル間の関係・解除をコード間の連動と分ける。制限先がすべてラベルを拒否する場合は下流への発火も止める。これは保存構造と操作資料からの推論であり、純正製品で全組合せを比較した結果ではない。

本人が作業コピーの入力を変更したときは、名前と検査済みの workingShortcut だけを原本照合の比較から除く。Cocoa のキー、ID、時間、辺、スクリプト、配置は比較に残る。作業コピーの JSON から直接リンク実行の権限を復元しない。再開に原本を使えない場合は推定リンクを停止する。

[旧標本の対応表](sportscode-acceptance.md)では、図の緑17辺が保存種別1、紫3辺が0。種別1でもラベル間とコードからラベルの両方があり、停止前指定は真偽両方。内外の 100000 はアーカイバの識別情報。後の文書の内部版 1.0.1 や圧縮方式と併せても製品の保存ビルドや命令表は決まらない。以前の原本集計では別資料の種別0にもコード同士、コードからラベル、ラベル同士が共存した。端点の形だけでは起動・停止・排他・付与制限を一意に導けない。同じ文書の編集コピーとの一致は来歴の証拠に限る。

既存のオフラインの audit-stcw.ts に linkObservations を追加した。入力する作業コピーを一件ずつ分離し、次の結果を比較する。スクリプト本体、名前、ID、キー文字、ファイルパスを返さない。アプリ側からの参照は禁止。

- document は既知の内部版、未取得、不正、その他を区別。envelope・payload と edgeShapes は外側・圧縮・リンク保存構造の種類数。自己申告の JSON は正式な版証明にならない。
- directions は種別 / 起点の役割 / 終点の役割 / 終点ラベルの停止前指定で集計。repeatedEdges は同じ向きと型の重複数、multipleKindsOnPair は同一の有向端点対に複数の型がある組数。
- components は辺をたどってつながる範囲の型の組。これは純正の排他グループを表すものではない。assignments と dependentSources は役割 / 入る型 / 出る型 / 連結成分の型で、割当と状態参照元をそれぞれ一度だけ数える。破損辺は badEdges に分ける。表の行や参照順を変えても同じ集計となる。
- 追加で必要なのは、同じ保存構造に対応する方向・種類・適用条件を説明した公式仕様、または端点と操作前後を対応付けられる公開標本。条件式は状態の利用者であり、その状態を作ったリンク種別の独立証拠には使えない。B6を検証済みへ移動しない。

## C5　行の除外と件数の表示

[COUNT の例5〜8](https://support.hudl.com/s/article/count-sportscode?language=en_US&topic=Glossary)、[ROW](https://support.hudl.com/s/article/row-sportscode?language=en_US)、[GROUP](https://support.hudl.com/s/article/group-sportscode?topic=Glossary) に沿って、確定した場面を単位に数える。同じ場面で同じラベルが繰り返されても1件。行名は引用した文字列と完全一致で照合し、`ROW != "A"` はその行だけを除く。ラベル名とグループ名は同じ場面の中でそれぞれ照合する。例えば次の式は、行 A 以外でグループ Play があり、Pass を含み、Lost も Void もない場面を数える。

```text
$clips = "Pass" AND NOT "Lost" AND NOT "Void" WHERE GROUP = "Play" AND ROW != "A"
SHOW COUNT $clips
SHOW $clips
```

- 通常式を確認した文書では、同じ選択変数か、同一のリテラル条件を繰り返した SHOW COUNT と SHOW の組を Report で確認できる。再生とプレイリストには集計と同じ場面を渡す。読み込んだボタンの役割やクリック動作はこの組から決めない。
- AND、OR、AND NOT の連結は同種だけを扱う。行名を指定した複数の COUNT による計算でも、入力ごとの条件と該当場面を保持する。OUTPUT COLOR の二つの件数を比較する場合、行・除外方向・グループ・AND NOT の各条件が一致し、比較対象の先頭ラベルだけを替える式に限る。それぞれの根拠場面を別に確認する。これらの組み合わせは本アプリで検査する範囲であり、純正アプリでの完全な再現は未確認。
- 役割未同定でも、純正側の通常式フラグが明示的に false で、リンク・キー割り当てがなく、命令やキーの解釈に未解決の項目がない表示は、次の三形式の件数だけをコード画面と Report に表示できる。別窓の参照値、記録、ラベル付与、再生やプレイリストの操作は許可しない。文書内の未解釈の外観情報は保持する。

```text
SHOW COUNT INSTANCES WHERE ROW = "A"
```

```text
$line = "A"
$total = COUNT INSTANCES WHERE ROW = $line
SHOW $total
```

```text
$tag = "Pass"
$line = "A"
$total = COUNT $tag WHERE ROW = $line
SHOW $total
```

文字列の代入は順不同で、集計より前に置く。未使用の宣言、予約変数、再代入、参照先不明、追加命令は受け付けない。監査の `passiveRowCounts` はこの表示専用の数で、映像の選択式と区別する。合成文書の検査は `movie-observations.synthetic.b64` と `e2e-native-recording-fields.mjs` で、直接開く操作、保存した作業版の再開、元のバイト列、数値と操作の有無を照合する。

純正の複合状態条件での NOT の適用範囲、複数の表示が競合したときの優先順、同名の窓やボタンの暗黙選択は未確認。集合の除外条件や数値の保存値から推測しない。

## コード切替とラベルの順序

[Hudl の Passing Matrix](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes) の「Understand the Label Button Functionality」「Where Does the Ball Go?」は、起動先のラベルを切替前の区間に記録する例を示している。[図と保存値の照合記録](sportscode-acceptance.md#公開図と保存された個別辺の再照合)では上段4辺の停止前指定は真、下段4辺は偽で、8辺とも同じ種類だった。指定の真偽でリンクの種類を決定できない。以下は動作を明示した作業文書での対応範囲。

|操作|設定と実行|確認条件|
|---|---|---|
|開始・停止・排他|従来の独立起動、片方向停止、両方向排他を維持。旧 activate の区間コピーと区別|開始後に起点だけ閉じる、逆向きの停止で別コードを閉じない、排他の両側から切り替える|
|切替前|コードの Inspector のリンク設定でラベルを選び「終了する区間にラベルを付ける」を追加。停止・排他の相手は別に指定する|同じ窓でその押下により終了する未失効の1区間へ付与。該当なしなら遡及しない。2件以上なら切替自体を停止|
|切替後|「開始する区間にラベルを付ける」を選択|開始した区間だけに付与。手動終了、固定長の延長は再付与しない|
|ラベルの値|固定値または起点自身の一意な識別子を使う単独の `RENAME #"id"`。同じ段階の同一グループは競合として拒否|旧表示名を記録しない。文書内の ID で処理し、同名の全体設定による停止や複製を重ねない|
|保存・再開|明示的な `label-before` / `label-after` を使った作業文書のみ STCW v10。従来の版を暗黙移行しない|e2e-label-mode-removal の Inspector、別名保存、別プロセスで開く、キーとクリック、保存済みの2区間を照合|

この組み合わせはローカルの通常コードと通常ラベルに限定する。独立起動と同時に作用する順序、旧例の複数人の状態から FROM を動的に決める一連の処理、すでに終了していた場面への遡及はここから推論しない。純正由来の端点を作業リンクに変換しない。保存世代別に両端と実際の操作を対応付けた文書や仕様が必要であり、C5 の状態否定・競合出力・同名参照の条件にも変更はない。

## 映像を作成して区間を再確認する操作

この表は上の32操作に続くローカルの確認手順。対象は Code Window の抽出映像と現在の試合タイムライン。全製品の全機能の宣言ではない。

|操作と一次資料|対応範囲、保存、判定|試験|
|---|---|---|
|[ボタン種別](https://support.hudl.com/s/article/button-types-sportscode?language=en_US) と [Code モード](https://support.hudl.com/s/article/code-mode-sportscode?language=en_US)|Code は区間、Label は付与、Inactive は見出し。Action の Toggle は状態を変更し、Make Movie は同じ集計結果の区間を順に再生する。Chart は集計を表示。未確認の純正の役割・系列を数値から補完しない|e2e-paired-recording.mjs、useInstanceReview.test|
|[割当の編集](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US)|原本のイベントを保持し、作業文書で再割当・解除・表示切替・復元。キー変更時だけ STCW v11 を必要とする。ラベルとコードを区別し、未解釈の式と未知の辺は停止する|NativeWorkingShortcut.test、native-links-desktop.mjs|
|[フラグを有効化](https://support.hudl.com/s/article/enable-and-set-up-flags-sportscode) と [名前・キー](https://support.hudl.com/s/article/flagging-with-the-hudl-remote-sportscode?language=en_US)|設定 → 一般で有効化し、フラグを追加、名前と任意のキーを保存する。設定はアプリ内に保持。重複、IME、入力欄、押し続けによる誤操作を避ける。実物のリモコンは対象外|ReviewFlagSettings.test、useReviewFlags.test|
|[抽出映像への付与](https://support.hudl.com/s/article/flag-an-instance-sportscode)|プレイヤーで対象の区間に入ってから設定キーまたはクリックで付与。既存キーの割当を優先。付与済みなら追加せず、個別の削除はチップの削除ボタン。停止後もタイムラインに旗を表示。Find で flag: または flag:名前 と入力してその区間を再生する|review-flags-desktop.mjs、useReviewFlags.test|
|[区間の内容を消去](https://support.hudl.com/s/article/strip-instance-contents-sportscode?language=en_US)|選択した区間を右クリックしてラベル、メモ、フラグをまとめて消去。行、区間、時刻、由来を維持。文書の一致を Main と所有画面で検査し、選択が欠ける場合は処理しない|useTimelineWindowIntegration.test、useReviewFlags.test|

フラグの保存先は Sportaglytics タイムラインの reviewFlags。登録名を変更・削除しても、既存の区間に付けた名前は維持する。ラベル集計には混ぜない。現在の文書との対応を確かめられない分析結果、非表示タイムライン、別試合 Report、収録中、同期調整中は付与しない。これはローカルでの編集条件であり、純正のファイル内でのフラグ表現、Organizer や Sorter への配送、実機比較を確認したものではない。純正の保存値から識別できないフラグや未解釈のコードを作業設定から逆算しない。

## 次版の追加受入条件

前掲の32操作と実ファイル件数は先行候補の検査範囲です。ここで追加した操作の純正アプリとの比較、物理キーと実IME、既存原本の再検証、署名済み配布物の検査は別に判定します。検査には自作のアーカイブと作業文書を使用します。

|操作・公式資料|利用可能な操作と保存条件|対象外・追加証拠|判定に使う試験|
|---|---|---|---|
|[Action と Toggle](https://support.hudl.com/s/article/dynamic-filtering-label?language=en_US)|1.0.1 の照合済み構造、明示的な通常式、非連動、対になる条件と SHOW・SHOW COUNT 全文を要求。入力面の選択は一時状態。選択が1件のとき表示名と行内件数を切り替え、動画は該当ラベルの全行から再生。記録しない。|3/0・3/1 だけで判定しない。複数成立時の後勝ち、未分類の排他、任意の別ボタン操作は保留。|NativeOutput、observedReport|
|[Inactive と条件ラベル](https://support.hudl.com/s/article/code-report-events?language=en_US)、[追跡ID](https://support.hudl.com/s/article/add-label-group-sportscode?language=en_US)|原本を読み直して一致したリンクなしの通常式で、ID付きの独立した表示面が完全な条件付き ADD LABEL を持つ場合。正の状態条件が揃った時、同一文書の受入可能な開区間にIDごとに一度。表示面クリックでは記録しない。|保存値2だけ、発火元不明、消失ID、追跡IDの衝突、単独の未照合作業コピーは書込不可。以前調べた実ファイルの表示面にこの書込例はなく、合成検査のみ。|nativeLinks/contract、passiveLabels|
|[Chart](https://support.hudl.com/s/article/chart?language=en_US)、[Heat Map](https://support.hudl.com/s/article/create-a-heat-map)|CHART 式の系列名・値・色・指定された根拠を利用。作業文書でヒートマップと原点を選んだときのみ、そのボタンの保存済みの明示的な数値範囲と行列数を引き継ぐ。軸グループは明示指定。|全種別に chart が存在し得る。種類、原点、フィールド、点の形の列挙値には同じ版の設定画面と保存前後の対が必要。式なしで軸や系列は作らない。|observedGrid、reportMetrics、ReportFormulaEditor|
|[OPEN](https://support.hudl.com/s/article/open-sportscode?topic=Glossary)、[FROM](https://support.hudl.com/s/article/from-sportscode?topic=Glossary)、[UNIQUE](https://support.hudl.com/s/article/unique-sportscode?topic=Glossary)|Report の IF ("名前" OPEN, SHOW "文字列")、SHOW COUNT INSTANCES FROM ALL TIMELINES と任意の行名指定。現在の試合で読み込んだタイムラインを各一回、前面は未保存編集を含める。UNIQUE は異なる2行で、表示と件数の行が一致する正長の元場面を時刻順に返す。|外部試合・アングルは全体数に加えない。時点のみの場面と端点接触の純正挙動、任意の入れ子、意味が衝突する出力は未確定。|openReport、reportMetrics|
|[遅延開始](https://support.hudl.com/s/article/apply-delay-events?topic=Common_Workflows_Scripting)、[遅延終了](https://support.hudl.com/s/article/push-button-up-with-delay-sportscode?topic=Glossary)|異なる対象の開始・停止は発火時刻で整列。正の小数秒は6桁まで。祖先の取消、区間の再開、シークで古い予約を無効化。|反対方向の同時刻、同一対象の多重予約や循環に仮の優先順位を付けない。|nativePushGroups、usePushBranches|
|[別窓 PUSH](https://support.hudl.com/s/article/push-button?language=en_US&topic=Glossary)|統計窓用命令。作業文書の主窓 Report で独立した Inactive に PUSH BUTTON "名前" DOWN または UP と IN WINDOW "窓名" を明示し、操作ボタンを押す。同一試合・単一タイムラインの追加記録窓のみ。ラベルは記録中の DOWN に限定。窓名省略時は最後に OS のフォーカスを受けた追加記録窓。同名の宛先は作業文書の窓番号で選ぶ。|Code 式から勝手に起動しない。閉じた前面窓、フォーカス履歴なし、同名窓の暗黙選択、別時計の暗黙選択、リンクやスクリプトを含む対象は使わない。既存の読取参照は同名時に明示選択。|useStatisticalPush、CodingPanelRuntime|


#### 時間帯の切替と自動ラベル

[Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US&topic=Common_Workflows_Scripting) の時間帯の例では、選択面が自分の状態を読み、表示色を変えます。別の表示面がその ID を読み、追跡 ID 付きのラベルを追加します。両方の式がそろったときだけ、前述の照合済み非連動文書でこの組み合わせを扱います。参照する色は一意の静的な不透明色に限定します。

- 同じ時間帯を再度オンにしても同一区間への追記は一回。ラベル拒否、別窓、終了済み区間には書きません。選択ボタン自体は区間を開きません。
- 未照合のコピー、未解釈命令、重複 ID、パレットの欠落、反対の動作設定では自動化しません。名前や時間帯の数に依存しません。
- NativeOutput の合成アーカイブで検査。Step ごとの状態や保存番号の意味を純正実機で確認したものではありません。

#### 同じ試合の指定タイムラインに限定した集計

[FROM の例 2](https://support.hudl.com/s/article/from-sportscode?topic=Glossary) と [COUNT](https://support.hudl.com/s/article/count-sportscode?topic=Glossary) に従い、Report で行名とラベルを指定して集計します。例えば次の自作例は、第1と第2だけを対象とします。

```
$n = count "成功" from "第1", "第2" where row = "攻撃"
show $n
```

- 既存の通常式として解釈できる純正表示面と作業文書で、直接 SHOW または単一代入と同名変数の SHOW が対象です。副作用のある末尾の命令や重複したタイムライン名は扱いません。
- 同じ区間の2グループで一致しても1件。タイムラインが異なれば同じ区間IDでも別件です。前面は編集結果を一度だけ数えます。指定名が一つでも欠ければ算出不可、開いている全対象で一致がなければ0件です。
- 同一試合に読み込んだタイムラインに限定し、別試合の閲覧、ファイル検索、動画選択、記録には使いません。追加で渡す情報は対象の窓が要求した集計条件と件数のみです。1窓32条件、1条件16タイムラインを上限とします。reportMetrics、useTimelineWindowIntegration、openReport、timelineWindow の合成試験で確認します。純正実機との比較は未実施です。

#### ラベルが指定回数ある区間を数える

[Hudl INSTANCES の例2](https://support.hudl.com/s/article/instances-sportscode) にある回数指定に対応します。たとえば `SHOW COUNT INSTANCES ("成功" = 3) WHERE ROW = "攻撃"` は、指定行の中で「成功」がちょうど3回ある区間を1件ずつ数えます。ラベルの総数とは区別します。

直接表示と単独の変数への代入後の表示に限ります。ラベル名と行名は引用した文字列、回数は正の安全な整数です。作業文書の Inactive と、既存の照合条件に合うリンクと割当のない純正表示面で利用できます。記録、動画生成、別窓への状態伝達は行いません。movieObservations と passiveRowCount で合成データの再開、指定回数の前後、不明な命令の拒否を検査します。純正アプリとの比較は未実施です。

#### 回数条件から集計と映像を照合する

[INSTANCES の書式と例3](https://support.hudl.com/s/article/instances-sportscode) に基づき、回数の比較は `=`、`<`、`>=` に対応します。条件の右側には同じ区間で必須にするラベルを1つ指定できます。たとえば `INSTANCES ("展開" < 4 AND "完了") WHERE ROW = "局面"` は「展開」が0回でも「完了」のある局面を含み、4回の局面や「完了」のない局面は除きます。条件外の命令や未解決の変数を読み飛ばしません。

[CHART](https://support.hudl.com/s/article/chart?language=en_US) の系列、同じ集合を参照する SHOW COUNT と SHOW の組にこの条件を適用できます。後者の映像は元の区間 ID を使い、表示単独の式には再生や記録の権限を与えません。組合せは Sportaglytics 側の受入条件であり、純正アプリ実測の記録ではありません。

#### 次版の受入判定

|操作|確認する結果|対応の境界と追加で必要な証拠|
|---|---|---|
|Action の切替・映像抽出|同一の選択式に対するボタン表示、件数、再生 ID が一致し、切替だけでは記録しない。再開後も役割の照合条件を維持する|既知の保存構造と対応する完全な式に限る。式なしの番号による役割の復元には、同じ世代での設定と保存前後の差が必要|
|Inactive の表示と自動付与|回数だけの表示はクリック不可。追跡 ID のある書込は開区間につき一度、対象外の区間は不変。元文書の照合に失敗したら停止|保存値だけからラベルは書かない。実物での条件成立・取消・再開後の照合は別途必要|
|Chart と根拠映像|系列の境界に対し、回数が0、閾値未満、等しい、超える、必須ラベルなし、別行を分けて件数と元 ID を照合。系列と映像の変数不一致を拒否|明示式と手動設定の外では種類・原点・点形状を補完しない。種類別の保存標本と軸設定の組が必要|
|式の評価・時刻|OPEN、FROM、UNIQUE、回数比較の各入力範囲を守り、不正な末尾、重複名、欠落を0扱いしない。遅延中の取消とシーク後の発火を防ぐ|任意の複合式、相反する同時命令、表示を重ねる順番の一般化には命令順を示す仕様か操作対照が必要|
|複数窓・複数タイムライン|明示した窓と直前の前面窓を区別。宛先消失時は停止。同じ区間 ID でも別タイムラインなら別件。前面の未保存編集を二重計上しない|同名窓の暗黙選択、異なる時計間の開始停止には選択規則や時刻対応の根拠が必要。別試合を暗黙には含めない|

この表の各行は、対応する既存試験に加えて録画済み映像、保存と別プロセス再開、対象 OS の正式検査を同一候補で照合して判定します。過去の実原本の合格件数を追加した式の実物試験に転用しません。

#### 表示面でのラベル総数と区間数

[ラベル集合の指定](https://support.hudl.com/s/article/labels-in-sportscode?topic=Glossary) と [Inactive でのグループ集計](https://support.hudl.com/s/article/rename-label-group?topic=Common_Workflows_Scripting) を区別します。既存の集計処理を、作業文書の Inactive と非連動・キー未設定で照合できた通常式の純正表示面に適用します。

- LABELS IN INSTANCES はラベルの延べ件数です。同じ区間の重複を含め、Report には該当区間数も別に示します。行を絞り、開始順に LIMIT を適用してから集計します。境界が同時刻で特定できない場合は算出不可です。
- COUNT INSTANCES WHERE GROUP は、指定グループがある区間を1件ずつ数えます。Label の延べ件数と別の結果になり得ます。
- どちらも件数表示のみです。映像再生、記録、他窓から参照する信号を追加しません。movieObservations と InstanceCountReport で保存再開、空集合、同時刻、不正な末尾、キー付き入力を検査します。

#### 前後半と局面を組み合わせた表示と映像

[Code & Report Events](https://support.hudl.com/s/article/code-report-events) のグループ名と値の条件を [CHART](https://support.hudl.com/s/article/chart?language=en_US) の件数と映像にも使えるようにします。指定行の同じ区間に、指定グループの値と任意の追加ラベルがあるかを調べます。別グループに同名の値があっても代用せず、同じ区間内で局面を重ねて付けても区間は1件です。

表示専用の件数、件数と同じ選択を示す映像、系列と同じ変数に紐づく映像だけが対象です。movieObservations と reportChart で再開、行違い、グループ違い、変数不一致、系列の並べ替えを検査します。これらの組合せは合成文書での互換目標です。保存番号からボタン種別やチャート外観を推定する根拠にはしません。

#### 時間帯の切替と記録中のコードを同時に参照するラベル

[Code & Report Events](https://support.hudl.com/s/article/code-report-events) の時間帯の切替と、[STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary)、[AND](https://support.hudl.com/s/article/and-sportscode?topic=Glossary)、[ADD LABEL](https://support.hudl.com/s/article/add-label?topic=Glossary) を組み合わせた合成条件を検査する。

- 単独の条件と自己の色変更を別々に照合できた切替だけを、別の追跡 ID の AND 条件でも参照する。複合条件だけで切替の役割を決定しない。条件が先に書かれていても同じ。明示的な NOT の対象は括弧で囲った単一の状態比較で、結果が押下状態を要求する場合だけ。
- 同一窓で期限内の区間だけをコード状態として読む。別窓、期限到達、付与禁止の区間には書き込まない。切替の保持一覧に古いコード ID が混入しても記録中とは扱わない。
- periodObservers と passiveLabels で両方の押下順、同時記録、再読込、重複防止、役割の証拠欠落を判定。純正アプリでの比較や実原本でのこの条件の成立は未確認。

#### 時間関係と位置で選んだ場面の再生

[OVERLAP](https://support.hudl.com/s/article/use-overlap-command?language=en_US&topic=Common_Workflows_Scripting) の例4と [UNIQUE](https://support.hudl.com/s/article/unique-sportscode?topic=Glossary) の対象行、[LIMIT](https://support.hudl.com/s/article/limit-sportscode?topic=Glossary) の範囲を Report とボタンの両方で使います。SHOW と件数が同じ集合を示す場合に限り、作業文書の Make Movie と、既存のアーカイブ照合を通る操作面から再生します。件数のみの式に操作権限は与えません。

- TemporalMovies は重複先が複数ある場面を1回だけ選び、交差部分に切り詰めず、元 ID と区間のまま時系列で返すことを確認します。同じタイムラインの重複 ID や、同じ開始時刻のため LIMIT の境界が決められない場合は再生しません。
- Label モードでの操作、記録キー、他窓の信号、収録中の再生には広げません。読み取りと画面操作は合成文書で検査します。未知の保存番号、時間軸の端点だけが接する場合の純正動作は未確認です。

#### 次版の統合検査と適用条件

ここでは[状態・条件式と別窓参照](sportscode-code-window-operations.md)、[ボタン種別](https://support.hudl.com/s/article/button-types-sportscode)、[Code & Report Events](https://support.hudl.com/s/article/code-report-events) と [OVERLAP](https://support.hudl.com/s/article/use-overlap-command) の操作を組み合わせます。純正の種別番号や命令順を新しく定義するものではありません。

|利用する機能|この版で検査する組み合わせ|対象外または比較待ち|
|---|---|---|
|Action|照合済みの Toggle 状態を条件に使う。Make Movie は件数と場面の両式で選択が一致する場合に OVERLAP、UNIQUE、LIMIT を元の区間のまま開く。Label モードで実行しない|式も独立した参照もない役割の推定|
|Inactive|ラベルの延べ数とグループを含む区間数を区別する。条件付き付与では AND の各参照、追跡 ID、対象区間と禁止設定を確認する|表示専用の件数からの書き込み、根拠のない役割の付与|
|Chart|前後半と局面の条件を同じ区間で照合し、系列と映像に同じ集合を渡す。既知結果のみの率と全件の行を区別し、同一区間の別アングルを加算しない|保存標本で意味を特定できない軸や外観。二視点の時刻照合は画素や音声の検査とは別|
|条件式・出力|IF の両側で同一の新しい変数へ代入し、後続のラベル値、グループ、表示に使う。件数は表示専用で 0 を維持。出力後の再代入や循環を拒否する|異なる書込先の優先順、遅延命令間の競合で順序を新たに仮定するもの|
|複数窓|明示した二窓の押下状態の四通りを作業コピー再読込後に照合。非選択側の参照も有効なことを要し、切断時には付与を止める|同名窓の暗黙選択、異なる時計への暗黙転送|

windowOutputBranches は合成原本を読み、式を設定し、作業コピーを直列化・再読込して検査します。ReportPool の交差セルと分子の比較は合成タイムラインを使います。純正保存形式の復元、純正アプリでの実測、実際の映像再生、OS の検査はそれぞれ別の証拠を必要とします。

#### 同一区間の二つのグループを条件にする場合

[イベント集計](https://support.hudl.com/s/article/code-report-events)、[CHART](https://support.hudl.com/s/article/chart?language=en_US)、[OPEN](https://support.hudl.com/s/article/open-sportscode?topic=Glossary)、[FROM](https://support.hudl.com/s/article/from-sportscode?topic=Glossary) の既存の対応範囲を組み合わせます。以下は自作の例です。

```
IF ("One" OPEN, SHOW COUNT "Period":"Second" AND "Phase":"Attack" FROM "One", "Two, B" WHERE ROW = "Event")
```

- 同じ行の同一区間に二組が揃った場合に1件。異なる区間や同名の別グループでは成立しません。一致した組が同じ区間に重複する場合は結果を保留します。単一グループの有無を判定する場合は同一区間内の複数回を1件とします。
- 同じタイムラインの Chart と、対応を確認できた Make Movie の件数・映像に同じ条件を使います。LIMIT は抽出後に開始時刻順で適用。表示だけの式と役割不明のボタンに再生権限は付きません。
- 同一試合の指定タイムラインをまたぐ FROM は集計のみです。OPEN で指定した名前が閉じていれば非表示、照合できない対象があれば算出不可。指定窓には条件と件数だけを返し、別の試合の検索、映像操作、編集には使いません。
- TemporalMovies、movieObservations、reportChart、NamedEventReport、timelineWindow で合成入力の集計、権限、映像対象の選択と再開を検査します。上記の複合構文に対する純正アプリの比較、未知の役割や同名窓の自動解決、実映像の描画はこの検査では確認できません。

#### 時間帯の切替とパレットの復元

[Code & Report Events](https://support.hudl.com/s/article/code-report-events) の時間帯の条件と、既存の BUTTON COLOR の通常色・押下色を組み合わせます。先頭で通常色を設定し、その後で自身の押下状態を判定する完結した式だけを読みます。オンからオフに戻ると指定した通常色に戻ります。

- 作業文書の Toggle は静的な Inactive の色だけを参照します。純正からは既知構造かつ原本照合済みの入力で、独立した自動ラベル条件による裏付けがある場合だけ切替を認めます。色だけから Action の役割や番号を決めません。
- 色の欠落や重複、動的な参照先、純正リンクと競合する場合に操作を推定しません。TemporalMovies と passiveLabels は自作アーカイブと自作レイアウトで表示、押下、復元と拒否を検査します。純正実機の色やタイミングの比較は未実施です。

#### 局面で絞った二つの集合から元映像を選ぶ

[Code & Report Events](https://support.hudl.com/s/article/code-report-events) のグループと値の組を、[OVERLAP の例4](https://support.hudl.com/s/article/use-overlap-command) と [UNIQUE](https://support.hudl.com/s/article/unique-sportscode) の両方の行で使えます。各行を条件で絞ってから時間の重なりを調べ、SHOW と COUNT が同じ行を指すときに元の場面を返します。比較側の二組が同一区間で重複して判別できない場合、UNIQUE で全件を返すことも再生することもありません。条件に一致する場面が実際にゼロの場合と区別します。

同じ二組を含む COUNT の加算、割合、丸めは分子と分母を構成する場面をそれぞれ保持します。分母ゼロは「分母なし」です。TemporalMovies は自作アーカイブと作業コピーで順序と元 ID、reportMetrics は未判定を除いた割合、e2e-phase-events は合成試合の Code と Report で前半のマーカーと後半の局面を検査します。これらは各命令を組み合わせた互換実装です。保存番号の新たな解釈、端点だけが接する場面や純正アプリでの複合式の同一性は判定していません。

#### 同一試合の全タイムラインにラベル条件を適用する

[FROM](https://support.hudl.com/s/article/from-sportscode?topic=Glossary) と [OPEN](https://support.hudl.com/s/article/open-sportscode?topic=Glossary) を組み合わせた読み取り専用の件数です。ラベル名またはグループと値の一組・二組、対象行を指定できます。直接 SHOW する式と、件数を変数に保持して指定窓が開いているときだけ表示する式に同じ対象一覧を使います。

フィルター付き ALL TIMELINES は同じ試合で確認した全タイムライン名に展開します。既存の要求上限（16タイムライン、32条件）を超えた場合は一部だけの合計を表示しません。対象一覧の変更時は以前の合計を流用せず、非表示のタイムラインにも操作権限を付与しません。NamedEventReport と e2e-recording-destination で、複数アングル、同一 ID、表示側と非表示側で別の時間に記録した同じラベル、該当なし、再起動を区別します。合成文書での組み合わせで、純正実機による比較は未実施です。

### Code Window の統合受入表

ここでは一つの作業文書で組み合わせられる機能を示す。上記の過去の件数や命令単位の分類は、全製品の適合率を表さない。公式例の組み合わせと安全のための制限は Sportaglytics の実装判断を含む。保存値や表示名だけで実行権限を増やさない。

|利用者の目的と根拠|読み取りと実行の条件|照合する動作|自動適用しない範囲|
|---|---|---|---|
|Action で切替、場面再生。[Button Types](https://support.hudl.com/s/article/button-types-sportscode)、[Run Timer & Count Instances](https://support.hudl.com/s/article/run-timer-count-instances) の Action 1〜4|既知構造の検査と独立した根拠が必要。切替は既存の状態参照と色の対応を維持。映像は同じ対象の件数と SHOW、または時間ラベルを明示した定型の最終 SHOW|NativeOutput、movieOutput、e2e-phase-events。行内の件数と最初のラベルを持つ全行の映像を分離。Code のクリック、Report の根拠、別名保存後の再起動で元 ID と時間を比較|未知の役割や単独の件数から再生やキーを許可しない。最後の SHOW が別の未解決変数なら拒否|
|Inactive の条件付きラベルと表示。[Code & Report Events](https://support.hudl.com/s/article/code-report-events)|自作または原本照合済みの独立した観測式。付与には肯定の起点が必要。値の条件だけが確認済みの切替のオン・オフを読める|passiveLabels、NativeOutput。条件分岐の両側を事前検査し、同一の書き込みから生じた排他的な選択肢だけが追跡 ID を共有。対象ごとに初回のみ。別窓、ラベル拒否、未確認の切替には書き込まない|切替の証明を値の選択式だけで代用しない。表示名、見た目、未同定のボタン番号から記録を開始しない|
|Chart の系列と範囲。[割合の例](https://support.hudl.com/s/article/calculate-possession-chart)、[Heat Map](https://support.hudl.com/s/article/create-a-heat-map)|式が示す順序、色、件数と明示的な合計時間に対する割合。2〜15行の同一ラベルの長さを合算してから各系列を丸める。作業文書で Heat Map、ラベルグループ、原点を明示したときだけ保存上下限と分割を利用|reportChart、chartCells、CoordinateOptions、e2e-report-authoring。分母ゼロ、誤った和、負数・小数の境界、旧文書の下限ゼロ、根拠映像を区別|スカラーの件数だけでは系列の再生を有効にしない。種類、向き、原点、点の形の番号には同じ版で各設定だけを変えた保存対が必要|
|複合条件と競合。[STATE](https://support.hudl.com/s/article/state)|別窓 STATE の条件で同一階層には一種類の論理演算だけを認める。括弧で明示した積と和を最大8参照まで展開。NOT は比較一個のみ|groupedWindow、localStateNot。全入力の確認後、同じ条件経路で表示と書き込みの競合を判定。片側が真でも他方の不明を無視しない|括弧のない混合条件、同時に成立する複数の同じ出力、未定義の遅延命令の勝敗は仮定しない|
|複数窓・タイムライン。[OPEN](https://support.hudl.com/s/article/open-sportscode)、[FROM](https://support.hudl.com/s/article/from-sportscode)|開いた文書の一意な名前と状態を使用。集計は同一試合の確認済みの対象一覧から要求し、記録先を変更しない|NamedEventReport、groupedWindow、e2e-recording-destination。同名・欠落・閉窓・対象一覧変更、複数アングル、再起動時の ID を区別|同名窓の探索順、非表示の記録先への操作、未確認の窓間リンクは推定しない|

試験の入力は自作アーカイブ、作業文書、合成映像。上の追加条件について、個人原本、純正アプリでの同一操作、物理キー、実際の日本語変換の照合結果を意味しない。

### 時間割合とタイムラインの開閉条件

|利用者の操作と公式例|読み取りと処理|試験と適用限界|
|---|---|---|
|[ポゼッションの割合](https://support.hudl.com/s/article/calculate-possession-chart?language=en_US) を前半・後半・通算で比較する|LENGTH INSTANCES の対象行、任意の共通ラベル、秒数の和、除算、100 倍、ROUND を数値表示と CHART で共有する。ラベルのない式は全時間を使う。複数の参照先を合算するチャートは元の秒数を足してから割合を求める|NativeDurationReport は自作アーカイブから画面表示、クリックの非発火と作業コピー再読込を検査。ReportPool は時間の加重、reportMetric は分母ゼロ、期間混在、行重複、未消費の命令を検査。全期間のチャートと 3〜15 行は公式の二行の計算を拡張した範囲|
|[NOT OPEN の例1](https://support.hudl.com/s/article/not-open-sportscode?topic=Glossary) で指定タイムラインの不在を表示する|現在の試合のタイムライン名を完全一致で照合する。文字列に加えて、既存の FROM の件数を条件付きで表示できる。表示と問い合わせは同じ条件を使う。対象が開いたときは問い合わせを取り下げる|NamedEventReport と reportSlice は一覧なし、重複、閉じた参照先、再表示、古い応答を検査。名前一覧が不明なら不在と断定しない。別試合の選択、記録、窓の開閉を命令する機能は含まない|

この追加範囲は合成検査。純正アプリでの動作比較や本人の原本を使った再測定は未実施。役割番号だけで Action や Inactive を有効にしない。Chart の種類、原点、点の形には、同一版で設定を一つだけ変更した保存前後の対と設定画面の対応が必要。遅延処理の同時発火や同名窓の暗黙選択には、競合時の実行順と対象を区別できる記録が必要。

### 条件付き選択と記録の開発版契約

[20項目の判別条件](sportscode-acceptance.md#要照合20項目の根拠と判定条件)を参照。括弧で結合順を明示した状態条件を、表示・条件付き付与・書込み前の中断に使う。生成した否定分岐が新しいボタン種別の根拠になることはない。付与先は有効な同一文書の区間に限定する。浮遊窓での動的 Toggle 操作は表示時点の記録と選択が一致した場合のみ受理する。この多段の動的選択は明示設定の STCW が対象。純正の役割や Chart の種別・座標原点を新たな番号で推定しない。

## 純正リンクと別窓を同時に使う場合の受入条件

原本と記録設定を照合した文書が対象です。リンクの解釈は既存の保存構造に限定した推論です。この表では新しい列挙値や優先順を定義しません。

|機能と公式の操作例|読込・実行・再開の条件|停止条件と確認方法|
|---|---|---|
|[状態式](https://support.hudl.com/s/article/state) と [グループ改名](https://support.hudl.com/s/article/rename-label-group)|開始・停止・排他の一操作に入る直前の状態から、静的な名前、ID、STATE 変数、括弧付き条件を解決。ラベルの値とグループを独立に決め、保存済みの前後指定で付与。ID 参照は改名後も追従。|未解決の分岐、同名、循環、同じ属性への異なる書込みは保留。遅延中の再入力、Lag 期限前・同時・期限後は nativeLinks/contract、古い窓からの操作は useEnhancedCodePanelController で検査。|
|[別窓の状態](https://support.hudl.com/s/article/state-in-window)|照合済みの記録窓から、一意な固定名の連動 Code の状態を別のラベル窓が参照。自動終了を過ぎた状態は付与前に再評価。|未照合、同名、動的な改名や未解釈の命令がある参照元は許可しない。参照だけでは別窓の記録を開始・停止しない。同名窓の自動選択や同時命令の優先順は不明。|
|[Action と Inactive](https://support.hudl.com/s/article/code-report-events) と [ラベルの絞り込み](https://support.hudl.com/s/article/dynamic-filtering-label)|完全な自己色変更と独立した自動付与条件で照合できた選択ボタンを、同じ文書の絞り込みにも使用。Code では一つの選択時に行別件数と全行の SHOW を分ける。Report の選択は画面内だけ。|未照合・複数選択・不完全な式で映像を選ばない。読取専用の Report から記録権限を付与しない。TemporalMovies と NamedEventReport で再開と操作を検査。|
|[Chart と根拠映像](https://support.hudl.com/s/article/chart?language=en_US)|行と系列名の対になった引用符を読取専用の CHART 式で扱う。COUNT と映像の変数を照合し、対応する元区間を使用。|不正な引用符は拒否。保存されたグラフの種類、軸・原点と点の外観は、同世代で各設定を変えた保存対と設定画面の対応が必要。|

上記は自作の合成アーカイブ、作業コピー、アプリの画面部品と記録処理で検査します。実原本の再測定、純正アプリの比較、実キーボードや日本語変換の確認は含みません。

### 連動 Code / Label の出力と記録

[STATE](https://support.hudl.com/s/article/state)、[SHOW](https://support.hudl.com/s/article/show-sportscode)、[OUTPUT COLOR](https://support.hudl.com/s/article/output-color-sportscode?topic=Glossary)、[TEXT COLOR](https://support.hudl.com/s/article/text-color-sportscode?topic=Glossary) の用途を組み合わせる。以下は既存の原本照合を通った記録窓に対する実装上の受入条件。純正で複数の書き込みが競合したときの順序は未確認。

|操作|既知の保存構造からの処理|確認箇所|
|---|---|---|
|状態による表示の切替|一意な Code の状態を 0 / 1 で表示。条件で変わる文字列はタイトルと出力を別々に着色。タイトル色は第2・第3成分が等しい場合に限定。|NativeOutput で初期表示、記録中の再描画、出力部分のクリックと原本照合喪失を検査。|
|記録中に前後のラベルを切替|空の変数に同一 IF の両側で一度だけ代入したとき、選択された文字列を RENAME、RENAME GROUP、SHOW で利用可能。表示だけでは記録名を変更しない。|nativeLinks/contract でキーとクリック、作業コピー再開、欠けた値・再代入・競合による全操作の拒否を確認。|
|別窓での参照|固定名の連動 Code から状態と文字列出力を別々に取得。ID と名前の検索を分離し、数値の状態表示を文字列ラベルとして転用しない。|同名窓の暗黙選択や、リモートの表示を使った起動・停止は許可しない。|
|複数の条件式|出力欄・出力色・タイトル色ごとに各条件経路が排他的かを事前検査。条件を展開できないときや重複するときは保留。|同一 IF の両側、別々の OR と AND、成立範囲が一部重なる条件を比較。|

ここでの検査は匿名の合成アーカイブと画面部品を使う。保存済みの Action / Inactive の種別や Chart の原点、軸、系列の識別は広げていない。

### 保存済み行 ID を共有する集計と映像

- [BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?language=en_US) の固定名と [Code & Report Events](https://support.hudl.com/s/article/code-report-events) の条件、[CHART](https://support.hudl.com/s/article/chart?language=en_US) の映像付き系列を組み合わせる。グループと値が二組の場合は同じ区間内での一致を要求する。
- 自作または読込済みの一意な Code の保存名を行条件に束縛する。名前に引用符や演算子が含まれても、式として再解釈しない。自動改名の有効・不正・未解析、重複 ID、未解釈の参照元、未使用の系列変数は固定名の根拠にならない。
- 表示専用の件数に再生権限はない。プレビューには従来の原本構造と件数・映像の対応が必要。Chart は各系列で COUNT と映像が同じ変数を参照する場合にだけ元区間を結び付ける。保存された図種や軸を推定しない。
- nativeLinks/contract の namedSets は合成した保存文書の読込、行改名からの作業コピー再開、件数、並べ替えた系列と映像の区間 ID を照合。reportChart は自作 Inactive でも同じ行条件を検査。実際の映像デコード、本人原本、純正アプリとの比較はこの試験の対象外。

#### 切替状態で値を選び、グループ内の同じ値を集計する

[BUTTON STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary) の状態比較と [IF](https://support.hudl.com/s/article/if-sportscode) の分岐を組み合わせる。例えば、A の記録中に前半がオン、または A が停止中に後半がオンの場合だけ結果を選ぶ。

- 同じ窓の明示した二つの AND 条件を OR で結び、片方で一つの状態を肯定、他方で同じ状態を否定できる。別名が指す同じ ID も一度だけ読む。採用しない側の入力も一意に特定できなければ実行しない。
- 取り込んだ連動窓の観測ラベルには、成立する各経路に個別に確認できるオンの切替と、ラベルを受け取れる記録が必要。オフだけの条件、表示色や不明なボタン種別から書込みを許可しない。追跡 ID 付きの自動付与は既存の起動元が必要で、この分岐で選べるのは付与する値に限る。
- [BUTTON NAME の例2](https://support.hudl.com/s/article/button-name-sportscode?language=en_US) に沿って保存名を参照し、[Code & Report Events](https://support.hudl.com/s/article/code-report-events) のグループ名と値を同じ場面で照合する。たとえば次の式では、行を Code の ID、値を Label の ID から取得する。参照先の名称を変更しても式は変えない。

```text
$r = BUTTON NAME "row_ref"
$tag = #"tag_ref"
$n = COUNT "Play":$tag FROM "Away.SCTimeline", "Home.SCTimeline" WHERE ROW = $r
SHOW $n
```

- [FROM](https://support.hudl.com/s/article/from-sportscode) では選択済みタイムラインの名前または ALL TIMELINES に限定する。参照先の保存名をソース指定として使わない。二組の条件は異なるグループに限る。グループと単独の期間ラベルを組み合わせる形は前面のタイムラインに限る。条件を落として数えない。
- いずれも公式に示された構文を組み合わせた Sportaglytics の実装。数値の表示は記録や自動再生を許可しない。個人原本の再確認、純正アプリでの一致、未知の図種・座標原点・役割番号、同時命令の順序は未確認。

### 記録と別窓・集計で共有する条件

[Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US&topic=Common_Workflows_Scripting) の局面条件と [Calculate % of Possession](https://support.hudl.com/s/article/calculate-possession-chart?language=en_US&topic=Common_Workflows_Scripting) の時間割合を、既存の保存形式で独立に判別できる範囲で組み合わせる。これは保存番号の公式定義や純正アプリの実測を示すものではない。

- 原本との再照合を通った raw 1.0.1 の全リンクが既知の Code 間排他として解決し、行名・識別子が一意で、対象コードに追加命令がないか、下記の自己ラベル条件を満たすことを要求する。単独の種別番号や保存済みの許可フラグから入力権限を与えない。起動・停止の混在、異なる文書の古い実行状態、未解釈の書込先では自動付与を広げない。
- 記録時は既存のハイライト式と別の条件付き自動付与式が同じ対象を示すときだけスイッチを扱う。排他切替前に終了した区間へ新しい条件を遡及させない。作業コピーの正規のキー変更・解除と行改名を許し、保存したコピーの再開でも原本と照合する。Report のスイッチは表示フィルターに限定する。
- [CODE ID の例2](https://support.hudl.com/s/article/code-id-sportscode?topic=Glossary) は名前から識別子、[BUTTON NAME の例3](https://support.hudl.com/s/article/button-name-sportscode?topic=Glossary) は識別子から名前を得る。別窓の連動 Code では一意な固定名だけを参照する。タイトルと出力欄を区別する。
- 時間割合は同一条件の全行の実測秒数を合計し、各行の秒数を分子にする。行名の変数とラベル ID から始まる場面選択を区別する。直前の割合を同じ変数へ ROUND する形を許す。件数の抽出映像は元区間と対応し、秒数の比率だけから映像を作らない。

[要照合20項目](sportscode-acceptance.md#要照合20項目の根拠と判定条件)の実装と残る境界は以下の通り。試験名は合成入力での確認先を示す。

|対象|実装と確認先|純正側で必要な識別例|
|---|---|---|
|BUTTON NAME、CODE ID、$THIS_BUTTON、$BUTTON_ID|固定名と安定 ID の往復、自己参照と別窓の区別。nativeLinks/contract の guardedIdentity|同じ評価中に改名した場合の参照時点|
|STATE、STATE IN WINDOW、AND、NOT|登録済みの参照と明示された論理範囲。重複する出力は保留。nativeLinks/contract の条件分岐と窓参照|同名窓を二つ開きフォーカスを移したときの選択先、括弧のない複合否定の結合順|
|ADD LABEL、グループと値、RENAME、EXIT|排他切替と条件付き付与、早期終了、排他的な改名。periodPair、periodMixed、useEnhancedCodePanelController、NamedEventReport|組を直接書く命令の保存例、複数の改名や書込後に EXIT した結果|
|PUSH BUTTON DOWN / UP と各 WITH DELAY|開始・停止と予約失効の既存契約を維持。今回の観測経路に操作命令を加えない|リンクと同時の開始・解除、共有先、停止・倍速・逆再生・シークをまたぐ発火位置と実時刻|
|BUTTON OPACITY、MOVE BUTTON FRONT / BACK、TEXT COLOR|表示の積層、入力可否、タイトル色と出力色を分離。表示の変更で記録を許可しない|透明な操作ボタンのクリック先、同時移動の重なり順、色の第2・第3成分が異なる例|

Action / Inactive の種別だけによる実行、Chart の図種・原点・軸・系列外観の復元には、同一保存世代で該当設定だけを変更した文書と Inspector 表示の対応が必要。本人の原本や純正実機、実音声、物理キー、実 IME はこの合成検証に含めない。

### 排他コードの自己ラベルと同じ行を使う集計

[Change Dynamic Button Name](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US&topic=Common_Workflows_Scripting) の WHO 部分では、相互に排他的なコードが自分の状態を調べ、追跡 ID 付きのラベルを記録する。[Filter Labels](https://support.hudl.com/s/article/dynamic-filtering-label?language=en_US&topic=Common_Workflows_Scripting) の映像選択と行別件数、[CHART](https://support.hudl.com/s/article/chart?language=en_US) の系列、[時間割合](https://support.hudl.com/s/article/calculate-possession-chart?language=en_US&topic=Common_Workflows_Scripting) の分母はそれぞれ独立して照合する。以下は Sportaglytics 内でこれらを組み合わせた受入条件。Hudl の公開例は内部の列挙値や同時実行順を規定していない。

|領域|根拠あり・対応範囲|未知・自動適用しない条件|検証のみ残るもの|
|---|---|---|---|
|Code・排他と自動付与|原本と照合済みの raw 1.0.1 で全 Code 間の各組に排他が 1 本ずつあり、全行名が固定かつ一意。書込側は一意の自己 ID と正の自己状態を検査。新しい区間に一度だけ付け、全拒否を優先。色と SHOW は記録中だけ表示。|不完全なグループ、別の活動行、書込が他の状態に依存する形、未解釈命令との混在。起動・停止が競合する順序や遅延中のシークをこの規則で決めない。|実ファイルで排他を行き来した際の区間とラベル、Lag 延長、保存後の別プロセス再開。|
|Inactive・Action|別の条件式が示すスイッチと対象を検査し、追跡 ID の衝突時には観測側を止める。既知の選択式では行と選択肢の固定名を直接または変数で参照。映像と行別件数を区別。|番号だけの Toggle / Make Movie / Inactive、Action 同士の未分類リンク、複数選択時の代入優先順。種別だけを変えた保存対照が必要。|既知の組合せでクリックした映像と区間 ID、実キーボードと IME。|
|Chart|同じ期間の全行を一度ずつ分母に使い、丸めた割合と系列を変数で対応付ける。系列の順序と色は各 CHART に従う。割合に映像を割り当てない。|数値だけの図種、軸、原点、系列の外観。同じ入力で Inspector の一項目と保存属性を照合する必要がある。|保存済み系列の色と表示順、別名保存からの再開。|
|複数窓・式|記録側で確認したコードの名前、ID、状態、実際に表示する文字列を分離。表示の有無で他窓のリンクを操作しない。|同名窓の優先順位、複数出力の上書きや遅延との競合。窓を入れ替えた対照と発火時刻が必要。|一意の別窓を使った実機での状態切替と出力消去。|

合成アーカイブの確認先は nativeLinks/contract、useEnhancedCodePanelController、ExclusiveRecordingKeys、reportChart、stateComparison。直接読込、原本照合を失った場合の停止、作業コピーでの改名、表示と記録の分離を確認する。過去の実ファイル監査の件数をこの変更の結果には含めない。

### 同じ窓の二行から時間割合・表示名・画像を連動する

[Hudl のドーナツ表示例](https://support.hudl.com/s/article/calculate-possession-donut-chart?language=en_US&topic=Common_Workflows_Scripting) の Inactive 1〜3 と重ねた画像を対象にする。原本照合済みの raw 1.0.1 で、既存の排他検査を通った二つの固定行と、操作のない表示面の式全体が必要。再生映像や記録を起動する権限は付与しない。

|入力|表示と再評価|境界と未確認|
|---|---|---|
|同じ二行の区間長、合計、割合、SHOW、丸めと RENAME|SHOW の丸め前の数値を読む。反対側はその補数。表示名だけ小数第1位に丸めて % を付ける。作業コピーで元の行を改名した後も ID から解決する。|分母ゼロは割合なし。一般的な代入の上書き順や別窓への信号送信に拡張しない。|
|相補的な二出力の比率を再表示し、画像の数値名と上下限で不透明度を切替|整数名 1〜99 の読み込めた保存画像に限り、下端を含み上端を除く。データがなければ画像を消す。|プリセット素材の生成や取得はしない。Chart の図種や原点を保存番号から復元する処理とは独立。|

NativeOutput の匿名合成アーカイブでは、逆順に並ぶ表示、59.49% と 59.50% の区別、60.50% への切替、空集合、循環・式の不一致、改名後の保存再開を検査する。純正実機・本人原本の実測は含まない。

### 場面の末尾を基準とする選択

[Hudl LIMIT の定義と例3](https://support.hudl.com/s/article/limit-sportscode?topic=Glossary) と [LABELS IN](https://support.hudl.com/s/article/labels-in-sportscode?topic=Glossary) に従う。行を絞った後の開始順で、負の開始位置は末尾から、負の第2引数はその位置を含む終点として計算する。正の第2引数は件数のまま扱う。

- LIMIT -2,-2 は最後から二番目の1件。LIMIT 1,-1 は最初の1件を除き最後まで。集計と映像で同じ範囲を使う。元の区間 ID、開始、終了を維持する。
- 純正の操作は、従来の保存構造と操作制約を確認し、同じ変数の SHOW COUNT と SHOW が揃った場合のみ。表示専用の LABELS IN は同一区間内のラベルを延べ数で集計する。記録・キー・他窓の入力には権限を追加しない。
- 同時刻の境界や存在しない負の開始位置を別の場面に振り替えない。逆順、負の単独指定、条件を追加した未確認の形式は対象外。TemporalMovies で合成ファイルの直接読込・作業コピー再開・クリック・ラベルモードを確認する。

### 最終場面終了後の抽出

[Hudl Show All Events](https://support.hudl.com/s/article/show-all-events?language=en_US&topic=Common_Workflows_Scripting) の例に従い、行とラベルを指定した END と LIMIT -1,1、正の秒数を足す上限、対象ラベル2つの OR と除外行、SHOW COUNT と SHOW を一つの式として読む。最後の該当場面の終了より後に開始し、上限より前に終了した区間を1回ずつ数える。両端に接する区間は含めない。

Report と映像は同じタイムラインの同じ元区間を使う。純正形式のクリックは従来の保存構造と操作条件を満たすボタンだけに限定する。基準場面がない、最終開始時刻が同じ、ID が重複する等の場合は再生しない。新たなキーや記録操作を許可しない。合成書庫で直接読込、作業コピー再開、別窓のクリック時の再評価を検査する。純正アプリでの実測は未実施。

### 時間の表示と同じ場面の再生

[Calculate Time & Length](https://support.hudl.com/s/article/calculate-time-length?language=en_US&topic=Common_Workflows_Scripting) の4操作を対象とする。従来の Report の計算に加え、既知の raw 1.0.1 の操作条件を満たすボタンで、保存された出力表示が有効なら、指定行の合計をタイマー、秒数、丸めた秒数として表示する。丸める前の同じ行を最後に SHOW する4番目の形式でだけ、クリックにより元映像を開く。記録中やラベルモードで再生しない。ID 重複、区間異常、別行の指定、単独の秒数表示、別の操作種別にはこの操作を与えない。

[Range の例1](https://support.hudl.com/s/article/range-sportscode?topic=Glossary) は開始時刻が指定秒数より後の確定区間を数える。終了や区間長で判定しない。読み取り専用の表示式に限定する。NativeDurationReport とコントローラーの試験で合成原本・保存後の作業コピー・元の秒数・クリックを照合する。本人原本での再実行と純正実機の表示比較は未実施。

### 記録窓の系列表示、集計先の分離、窓をまたぐ状態条件

|受入条件と資料|実行できる範囲と確認先|未同定の境界と必要な証拠|
|---|---|---|
|[CHART](https://support.hudl.com/s/article/chart?language=en_US) と[前半・後半の時間割合](https://support.hudl.com/s/article/calculate-possession-chart?language=en_US&topic=Common_Workflows_Scripting)|全行を解決できる式で、出力表示が明示された純正由来のボタンに系列順、色、件数または割合を表示する。主窓で計算し、独立窓には数値だけを渡す。分母ゼロで古い数値を消す。NativeDurationReport、codingPanelWindow。|保存された chart オブジェクトだけでは系列や図種を決めない。式のない図の種類、色、座標原点、点の形には同世代の Inspector で一項目だけ変えた保存対照が必要。|
|[Heat Map](https://support.hudl.com/s/article/create-a-heat-map) と CHART の映像引数|作業コピーで軸を明示した件数系列についても、試合をまたぐ集計からセル、参照先、元区間へ進める。ReportPool で同一 ID、映像なし、複数値の除外、座標上限、再生上限を検査。|複数試合の選択画面は本製品の操作。原点の自動判定、割合からの映像生成は行わない。|
|[STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window) の明示した二値条件|同じ窓・保存名のオンとオフを別々の括弧で分け、各枝が別の条件も検査する式を扱う。変数と直接参照は評価ごとに同じ状態を読む。groupedWindow で全組合せと重複出力の拒否を検査。|同名窓、閉窓、欠けた状態、同一経路の矛盾、同じ対象への競合出力は解決しない。同名窓を入れ替えた結果と、遅延中のシーク・停止・同時発火の順序記録が必要。|
|[Button Types](https://support.hudl.com/s/article/button-types-sportscode) の Action・Inactive とリンク|既存の確認済み条件式、選択肢、参照、リンク照合の制約を維持。系列出力はキー、クリック記録、別窓の状態信号にならない。|番号だけの Toggle、Make Movie、ラベル書込には、同じ保存世代で役割だけを切り替えたときの欄の差と実操作の対照が必要。|

これらの検査には合成アーカイブと作業コピーを使う。過去の本人原本の結果、純正アプリとの比較、物理キーや日本語 IME は別々に記録する。

### グラフの表示変更と記録の独立性

[CHART](https://support.hudl.com/s/article/chart?language=en_US) の系列、色、任意の映像引数と、[前後半の割合の例](https://support.hudl.com/s/article/calculate-possession-chart?language=en_US&topic=Common_Workflows_Scripting) の積み上げ表示を区別する。数式が同じでも、グラフ形式や軸の保存番号は決まらない。

|確認する操作|適用する条件|検査と境界|
|---|---|---|
|Report で試算し図種と軸名を変更|表示と試算の両方で現在の文書を原本と照合。表示指定だけを照合対象から外し、式、純正属性、リンク、ID を残す|importDraft と nativeLinks/contract。通常の表示指定は形式4、軸付きは8、作業用キー併用は11。原本が読めない場合は保存済みの照合情報だけで連動を許可しない|
|排他関係にあるコードの時間割合をコードとラベル両画面で読む|検証済みの同じ文書で出力表示を明示した非操作ボタン。ラベル画面には解決できた系列だけを渡す|NativeDurationReport、nativeLinks/contract。別文書の照合結果を拒否し、記録経路・自動付与・状態信号を追加しない|
|作業文書の図種を再表示|明示した横棒・縦棒・積み上げ横棒・積み上げ縦棒・円・ドーナツ。系列順と色と表示単位を Report と共有|グループ別・座標別は Report で確認。式から純正の図種や原点を推定しない。検査は自作した保存形式の標本で、純正アプリの実測と本人ファイルの再試験は未実施|

### 原本を開き、局面と期間を選んで記録する

[Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US&topic=Common_Workflows_Scripting) の時点・件数・名前参照、[STATE](https://support.hudl.com/s/article/state?language=en_US) の状態判定と [Rename a Label Group](https://support.hudl.com/s/article/rename-label-group?topic=Common_Workflows_Scripting) のグループ変更が操作の根拠。保存値との対応は読込側の限定条件であり、純正アプリで同一操作を比較した結果ではない。

|操作|保存情報と実行条件|匿名の合成試験と保留事項|
|---|---|---|
|期間を選び、記録中のコードに値とグループを付ける|原本と照合した 1.0.1 のうち、別の付与式で役割を確認できる Toggle の一意な ID と明示的なオン条件、独立したラベルの文字列指定に限定。グループだけ変更する式は元の値を維持|nativeLinks/contract の phases と compactPhases。期間だけオン、受取先が全拒否、複数条件成立ではキーを取得しない。最後に開始した場合のみ許可するコードは、後続の記録を終了しても許可を復活させない。useEnhancedCodePanelController で別窓の古い記録状態を拒否|
|排他切替後も局面別に連番を付ける|照合済みの排他関係で有効なコードが一意の場合に名前と件数を解決。最新の境界以降の件数に 1 を加算。未使用の中間計算がない短縮式も同じ参照関係を要求|境界 2・12 秒、事象 5・8・14 秒なら次番号は 2。作業コピーの表示名変更後も元の ID で再解決。未確認の競合順は使わない|
|ラベル画面で割合とグラフを確認|照合済みの表示専用出力を共用。操作権限とキーは引き継がない|純正の図種、軸、原点の復元には同一世代で設定を一つずつ変えた保存対照と画面が必要。重名窓と同時刻の遅延命令は、窓の前後関係・時計と実際の実行順を記録した対照が必要|

### 原本の排他コードを記録・表示・集計から同時に使う

次版の判定は操作単位で行う。以下は自作したバイナリ書庫で照合する範囲。公式の操作説明は保存番号の仕様書ではない。既存の実文書監査と、純正アプリでの比較も別の検査として扱う。

|利用者の操作|読込・実行条件と検査|未確認事項と最小の照合方法|
|---|---|---|
|Code を切り替え、同じ Code の名前を表示する Label を使う|[Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US) の名前参照。照合済み raw 1.0.1 の排他端点はリンクから列挙。名前・状態を読む独立ラベルは端点に含めず、従来の直接評価で処理する。sideSelection では独立した自動付与式がなくてもクリック可|未知の端点、書込側のコードを読取側と見なさない。排他以外を含む観測には同一世代の混合リンクと切替時の状態遷移が必要|
|Action で期間を選び、局面と期間の両条件でグループと値を変更する|[STATE](https://support.hudl.com/s/article/state?language=en_US) の AND・OR とグループ変更、[BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?topic=Glossary) を組み合わせる。独立した観測式で確認済みの切替と、重複のない固定コード名が対象。全ての書込経路に切替の肯定条件が必要。条件の違うグループと値を合成しない|自己装飾だけで Toggle と扱わない。未知の Toggle と Make Movie は同じボタンの動作設定だけを変更した前後のファイルと Inspector 表示が必要|
|記録せずに選択状態を読む|[BUTTON STATE](https://support.hudl.com/s/article/button-state-sportscode) と SHOW。出力表示が明示された非操作面で一意な ID の真偽を表示。式は単一の読取または一時変数経由に限定。未解決を 0 と表示しない|表示だけでは Inactive の自動付与を有効にしない。保存上の役割と実際の付与先、同一の追跡 ID を使った二度目の結果を対照する|
|ラベルを付け、キー変更・解除・復元、再開|phases / compactPhases。閉じた条件、拒否、別窓からの古い入力は無効。作業コピーの表示名・キー変更を許容し、式変更後は再照合を拒否。自動ラベル、区間、期間割合、Report の系列を同時に確認|実際のキーボードと日本語変換中のフォーカス移動、純正での同時書込み順は実機照合が必要|
|Chart の設定と別試合の根拠再生|系列・割合・読めた範囲の座標と作業コピーの表示指定を分離。元試合、タイムライン、区間の組から再生。前記グラフの受入条件を適用|図種、原点、軸、系列順は同じデータで設定を一つだけ変えた保存対照と、両端の既知の点の描画が必要|
|複数窓とタイマーを併用|一意に特定した窓と記録単位の期限のみ。別窓の操作は現在の文書と記録状態を再照合|同名窓の前後を入れ替えた参照結果、同時刻に手動停止と遅延命令を重ねた際の区間 ID と時刻が必要。優先順を仮定しない|

連続入力の確認では、別窓の同一の記録状態から異なるグループのラベルを順番に送る。グループ選択だけを変更しても記録の照合情報を更新せず、次のキーを受け取る。区間の開始・終了、期限の延長、グループのない値の変更、切替状態の変更後は古い入力を引き継がない。

### Inspector でボタンを整えてから記録を再開する

[位置固定](https://support.hudl.com/s/article/lock-position-of-a-button-sportscode)、[サイズ変更](https://support.hudl.com/s/article/resize-buttons-sportscode)、[背景色](https://support.hudl.com/s/article/change-button-color-sportscode?language=en_US&topic=Button_Appearance)、[枠線の色](https://support.hudl.com/s/article/change-button-stroke-color-sportscode?language=en_US&topic=Button_Appearance) の操作を対象とする。固定は位置に適用する。自作・読込済みのどちらも、編集時に作業文書の固定を切り替えられる。読取不能な固定値は解除しない。

| 利用者の操作 | 照合と検査 |
| --- | --- |
| ボタンを作成し、配置を固定して選択移動・サイズ変更 | 固定したボタンを起点にほかのボタンを動かさない。未固定のボタンを起点にした場合は固定位置を保つ。クイックサイズは幅と高さを一緒に更新する。 |
| 純正由来の排他端点で配置・外観を編集し、取り消し・やり直し | 原本の描画座標を初回編集時に保持し、編集画面と履歴が同じ設定を使う。作業文書の表示設定は原本由来の色参照や実行許可を変えない。位置固定と外観の初期化は独立。 |
| ボタンIDやスクリプトを編集してから Code に戻る | 原本との不一致は Inspector で警告し、元の ID・式との再照合まで純正リンクの自動解釈を停止。未対応の式に実行権を与えない。 |
| ファイルメニューから開き、編集保存後に別プロセスで同じ原本を開く | 自作の圧縮書庫で表示・サイズ・枠線・種類マークの復元と、割当キーによる開始、相手ボタンのクリックによる排他交代、キーによる終了を Linux Electron で確認。生の属性・リンク・スクリプトと初期座標を照合する。旧文書の座標不一致を読込時に自動補正しない。 |

検査は作業コピーへの一方向の保存を対象とする。純正形式への書き戻し、純正アプリでの同一描画、実キーボードと日本語変換中の操作は別途確認が必要。図種や役割の未同定番号は表示編集によって解釈しない。

### 純正ファイルに作業用ボタンを追加して再開する

Hudl の [Edit モード](https://support.hudl.com/s/article/edit-mode-sportscode?language=en_US)、[ボタンの複製](https://support.hudl.com/s/article/copy-buttons-in-code-window-sportscode?language=en_US)、[キー割当](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US) を操作の基準にする。以下の保存・分離方法は Sportaglytics の仕様。純正ファイルを変更せず、管理下の STCW に保存する。

|操作|期待結果と判定箇所|
|---|---|
|原本を開き、空きのない画面にコードとラベルを追加|末尾の作業領域を縦に拡張する。原本のボタン順と元のキャンバス高を使って原本を照合する。保存した高さだけで実行を許可しない。importDraft.test と nativeLinks/contract.test で再開と不一致を確認する。|
|作業用コードの開始前・終了後の秒数を調整|Inspector の 0.1 秒刻みの値を整数に切り捨てない。純正の保存秒数は変更しない。|
|作業用コードの複製・削除・取り消し|複製には新しい ID を発行し、キーと参照 ID は引き継がない。複数選択では選択内のリンクだけを複製する。削除は関連する作業用リンクを一緒に取り除く。Inspector とキャンバスで履歴を共有する。|
|作業用ラベルの対象を限定し、リンクを設定・変更・解除|リンクのないラベルで「リンク済みのコードだけに付ける」を選び、リンク設定から付与先を選ぶ。付与のみと付与後の停止を切り替えられる。最後の対象を解除・削除しても限定を維持する。codeWindowLinks.test で対象の消失と再指定を確認する。|
|原本の切替と追加コードの同時記録|純正の切替で発生する連動ラベルは追加コードへ流さない。追加コードのラベルや終了期限は元の記録処理が保持する。合成書庫で切替前後の区間とラベルを比較する。|

#### P0-02a　追加したボタンだけで局面と結果を記録する

[起動](https://support.hudl.com/s/article/create-an-activation-link-sportscode)は手動で押す側から対象へ向け、[停止](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)も向きを区別する。[排他](https://support.hudl.com/s/article/create-an-exclusive-link-sportscode)は1本で両方向に働く。以下はこれらを組み合わせる STCW の動作で、純正の未同定の値や命令の優先順を定義しない。

1. 「編集」で作業用のコードとラベルを追加する。狭い窓では幅44以上なら新しいボタンの幅だけを窓に合わせる。局面から補助コードへ起動、局面と休止に排他を設定する。片方向で終了させる場合は局面から休止に停止を設定する。
2. 補助コードから開始ラベルを指定し、別の結果ラベルを補助コードに限定して「付与して停止」を選ぶ。開始ラベルと付与先の設定順は問わない。リンク変更後のキー操作は Inspector 内で受ける。
3. 「別名保存」後、単独 STCW の「コード」で局面を開始する。記録先 ID と行名、ラベルの値とグループ、停止対象を確認してから同じ映像時刻で切り替える。すでに記録中の補助コードは開始し直さない。付与を拒否する行や期限済みの行を、別の行への付与成功で閉じない。
4. 結果ラベルから「付与後に起動」を選ぶと、実際に付与できた場合に限り別の手動コードを1つ起動できる。独立した相手だけを ID で事前確認する。別 ID が同じ行を記録中なら操作全体を拒否する。起動先が既に記録中ならその区間を保持する。付与先を削除しても全体付与に戻らない。旧式の `activate` は変更しない。
5. 開始先と停止先の重複、連鎖起動、起動先の終了時ラベル、複数の起動元からの競合書き込み、原本との交差は許可しない。既存の固定長マーカーと旧式の終了時コピーはそれぞれ従来の規則で判定する。
6. 収録中も初期値は再生位置。位置を動かしている間とネイティブのシーク確定前は、作業用起動リンクの連動範囲への入力を止める。別窓からの操作は表示した文書・時計・記録状態の組に結び付ける。取消後に同じボタンで同じ時刻から記録を始めても、前の結果入力で次の区間へ進めない。ドラッグを伴わない位置変更でも以前の指示を破棄する。通常の時刻進行だけでは指示を失効させない。
7. Capture を明示選択した場合は再生位置の移動中も有効な収録時刻で記録する。入力切断後は再生位置へ自動で切り替えず、最後に確認できた収録時刻で確定する。収録時計の選択を解除してから、復帰した入力で明示的に選択し直す。窓の操作を照合する一時 ID は STCW に保存しない。

対象は原本照合済みのリンク付き文書に新たに追加した共有の通常コードとラベル、追加ボタン同士の明示的なリンク。元の ID・記録設定・保存順・リンクは引き続き照合する。追加コードの名称が原本ボタンと同じ場合や、スクリプト・参照 ID・排他グループなどの分離を確認できない場合は純正リンクの自動解釈を停止する。旧混在ファイルの自動昇格、別名保存した単独ファイルへの原本照合の継承、純正リンク自体の変換・再配線には使用しない。

### 原本のリンクを管理中の STCW で変更する

[Hudl のリンク操作例](https://support.hudl.com/s/article/links-code-action-buttons?language=en_US) は開始と停止の向きの参考にした。保存番号はこの資料から確定できない。以下は既存の照合済みプロファイルに対する Sportaglytics の作業用設定で、純正形式の書き換えや純正アプリの実測を含まない。

| 操作 | 判定条件 |
| --- | --- |
| 原本から開き、編集 → ボタン Inspector → リンク設定 | 元の参照方向、保存値、原本の解釈と作業用設定を区別する。同じ辺をどちらの端から編集しても向きは変わらない。 |
| 既存のコード間リンクを起動・停止・排他に変更 | 起動と停止は起点から終点へ作用する。排他は辺を増やさず、どちらを押しても相手を終了する。クリックと割当キーは同じ記録処理を通る。 |
| 解除・再設定・復元 | 解除は当該辺の効果だけを外す。両端は引き続き原本照合の対象。ラベル終点には起動と解除だけを許し、停止前後の設定を保つ。循環や起動と停止の矛盾は適用しない。 |
| 保存して原本を開き直す | 変更がある間だけ STCW v12 に辺の参照、元の両端と種類、作業用の効果を別に保存する。原本と元の辺を毎回照合し、全変更を戻したら既存の版選択に戻る。単独コピーは照合済みとして扱わない。 |
| 作業用コードを追加 | 追加領域との交差リンク、ID・名称の衝突は拒否。作業用設定がある間は原本ボタンを削除できない。 |

記録中、読み取り専用、未照合、未知の辺・役割、スクリプトを含む文書は変更対象外。逆方向の別辺や圧縮形式のラベル限定・解除を含む連結部分も対象外。元の端点の付け替えは行わない。検査は nativeLinks/contract.test と importDraft.test の合成対照を使う。

### 選択した保存済み試合を FROM の根拠まで確認する

[FROM の用例](https://support.hudl.com/s/article/from-sportscode?topic=Glossary) に基づく行とラベルの件数を、[複数映像と元の場面を確認する操作](https://www.hudl.com/blog/charts-released-in-latest-version-of-hudl-sportscode) に結び付けます。以下の参照許可と欠落時の扱いは Sportaglytics の仕様です。純正の保存番号の新しい対応や、純正アプリでの比較結果を示すものではありません。

1. Report の「別の試合を選択（複数可）」またはフォルダー参照で、保存済みの .SCVideo、.stpkg を選びます。「試合別の件数を比較」から「試合ごとに適用する条件」を選びます。通常のプレイヤーから開いた試合の FROM は従来どおり件数だけです。
2. 例えば次の自作式では、各試合で指定した二つのタイムラインが両方とも一意に選択されている場合だけ件数を合算します。ALL TIMELINES では各試合の全タイムラインが必要です。別の試合で欠落を補ったり、一部を暗黙に除外したりしません。OPEN、NOT OPEN には参照中の試合を使いません。

```text
$r = BUTTON NAME "source_row"
SHOW COUNT "Result":"Won" FROM "First", "Second" WHERE ROW = $r
```

3. 行名は Code、ラベル名は Label の解決可能な識別子だけを使えます。表示名を変えても同じ ID を引き、名前を命令として展開しません。件数は区間単位で、同名ラベルの個数やカメラの台数では増えません。複数条件の組が曖昧なら合算しません。
4. 各行または合計から元の試合、タイムライン、区間 ID、時刻に戻って再生できます。媒体がない行は集計のみです。STCW へ別名保存して開き直した場合は参照先の選択をやり直します。式にファイルを開く権限や記録権限はありません。

### 行と時刻を条件にした直近の元映像

[ROW の Format と Example](https://support.hudl.com/s/article/row-sportscode?language=en_US) の位置と名前を区別し、[Show All Events](https://support.hudl.com/s/article/show-all-events?language=en_US) の同一集合に対する件数と再生を、既存の LIMIT に組み合わせる。

```text
$s = instances where row = 3 and start time > 3 limit -2,1
show count $s
show $s
```

空行を含む3行目の開始秒が 3、7、12 なら該当するのは 7 秒の1件。再生もこの区間 ID と終了時刻を維持する。行名を除く場合は `row != "A"` とする。除外対象行がない場合、元の行順が不明な場合や抽出境界の同着は選ばない。完全な保存式と対象となる操作を確認できるときだけ再生を許可し、表示式に入力や記録の権限を与えない。TemporalMovies の合成保存データと STCW 再読込で照合する。例の組み合わせ自体は自作で、純正アプリとの比較は未実施。

引き続き、同じ版で1設定だけを変えた対照が必要。Toggle と Make Movie と表示専用で同じ式を保存したボタンの役割・押下結果、同じ系列を別図種にして四隅を指定した軸・座標と出力、同名2窓の前面順を替えた参照先、同時刻の開始と停止を入れ替えた最終状態と区間列を照合する。判別できない値や競合順はこの例で補わない。

### 記録から共有までの判定範囲（0.46.0）

- 操作1〜32の「直接」の条件は引き続き適用する。5モードの入力先、録画済み・ライブ・追いかけ・別窓の時計、起動・停止・双方向排他と作業用編集は [P0-01〜05](analysis-acceptance.md) で判定。対応済みの設定を持つ窓が対象。原本コピーの過去の試験は今回の実機比較には数えない。
- [BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode) で一意に読める Code 名を ROW 条件に使う場合も、同じ集合を SHOW COUNT と SHOW で指定すれば件数と映像を照合する。上例の前に `$r = BUTTON NAME "source"` を置き、行条件を `row != $r` に替え、source の名前が A なら A 以外の行から抽出。欠落した ID、使われない変数、件数と映像の変数が異なる式は採用しない。Action の種類を式から推定しない。
- 集計からの元映像、別試合の選択、参照保存と共有は [P0-06〜08f](analysis-acceptance.md) で判定。3視点は再起動後の比較と順次結合の両方を合成で検証。4〜8視点の実機負荷、物理キー・日本語変換、長時間収録の安定性は実機確認が必要。任意の外部素材の持ち出しと純正ファイルへの書き戻しは範囲外。
- 上記の純正対照に加え、同じ条件式を Inactive 表示用と自動付与用の双方で保存した設定と、真偽切替時に記録された行・ラベル・回数が必要。複数出力は同時成立時の表示、遅延命令は同時刻に反対の命令を与えた場合の区間 ID と終了時刻が必要。証拠のない操作を許可しない。
