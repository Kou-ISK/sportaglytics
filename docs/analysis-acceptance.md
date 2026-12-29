# 試合を開いてから映像を共有するまでの受入条件

[互換契約](code-window-contract.md)と[操作別の判定](sportscode-code-window-operations.md)の最上位の完了条件。対象は保存済み Sportscode 文書から Sportaglytics への一方向の利用。**同じ分析者が同じ試合を再開しても、記録、集計の分母・分子、根拠映像、共有先に出した場面が一致する**ことを確認する。以下の P0 はすべて必須。旧版での成功、命令の認識件数、単独の合成試験だけでは完了しない。

## 証拠の読み方

- 仕様は [Hudl のボタン種別](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)、[モード](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US)、[Code](https://support.hudl.com/s/article/code-mode-sportscode?language=en_US)、[変更履歴](https://www.hudl.com/releases/sportscode)と各表の原典。UI 機能の説明と保存番号の意味は別に照合する。
- 「合成」は匿名の自作ファイルを製品で操作した証拠。自動キー、合成の変換イベント、仮想収録入力を含む。「実文書」は許可された原本のローカルコピー限定。構造を読む静的監査と、アプリで操作して結果を読む検査を区別する。「純正対照」は同世代の純正アプリで同入力の結果を取った場合に限る。今回は純正対照なし。
- 実装、対象試験、固定ロックの正式品質・両 OS、develop 統合、署名済み配布物、公開を独立に記録する。検証ごとに head、統合予定と実際の tree、run/job、失敗工程、除外を残す。変更後に旧結果を移さない。割当前取消・未実施・未同定を合格に含めない。
- 案件固有の名前、キー、件数、パスで動きを分岐しない。原本・個人の映像・未公開の式は同梱しない。純正への書き戻し、純正 UI の外観複製、商用クラウドとの接続は対象外。

## P0 業務受入表

合成試合は同名の行と同じ区間 ID を持つ別試合、時差付き二アングル、分割映像と空白、別タイムラインを含める。先に期待区間と正解フレームを決める。試験欄のスクリプトは scripts/ 配下の実行経路またはその構成要素。個別のテスト名は業務全体の合格を意味しない。

|ID・操作|記録と判定条件|現行の実装・検証経路・対象変更|未達または失敗条件|
|---|---|---|---|
|P0-01 ファイルを開く|メニューと Finder の冷起動・起動中で .CWcode2SC、.SCVideo、.SCTimeline を開く。手動で変換・再割当しない。複数映像の順、基準時刻、タイムラインとボタン ID を照合。全原本の読込前後・終了後ハッシュが一致|[形式別手順](package-compatibility.md)、#657、#693。e2e-sportscode-native-import、e2e-scvideo-standalone、e2e-native-working-path|版違い、破損、外部参照、リンク経由の逸脱、映像欠落を個別に警告。無断読込・暗黙の別映像・失敗後の空保存は不可。本人の複数映像試合をこの版で未照合|
|P0-02 編集して再開|Edit の Inspector で作成、複製、配置、位置固定、書式・画像、グループ・値、キー変更・解除・復元。リンクのあるボタンを改名し、保存、終了、別プロセスで STCW と原本を再開する|#657、#693。e2e-label-mode-removal、e2e-native-batch-names、e2e-native-window-settings。確認済みの原本リンク編集は作業コピーに限定|ID と式、元の属性、画像、未解釈情報を保持。複製への権限移譲、欠損辺から単独記録、再開で復元できない設定は不合格。混在文書の追加・編集には制限あり|
|P0-03 時間を合わせる|録画済み・追いかけ・Capture で同じ操作列を実行し、映像時計上の開始終了を比較。個別 Lead 優先、明示した窓既定 0 と欠落、Lag 再押下、固定長、手動トグル、同時記録、全終了・除外、取消と強制停止を区別|#657、#691。e2e-native-button-timing、e2e-live-capture、e2e-multi-clip-playback。32:9 と 16:9、分割境界・空白・逆再生・速度・フレーム移動・シーク・再開、出力画素と音声を照合|誤った時計の流用、音声欠落、非シーク待ちを隠さない。旧版でも長時間待ちを観測。短時間成功で解消扱いしない|
|P0-04 記録し訂正|Code と Label を切替。クリックと割当キーで A開始→B開始→A開始と操作。排他は一辺で双方向、起動・停止は指定方向だけ。開始前後のラベル、対象限定、最後の対象、拒否、連鎖、循環、同時イベントを照合。行・区間・ラベル・ノートを訂正し Undo、再度保存|#657、#681、#682、#693。e2e-native-possession、e2e-native-zone-labels、e2e-label-mode-removal。原本からの推論範囲は[保存形状](code-window-contract.md#保存形状とリンクの判別範囲)に限定|全対象拒否なら別区間に付けない。区間の重複、同じ値の別群の変更、未知辺の通過は不可。保存世代を越えた方向・競合は未確定|
|P0-05 ボタンと窓|Inactive 単体で区間を作らない。Action の Toggle で状態、Make Movie で指定場面を確認。Chart から系列別の元映像へ移る。別窓で同名ボタンと同じキーを使い、Space・IME・入力欄の抑止、別窓終了後の復帰を確認|#662、#665、#668、#669、#681、#693。e2e-paired-recording、e2e-native-writer-choice、e2e-native-push-clock、e2e-report-metrics。STCW 明示役割と読取専用表示式は区別|型番号単独で操作を許可しない。純正 Action・Inactive の一般識別、Chart の原点・全系列と外観、同名窓の暗黙選択、遅延競合、物理キー・実 IME は未確定|
|P0-06 数値から映像へ|既知結果だけを分母とする Report で勝1・負1・未判定1は 1/2。[Matrix](https://support.hudl.com/s/article/use-the-matrix-basics-sportscode?language=en_US) の行は3、勝セルは1で、分子と同じ元区間・開始終了・映像を開く。2アングルでも倍にしない|#662、#676、#692、#693。ReportPool.test.tsx、e2e-matrix-playlist、e2e-report-return。複数試合は 6/8 と 1/4 で 7/12。件数とラベル延べ数を分ける|割合の平均、分母ゼロの値捏造、異なる試合の時刻比較、交差部分の架空クリップ、誤った分母の映像は不可|
|P0-07 過去試合を探す|[参照先選択](https://support.hudl.com/s/article/custom-source-selection-sportscode)に沿いローカルのフォルダー直下または選択した試合を参照。4タイムライン中2件で保存済み式、行とラベル群、ノート、AND・OR・除外を比較し、絞り直す前後に選んだ場面を順に再生|#693 と #694。e2e-report-packages、ReportFind.test.tsx。Report 内で Find の検索器を共有。試合・タイムライン・区間の組で原映像を特定|取消は選択維持、対象変更は選択破棄。重複 ID、壊れた時刻で部分合格しない。映像なしは集計のみ。参照中の外部文書を編集・上書きしない|
|P0-08 整理し共有|現在のタイムラインの Find、Matrix から対象を Playlist へ送り、保存して再開。Organizer の順序、アングル、音声、注釈、書き出した MP4 の冒頭・境界・末尾を再生照合。別の同名試合が変更されていないこと|既存と #691。e2e-ux-review、e2e-playlist-references-angles、e2e-organizer-overlay-pixels、e2e-export-menu|外部試合の転送は #694 で取消、承認、参照保存、再開を照合。混在素材の結合は e2e-report-playlist で再開後に実出力を検査する。異なる試合から2秒ずつ選ぶと計4秒。青の無音、赤の音声、黒の無音、緑の別音声をこの順に再現し、映像と音声の開始・終了を個別に照合。未承認のパスを保存しない。純正分割映像や3アングル以上の一括転送、外部試合の全形式の共有は未達|
|P0-09 旧版と配布|旧 STPKG・STCW、旧タイムライン・設定・キーを隔離更新後に再開。Windows インストール後と Mac 署名公証済みイメージで実操作。既存の終了、起動、待ち、表示比率、時間上限を維持|#691 とその main 昇格 PR、既存 release.yml。署名前44・署名版44、旧版更新、Finder、両 OS 成果物と対応ソース、SHA-256、公開後の実ダウンロードと Homebrew の版・ハッシュまで照合|一つでも欠落、棄却、途中終了ならその配布物は未合格。次版の develop 検査と先行 main の配布試験を相互に代用しない|

## スクリプトの判定

[公開索引90項目と原典](sportscode-acceptance.md#公式用語集と実行範囲)の語を次の操作に紐付ける。[32項目の例](sportscode-code-window-operations.md)は部分集合。引数・戻り値を含む**式全体**を解釈し、参照先・入力型・出力先を検証してから許可した処理だけを適用する。複数行の一部だけを実行して成功としない。以下の「未確定」は純正処理系での対照が必要な範囲。

|操作と対象|入力から結果への順序・正常例|境界・競合・異常|
|---|---|---|
|P0-02/05 参照|BUTTON、@BUTTON_ID、BUTTON NAME、CODE、CODE ID、$THIS_BUTTON、$BUTTON_ID。窓と保存 ID または名前を解決し、自分の名前・識別子・文字列・確定した出力を区別|循環、重複、未設定、同名・別 ID は別々に検査。改名で ID の辺を付け替えない|
|P0-04/05 条件|BUTTON STATE、STATE、IN WINDOW、STATE IN WINDOW。対象窓を絞って状態を 0/1 で比較。IF、AND、OR、NOT で確定した分岐だけ評価、EXIT 以降の書込みを止める|不明を偽にしない。否定の任意の作用域、同名窓を暗黙に選ぶ順序は未確定|
|P0-04 ラベル|ADD LABEL、ADD LABEL_IN_GROUP、"group":"label"。文字列または既知 ID を群・値に解決し対象区間へ適用。RENAME、RENAME GROUP は表示名と群の変更を区別|拒否、未解決参照、別の記録先で誤付与しない。複数代入の任意の優先順は未確定|
|P0-03/05 連動|PUSH BUTTON DOWN、PUSH BUTTON UP とそれぞれの WITH DELAY。対象と方向を決め、秒指定の後で同じ文書・受け手かを検査|窓破棄、シーク、録画終了、再押下と遅延の同着を検査。競合の純正順は未確定|
|P0-05 表示|SHOW の文字・数・場面集合を区別。BUTTON COLOR、OUTPUT COLOR、TEXT COLOR、BUTTON OPACITY と MOVE BUTTON BACK/FRONT は表示対象に作用|パレット未解決、複数の色出力・順序依存、透明状態での操作は一律に許可しない|
|P0-06 件数|COUNT、GROUP、INSTANCES、ROW、WHERE、Row_Name。行名または確認済み行番号と条件から集合、件数、根拠 ID を生成。LABEL、LABEL IN、LABELS、LABELS IN はラベル延べ数も区別|"group"."label" と LABEL IN GROUP は同一ラベルの組。空集合、同値別群、重複、欠落行を照合|
|P0-06/07 時計|START TIME、END TIME、TIME、START、END、LENGTH、Range。秒と長さを区別し、対象行の最終終了後の開区間等を選ぶ。INSTANCE[X] は正負の位置、LIMIT は範囲、INDEX OF は先頭一致の位置|空、端点、逆順、同着、順序なし、対象なしを検査。位置や秒を試合間で足さない|
|P0-06/07 集合|OVERLAP、UNIQUE は指定側の元区間を選択。OVERLAP_LENGTH は二重以上の区間の和の秒数。OPEN、NOT OPEN、FROM は開いた試合の対象タイムラインを解決|[0,10]、[2,8]、[4,6] で重複長6。端点接触時の抽出は純正未確定。別試合の同名行や時刻を混ぜない|
|P0-06 数値・グラフ|NUMBER は対応する数値名の式、ABS、CEILING、FLOOR、ROUND は対応する数値演算。DECIMAL の桁付き文字列と TIMER、TIMER 2 の書式を分ける。CHART は系列の値と根拠を対応付ける|型違い、分母0、負数の未確認書式、未知の系列と座標原点で誤表示・誤再生しない|
|未対応と対象外|HH:MM:SS、NUMBER COUNT、STRING、UNIQUE STRING、IN は一般変換・比較・暗黙参照が未確認。LARGE、RANK、SMALL、SUM、UNIQUE RANK、INDEX、LOOKUP、CELL、CELL_STRING、$COLUMN、$ROW、SEND、SEND BUTTON COLOR、SEND TEXT COLOR、名前付き PUSH BUTTON は統計窓等の別契約。Text Commands は見出し|同音の命令で置き換えない。受け手の種類、引数と結果、正常・異常の原典例が揃うまでコード窓から実行しない|

## 合格を止める場合と必要な対照

1. 原本の役割・原点・図種は保存世代とクラスを揃え、同じ文書で設定を一つだけ変えた前後と、対応する Inspector・出力を照合する。複数役割に共通する chart 属性、番号の頻度や見た目だけで決めない。
2. 同名窓は開く順と前面を逆にした二条件、命令競合は同時刻と前後の三条件で、記録先 ID・結果・時刻を照合する。既知プロファイルのリンク実行は原本構造と公開操作からの推論。過去の実文書コピー10件・45割当・依存式1件・拒否50件の証拠を今回の再検査とは数えない。
3. 実機では物理 Space、割当キー、日本語変換の開始・候補選択・確定・解除を窓ごとに確認する。実時間の収録と追いかけは音声有無、区間確定、復旧、非シーク待ちとバッファ境界を残す。既存の長時間待ちと新規回帰を分ける。
4. 先行版の起動・再開と配布判定は次版から分離。次版は #692 を develop 89d01d85、#693 を b13d0cb1、#694 を 9532625c に統合。これらは正式品質・Mac・Windows 合格。保存後の混在素材の MP4 検査は別の検査対象。正式結果は各 PR の head と Actions 記録を突き合わせる。純正対照未実施の状態で全互換を表示しない。
