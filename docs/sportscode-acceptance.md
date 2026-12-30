# Sportscode 互換の受入条件

[試合を開いてから映像を共有するまでの P0 受入表](analysis-acceptance.md)で業務全体を判定する。下記の操作例と版別の試験は個別の根拠として使う。

> [直接読込と実行検査の対応範囲](code-window-contract.md#コードウィンドウの対応範囲)を参照。以下の過去の未分類数や A〜D 区分は当時の静的監査・比較課題を示す。現在の操作成功数とは別に扱う。

対象ファイルを渡したときの挙動と、Sportaglytics が保存したコピーの挙動を別々に記録する。PR では、アプリ版、OS、入口、用いた合成データ、期待値、実測値、原本の変更有無を残す。Hudl で作ったファイルの確認は許可された Mac 上で行い、私物のテンプレート・映像はそこに置いたままにする。

## リンクの設定と原本の保存値を分ける

[起動](https://support.hudl.com/s/article/create-an-activation-link-sportscode)・[停止](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)・[排他](https://support.hudl.com/s/article/create-an-exclusive-link-sportscode) のボタン操作と [タイマーの例](https://support.hudl.com/s/article/run-timer-count-instances?language=en_US) では、同じ記録先に対して異なる起点から開始と終了を指示できる。[Action を介する公式例](https://support.hudl.com/s/article/links-code-action-buttons?language=en_US) には同じ形の経路が二つある。Code から Action を起動して同じ三つの Code に向かうが、片方の Action は三つとも開始し、もう片方は三つとも停止する。中継点の入辺数・出辺数、端点の種類、向きだけでは両者を入れ替えても区別できない。リンクの表示方法も同一文書内の二種類の動作を識別できない。

判別にはこのように効果だけが異なる経路を含む一つの保存文書と、どの中継点がどちらの動作かを識別できる設定の対応が有用。原本で内外のクラス・版・端点・辺レコードを対照し、起動と停止で変わる属性を特定する。排他や付与順は別の比較が必要。[12.3.0 での編集保存後の後方互換の境界](https://www.hudl.com/releases/sportscode) からも、文書内の版番号だけで製品版や型表は復元できない。

| 対象 | 操作と合格条件 | 証拠の境界 |
| --- | --- | --- |
| 編集可能な STCW の通常コード | ドラッグで作った起動を Inspector で解除し停止として追加、起動へ変更。別の起点からの停止と排他は維持。検索から相手側へ移動し別名保存。再起動後に割当キーで開始、クリックで終了し、ラベル・区間を照合 | 合成の `scripts/e2e-link-editing.mjs`。明示的な STCW リンク。旧形式の区間コピーは変換しない |
| 純正の数値リンク | 検索と Inspector に保存順と値、同定できる相手だけを表示。線の表示変更は記録に影響しない | 動作判定には同一構造の保存標本と、各操作・発火順を対応付けた資料が必要。ウィンドウの表示値はリンクの種類を示さない |
| 原本の表示情報 | 内側の `m_linkVisibilityMode`、`m_backgroundImageFillType` は直接の整数、`m_showIPadGuides` は直接の真偽値だけを記録。旧コピー再開時も原本から再取得し、未解釈の印は残す | `importDraft.test.ts` の明示ゼロ・偽、他の値、欠落、型違いの合成アーカイブ。表示倍率や列挙値の意味は未確定。上記の編集用フィルターには適用しない |

## コードウィンドウの完了判定

対象は Sportscode からローカルで直接開いて使う操作。2026-12-21 時点の公開ヘルプと #645 の統合版（fde0ce11）を基準に、今回の追加分も含めて判定する。下表の「部分」は検証できる形に制限がある。「保留」は仕様、保存値、実測のどこかが未確定。純正形式への逆書き出しとアカウントを使うクラウド機能は対象外。

**公開の条件**は、対象とする保存世代ごとに、同じ設定の純正生成文書と期待操作を対応付け、通常の開く操作から保存再開まで原本不変で確認すること。関連付け・物理入力も実環境で別に確認する。各手順で、保存時の版、読み取りアプリと OS、操作順、期待する場面 ID・行・開始終了・グループ・値、実際の差、再起動後の状態を残す。該当する必須操作に保留がある間は完全互換の判定をしない。

| 入口・根拠 | 実装と検証の単位 | 終了に必要な残件 |
| --- | --- | --- |
| [ボタン5種類](https://support.hudl.com/s/article/button-types-sportscode?language=en_US) | Code の区間、Label の付与を実装。明示 STCW では Inactive の見出し・背景、Action Toggle の色と状態、Make Movie のクリック再生、Chart の系列・軸・ヒートマップと根拠再生に対応。純正の不明型は静的表示または既知の式の Report 確認に限定 | Inactive と参照元の識別、Action の両用途と Chart の保存型対応。棒、積み上げ棒、縦棒、積み上げ縦棒、円、ヒートマップの外観と操作は全種未照合 |
| [起動](https://support.hudl.com/s/article/create-an-activation-link-sportscode)・[停止](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)・[排他](https://support.hudl.com/s/article/create-an-exclusive-link-sportscode) | [編集で作る明示的な開始・停止・排他](sportscode-code-window-operations.md#20項目のうち今回扱う操作と残る判定)と、分類済み合成辺の方向、複数コードの切替、ラベル限定を区別。旧公開図の17辺と現在の数値分類は別 | 5割当と依存4参照。編集用 JSON と原本の端点が一致しても、内部文書版と保存クラスだけでは保存時の製品版と数値の意味を識別できない。同じ構造の原本における設定・向き・発火結果の対応が必要。押下と停止前付与の順番も確認する |
| [モード](https://support.hudl.com/s/article/code-window-modes-sportscode)・[録画設定](sportscode-timer-controls.md) | Edit、Code、Label、Report と Capture の各入口。手動、リード、固定長、再押下、遅延、取消、確定、追いかけと収録時計は個別の区間で検証 | 純正の既定時間継承、0秒、開始順と停止順が逆の最終ラベル先、時計とキャンセル境界。本人の旧警告は同一 ID で照合する |
| [キー設定](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode)・[キー操作](https://support.hudl.com/s/article/keyboard-shortcuts-sportscode) | 保存キーと表示を分離。窓別のクリック・キー、コード停止、重複、リピート、テキスト入力、模擬 IME、Space と矢印を検査 | 物理 JIS・配列差・テンキー・実 IME、本人の全割当。候補の Space / Return、アプリでの保存、その直後の Space を分ける |
| [複数アングルのキー優先順](https://support.hudl.com/s/article/enable-hotkeys-for-multi-angle-playback-sportscode) | 合成 CWcode2SC を直接開き、コードとラベルの保存キーにアングル切替を重ねる。映像・Timeline・浮動窓で記録、保存した区間・グループ・値を照合。作業文書を開き直し選択場面に適用。3窓の単体試験では一押し一操作、既存操作間の優先順、配列不一致を確認 | 実配列・実 IME、純正原本と実際の複数映像での照合は未確認。手動キーと明示コピーは従来のアプリ規則を維持 |
| [別窓の状態](https://support.hudl.com/s/article/state-in-window)・[出力](https://support.hudl.com/s/article/code-sportscode?language=en_US&topic=Glossary) | 開いた複数の記録窓の状態を合わせて判定。名前・ID・出力・確定件数を区別し、連動ラベルを開いた側へ付与。通常・追いかけ・Capture・再起動で同じ値と区間を検査 | 同じ試合で開いた記録窓4枚まで。自動探索、参照元の遠隔操作、任意の数式、純正での再評価順は未対応 |
| 保存と再開 | 合成ネイティブ文書と既存 STCW を開き、作業保存、別名保存後に別プロセスで両窓を開き直す。式と原本バイトを維持し、確定済みラベルだけを保存。実行中状態を復元しない | 本人の編集文書と正規に保存された各世代の照合、フォント・重なり、手動 Finder 入口。既定を変更しない |

### ポゼッション中のイベントを残す

`push-timing.synthetic.b64` はリポジトリの合成アーカイブから生成する。数値リンクは0件。[PUSH BUTTON DOWN](https://support.hudl.com/s/article/push-button-down-sportscode) と [UP](https://support.hudl.com/s/article/push-button-up-sportscode) の例2を使い、[タイマー設定](sportscode-timer-controls.md#自動終了するコードからラベルを付ける)と組み合わせる。次の4区間は利用者の運用上の期待値。純正アプリで同じ操作順を実測したものではない。

| 操作 | ディスク上の合格条件 |
| --- | --- |
| 別 ID の同名コードを先に単独で操作 | 手動区間だけを保存し、後続の4件と区別。ラベルなし |
| A 保持 → A PK → A ラインアウト保持 → B 獲得 | PK とラインアウトは独立した区間。B 獲得の開始時刻が A 保持の終了時刻と一致。定義にない B 保持の生成なし |
| PK を再押下、B 獲得後にラインアウトを再押下 | PK は押下の2秒前から3秒後まで。ラインアウトは0.25秒前から再押下の3秒後まで。保持側に両イベントのグループ付きラベルとグループなし2件を保存。獲得側に遡及付与なし |

`scripts/e2e-native-possession.mjs` を録画済みと収録中の既存 `--state-text` で共用する。追いかけと Capture、保存した STCW の再開後にボタンと割当キーを入れ替えて確認し、元バイトを照合する。別プロセスで Capture の4件を ID ごとに再確認する。物理入力・実 IME・純正サンプルの合格には数えない。

### 複数の記録窓から確定する

[Code と Capture](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US)、[ボタンのキー](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode)、[表示タイムラインの選択](https://support.hudl.com/s/article/change-timelines-within-a-package-sportscode) を個別の基準とする。以下の並行記録、競合の解決方法、閉じた窓の扱いは Sportaglytics で明示して選ぶ機能。Hudl の窓間優先順、同時書き込み、純正数値リンクの意味は未確認。

| 入口 | 合成データでの判定条件 | 対象外・必要な実測 |
| --- | --- | --- |
| コード → 記録窓を追加 → 別の STCW または対応する CWcode2SC | 主窓・追加窓に同じ ID、行名、キーを設定。入力した窓だけで開始。Timeline と映像からは主窓。排他切替、ラベル、取消は窓内だけ。追加窓も Code・編集・Report を切り替えられる | 記録窓同士をまたぐ開始・終了・排他、追加窓での選択場面の Label モード、5枚目以降の記録窓。5割当と4状態参照は保存世代・方向・意味が一致する純正対照が必要 |
| 同じ表示タイムライン、別試合の別タイムライン | 1〜6秒と2〜4秒を重ね、4〜8秒へ排他切替。別試合の3〜5秒を隔離。確定順で Undo/Redo、同じ ID・時刻・ラベルで再起動。合成 keyed archive は保存キーで開始し改名後の行とラベルを保存、原本バイト一致 | 非表示の記録先は次表で別に確認。純正生成ファイル・物理キー・日本語 IME は別途実機確認 |
| 追加窓を閉じる → 記録窓に戻る | 未確定の間は同一プロセスで記録を続ける。再表示後は古い窓の入力を拒否。保存中の閉じる取消で両時計を維持。録画元が変われば元の最終有効サンプルで終了 | 追いかけ2〜8秒と Capture 41〜44秒の同時記録は制御した時計の試験。実映像の同時入力、未確定状態のコールド復元は合格に含めない |

#### 追加窓が複数あるときの判定

| 操作 | 従来 | 今回の対象と検査 | 残り |
| --- | --- | --- | --- |
| コード → 記録窓を追加 → 別文書を選択 | 主窓＋追加1枚。次はその窓に戻るだけ | 主窓＋追加3枚まで。閉じた未確定の窓を含めて数える。同じパスの二重登録を防ぎ、戻る先を個別に選ぶ。合成 STCW 3枚で同じキーを押し、3枚目を閉じて再表示し、2.5〜3秒と固有ラベルを他の2区間と分けて保存。別プロセスで全行を比較（e2e-paired-recording.mjs、e2e-label-mode-removal.mjs） | セッションをまたいで窓配置や未確定区間は復元しない。非表示の同じタイムラインへの追加窓は1枚まで |
| 連動ラベルから別名の2窓の条件を同時に読む | ラベルを開いた側と別の1枚 | 参照窓2枚の状態が一致した時だけ、開いた側の区間に付与。同名4枚目は曖昧な参照を無効化。無関係な窓の操作は押下を無効化しない（CodingPanelRuntime.test.tsx） | 窓名は完全一致。参照先の再帰探索、別試合、自動での窓間リンク操作は対象外 |
| 追いかけ中に追加窓の Capture で記録 | 2窓で独立 | 主窓2〜8秒、追加窓41〜45秒と2〜7秒。記録中の1枚を閉じ、旧入力元を拒否してから新しい窓で終了（同テスト、制御時計） | 実入力機器、純正生成ファイル、物理キー・IME と両 OS の正式試験は別判定 |

保存済み文書やボタン定義に窓番号を追加しない。命令が指定した窓名と値だけを解決し、入力には試合・窓・文書の照合を使う。追加窓は同じ Code・編集・Report の画面と文書処理を使用し、他の窓のファイルパスは指定できない。窓数・保存先保護・初期モードの選択は本アプリの運用であり、純正の同時記録動作と照合した結果ではない。

#### 追加の文書を編集して使い続ける

| 操作 | 従来 | 今回の判定と検証 |
| --- | --- | --- |
| 別文書を追加 → 編集 → コード | 開いたときのレイアウトのみ使用 | 追加窓で名称を編集し、キー・表示・リンクを含む同一文書で記録する。他窓の未確定区間は維持し、自窓の記録中には編集・Report への切替を止める |
| 別名保存 → Report の変更を保存 → 別プロセスで再読込 | 追加窓の保存なし | 別名保存した文書に次の変更を保存。元文書不変、排他の端点と各キー、式と配置を照合。再開後は両窓で Report を開き、追加窓の集計名と1/3を確認。コードに戻り、保存したキーで状態を切り替え、5〜7秒に式が決めたラベルを記録してから Undo で元の区間集合に戻す。合成3文書を使う e2e-paired-recording.mjs |
| 複数の Report から根拠を参照 | 購読先と集計対象を試合ごとに1個だけ保持 | 購読と対象を窓ごとに分離。同じ場面 ID でも別時刻を返し、切断時に残った購読を保つ（useTimelineWindowIntegration.test.tsx） |
| キャンセル → 追加窓を閉じる → 戻る | 編集機能なし | 保存せず閉じた窓に同一試合・同一プロセスで戻れる。保存まで表示タイムライン切替を止める。別窓の使用中パスとその同一ファイルへの保存を拒否。永続化には明示保存が必要（CodingPanelRuntime.test.tsx、codeWindowSave.test.ts） |

追加窓での Label モードには、選択中の場面と移動順を窓ごとに識別する必要がある。選択した場面への修正は主窓から、記録中のラベルはそれぞれの窓から行う。純正の未同定の数値リンク、原本への逆書き込み、物理入力・IME は検証対象外。

### 別のタイムラインへ記録する

[Code / Capture](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US) の時計と [STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window)・[CODE の別窓出力](https://support.hudl.com/s/article/code-sportscode?language=en_US&topic=Glossary) は別の判定項目。公開資料が説明する参照元は開いている記録窓。下記の記録先の選択、履歴、同時入力の振り分けは Sportaglytics の明示操作。純正の同時編集規則やバイナリの識別根拠には使わない。

| 入口 | 合成入力で確認すること | 判定の境界 |
| --- | --- | --- |
| 複数タイムラインのある試合 → コード → 追加窓の記録先 → 記録窓を追加 | 表示中の Front に1〜6秒、非表示の Review に2〜4秒。同じ割当キー、同一の既存場面 ID でも区別。追加窓から「連動ラベルを開く」で別窓の状態を参照したラベルが Review にだけ入る。窓を閉じ、別プロセスで Front → Review と表示を切り替えて再確認 | e2e-recording-destination.mjs の合成 STCW。自動での窓探索、記録窓間の開始・停止・排他の転送なし |
| 記録を確定 → 追加窓の「記録先を元に戻す」「記録先をやり直す」 | 非表示側の行・区間・メモ・ラベルを一緒に戻す。Timeline の履歴は表示中だけ。失敗した保存の再試行、直後の閉じる処理でも両文書を保持 | 履歴は非表示の全記録先で直近50操作まで。表示切替・別試合への切替・再起動で破棄。記録中は記録先を変更できない |
| 新規収録中の対応する Code Window → 収録に記録先を追加 → メインとサブを作成 → サブを選択 | やめると単一のまま。明示確定すると試合内の timeline.json を v3 とし、メインに既存区間を維持。追いかけを一時停止し、追加窓で Capture を選択。合成 CWcode2SC のキーで開始、クリックでラベルと終了。収録時刻の区間を停止・再起動後に ID ごと比較 | 新規収録用の自アプリ管理 STPKG のみ。動画の収録は CI の合成入力。純正生成ファイル・物理キー・IME の証拠には数えない |

旧標本の17辺と現行の編集用 STCW に対する判定は維持する。5割当・4状態参照には同じ保存世代でクラス、方向、種類、対応する操作を結びつける原本と一次情報が必要。別窓の出力参照が成立しても数値リンクを実行しない。#640 初回の書き出し後停止は再現条件未確定。以後の再開成功は原因解明と別に扱う。

### 複数の窓を参照するラベル

[STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window)、[BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?language=en_US)、[CODE ID](https://support.hudl.com/s/article/code-id-sportscode?language=en_US)、[CODE](https://support.hudl.com/s/article/code-sportscode?language=en_US&topic=Glossary) の窓名・保存名・識別子・出力の区別を採用。下記は文書化された参照命令を組み合わせた試験。記録窓4枚の上限、明示的な接続、記録先の固定は本アプリの運用条件。

| 操作 | 判定 | 証拠と残件 |
| --- | --- | --- |
| ファイルを開く → コード → 連動ラベルを開く → 記録窓を追加 | 未接続なら値は空。両窓に同じ名前とIDのコードがあっても窓名で区別。別窓の ID・状態・出力・件数が表示される。読取専用ボタンはラベルを作らない | Play と同じ合成アーカイブを別のパスで開き、Joint の保存式で照合。純正製品の UI、実際の保存世代は未確認 |
| 片方だけ開始 → 両方開始 → ラベル付与 → 追加側だけ取消 → 閉じる | 条件が両方成立する間だけ動的ラベルが有効。割当キー・クリックで開いた側にだけ付与。取消で 0、閉じた後は未接続。録画済み、追いかけ、Capture、再開後に区間・ラベル・原本を照合 | e2e-linked-labels.mjs。Code / Capture の純正時計との比較は別。ラベル窓から記録窓を操作しない |
| STCW の主窓と追加窓で各自のラベル窓を使用 | 同名の状態と明示 Toggle を区別し、変更前のキーを拒否。閉じた直後の旧押下を同じ処理単位でも拒否。記録中のメモ用トークンは不変 | CodingPanelRuntime.test.tsx。表示・非表示の同時記録先、履歴、既存キーは #641 / #642 の試験も維持 |

[名前付き PUSH BUTTON](https://support.hudl.com/s/article/push-button?language=en_US&topic=Glossary) の対象は統計ウィンドウ。[起動](https://support.hudl.com/s/article/create-an-activation-link-sportscode)、[停止](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)、[排他](https://support.hudl.com/s/article/create-an-exclusive-link-sportscode) の窓間の端点・実行順を識別できる保存例は未確認。数値による新しい接続、別窓を対象にした PUSH、コード窓同士の自動同期は行わない。旧図17辺、編集用 STCW の5割当・4状態参照についても同じ境界を適用する。

### 複数のコードから自動でラベルを付ける

合成 `writer-state.synthetic.b64` は9ボタン、保存された数値リンクは0本。生成元は `scripts/tests/generate-authoring-fixture.py`、Base64 ファイルの SHA-256 は `031b71954279b6e03f81cb9e535caf9804128a4781fbf5c76bae23c9f9cce0a5`。プロファイルを持つ圧縮アーカイブを読み取り、スクリプトと記録設定から操作を組み立てる。公開タグ・前候補との比較には同じバイト列を使う。各ソースの `makeNativeDraft` の結果を JSON で往復し、`phase`、`origin_1`、`reader` の内部 ID を記録中として `resolveScriptedLayout(layout, true, ids)` を評価した。これは読み取りと操作可否の比較で、配布済みアプリの起動試験は含まない。

| 比較したソース | 操作不可 | 即時 PUSH の操作元 | 条件付き自動付与と状態表示 |
| --- | ---: | ---: | --- |
| v0.44.1 (`f1691f94`) | 6 | 0 | 3コード、2ラベルと状態表示を解決できない |
| `b829b286` | 6 | 0 | 単独の開始元に対する時間指定とラベル付与は可能。共有ラベルや自己名変数を含むこの組は止まる |
| `9f5230f0` | 0 | 2 | 3コードに計4条件を解決。記録中の参照先の状態を1と表示 |

- [自己名と色の公式例](https://support.hudl.com/s/article/code-report-events?language=en_US&topic=Common_Workflows_Scripting)から自己名を変数で読む記法を採用。例の Action Toggle の保存型は判定せず、本検査では記録可能と判定済みの Code を使う。[状態](https://support.hudl.com/s/article/state?language=en_US)は一意な保存名または宣言 ID から読む。[グループ別ラベル](https://support.hudl.com/s/article/add-label-group-sportscode?language=en_US)の付与は操作元の開始時に行い、状態を読むだけで他ボタンを押し直さない。
- [PUSH BUTTON DOWN の例2](https://support.hudl.com/s/article/push-button-down-sportscode)の条件を、同じ静的ラベル上で異なる開始元ごとに記述する。手動コードと時間指定コードを別々に開始し、各区間で共通ラベルを1個ずつ確認する。遅延・UP・停止前適用・未分類リンクの混在時にはこの解釈をしない。同時発火順は判定外。
- 実アプリの `verifyWriterState` は `Phase` → `Build up` → `Decision` → `Finish` で4区間を作る。`Build up` を停止後、`Restart` と2回目の `Decision` を記録する。1回目と2回目の選択結果、別区間での同じ追跡 ID の再利用、全6区間の長さ・ラベル、既存区間の不変、状態表示の復帰を確認する。録画済み・追いかけでは再生位置、Capture では静止した映像とは別の録画時計を使う。作業コピーでの操作と別プロセスでの保存結果照合を分ける。
- `nativeWriterState.test.ts` では宣言順を反転し、循環、同名、未知の式、不明な記録設定、未分類のリンク等の対照も確認。参照の検証は最大8層。未解決の状態を停止中とは扱わない。

[リリースノート](https://www.hudl.com/releases/sportscode)の12.3.0は編集後に旧版で開けなくなる境界を示す。内部文書版から保存した製品ビルドやリンクの種類を導く対応表は確認できない。公開デモの設定図と同時に配布された未変換文書、または版と構造を特定した公式のフィールド定義で、向き・種類・停止前適用と端点を照合する必要がある。編集用ファイルと元の参照番号の一致で確認できるのは対応関係まで。未同定5割当と依存する4参照の判定は維持する。

### ゾーンの記録から Report での照合まで

[Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US&topic=Common_Workflows_Scripting) のうち、ゾーン用ラベル・局面を表示するボタン・2組のラベルを指定する集計の例が対象。以下は公式手順から切り出した条件。合成アーカイブは対応する行名、宣言 ID、キーを変えて作った。純正保存標本の代用にはしない。

- [LIMIT](https://support.hudl.com/s/article/limit-sportscode?topic=Glossary) で直近の境界を選び、開始時刻が境界と同じか後の確定場面を数えて1を加える。タイマー例の「境界より後」と区別する。先頭0秒も有効。境界なし、時刻欠落、局面が両方オンまたは両方オフなら記録しない。
- 唯一の有効な局面に対応するコード名と、境界行での指定ラベルの[延べ件数](https://support.hudl.com/s/article/count-sportscode?topic=Glossary)をグループ名に使う。途中で連結した文字列は最終代入に使われない。独立した通常 Code と入力を持たない参照先だけを読み、未知のボタン種別を Action に変換しない。グループと値は共に浮動窓からの操作時に確認する。
- Report の例は指定行の同じ場面に2組がそろうことを要求する。別グループの同名ラベルや別の場面を混ぜない。両条件が成立した場面で対象ラベルが重複するときは、積算規則を決めず算出不可にする。
- 合成試験は直接開く、クリックと割当キー、追いかけと Capture、編集コピー再開、Report の対象場面を検査する。公式のリンクによる境界の自動生成、Action Toggle の保存型、命令間の一般的な評価順は対象外。
- 明示した STCW による組合せ試験は `scripts/e2e-phase-events.mjs`。録画済みの合成映像を使い、局面切替時の補助行、ゾーン時の別の補助行、前後半別の集計、該当場面の再生、別名保存と再起動を照合する。両方の先取りは公式例の 0.5 秒。固定長の終了を決める 0.25 秒、切替時に前区間が重なれば操作全体を拒否する扱い、局面なしでゾーンを無効にする扱いはこの STCW の検証条件。純正の同時発火順や保存値の意味は判定しない。
- [Create a Heat Map](https://support.hudl.com/s/article/create-a-heat-map) では Chart に X・Y のラベルグループを指定する。軸範囲と分割数だけではラベルの対応、原点、上下方向、点の形状、フィールドを復元できない。他の種別にも chart 情報があるため、存在だけで役割を決めない。設定画面と同世代の保存標本で両軸、四隅と中心の入力、描画位置が対応するまで、純正値を明示設定のカテゴリ別集計に置換しない。原本を維持し、未解析属性の値を編集用コピーから復元できるとは扱わない。
- 合成 STCW の時計切替は `scripts/e2e-live-capture.mjs --phase-clocks` で検査する。標準の連続再生計測後に、収録中の追いかけで局面を切り替え、同じ文書で Capture を選び、再生位置を10秒に保ったまま繰り返す。補助記録を含む12区間を再起動後にも照合する。純正アプリの時計精度は判定しない。
- 現行の[リンク操作例](https://support.hudl.com/s/article/links-code-action-buttons)と[製品の機能比較](https://www.hudl.com/products/sportscode/tiers)は動作の説明に使えるが、同じ世代の未変換文書、辺の端点・向き・値と設定図が対になった公開例は今回も確認できていない。これらを対応付けるまでは、リンクに依存する STATE を含め実行しない。
- [Code Game Phase](https://support.hudl.com/s/article/game-phase?language=en_US) は排他コードとラベル起動を説明し、[Action を使う例](https://support.hudl.com/s/article/links-code-action-buttons?language=en_US&topic=Common_Workflows_Scripting) は開始と停止を区別する。作成操作に対応した同じ保存世代の未変換アーカイブ、端点の型と向き、設定図または出力結果を照合する必要がある。記事の案内だけでは文書の保存世代を確定できない。過去の有向辺の色や値の分布を判定に使わない。

[必須32項目の操作別判定と、要照合20項目の次の判別手順](sportscode-code-window-operations.md)

### 公式用語集と実行範囲

[Hudl の公開用語集](https://support.hudl.com/s/topic/0TOVY0000000MoY4AU/glossary?language=en_US) の索引90項目を次の表で各1回分類する。表記は見出し。記号や項目名の一致を命令の実装とは数えない。索引には見出しや別ウィンドウ用の語も含まれる。特に [名前付き PUSH BUTTON](https://support.hudl.com/s/article/push-button?language=en_US&topic=Glossary) は統計ウィンドウ向けで、連動ラベル窓から他のコードを開始する根拠には使わない。未対応語の独立した実行は許可せず、対応済みの部分だけを抜き出して記録しない。

分類は本アプリでの移行優先度。**必須**はボタンそのものの操作、条件、表示、**関連**はタイムライン・Report 等を使う集計や参照、**範囲外**は統計ウィンドウの操作と見出し。関連も対応する文書では受入が必要。件数は実装率を表さない。**部分**の判定は対応する構文・役割・入力が揃う場合に限定し、命令が混在する未対応プログラムを部分実行しない。

必須32項目はすべて部分対応。下の個別条件に限ると実装済8、一部4、要照合20。保存名・宣言 ID・先頭 EXIT を自動付与に使えるようにした範囲でも、命令全体の合格には繰り上げない。関連42項目は部分対応41、保留1。行番号による表示は現在のタイムラインに限る。範囲外16項目は統計窓向け15と見出し1。#644 時点の47項目に表示関係の5項目を加えた。必須項目の残りを優先し、関連語の数を完成判定にしない。

| 語彙 | 優先度 | 判定 | 保存データに対する条件 |
| --- | --- | --- | --- |
| `BUTTON`、`@BUTTON_ID`、`BUTTON NAME`、`CODE`、`CODE ID`、`$THIS_BUTTON` | 必須 | 部分 | 保存名、ID、出力値、自己を区別。固定名の宣言で集計を組み立てる。動的に計算した ID は検索しない。 |
| `BUTTON STATE`、`IN WINDOW`、`STATE`、`STATE IN WINDOW` | 必須 | 部分 | 値が確定した状態を 0/1 として読む。別窓は同一試合で明示的に開いた複数の記録窓まで。 |
| `AND`、`IF`、`NOT`、`OR` | 必須 | 部分 | 条件は実装済みの各文型に限定。NOT は集計の単独 NOT と AND NOT。別窓は AND または OR の同種条件。 |
| `ADD LABEL`、`ADD LABEL_IN_GROUP`、`"group":"label"` | 必須 | 部分 | 記録開始時の既知のグループ・値・ID 付き付与。引用文字列の全用途に適用しない。 |
| `RENAME`、`RENAME GROUP`、`SHOW` | 必須 | 部分 | 保存した式から値、グループ、表示を計算。複数の書き込み順を推定しない。 |
| `BUTTON COLOR`、`BUTTON OPACITY` | 必須 | 部分 | 確認済みの静的パレット、条件付きの色・不透明度。全体の透明度と背景色の透明度を分離。 |
| `PUSH BUTTON DOWN`、`PUSH BUTTON DOWN WITH DELAY`、`PUSH BUTTON UP`、`PUSH BUTTON UP WITH DELAY` | 必須 | 部分 | 明示した起動・停止と秒指定の受け手。無制限の遅延連鎖や競合は止める。 |
| `COUNT`、`GROUP`、`INSTANCES`、`ROW`、`WHERE` | 関連 | 部分 | 現在のタイムラインの確定場面を行名・行番号、ラベル、グループで絞り込む。条件の再利用は同じ選択集合に限定。 |
| `END TIME`、`INSTANCE[X]`、`LENGTH`、`LIMIT`、`START TIME` | 関連 | 部分 | 開始・終了秒、長さ、位置と範囲は検証した組合せだけ。 |
| `CHART`、`ROUND`、`TIMER`、`TIMER 2` | 関連 | 部分 | Report の限定したデータ系列・丸め・時間書式。型番号だけで Chart と判定しない。 |
| `"group"."label"`、`LABEL IN GROUP` | 関連 | 部分 | 同じラベル上の属性一致、または単一の数値に対する範囲指定で場面を数える。 |
| `LABEL`、`LABEL IN`、`LABELS`、`LABELS IN` | 関連 | 部分 | 確定場面内のラベル延べ数。対象行と先頭からの範囲、単一の変数への代入に限定。 |
| `OUTPUT COLOR` | 必須 | 部分 | 同じ行のラベル別場面数の比較、または表示式で出力だけを着色。 |
| `$BUTTON_ID`、`MOVE BUTTON BACK`、`MOVE BUTTON FRONT`、`EXIT`、`TEXT COLOR` | 必須 | 部分 | 下記の表示プログラム。静的な ID、前後関係、条件終了、タイトル色を読み取る。 |
| `Row_Name` | 関連 | 部分 | [先頭行からの番号](https://support.hudl.com/s/article/row-name-sportscode?language=en_US)で現在の行名を Report に表示。任意タイムライン指定と変数式は未対応。 |
| `NOT OPEN`、`OPEN` | 関連 | 部分 | [タイムラインの開閉判定](https://support.hudl.com/s/article/not-open-sportscode?topic=Glossary)。同じ試合の読み込み済み一覧に限り非表示も含める。重複や一覧の欠落は不在とみなさない。 |
| `ABS`、`CEILING`、`DECIMAL`、`FLOOR` | 関連 | 部分 | [ABS](https://support.hudl.com/s/article/abs-sportscode?topic=Glossary) の符号付きリテラルと積、[切り上げ](https://support.hudl.com/s/article/ceiling-sportscode?topic=Glossary)・[切り下げ](https://support.hudl.com/s/article/floor-sportscode?topic=Glossary)と非負値の[固定桁文字列](https://support.hudl.com/s/article/decimal-sportscode?topic=Glossary)。桁は -6〜6。 |
| `NUMBER` | 関連 | 部分 | [割合バー](https://support.hudl.com/s/article/percentage-ball-possession-bar-sportscode?language=en_US)の固定数値名と表示専用配色。 |
| `TIME`、`START`、`END` | 関連 | 部分 | [区間の長さ](https://support.hudl.com/s/article/time-sportscode?topic=Glossary)による絞り込み、[最初の開始](https://support.hudl.com/s/article/start-sportscode?topic=Glossary)・[最後の終了](https://support.hudl.com/s/article/end-sportscode?topic=Glossary)。該当なしの終了は -1、開始は算出不可。 |
| `OVERLAP`、`OVERLAP_LENGTH` | 関連 | 部分 | [2行から指定した側の元区間を抽出](https://support.hudl.com/s/article/use-overlap-command?language=en_US&topic=Common_Workflows_Scripting)。正の重なりだけを対象にし、端点だけの接触は純正比較待ち。[同時に2件以上ある時間](https://support.hudl.com/s/article/overlap-length-sportscode?language=en_US)は三重以上でも一度だけ計上。 |
| `INDEX OF` | 関連 | 部分 | [位置の取得](https://support.hudl.com/s/article/index-of?language=en_US)。時間順の集合で指定ラベルがある最初の位置を1から数える。一致なしは0。順序が決まらないときは算出不可。 |
| `FROM`、`UNIQUE` | 関連 | 部分 | [同一試合の集計と行の抽出](code-window-contract.md)。指定タイムラインの件数、異なる二行で重ならない元の場面に限定。 |
| `Range` | 関連 | 部分 | [Range の例1](https://support.hudl.com/s/article/range-sportscode?topic=Glossary) の厳密な開始秒の下限だけを表示用の件数に使用。その他の演算子は保留。 |
| [HH:MM:SS](https://support.hudl.com/s/article/hhmmss-sportscode?topic=Glossary) | 関連 | 部分 | 時刻比較の右辺を秒に換算する。例1の小数と厳密な境界を保持し、時刻以外の引数に変換しない。 |
| [STRING](https://support.hudl.com/s/article/string-sportscode?topic=Glossary)、[NUMBER COUNT](https://support.hudl.com/s/article/number-count-sportscode?topic=Glossary) | 関連 | 部分 | Report で行の最終場面の先頭グループ値、全場面または指定行の数値ラベルの延べ件数。既存の非負十進数（半角、数字15桁以内）に限定し、数字を含む他の表記で部分集計しない。一般式の文字列変換、数値の地域表記は未照合。NUMBER COUNT のグループ指定は同名のグループ内に限定。 |
| [UNIQUE STRING](https://support.hudl.com/s/article/unique-string-sportscode?topic=Glossary) | 関連 | 部分 | スコープごとの先頭値。全体・指定行・グループと値の組による抽出後、異なる値が一つの場合のみ。複数値の並び順は未確定。 |
| `IN` | 関連 | 保留 | 型変換、重複、集計対象と外部の統計窓参照は別途照合。 |
| `LARGE`、`RANK`、`SMALL`、`SUM`、`UNIQUE RANK`、`INDEX`、`LOOKUP` | 範囲外 | 統計窓 | セル範囲の[順位](https://support.hudl.com/s/article/rank-sportscode?topic=Glossary)・[合計](https://support.hudl.com/s/article/sum-sportscode?topic=Glossary)・[位置](https://support.hudl.com/s/article/index?language=en_US&topic=Glossary)・[対応付け](https://support.hudl.com/s/article/lookup-sportscode?topic=Glossary)。 |
| `SEND`、`SEND BUTTON COLOR`、`SEND TEXT COLOR`、`PUSH BUTTON` | 範囲外 | 統計窓 | 統計窓側からの[出力](https://support.hudl.com/s/article/send?topic=Glossary)、[背景色](https://support.hudl.com/s/article/send-button-color)、[文字色](https://support.hudl.com/s/article/send-text-color?language=en_US)、[押下](https://support.hudl.com/s/article/push-button?topic=Glossary)。Code Window 同士を操作する許可には使わない。 |
| `CELL`、`CELL_STRING`、`$COLUMN`、`$ROW` | 範囲外 | 統計窓 | [セル](https://support.hudl.com/s/article/cell-sportscode)、[文字列](https://support.hudl.com/s/article/cell-string?language=en_US)、[列](https://support.hudl.com/s/article/column?language=en_US)、[行](https://support.hudl.com/s/article/row?language=en_US)の参照。 |
| `Text Commands` | 範囲外 | 見出し | 用語集上の分類。独立した実行式に数えない。 |

### 必須32項目を同じ文書で操作する受入条件

索引語ごとに、記録前・記録中・停止後と編集保存の違いを示す。各項目の「部分」は継続。**実装**は追加の純正標本がなくても既知の意味で広げられる部分、**照合**は入力や挙動の裏付けが要る部分。複合式の対象は、条件付きラベルの値・グループ・表示と連動窓。実装済はこの列の限定操作を指す。既存の起動・停止処理と Report の意味は変更しない。

- **入力**　割当は元のボタンに属する。表示結果からキーを再検索しない。クリックと保存キーで同じ記録先と名前を使い、条件待ちでは元の名称・グループ・直近の区間に書かない。表示命令単体はボタンを押さない。入力欄・変換中の保護は全行共通。
- **編集**　作業文書の ID・式を編集し、全停止時の結果を表示する。条件待ちと構文エラーを区別する。元文書や実際のタイムラインはプレビューで更新しない。ID の編集が他の式を自動改変することは期待しない。
- **再開**　保存するのは元の定義と明示編集した内容。前後関係、条件結果、実行待ち、押下中の状態は復元せず、再開時に式を解決し直す。記録済みの区間・ラベルは記録当時の値を保つ。純正への書き戻しは対象外。

| 必須語 | 同じ原本からの操作・判定 | 残す限界と次の検査 |
| --- | --- | --- |
| `BUTTON` | ID で同一文書の確定した出力を取得。表示や記録値を構成 | 実装済　改名と同じ SHOW を ID で参照。最大8段を層ごとに確定し、循環・期限切れは記録不可 |
| `@BUTTON_ID` | 引用した固定 ID で同じ出力を取得。合成 Play のラベル値で検査 | 実装済　動的な出力元の編集・保存・再読込と再停止を検査。静的な表示名と区別 |
| `BUTTON NAME` | ID から保存名を読み、名前変更と再開で再計算 | 照合　同一評価中の改名結果を他ボタンが読む順序 |
| `CODE` | 保存名で一意に決まる静的出力を取得 | 実装済　明示した窓の動的な文字列と自窓の静的出力を合成。切断・循環・件数の文字列化を拒否 |
| `CODE ID` | 保存名から宣言 ID を取得。欠落・重複は拒否 | 照合　同名コード間の純正選択規則 |
| `$THIS_BUTTON` | 自身の保存名を表示式、自己行の場面・ラベル・時間集計で読む。自己名を保存した変数で記録状態も確認 | 照合　同時に改名する式では評価時点が未確定 |
| `BUTTON STATE` | 名前・ID・宣言済み変数で開始と停止を観測。自動付与コード同士でも他ボタンの書き込みを再実行せず状態を読む | 一部　開始順の入替・再開・取消と手動付与時点を検査。1命令内の中間状態の参照は仕様照合待ち |
| `IN WINDOW` | 明示した別窓に限り ID・値を解決。閉じると参照を失う | 一部　同名再接続と切断を検査。記録窓は4枚まで、連動ラベル窓は別。自動探索と窓間操作は対象外 |
| `STATE` | 記録中・停止中を判定。明示 STCW の排他スイッチと、解決済み自動ラベル付き Code にも対応 | 照合　未同定 Action の保存型。未知は0扱いしない |
| `STATE IN WINDOW` | 対象窓で再検査してラベルを反映 | 照合　別試合の同名窓、他窓への制御権と順序 |
| `AND` | すべての状態項が成立した時だけ指定値を採用 | 照合　OR 混在時の優先順位。括弧なしの混在を拒否 |
| `IF` | 同じ属性の一分岐・二分岐。未選択側も検証。グループ・値の片側だけ成立時は入力を閉じる | 実装済　同じ属性への分岐は4段まで。空の変数に利用前の条件代入を1回だけ許可。多重代入の優先順は未確認 |
| `NOT` | 指定ラベルのない場面と既存集計の AND NOT。状態の否定は明記された STATE=0 を別に扱う | 照合　状態式内の NOT の実際の綴り、作用域 |
| `OR` | いずれかの状態が成立すれば採用。未解決の他項を短絡で飛ばさない | 実装済　2記録窓の OR と条件付き表示を同じ入力から判定。不明な窓は停止中としない |
| `ADD LABEL` | 既知の自己起動時に開いた区間へ追跡 ID ごとに1件 | 照合　自己起動以外で再評価する時点。取消後は再利用しない |
| `ADD LABEL_IN_GROUP` | 同じ付与にグループを保持。起動後の状態を条件付き表示にも渡す | 実装済　異なる追跡 ID の書き込みと自己状態による表示・色をまとめて検査。欠落時は全体を拒否 |
| `"group":"label"` | 組を単位に保持。別グループの同名値と分離 | 照合　単独 SHOW COUNT は延べ数、2組の AND は指定行の重複なしの例に対応。直接付与と重複時の扱いは未確認 |
| `RENAME` | 条件付きのラベル値と表示を同じ判定から確定。原名を変更しない | 照合　複数代入の優先順、改名後の自己参照 |
| `RENAME GROUP` | グループを値と独立に指定。キー・クリックで同一の組を保存 | 実装済　両窓の状態と参照先の保存名からグループを決め、値・表示と同時に適用 |
| `SHOW` | 条件付き表示・保存値の連結。条件待ちで表示を消す | 一部　同一状態の0と1で排他的な2行は対応。同時に複数行が真になるときの表示順は未確認 |
| `BUTTON COLOR` | 背景色を切替。文字色やボタンの不透明度は独立 | 実装済　確認済みの不透明な静的色見本をラベル・自動付与コードの表示と合成。未確定画像と循環は拒否 |
| `BUTTON OPACITY` | OR による透過率を条件待ちにも反映。無割当の表示専用画像のみ0を許容 | 照合　完全透明な入力対象のクリック・キー所有 |
| `PUSH BUTTON DOWN` | 受け手を起動。起動済みの重複を抑える | 照合　数値リンクとスクリプトの同時実行順 |
| `PUSH BUTTON DOWN WITH DELAY` | 既存の秒指定と確認済みの分岐のみ。取消・再開で予約を破棄 | 照合　シーク、逆再生をまたぐ純正の時間基準 |
| `PUSH BUTTON UP` | 対応する実行元と受け手の組を停止。同名の別区間は維持 | 照合　複数の開始元が共有する受け手の停止順 |
| `PUSH BUTTON UP WITH DELAY` | 同じ区間の予約だけ終了。別プロセスで再発火しない | 照合　遅延中の重複停止や手動再開の優先順位 |
| `OUTPUT COLOR` | 条件付き SHOW と同じ出力だけを着色 | 一部　同時成立しない条件で出力色を再評価。同時に表示する複数系列の色と配置は未確認 |
| `$BUTTON_ID` | ボタンの宣言 ID。内部 ID で代用しない | 照合　未割当のときに純正が返す値 |
| `MOVE BUTTON BACK` | 条件が閉じると入力候補を外し、背面の表示を保つ | 照合　同時に背面移動する複数ボタンの順序 |
| `MOVE BUTTON FRONT` | 条件が開いたラベルを前面に置き、クリックと保存キーの効果を一致させる | 照合　同時に前面へ移動する場合の優先順 |
| `EXIT` | 表示・改名や初回のラベル付与より前の条件判定で早期終了。後続行の構文も検査 | 照合　副作用・改名を含む途中終了で既に行った書き込みの扱い |
| `TEXT COLOR` | タイトル色と出力色を分離。順序が曖昧な成分は同値のものだけ | 照合　公式の色成分の記載差を異なる成分の保存例で確認 |

#### 要照合20項目の根拠と判定条件

照合は語全体の判定。基本操作の成功と、同時成立や特殊な入力での純正の選択規則を分ける。下表の例は原典の操作を短く書き直した判別例であり、純正機での実測値ではない。P1 は誤記録の防止、P2 は操作順や時計、P3 は表示と入力の比較。設定と結果が同時に分かる公開資料でも判定できる。ライセンス取得や特定数の文書は条件にしない。

| Hudl 原典 | 入力と出力の例・開発版で扱う範囲 | 残る判別例と必要な証拠 |
| --- | --- | --- |
| [BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?language=en_US) | 宣言 ID → ボタン名。不変の名前と、ゾーン例で明示された局面名を使用 | P1 同じ評価で改名する参照先の変更前と変更後、どちらが表示されるか |
| [CODE ID](https://support.hudl.com/s/article/code-id-sportscode?language=en_US) | 保存名 → 宣言 ID。自動付与元にも対応。重複・欠落は拒否 | P1 同名の2ボタンの順を逆転したときの ID かエラー表示 |
| [$THIS_BUTTON](https://support.hudl.com/s/article/code-report-events?language=en_US) | 自分の名前 → 表示・付与する文字列。改名しない記録元の定義を読む | P1 自身の改名の前後にこの変数を評価する一連の式と出力 |
| [$BUTTON_ID](https://support.hudl.com/s/article/button-id-sportscode?topic=Glossary) | 自身の宣言 ID → 表示・付与。内部 UID で埋めない | P1 ID 空欄のまま表示した結果と、その値を使ったラベルの有無 |
| [STATE](https://support.hudl.com/s/article/state?language=en_US) | 押下・解除 → 1・0。記録コードの状態を後続の付与を止める条件にも使用 | P1 Action Toggle の保存クラス、設定画面と押すたびの表示。数値だけでは対応付け不能 |
| [STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window) | コード名と窓名 → 指定窓の状態。閉じた窓は未解決 | P1 別試合で同名の窓を開いた場合の選択先、同時操作の評価順 |
| [AND](https://support.hudl.com/s/article/and-sportscode?topic=Glossary) | 自己と相手の条件が両方成立 → ラベル付与。付与前の EXIT でも同種の複数条件を判定 | P1 A のみ真のとき A OR B AND C の結果が分かる式と表示 |
| [NOT](https://support.hudl.com/s/article/not-sportscode?topic=Glossary) | 指定ラベルがない場面を数える。単一の STATE 比較を括弧で囲んで否定できる | P1 複合条件全体を否定する実構文と作用域 |
| [ADD LABEL](https://support.hudl.com/s/article/add-label?topic=Glossary) | 値と追跡 ID → 開いている区間に初回付与。自己起動時に別コードの状態から二択の値も選択 | P1 付与後に別の起動元だけを切り替えたときの再評価時点と同じ ID の値 |
| ["group":"label"](https://support.hudl.com/s/article/grouplabel-sportscode?topic=Glossary) | 組で出現を数える。2組の AND を同一行の各場面内で判定 | P1 変数を介さない組の直接付与の構文と記録結果。検索と書込を区別 |
| [RENAME](https://support.hudl.com/s/article/rename-sportscode?topic=Glossary) | 文字列 → 表示・記録する名前。静的な参照先の名前・ID を連結可能。[時間ラベル](sportscode-timer-controls.md#区間数で変わるラベルの記録)は排他的な前後半の条件を合成文書で検証 | P1 同時に真になる2行の順を入れ替えた際の表示と自己参照値 |
| [EXIT](https://support.hudl.com/s/article/exit-sportscode?language=en_US) | 真 → 後続行を中断。自動付与前の他コードの状態を単独、AND 列、OR 列で判定 | P1 改名、書込、他ボタン操作を行った後の中断で何が残るか。後続の未知行も含め部分実行しない |
| [PUSH BUTTON DOWN](https://support.hudl.com/s/article/push-button-down-sportscode) | 条件成立 → 受け手を起動。重複開始を抑制 | P1 リンクでも同じ受け手を動かす場合の順序が分かる設定と開始位置 |
| [PUSH BUTTON UP](https://support.hudl.com/s/article/push-button-up-sportscode) | 条件成立 → 対応する記録を停止。同名の別区間を維持 | P1 2起点が同じ受け手を共有する場合、片方ずつ解除したときの終了位置 |
| [PUSH BUTTON DOWN WITH DELAY](https://support.hudl.com/s/article/push-button-down-with-delay-sportscode) | 3秒指定 → 遅延開始。取消・再起動で予約を破棄 | P2 一時停止、2倍速、期限を越すシーク、逆再生を別々に行い経過時間と開始位置を比較 |
| [PUSH BUTTON UP WITH DELAY](https://support.hudl.com/s/article/push-button-up-with-delay-sportscode?language=en_US) | 秒指定 → 予約した区間を終了 | P2 期限前の再停止や手動再開で新旧どちらの終了時刻が変わるか |
| [BUTTON OPACITY](https://support.hudl.com/s/article/button-opacity-glossary-sportscode) | 状態 → 不透明度。0 は入力を持たない表示用画像だけ | P3 不透明度0の操作ボタンと背面ボタンでクリック・割当キーの受け手を比較 |
| [MOVE BUTTON BACK](https://support.hudl.com/s/article/move-button-back-sportscode) | 条件成立 → 背面へ。条件で隠す対象を入力候補から外す | P3 2枚同時に背面へ動かす前後の積層と実際のクリック先 |
| [MOVE BUTTON FRONT](https://support.hudl.com/s/article/move-button-front-sportscode) | 条件成立 → 前面へ。対象ラベルをクリック・キーで選択 | P3 2枚同時に前面へ動かす前後の積層と実際のクリック先 |
| [TEXT COLOR](https://support.hudl.com/s/article/text-color-sportscode?topic=Glossary) | 100,0,0 → 赤いタイトル。出力色とは独立 | P3 第2・第3成分が異なる設定と描画を同時に示す例。記述差が影響する値は保留 |

##### 開発版で組み合わせた操作と照合の境界

20項目は語ごとに残る判別条件を上表で追跡する。以下は同じ20項目をユーザー操作でまとめたもの。検査には自作の STCW と匿名の生成アーカイブを使用。過去の実ファイル検査件数を今回の変更の証拠には含めない。

|操作と項目数|実行できる範囲と検査|追加で必要な最小の照合|
|---|---|---|
|参照先と自分の名前・ID（4）|BUTTON NAME、CODE ID、$THIS_BUTTON、$BUTTON_ID を一意に解決。動的な表示名はリンクのキーに使わない。DynamicToggle と nativeWriterChoice で保存と条件参照を検査|同一実行中の改名前後の値、空 ID の出力、同名2件の順を入れ替えた解決結果|
|状態と窓（2）|STATE で Code と明示した Toggle を区別。STATE IN WINDOW は解決済みの相手の状態に限定。別窓のセッションを自窓の付与先にしない|同名窓を別試合で開き、前面を切り替えたときの参照先。数値と Toggle の一般対応には保存前の設定と同じ文書の属性が必要|
|AND と NOT（2）|[STATE](https://support.hudl.com/s/article/state?topic=Glossary) の比較、括弧で結合順を指定した論理式、単一比較の否定。nativeWriterChoice と periodObservers で真理値、左右の入替、未解決の入力を検査|括弧のない混在、複数比較への一括否定の構文と真理値。未確定の優先順は使わない|
|付与・組・改名・中断（4）|[動的な名前](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US)を条件で切り替え、[グループ付き付与](https://support.hudl.com/s/article/add-label-group-sportscode?language=en_US)を区間内の追跡 ID ごとに一度だけ実施。書込み前の EXIT、表示だけの RENAME、独立に裏付けたスイッチを読む[自動付与](https://support.hudl.com/s/article/code-report-events?language=en_US)を区別|同時に成立する複数の改名、付与後の EXIT、変数なしの直接書込み、同一追跡 ID の再評価を示す原文と出力|
|PUSH の開始・停止と各遅延（4）|既存の開始、停止、期限と取消を維持。新しい条件判定は独自のタイマーを作らない。期限切れの記録は参照・付与とも対象外|同一対象にリンクと命令を重ねた開始終了時刻。予約後の一時停止、倍速、シーク、逆再生、手動再開での実時間と映像時刻|
|不透明度・前後移動・文字色（4）|状態による BUTTON OPACITY、MOVE BUTTON BACK/FRONT と TEXT COLOR の既知範囲。待機中の動的選択はキーとクリックを無効化|透明な操作ボタンと背面への入力、同時移動の積層順、[文字色の成分](https://support.hudl.com/s/article/text-color-sportscode?language=en_US)の第2と第3を違えた描画例|

**照合中でも実行できる組み合わせ**

[操作例と式](sportscode-timer-controls.md#記録を残して自動ラベルだけを止める)の合成文書 `writer-exit.synthetic.b64` は5ボタン、数値リンクなし。同じバイトを各版の `makeNativeDraft` で読み、JSON 再読込を経て `resolveScriptedLayout` に Session、Lead、Mark の記録状態を渡したソース比較。配布アプリの実測とは区別する。

| ソース | 使用不可のボタン | Lead / Mark の自動付与規則数 | 手動ラベルの名前 |
| --- | --- | --- | --- |
| v0.44.1 (`f1691f94`) | 3 | 0 / 0 | 解決不可 |
| `9f5230f0` | 2 | 1 / 0 | 解決不可 |
| 本候補 | 0 | 1 / 3 | Lead / source |


- `resolveNames.ts` と `buttonText.ts` は、記録状態を参照でき、改名しないと確認できた自動付与元の名前と宣言 ID だけを後続に渡す。表示出力や書込動作を転送しない。依存は最大8層。未分類のリンクや循環から仮の停止状態を作らない。
- `activationLabel.ts` は他コードの単一状態による先頭の EXIT を、自己起動時の各書込に必要な逆条件として扱う。[タイマー例](https://support.hudl.com/s/article/run-timer-count-instances?language=en_US)のように PUSH の後で EXIT する場合の再評価順はここから導かない。
- `nativeWriterExit.test.ts` は3状態の8通りと再読込、12種の拒否条件を検査。`e2e-native-writer-exit.mjs` は合成アーカイブで、未開始・抑止中・許可の順に同じ記録元を操作し、6区間の時刻と記録先、追跡値、手動ラベルを照合する。公式ファイルの実測と区別する。
- 原本と編集コピーで端点が一致しても、5割当に必要な保存世代と種類・方向・停止前適用の対応は未確定。[原本の構造](#原本の構造と再開時の照合)に加え、同じ形式の未変換標本に対応するリンク設定画面、または保存仕様が必要。2コードの改名・色の4参照はその対応を確かめてから判定する。

**名前・記録状態・色を別の ID から読むコード**

[合成文書の式と使用条件](sportscode-timer-controls.md#記録名と背景色を別々のボタンから読む)は BUTTON NAME、STATE、RENAME、BUTTON COLOR を組み合わせる。配布アプリや純正実機との比較とは区別する。

- `writer-palette.synthetic.b64` を製品の読込経路に渡し、名前だけの静的ラベル、自動付与する記録元、先に2つの改名を書いた場合を個別に比較。前候補 `070f765c` では順に代入行、記録条件、色指定で停止。今回の範囲で3例とその組合せを解決。既に動く色見本の名前参照は維持し、未分類リンクを持つ記録元は引き続き拒否する。
- `nativePaletteWriter.test.ts` が保存再読込、改名、並べ替え、状態の競合、リンクに依存する4参照、未使用側の不正な式を検査。`e2e-native-writer-palette.mjs` は直接開いた合成文書で両方の条件を順に成立させ、クリックと割当キー、2秒前から3秒後までの対象区間、付与先、既存行と原本の保持を照合する。純正の非アクティブボタンを推定していない。

**操作と保存値の区別**

`writer-data.synthetic.b64` は未知の種別を4種類使った合成原本。数値に役割を割り当てず、操作元の2コードと記録先の1コードだけが入力を受ける。[保存値の条件](sportscode-timer-controls.md#操作できないボタンの保存値を参照する)を満たす場合に限り `m_identifier` から `m_primaryName` と不透明な単色を別々に読む。表示用命令から記録権限は得られない。

| 合成原本の入力 | 21452ec2 の監査 | 今回の受入条件 |
| --- | --- | --- |
| リンクなし | 候補1、スクリプトで停止2 | 候補2、条件待ち1。起動時に指定先だけへラベルを付与。クリックと保存キーで両方の名前、色、開始前2秒と終了まで3秒、保存・再開を確認 |
| 両方の記録元に未分類リンク | 名前の読取行で停止 | 記録状態の行で停止。参照先2つ、4参照。未分類の2割当とそれに依存する1割当を無効のまま維持 |

`nativeStoredData.test.ts` で保存名の変更、順序反転、未知の命令、参照の重複・循環、読めない割当、不適切な色見本を検査する。匿名監査は `scripts/tests/audit-stcw.mjs`、実アプリの合成ファイルは `verifyWriterPalette`。同時改名時の評価順や純正リンクの型の確証には使わない。

Capture の追加対照は `node scripts/e2e-live-capture.mjs --native-recording-fields --state-text --capture-clock --capture-expired-control`。通常の10ラベル完全一致を通過した後に限り同じ操作を繰り返し、最後の3操作だけ自動終了と保存を確認してから送る。先の7ラベルと既存区間の不変を再起動後も確認する。過去の失敗時に入力が届いた正確な時刻は、この対照では特定できない。

**画像を含む参照先と保存フラグ**

`flagged-title.synthetic.b64` は全ボタンに直接の偽値を持つ合成アーカイブです。画像付きの2つの名前と、独立した2つの単色を参照します。画像の一方に背景色の命令があっても、画像の表示や色を操作に変換しません。`verifyWriterPalette` で原本を直接開き、両方の切替、クリックと保存キー、2秒前から終了までの区間、保存・再開を確認します。対照の `mixed-flags.synthetic.b64` には真、欠落、整数、参照、偽を入れています。`nativeScriptFlags.test.ts` で旧作業ファイルの再照合、異なる ID、保存値の混在、4つの未確定状態参照の停止を確認します。[受入の境界](sportscode-timer-controls.md#原本で読めた真偽値と旧作業文書)は保存世代や未分類ボタンの役割の認定には使いません。

**次に照合する資料と入口**

- **定義を読んだ結果**　名前・ID・論理演算・改名・EXIT は、公式のスクリプト例またはデモで、該当する行の全順序と操作前後の出力が両方分かるものを使う。表示例だけから同時成立時の優先順位を作らない。
- **記録結果**　付与・状態・PUSH は、設定と同じ操作のタイムラインを追える公開実演で、開始と終了の位置・追跡 ID ごとの値を比較する。遅延は再生位置と経過時間が分かれる一時停止やシーク場面が必要。動作の説明だけでは未分類の保存値を実行可能にしない。
- **入力と描画**　前後関係・透明度と色は設定画面とクリック先・表示結果を対にする。部分対応の SHOW と OUTPUT COLOR も、複数条件が同時に成立する実例の出力欄を確認する。物理キーと IME は本人環境での入力確認まで分ける。
- **複数窓**　IN WINDOW は明示的に開いた主窓と追加3窓で一意の名前を参照する。BUTTON STATE の命令間の状態を示す公式例、異なる窓をまたぐリンク端点・実行順の保存例が必要。

**操作の合格条件**　合成 Play の開始・停止で同一ボタンの重なりと名称を切り替える。終了後のキーで旧場面に追記しない。Joint は同名の別窓を区別し、記録先のグループを変更する。guarded-flow は同じ追跡 ID を3条件で共有し、固定時間内の前後と期限後の値を区間別に確認する。無印の数値リンクは扱わない。

**集計の合格条件**　ラベルがない場面、重複した場面、同名別グループを含める。NOT の単一文字列と AND または OR だけの列には件数表示と再生対象を同じ判定で求める。追加の3〜16項は文字列リテラルのみ。Report の選択では対象行を明記し、同一変数の件数・場面を対にする。既存 STCW の独自構文、時間計算、LIMIT、Chart の解釈は拡張しない。

**証拠の範囲**　生成元は scripts/tests/generate-authoring-fixture.py。scripts/e2e-linked-labels.mjs と scripts/e2e-guarded-flow.mjs が合成文書を開き、録画済み・追いかけ・Capture・再開で結果と元バイトを確認する。編集保存・文書間の照合は presentation.test.ts と linkedLabels.test.ts、再生対象 ID は filteredCounts.test.ts。純正アプリでの実測、本人文書、物理キーと IME は別途確認する。

#### コード自身の行と2行の確定時間

2022年の Hudl Japan の公開手順と、2026年の用語集を照合した。新しい根拠は式そのものと評価対象。既存の読み取りで `m_scriptData.script_code` と `m_identifier`、ボタンの種類・主名称が分かる場合に限り、静的な行とラベルを解決する。内部の参照番号は使用しない。数値リンクのついた端点、未読の命令やリンクのある文書、未知の種別、従来のローカル操作ボタンには、新しい記録権限を与えない。

| 根拠 | 通常の開く操作から使える範囲 | 残る制約 |
| --- | --- | --- |
| [Hudl Japan 第1回](https://note.hudl.jp/n/n4634bee7f0a7)・[第2回](https://note.hudl.jp/n/n659297e869b0) | 括弧のない `$this_button` で自分の行を指定し、確定場面数またはラベルの延べ数を表示する。ラベル名または一意の静的なラベル ID を使う。単純な自己行件数は記録状態の参照元にもなる | 動的改名と同時の評価順は未確定。リンク先や状態不明のボタンは名前で代用しない |
| [第3回](https://note.hudl.jp/n/na5fe44e6359b)・[TIMER](https://support.hudl.com/s/article/timer?topic=Glossary) | 自己行の LENGTH を変数に取り、TIMER の精度0で時分秒を表示する | 未確定区間を進行中に加算するかは未確認。確定済み区間だけを使う |
| [第4回](https://note.hudl.jp/n/n136d1d401fea)・[LENGTH](https://support.hudl.com/s/article/length-sportscode?topic=Glossary) | 2個の保存 ID から行を特定する。自身の時間を2行の合計で割って百分率にし整数に丸める。もう一方は同じ順で分子を替えた式または式なし。Report は同じ計算から両行の根拠場面を表示する | 0秒同士は「分母なし」。任意の計算式・同名2行・競合する代入は受け付けない。時間表示は別窓の数値出力として流さない |
| [Hudl Japan 第5回](https://note.hudl.jp/n/n066fc175b6a2) | 3行の式で同じ保存 ID のコードを2回指定し、指定ラベル延べ数をその行の確定場面数で割って整数％にする。静的なラベル ID または文字列を指定できる。Report では分母全件と該当場面を分けて選択 | 重複付与で100%を超えることがある。場面は1回ずつ渡す。0件時の「分母なし」は本アプリの表示。別行の参照、動的改名の値、任意式には適用しない。自作 Stats の録画済み分析で未付与区間をクリック開始・キー終了して 1/1→1/2、Report の分子と分母で件数・区間を照合。追いかけ・Capture・別プロセス再開で割合と取消を検査し、Captureで追加した未付与区間のID・時刻・ラベルを再照合。純正生成原本・ネイティブアプリ未照合 |
| [コロン](https://support.hudl.com/s/article/grouplabel-sportscode?topic=Glossary)・[ピリオド](https://support.hudl.com/s/article/group-label-1-sportscode?language=en_US) | 同じラベル上でグループと値の両方が一致するものを、前者は延べ数、後者は場面数で数える。空の値はそのグループ内の全ラベル。どちらも根拠の各場面を一度だけ選ぶ | コロンは単独と上記2組の AND の例。ADD LABEL の直接リテラルと他の複合検索は未確認 |

**実行と保存**　`Stats.synthetic.b64` は自作アーカイブ。録画済み、追いかけ、Capture の先行操作で作った区間をディスクから読み、コード上の表示を検算する。キーとクリックで開始し、全取消で状態が戻り、確定結果を変えないことを確認する。別名保存・再起動では元の設定と元バイトを比較し、新たなタイムラインから再計算する。時間をコード上に表示する場合と Report の計算結果に同じ評価器を使用する。検査は `recordingStats.test.ts` と `scripts/e2e-native-recording-stats.mjs`。原本の「スタッツを表示」チェック状態の保存属性は未同定で、本アプリでは既存の純正集計と同じ表示規則を使う。Hudl 純正保存文書での画面一致・物理キー・実 IME は未確認。

**根拠を拡張できない部分**　[コードと Action をつなぐ例](https://support.hudl.com/s/article/links-code-action-buttons) は起動元、仲介、停止先を区別する。公開実演の操作説明、[版の境界](https://www.hudl.com/releases/sportscode)、旧標本4件の保存記録には、同じ世代の仲介ボタンの種別、辺の種類と両端、停止前付与の組を対応付けた資料がない。公開配布・動画の検索でも追加の版付き保存原本と設定画面の組は確認できなかった。既報の編集文書に欠ける外側クラスを復元することはできない。保存時に対応する画面とクラス・向きの分かる原本、または公式の保存仕様があれば再判定できる。新たな数値型は実行しない。

#### 条件付きラベルの連続操作

[状態の参照とグループの変更](https://support.hudl.com/s/article/state?language=en_US)・[動的な名前](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US&topic=Common_Workflows_Scripting)・[値の取得](https://support.hudl.com/s/article/code-sportscode?language=en_US&topic=Glossary) を組み合わせた本アプリの受入例。純正 Action Toggle の役割を推定する試験ではない。

1. 合成 Play を通常の開く操作から読み、割当を変えずに Code へ。未記録ではラベルは条件待ち。もう一枚の同一 ID の文書が録画中でも自窓だけで評価する。
2. 一方を記録中、もう一方を停止中にする。値は保存名と別ボタンの静的出力を連結し、グループは別の条件文で決定。両方が成立したときだけ前面の値とグループを記録する。確定区間ごとに8ラベル・1場面。停止直後の再押下で直前区間を変更しない。
3. 録画済み・追いかけ・Capture・再起動後でクリックと割当キーを分担。元のバイト、区間 ID・時刻・ラベルの組、集計と再生先を照合する。作業コピーで保存名を編集した場合は次の記録だけを再計算する。
4. 同一文書の状態項は最大32、AND または OR の単一演算子。同一文書の複合表示と記録は前後移動・タイトル色・自己 ID・排他的な出力対のいずれかを含み、値とグループの変更は状態条件に限る。画像専用の未同定ボタン、循環する出力、未対応行、未知の端点、期限を迎えた固定長区間には書かない。

証跡は直接オープンと再起動が `scripts/e2e-linked-labels.mjs` と `scripts/e2e-capture-native-window.mjs`、編集が `CodingPanelWindowEditPane.test.tsx`、開閉と改名が `gateways/presentation.test.ts`、明示 STCW の排他・固定長期限が `classifiedRecordingEdges.test.tsx`。同一世代の純正生成実物、本人編集ファイルの5割当・4参照、物理 JIS と実 IME はこの合成検査の対象外。

#### 保存した条件と出力を記録に使う

[BUTTON STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary) の状態別の表示、[IF](https://support.hudl.com/s/article/if-sportscode) の分岐、[出力色](https://support.hudl.com/s/article/output-color-sportscode?topic=Glossary)、[コードとレポートの例](https://support.hudl.com/s/article/code-report-events)、[追跡 ID ごとの重複抑止](https://support.hudl.com/s/article/add-label-group-sportscode?language=en_US) を組み合わせる。次の上限・組合せは本アプリの対応範囲。純正実機で命令順を推定するための試験ではない。

| 入口と状態 | 合成文書から確認する結果 | 検証箇所 |
| --- | --- | --- |
| Play を開く → 開始 → 動的出力のラベルを押す → 停止 | 静的な色見本、出力の中継、条件付き変数を解決。名前で読む場合も改名後の表示を検索しない。作業文書で出力元を変えると新しい値を記録。循環・未解決はキーを登録しない | e2e-linked-labels.mjs、gateways/presentation.test.ts |
| Play と Assist を開く → Joint の割当キーまたはクリック → Assist を取り消し閉じる → 同名文書を開く | 二つの名前付き窓から得た表示、値、グループを一緒に反映。記録先は開いた側のみ。片側不明では発火しない。再接続時に前回の値を残さない。混合表示のラベル自体は次の出力元にしない | e2e-linked-labels.mjs、gateways/linkedLabels.test.ts、CodingPanelRuntime.test.tsx |
| state-text の複数コードを順序を変えて記録 → 取消・再記録 → 保存・再開 | 自身の開始時だけ、開いている区間に追跡 ID ごとに1件付与。表示や他の開始で再付与しない。宣言の間に付与文を置けるが前方参照・再定義・未知の命令を含む場合は全体を拒否 | e2e-activation-label.mjs、e2e-capture-native-window.mjs、activationLabel.test.ts |

旧マニュアル・既存4標本の出所と現行の保存世代は区別する。20件の照合項目について、用語集だけでは純正の評価順、同名選択、透明ボタンの入力、遅延とシークの時計、色成分の表記差、未同定の保存型は決められない。公式例から明示できる自己 ID と予約変数は、文字の大小を変えた再定義も拒否する。未指定時の ID を生成せず、不明な数値リンクを実行しない。

### 重なったボタンの表示と入力先

| 公式例 | 対応条件と操作 | 受入証拠と残件 |
| --- | --- | --- |
| [画像の切替](https://support.hudl.com/s/article/change-the-image-depending-on-the-name-of-a-button-sportscode?topic=Common_Workflows_Scripting)・[名前と不透明度](https://support.hudl.com/s/article/dynamic-button-name-opacity-change-report)・[前面](https://support.hudl.com/s/article/move-button-front-sportscode)・[背面](https://support.hudl.com/s/article/move-button-back-sportscode) | 同じ文書内の一意な ID で静的な保存名を読む。自己タイトルまたは文字列と比較し、画像の前後と不透明度を切り替える。保存名を変更した作業コピーでは再計算。 | 2枚の合成画像で表示と非表示を検査。重なりは前・通常・後の3層、同一層は保存順。複数の同時移動の純正優先順は未確認。種別未同定の画像は無割当・非連動の表示に限定し、操作を有効化しない。透明度0はこの画像だけ。 |
| [STATE](https://support.hudl.com/s/article/state?language=en_US)・[EXIT](https://support.hudl.com/s/article/exit-sportscode?language=en_US) | 参照コードの確定状態に応じてラベルを前に出し、停止時には後ろに戻して後続の表示変更を終了。入力、キー所有、記録先、ラベル値とグループは既存の経路を維持。 | 合成 Play と Assist の同一 ID を別々に判定。クリック時に上のラベルだけが押せ、保存キーでも同じ値が記録される。EXIT は表示文と改名前に限り、終了後の未対応構文も拒否。 |
| [ボタンID](https://support.hudl.com/s/article/button-id-sportscode?topic=Glossary)・[背景](https://support.hudl.com/s/article/button-color-sportscode?topic=Glossary)・[文字](https://support.hudl.com/s/article/text-color-sportscode?topic=Glossary)・[出力](https://support.hudl.com/s/article/output-color-sportscode?topic=Glossary) | インスペクタに保存された固有 ID と表示名を分離。SHOW と背景・タイトル・出力の各色を別に適用。色成分は整数百分率。 | TEXT COLOR の記載は赤青緑で、他の RGB 命令と順序が異なる。2・3成分が一致する色だけに限定。ID の欠落・重複を内部 ID で補わない。 |

新しい表示式は前後移動・タイトル色・条件終了・自己 ID のいずれかを含む場合だけ評価する。従来の透明度と SHOW の混在を新たに有効化しない。判定は同一文書内の非連動ボタン、最大20行、再代入なし、各属性に1回の書き込みに限定。表示結果を他のスクリプトの値にせず、保存するのは元の式・レイアウト・画像・割当。編集時の原位置と Report の集計を変えない。未同定の純正リンク5割当・依存する4参照は保留。実機の IME とキーも別途確認する。

合成アーカイブ `Play.synthetic.b64` の SHA-256 は `36c1493ee53b1678e3cbd3cd422df7224616f29420b5dc20067a6efea57450df`。生成元は `scripts/tests/generate-authoring-fixture.py`。表示式は `buttonPresentation.test.ts`、原本・保存コピーの分離は `gateways/presentation.test.ts`、既存 STCW の再描画は `CustomCodeLayout.test.tsx`、実アプリの録画済み・追いかけ・Capture・再開は `scripts/e2e-linked-labels.mjs` で確認する。合成画像を使った受入であり、純正の保存型を特定する証拠には使わない。

### ラベル数を別窓で読み、訂正した場面を再生する

| Hudl の構文上の根拠 | 受入入力と実際の確認箇所 | 境界 |
| --- | --- | --- |
| [LABELS](https://support.hudl.com/s/article/labels-sportscode?language=en_US&topic=Glossary)・[LABEL](https://support.hudl.com/s/article/label-sportscode?topic=Glossary) | 合成アーカイブを直接開き、クリックとキーで記録。確定ごとに主窓と連動窓の表示が8増加し、Report の根拠は1場面増加。録画済み・追いかけ・Capture と再開は `scripts/e2e-linked-labels.mjs`。 | 今のタイムラインの確定分だけ。場面の延べラベル数と映像件数は異なる。別窓への値の受け渡しと映像操作は Sportaglytics 側の組合せ。 |
| [LABEL IN](https://support.hudl.com/s/article/label-in-sportscode?topic=Glossary)・[LABELS IN](https://support.hudl.com/s/article/labels-in-sportscode?topic=Glossary) | 行を絞り開始順で範囲を決めてからラベルを数える。3番目の場面にラベルを付け、延べ4→5、再起動後も7〜9秒を再生。同じ場面に別グループの同名ラベルがあっても3場面を重複せず再生。`scripts/e2e-report-return.mjs`。 | 先頭から正の件数、非負のオフセット。同時開始が切れ目にあれば算出不可。負の範囲や任意集合を含まない。 |
| [グループとラベル](https://support.hudl.com/s/article/group-label-1-sportscode?language=en_US)・[数値条件](https://support.hudl.com/s/article/label-in-group-sportscode) | グループと値を同一ラベルで照合。空の第2引数は値を問わない。数値条件は同一グループの1〜2条件を AND で評価。`domain/instanceCounts.test.ts`。 | 数値は15桁以内の非負十進表記。該当グループなしは対象外、複数値または不正な値は集計全体を算出不可とし、別窓へゼロを送らない。 |
| [OUTPUT COLOR 例2](https://support.hudl.com/s/article/output-color-sportscode?language=en_US&topic=Glossary) | 同じ行で2種類のラベルに該当する場面数を比較。大きい場合と同数以下で出力色を切替。Report では比較相手の根拠も個別に確認し、2場面の再生と Playlist 保存時の ID・区間も照合。`gateways/linkedLabels.test.ts`。 | 2変数、SHOW と単一の大小判定、RGB の整数百分率だけ。ボタンの元色と原本は変更しない。 |

試験資料は自作の合成アーカイブと作業コピー。未同定の数値リンク5割当とそれに依存する4状態参照は、型・世代・方向を確定できる保存標本を待つ。純正生成標本の再生、本人の編集コピー、物理キーと実 IME は別の受入項目。

### 排他切替から映像に戻るまで

[Filter Labels](https://support.hudl.com/s/article/dynamic-filtering-label?language=en_US&topic=Common_Workflows_Scripting) の操作と [CHART](https://support.hudl.com/s/article/chart?topic=Glossary) の映像引数を分ける。ここでの受入入力は合成 STCW と合成アーカイブ。製品が生成したバイナリ、本人の編集用コピー、物理キーの合否を示すものではない。

| 入口 | 受入操作と検査 | 未達の境界 |
| --- | --- | --- |
| STCW の編集 → Code | 保存した Action Toggle から別の Toggle へ右ドラッグ。3つを相互に接続し、クリックとタイムラインのキーで切り替える。直接の排他相手だけがオフになる。同じスイッチの再押下は解除。区間は作らず、既に記録中の Code を停止しない。モード変更と再起動で状態はオフ。録画済み・追いかけ・Capture は classifiedRecordingEdges.test.tsx | 独自形式 v6 の明示設定。生の種類番号を使わない。起動・停止・未知の辺が混じった連結部分は停止 |
| STCW のコード画面 → 連動ラベルを開く | 同一試合の記録窓で Toggle を切り替え、リンクのないラベル専用 STCW で [STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window) による改名を読む。記録窓で条件を再検査する。e2e-action-toggle.mjs では別プロセスでオフから始め、別窓で同じキーを押し、5〜7秒の区間に1件だけ付与。2原本はバイト一致 | 連動ラベルの付与先は開いた側の記録窓。純正由来とローカルの混在、窓間でのコード開始・停止、別試合への転送は対象外 |
| 開く → Report → ラベル絞り込み | 空文字の初期値、2〜32個の自己 ID 参照条件、同じ変数の RENAME、SHOW、行指定の SHOW COUNT を全行解析する。STCW は明示した全対の排他を要求。合成アーカイブでは未分類で未接続の静的な保存名を一時的な絞り込みの選択肢にだけ使う。選択は記録状態と独立。[COUNT](https://support.hudl.com/s/article/count-sportscode?topic=Glossary) の出現回数と再生可能な場面数を分ける。行を絞った2場面と全行の5場面、該当なしと未選択を e2e-report-metrics.mjs で区別 | 未分類のリンク端点は対象外。純正の Action / Make Movie の役割・押下・キーは有効化しない。行を指定しない SHOW の再生集合は全行として明示し、純正での動画の一致は未比較 |
| Report → [グラフの系列を押す](https://support.hudl.com/s/article/create-a-column-chart-sportscode) | 先に宣言した場面集合を表示順で参照する。第4引数が集計と同じ場面変数の場合だけ棒から直接再生。再起動後に系列ごとの場面数と先頭再生区間を検査 | 第4引数なしの棒から自動で映像を選ばない。通常の根拠表示は維持。純正 Chart の軸・外観・別変数の映像は未照合 |

最大の未達は、同じ世代の純正保存データから Action の役割、リンクの向き、排他相手と状態遷移を一緒に識別し、上の操作を純正の元ボタンで再現すること。5割当と依存4参照は正規化前の保存属性と公式操作との対応待ち。物理 JIS、日本語変換確定・保存直後の Space は別の実機条件。下記の旧検証記録は個別時点での結果として読む。


## 一括公開に向けた操作別の受入状況

読取対象はローカルの試合と Code Window。基点は [#612](https://github.com/Kou-ISK/sportaglytics/pull/612) 統合後の `defd7b52`、tree `2a0bdf6b`。下記の M は [macOS の開発ビルド](https://github.com/Kou-ISK/sportaglytics/actions/runs/50579214970/job/156068379257)、W は [Windows の実アプリ](https://github.com/Kou-ISK/sportaglytics/actions/runs/50579215010/job/156068379175)。W の「導入後」はインストール版でも通した手順。素材・キー入力は特記のない限り合成。選択ダイアログへの自動応答は手動 Finder 操作の証拠にしない。実アプリ試験の有無と Hudl での実測は別判定。

| 利用者の入口と結果 | 公式資料から分かること | 入口の自動試験・合成での確認範囲 | 純正実物・未確定事項 |
| --- | --- | --- | --- |
| ファイルを開く → 配置・キー表示 → 名前変更 → 再開 | [ボタン種別](https://support.hudl.com/s/article/button-types-sportscode) と [一括改名](https://support.hudl.com/s/article/batch-rename-sportscode) | あり。M・W導入後 `e2e-sportscode-window-editable.mjs`。元の ID と表示名を分離し原本を再選択 | 旧4標本は構造照合のみ。現行の保存版別フォント、重なり、Finder の手動既定選択は未確認 |
| Code でクリック・割当キー → 記録 → ラベル → 終了 | [記録中のラベル](https://support.hudl.com/s/article/labeling-instances-in-code-mode-sportscode)。最後の対象の順序は不明 | あり。M・W導入後の `--state-text`。グループなしは M の `--ungrouped-labels`。区間とラベルを保存後に照合 | 実編集 .stcw は別の運用標本。開始順と終了順が逆の2場面の後に付ける通常ラベルは未判定 |
| 手動 Code の開始時に自動でラベルを付与 | [動的なボタン名の例の Code 1](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US&topic=Common_Workflows_Scripting) と [ADD LABEL_IN_GROUP](https://support.hudl.com/s/article/add-label-group-sportscode?language=en_US) | [対応条件](sportscode-timer-controls.md#手動コードの開始時に付けるラベル)。合成 state-text で先行1区間・重なる2区間・単独1区間の [AND 条件](https://support.hudl.com/s/article/dynamic-button-name-opacity-change-report)、[グループなし](https://support.hudl.com/s/article/add-label?topic=Glossary)、別のラベルの値とグループを検査。取消、クリック、保存キー、追いかけ、収録時計、作業文書再読込、保存内容を比較 | 純正生成ファイルでの評価時点・追跡 ID の扱い、連動起動、Action Toggle、本人文書は未確認 |
| Label で行を選択 → Tab → 修正 → 再開 | [選択場面の付与・削除](https://support.hudl.com/s/article/label-mode-sportscode?language=en_US) | あり。M・W導入後 `e2e-label-mode-removal.mjs`。複数行移動、付与、再開。Shift+Option クリック削除は M | 物理配列差と純正アプリ同時比較は未確認。Code の直前対象とは別 |
| 手動終了・リード・固定長・再押下・全確定と取消 | [リード](https://support.hudl.com/s/article/add-lead-time-to-a-button-sportscode)、[ラグ](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode)、[キー表](https://support.hudl.com/s/article/keyboard-shortcuts-sportscode) | あり。M・W導入後の `PASS guarded timers` と `PASS Code Window cancel + close`。有効な正のラグと延長を分離 | 純正の有効ラグ0秒、既定時間の継承、旧警告の同一IDでの実測は未確認 |
| 同じファイルで収録中の過去位置・実時間・終了後に記録 | [追いかけ Code](https://support.hudl.com/s/article/code-mode-while-capturing-sportscode) と [Capture](https://support.hudl.com/s/article/capture-mode-sportscode?topic=Coding_Modes) | あり。M と [W 導入後（#635）](https://github.com/Kou-ISK/sportaglytics/actions/runs/50721254298/job/156513801827) `e2e-live-capture.mjs --native-recording-fields --state-text --capture-clock`。10秒の再生位置、収録時計、再開後16秒を区別 | 現行純正のキャプチャ機器の時計・遅延補正は未実測。ファイル名には依存しない |
| 連動起動・停止・排他・Toggle・STATE | [タイマーの起動・停止](https://support.hudl.com/s/article/run-timer-count-instances) の意味と、保存型の復号は別 | ローカル明示リンクの入口試験あり。[合成の排他グループとラベル制限](#排他グループとラベルの記録先)は `classifiedRecordingEdges.test.tsx`。未分類の純正辺を開いて実行する合格試験はなし | 純正の5割当と、それに依存する4つの状態参照は保留。型・方向・連鎖順が不明 |
| Timeline・Code Window の Space、テキスト入力と復帰 | [ボタンの割当](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode)。OS競合時の優先順はアプリの保護規則 | あり。M・W の `PASS diagnostic keyboard and pointer Space ownership`、`PASS Timeline composition`。物理入力の試験なし | 純正19原本は割当フィールドの観測。本人の編集文書の模擬入力結果を物理キー合格にしない |
| 記録中に浮動画面を閉じて再開 | Sportaglytics 内の文書・フォーカス保持。Hudl の終了時の挙動は未確認 | `e2e-resume-code-window.mjs` を録画済み・追いかけ・Capture の合成入力で実行。キー開始、入力欄、反映済みメモ、再表示、ラベル、クリック終了、開始前秒数、保存区間を照合。アプリ再起動後は確定分を検査 | 実 Finder の明示選択、物理入力、本人文書は別判定。録画停止後の別セッションの追記も別操作 |
| Report → 元の場面へ移動 → 修正 → 再生・Playlist | [集計条件](https://support.hudl.com/s/article/count-sportscode?topic=Glossary) と [長さ](https://support.hudl.com/s/article/length-sportscode?language=en_US&topic=Glossary) | あり。M・W導入後 `PASS bound LENGTH`、`PASS filtered Report`。表示、対象 ID、区間、原本不変。GROUP の追加分は下記 | 純正の全スクリプト命令、出力と現行版の実測は未確認 |
| .SCVideo／.scpkg を開く → タイムライン・アングル切替 → 保存再開 → 出力 | [12.95.0 の整列](https://www.hudl.com/releases/sportscode)。格納値の単位は未記載 | あり。M・W導入後 `e2e-sportscode-native-import.mjs` と `e2e-sportscode-content-clock.mjs`。連続、複数タイムライン、分割の各試験は別。2画面出力は IPC | 複数タイムラインと中断を併せ持つ純正生成物は未検証。.scpkg の確認は XML と連続映像に限定 |

### Code Window の仕様と残りの受入条件

保存後のフォーカスはモード変更とは別に検査する。`e2e-sportscode-window-editable.mjs --expanded-keys --state-text` で合成の純正文書を編集し、「別名保存」の書き込み後に浮動窓で最初の Space を押す。映像が進んでから映像窓に移り Space で停止する。作業文書を開き直し、キーを変更して「保存」した後も同様に再生し、今度はタイムラインで停止する。保存先の選択は模擬。編集・Report の両方でクリック後の保存要求と再生要求が各1件、キーボードで保存ボタンを操作した場合は保存要求のみとなることを `CodingPanelWindowScreen.test.tsx` で区別する。

フォーカスの追加回帰は `sportscode-window-editable --expanded-keys --state-text` を使う。合成アーカイブを通常の「開く」で読み、初回編集、Report、ラベルとコードの再クリック、Space のリピート、Shift＋右を押して Shift だけ離す操作、Timeline への移動、模擬変換の順で映像の位置・速度・停止と保存済み場面の不変を照合する。記録中のメモは変換中の Enter とアプリの Enter を分けてから保存結果を照合する。物理 JIS キー、実 IME、実ファイルの未判定リンクは別途確認が必要。

対象はローカルの Code Window。実装の確認には通常のオープンから記録・作業保存・再開までを使う。公開例の各命令を独立に組み合わせた試験と、純正アプリが保存した実物での一致は別に判定する。

| 公式の操作 | 開発版の入口と試験 | 残る証拠・未対応 |
| --- | --- | --- |
| [ボタンの種別](https://support.hudl.com/s/article/button-types-sportscode)・[モード](https://support.hudl.com/s/article/code-window-modes-sportscode) | Code で区間、Label で選択場面を変更。未確定の役割は記録させない | Action Toggle、Make Movie、Chart の保存値と役割の対応。Inactive の表示と参照の識別 |
| [開始前秒数](https://support.hudl.com/s/article/add-lead-time-to-a-button-sportscode)・[終了時間](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode) | 明示値の手動・固定長と再押下。手動コードの複数開始で個別リードを確認 | 文書既定を継承する条件、遅延命令を一時停止・シーク・取消時に扱う時計、複数停止直後のラベル対象 |
| [起動](https://support.hudl.com/s/article/create-an-activation-link-sportscode)・[停止](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)・[排他](https://support.hudl.com/s/article/create-an-exclusive-link-sportscode) | 個別に意味を確定した辺の試験と、文書にある明示命令の実行を区別。旧マニュアルの色と公開17辺は下記の照合記録に限定 | 未確定の5リンクと依存する4参照。原本の内外のクラス・型、端点、設定、発火結果を同じ保存形式で対応付ける必要あり |
| [STATE](https://support.hudl.com/s/article/state?language=en_US) と [PUSH](sportscode-timer-controls.md#同じ開始操作から複数の記録を扱う) | `push-group` 合成原本の直接オープン、クリック・保存キー、開始・停止・複数グループ、件数、再開。既存の1対1も維持 | 異種の連鎖、順序依存の書き込み。純正保存の同一例との比較は未実施 |
| [開始・終了を別のコードで操作](sportscode-timer-controls.md#開始と終了を別のコードで操作する) | 合成 push-switch の直接オープン → 操作元3件、受け手2件をクリック・割当キーで操作 → 競合拒否・状態表示・条件ラベル → 6区間・原本・別名保存・再開。保存 ID の区切りを保ち、2ボタンの名前を結合した表示値と同じ Route が3区間だけに付くこと、追いかけと Capture で別の区間 ID・同じラベルになることを照合。録画済み、追いかけ、Capture の経路を Mac と Windows の試験に含める | 明示された即時命令を組み合わせる。両条件成立時の拒否は誤記録防止策。純正保存例との比較、実物のキーと IME は別途必要 |
| [保存名による状態表示と連動](sportscode-timer-controls.md#保存名で状態を読む) | 合成 push-name を直接開く。クリック・保存キー、0/1、開始・停止・ラベル、追いかけと Capture、作業保存・再開、元バイトの検査 | 公式の名前参照と ID 指定の命令例を組み合わせた試験。純正同条件の保存例、未分類の5リンクと依存する4参照、個別スクリプトの動作は未確認 |
| [自動ラベルと複数の状態](sportscode-timer-controls.md#複数の状態と時間指定を組み合わせる) | 合成 guarded-flow の直接オープン、改名したコードの ID・固定時間と停止条件を使った同時付与、追いかけ・収録、終了後のグループなしラベル、作業保存・再開。映像終端と期限は単体で照合 | 純正アプリでの再評価の順序と同条件の保存標本は未確認。未分類リンクを使う条件と数値の自動解釈は保留 |
| [改名コードから時間指定・ラベル](sportscode-timer-controls.md#改名したコードと時間指定の連動) | 合成 guarded-flow の直接オープン、クリックと保存キー、両方オンの抑止、固定区間中の切替とラベル、保存・再開 | 純正での同時評価順、未分類リンクに依存する状態、複数の条件付きコードを経由する参照、実物の物理入力は未確認 |
| [複数の時刻で開始・終了](sportscode-timer-controls.md#遅延と連鎖) | 合成 push-fork を直接開く → クリックと割当キーで即時・遅延の2経路を開始 → 別の操作元から2区間を時間差で終了 → 条件付きラベル → 8区間を保存・再起動。録画済み、追いかけ、Capture と終了後の再開を同じ文書で検査 | 個別の PUSH 命令を組み合わせたアプリ試験。純正の同時実行順、遅延付き合流、物理キー、IME は未確認。リンク関連5割当・状態参照4件は引き続き保留 |
| [遅延 UP の例2](https://support.hudl.com/s/article/push-button-up-with-delay-sportscode?topic=Glossary)・[遅延 DOWN](https://support.hudl.com/s/article/push-button-down-with-delay-sportscode?topic=Glossary) | [手動 Code の連鎖](sportscode-timer-controls.md#遅延と連鎖)。合成 push-clock のクリック・キー、停止中、追いかけ、Capture、保存再開と原本を照合 | 秒単位は公式仕様。時計の選択、連鎖順、取消時の扱いは安全側の製品動作。純正の同一設定での計測、分岐や遅延ラベルは未確認 |
| [割当](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode)・再開 | 合成キー、入力中の抑止、保存した ID と区間、作業コピーと原本バイトを照合 | 物理 JIS 配列、IME の二段階確定、OS 予約、本人の実ファイルの全操作 |
| [グラフと出力](https://www.hudl.com/sportscode-toolkit/scripts-and-graphs) | 以下の COUNT・INSTANCE・LIMIT・時間・動的表示の確認範囲を維持 | Toolkit グラフの Chart 固有設定、複数文書・全命令への拡張は未確認。公式配布物の実行は今回の試験に含めない |

### Chart の確認範囲

| 操作と根拠 | 明示した作業文書の受入 | 純正からの直接読込で残ること |
|---|---|---|
| [Heat Map](https://support.hudl.com/s/article/create-a-heat-map) | X・Y に異なるラベルグループを指定し、件数系列ごとに該当場面の交点を表示。式の第4引数が同じ変数ならセルから再生する。重複値は1件、欠落・複数値は除外数に含める | 作業文書で指定した座標は0から各上限までを等分割し、原点からの距離を各軸に使う。純正の軸の保存属性、原点・向きの列挙値、複数値の扱い、配色規則は未照合。除外は本アプリの安全策 |
| [積み上げ横棒](https://support.hudl.com/s/article/create-a-stacked-bar-chart-sportscode)・[縦棒](https://support.hudl.com/s/article/create-a-stacked-column-chart-sportscode) | X・Y の軸名、目盛、共通の縮尺。件数はグループの値ごとに棒を分け、色の区分と系列ボタンで同じ場面を再生できる | 作業文書の指定。純正の軸・グループの自動復元とレイアウトは未確認 |
| [Inactive・Make Movie](https://support.hudl.com/s/article/button-types-sportscode?language=en_US&topic=Code_Window_Basics) | 静的な見出しと背景はクリックやキーで記録しない。別の明示ボタンで同じ行の場面集合を SHOW COUNT と SHOW に与え、記録を終えた後にコード画面と Report から映像を確認 | 個々の型番号は未解明。動画のファイル生成や任意のスクリプトの実行は含まない |
| [Code & Report Events](https://support.hudl.com/s/article/code-report-events?language=en_US&topic=Common_Workflows_Scripting) | 明示 Toggle が自分の状態と一意な静的色を読む2行の式。既存の排他とラベルの条件を維持し、オンのときだけ色を変える。状態は保存しない | 純正 Toggle の型と Inactive 内のラベル付与プログラムは対象外。生リンクの分類は変更しない |

合成試験は `e2e-report-authoring.mjs` の作業コピー再起動、5.5〜6.5秒のセルと積み上げ区分、`e2e-paired-recording.mjs` の主窓・追加窓のクリック再生、切替キーとラベル、元文書の保存内容を確認する。`chartCells.test.ts` は同名別グループ、複数値、対象時刻、重複ID、不正なリンクを区別する。これらは実際の純正ファイルや物理キーによる合格証拠には含めない。

| 資料・条件 | 実行する操作と合成試験 | 境界 |
| --- | --- | --- |
| [Column](https://support.hudl.com/s/article/create-a-column-chart-sportscode) と [Column / Pie](https://support.hudl.com/s/article/columns-pie-charts?topic=Common_Workflows_Scripting) | 行を指定して場面集合を変数に束縛し、宣言後の CHART で件数・系列名・RGB を表示。4番目の場面変数は同じ変数のみ。1〜32系列を記述順に表示し、訂正と Undo に追従する | 別変数の映像、重複宣言、未知命令の混在は式全体を拒否。映像は各入力の根拠確認として提供 |
| [Possession](https://support.hudl.com/s/article/calculate-possession-chart?language=en_US&topic=Common_Workflows_Scripting) | 2行を同一ラベルで絞り、各場面を一度ずつ秒数に加算。共通の合計で割って100倍し、ROUND 後の2系列を表示。色は数値指定または一意で独立した静的な純正色参照。テストでは 6秒と2秒から75%と25%、削除後は67%と33%、両方空なら分母なし | 既定は横棒。作業文書の表示設定と純正 Chart の保存型、軸、配置、色の動的参照は別に扱う。生の型には操作やキーの権限を追加しない |
| [Action Toggle](https://support.hudl.com/s/article/button-types-sportscode) と [STATE](https://support.hudl.com/s/article/state?language=en_US) | 編集で明示した単独または排他スイッチを Code でオン・オフ。ラベルの単一IDの STATE = 1 と同じ種類の RENAME または RENAME GROUP の二分岐。スイッチは行を作らず、区間はコードの時計を使う | STCW v6 の追加。純正 Toggle の保存値は未同定。空名、下記の押下色以外の自身の命令、起動・停止リンクとの組合せを許可しない。未分類の5割当と依存する4参照を有効化しない |

**件数グラフから映像へ**　[COUNT](https://support.hudl.com/s/article/count-sportscode?topic=Glossary) と [START TIME](https://support.hudl.com/s/article/start-time-sportscode?topic=Glossary) で確認できる条件を既存の場面選択と共有する。正の行指定に限定し、同一の選択変数を集計と再生に使う。複数ラベル、行と時刻の絞り込み、グループの有無、一意な静的 ID の照合は合成文書での組み合わせ検査。期間を割合にする式は従来範囲を維持。グラフに新たなボタン実行権限は与えない。

[棒](https://support.hudl.com/s/article/create-a-bar-chart-sportscode)・[積み上げ](https://support.hudl.com/s/article/create-a-stacked-column-chart-sportscode)・[円とドーナツ](https://support.hudl.com/s/article/create-a-pie-donut-chart-sportscode)を参考にした[明示的な表示指定](code-window-settings.md#グラフの形式と再生する場面を確認する)は、作業文書のボタンに任意の `reportChartView` を保存する。既定の表示では追加しない。純正アーカイブの種別や属性から生成せず、元の `nativeOrigin` と `nativeDraft` を維持する。軸・凡例の位置や純正での丸め規則は比較待ち。集計結果と再生先は保存しない。未認識の指定は表示設定として受理しない。

**試験の境界**　`e2e-report-authoring` は編集・試算・別名保存・再起動後に、合成の場面を円弧と系列名からそれぞれ再生する。`ReportMetricIdentity.test` は別の時間表示コードが先にある文書で試算の映像を区別する。[Toolkit](https://www.hudl.com/sportscode-toolkit/scripts-and-graphs) の配布案内だけでは保存形式・リンク番号・適用順を判定できない。配布物は未検査で、合成試験は純正原本での結果を示さない。

公式記事は式と操作の根拠。絞り込みには別の合成文書 `filter-labels.synthetic.b64`（SHA-256 `60b52bc2ee14c106c79167026503929297bd102e6127511df5867ae8c67c6170`）を使う。合成の `instance-count.synthetic.b64` は `scripts/tests/generate-authoring-fixture.py` の公開用合成データから生成。SHA-256 は b64 ファイルで `d31af698746b368fafa3efb826667b6ea543bdbd26a7c6f52cefb5cb447e5cbf`。純正の保存標本との照合には保存版、Chart ID、式、設定、入力行、表示が同時に分かる資料が必要。

`e2e-label-mode-removal.mjs` から集計、根拠映像、編集の試算・適用・別名保存、原本バイト、別プロセスでの再計算を確認する。別の合成 STCW は編集で Toggle に変更して保存し、再起動時のオフ、浮動窓とタイムラインのキー、クリック、ラベルを確認。`classifiedRecordingEdges.test.tsx` は再生位置、追いかけ、収録時計の合成入力で区間とラベルを照合。変換中イベントは合成であり、本人の物理キーと日本語変換・実際の確定後の Space は別途確認する。

### 同一 Code Window の保存名・出力・状態

| 操作 | 自動検証の入口と期待結果 | 未確認・保留 |
| --- | --- | --- |
| [Code Window の検索と置換（12.2.38 と 12.2.39）](https://www.hudl.com/releases/sportscode) | 編集で固定コード名、ラベル値とグループ、IDと文書内の名前・出力参照、改名・表示の固定文字を検索・置換。合成 batch-names を直接開く → 保存リンクの相手を Inspector で確認 → Undo → 作業保存 → クリックと割当キーで記録 → 再起動後、区間・グループ・原本バイトを比較。state-text は停止中の STATE 参照元・参照先を単体確認 | IDの同時参照更新は自社の保護策。条件式、リンク先、任意の命令、別文書の書き換えは対象外。リンクの保存順、状態参照行と実行方向を分離。現行世代を識別できる標本がないため、旧式の公開2標本の緑の17辺を現在の数値型の根拠にしない。本人の編集文書の5割当・4参照、物理キー・IME、純正アプリの結果比較は別途必要 |
| [保存名](https://support.hudl.com/s/article/button-name-sportscode?language=en_US) と [出力](https://support.hudl.com/s/article/button-sportscode?topic=Glossary) を別の ID から取得 | 合成 batch-names を直接開き、CSV の変更をプレビューして取り消し、再適用と作業保存。出力を参照するコード・グループ・ラベルをクリックと保存キーで記録。再起動後に原本を開き直し、記録と原本バイトを比較。自動ラベルの変更もプレビュー | 純正製品で作られた同一構成の実物は未確認。別窓の受入条件は下記 |
| [CODE](https://support.hudl.com/s/article/code-sportscode?language=en_US&topic=Glossary) と [CODE ID](https://support.hudl.com/s/article/code-id-sportscode?topic=Glossary) で名前から出力と ID を取得 | 合成 document-output の TOTAL を読む公式例を含む。保存した ID と名前を混在させ、録画済み・追いかけ・Capture で手動と自動のラベル、区間、保存再開、原本バイトを比較。循環・曖昧な名前は保留。別文書は次の行で判定 | 固定文字列の出力のみ。純正実機の複合動作や個人の5割当・4状態参照を証明しない |
| [BUTTON](https://support.hudl.com/s/article/button-sportscode?topic=Glossary)、[BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode?topic=Glossary)、[CODE](https://support.hudl.com/s/article/code-sportscode?topic=Glossary)、[STATE IN WINDOW](https://support.hudl.com/s/article/state-in-window) | 合成 Play と Review の単体検査に加え、実アプリで Play、Assist、Joint を使用。ファイルメニューから開き、記録状態による動的出力を同じ窓と別窓で中継。両窓に同じ保存キー。別窓の Space とクリック、記録済み・追いかけ・Capture、停止後の入力、再起動後の ID・時刻・8組のラベル（うち1組は2窓の条件）、原本バイトを比較。未確定の状態は 0 として扱わない | 公式命令の組合せを検査。ラベル窓を明示選択する入口と最大8段の制限は自社仕様。別試合、循環参照、別窓からのコード開始、純正リンク5割当と依存4参照の型判定、純正製品の実測、物理キー・実 IME は対象外 |
| [動的な改名と SHOW](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US&topic=Common_Workflows_Scripting) と [BUTTON](https://support.hudl.com/s/article/button-sportscode?topic=Glossary) の出力を同じ文書で受け取る | 合成 state-text を通常オープン。1コード記録と2コード同時記録で受け手のラベル値とグループが切り替わる。クリック・保存キー、逆順、取消、停止後の無効化、再開後の記録を `PASS dynamic SHOW` と `PASS cold tracked labels` で照合。受け手を先に保存した場合も同じ | 同一文書の独立した純正由来 Label 間の基礎ケース。公式例の Action Toggle の役割や排他接続を推定しない。公式の各命令を組み合わせた合成対照。純正製品での同時実行順と本人の編集文書は未確認 |
| [STATE](https://support.hudl.com/s/article/button-state-sportscode?topic=Glossary) の変数と [グループ付きラベル](https://support.hudl.com/s/article/add-label-group-sportscode) | 合成 state-text の録画済み・追いかけ・収録・再起動で固定名、出力、開始順、条件ラベル、追加入力の対象と記録時刻を比較。未分類のリンクを読む条件は変数経由でも無効 | 純正の再評価順は未確定。5割当と依存する4参照、物理入力や IME の合格根拠にはしない |
| [PUSH BUTTON DOWN](https://support.hudl.com/s/article/push-button-down-sportscode) と [UP](https://support.hudl.com/s/article/push-button-up-sportscode) の例2 | [手動 Code からの開始・停止](sportscode-timer-controls.md#スクリプトで別コードの開始と停止を連動させる)。合成 push-pair を直接開く。クリックと割当キーで同時開始、操作元だけの停止、受け手の STATE でラベル付け、別対の同時終了を検査。録画済み・追いかけ・Capture・再起動後に時刻と原本を照合 | 数値リンクを一切含まない合成入力。純正生成のファイルや実機との比較、複数段、Toggle と遅延は未確認 |
| [保存された UP と DOWN を別々の手動コードに適用](sportscode-timer-controls.md#同じ操作で前の区間を閉じて次を開始する) | 合成 push-handoff を開き、クリック・保存キーで前の区間を閉じて次を同時に起動。別々の開始前時間、状態に従うラベル、操作元を含む5区間をディスクから照合。録画済み・追いかけ・Capture・作業コピーの別プロセス再開で確認。原本バイトを維持 | 各受け手が開始・停止条件を個別に持つ場合のみ。命令順に依存する組、純正生成原本・実機入力は未照合。未分類5割当と4参照は対象外 |
| [方向から種別への起動](https://www.hudl.com/blog/sportscode-building-blocks-scripted-video-analysis-with-sportscode-elite) | 下記の旧標本の9辺を転記。合成アーカイブをデコードし、図で向きを確認済みの辺だけを試験で明示分類。クリック・割当キー、逆方向、保存後の読み直し | 製品の数値分類は保留。自動化した実アプリ試験では同じ辺の未分類時に余計なラベルが入らないことを検査 |
| [ラベルの対象](https://support.hudl.com/s/article/button-types-sportscode) と即時 PUSH DOWN | 明示した条件式から静的ラベルを操作元の開始時に付与。保存グループと値、開始済みのコード、手動訂正との順序、再開を合成で検査 | 停止前適用・不明な順序・停止命令の Label は対象外。純正生成の同条件ファイルとの動作照合は未了 |

### 次の判定に必要な最小の一次資料

- **未分類リンク**　対象の保存形式を識別できる属性と、その形式で端点の役割・方向・効果・適用順を結び付ける資料を用いる。公開された仕様表や設定図と対応する未変換標本でよい。比較できる場合は同条件の無接続、逆向き操作と結果も記録する。製品ビルド番号や一定数の新規作成ファイルを必須にしない。1種の立証から別の型や4つの STATE の順序へ外挿しない。
- **実務ファイルと物理入力**　既存の許可済み編集 .stcw コピー1件を、既に日本語入力が使える通常ログイン中の Mac で検査する。版、配列、ボタンの安定 ID、旧録画時間警告と現診断を端末内で照合。下記の2試合で変換確定とアプリの保存を分け、最初の Space が対象だけを一度動かすことを実測する。原本・識別子・キー一覧は共有しない。
- **時刻基準**　純正生成の2アングル1試合で、片方が遅れて始まり停止・再開したパッケージ1件。生成・最終保存・再生の各版、純正の0秒、両角度の同一イベントと空白前後のフレーム、境界をまたぐラベル付き区間の参照結果が必要。数値 offset の解釈を1例で一般化しない。

### GROUP による同一場面の絞り込み

[Hudl GROUP](https://support.hudl.com/s/article/group-sportscode?topic=Glossary) の例1・3・4・5に対応する。指定値と指定グループは同じ場面内の別々のラベルに存在してよい。ラベル値を指定した否定ではグループが場面全体にないことが条件。例2の値なし否定は複数グループ混在・ラベルなしの判定が明瞭でないため実行しない。Find のグループ＋値の対とは別の条件。

- `e2e-label-mode-removal.mjs` では合成アーカイブを直接開き、対象行の2件から1件だけをラベルで訂正。未確認2→1、確認済み0→1、再開後に各4〜6秒と7〜9秒を確認し、行とグループで選んだ2件を Playlist の保存 ID・区間で照合する。
- `--state-text` は別グループの値と状態連動で追加されたグループを同一場面で数える。録画済み、追いかけ、収録時刻、再開後の実保存とボタン表示を照合。未知の型・リンクや他の式に GROUP の解釈を許可しない。

## 12.95.0 を基準にするローカル互換の確認

参照する製品は macOS 版 [Hudl Sportscode 12.95.0](https://community.hudl.com/releases/sportscode)。この版の Import Video では自動整列を選ぶと撮影時刻を維持し、間を空白映像で埋める。Align Angles は録画の停止と再開を含む複数クリップを同期する。この説明だけから保存フィールドの単位、起点、ファイルの並び順は判定できない。作成版と最終保存版が分からない文書には、この版で生成したという印を付けない。

| 操作 | 受入条件 | 証拠と残り |
| --- | --- | --- |
| ファイルを開く | 通常の開く、ドロップ、OS の明示的なアプリ選択を別々に試す。開く前後のバイトを照合し、作業文書から再開する | 対応する構造は下表参照。編集済みの .stcw は実務フローの確認用。純正アーカイブの証拠には使わない |
| [記録中のメモ](https://support.hudl.com/s/article/live-notes-while-coding-sportscode) | コード開始 → Control + = → 入力 → Enter → コードを閉じてメモを確認。入力中の Space と割当文字はテキスト。取消・再開始・別の場面には引き継がない | 合成 state-text を通常・追いかけ・Capture で使用し、Capture は再起動後も ID・区間・メモ・ラベルを照合。複数同時の明示選択は独自操作。実物の物理キー、IME、純正の自動入力設定は未確認 |
| [コード開始時・終了時のメモ](https://support.hudl.com/s/article/add-notes-on-activation-or-deactivation-sportscode) | Inspector で各コードに設定 → 別名保存 → 再起動 → キー・クリック・リンク停止 → Enter → 対象区間の時刻・ラベル・メモを照合 | 明示 STCW v9。合成の `e2e-link-editing.mjs` を録画済み、追いかけ、Capture で使用。固定長の入力中終了・同時終了・取消・結合・Undo・追加窓・変換中のキーは単体試験。待ち順と取消方針は本アプリの仕様。純正保存フィールド、純正実機の発火順、物理入力と実 IME は未確認 |
| 集計式を試して保存 | [Calculate Time & Length](https://support.hudl.com/s/article/calculate-time-length?topic=Common_Workflows_Scripting) の Building 例を原文で入力。合成 CWcode2SC → 時間カード → 試算・取消・未知命令拒否 → 1件 6〜7 秒を再生 → 式を適用 → 別名保存 → 新プロセスで .stcw の式と映像を再確認。元の試合と純正バイトを保持（e2e-report-authoring） | 公式の式を用いた自社画面。純正アプリでの操作比較、私物、未分類リンクは未検証 |
| 順番を絞って場面を修正 | [INSTANCE](https://support.hudl.com/s/article/instancesx-sportscode?language=en_US)・[LIMIT](https://support.hudl.com/s/article/limit-sportscode?topic=Glossary)・[条件付き上限](https://support.hudl.com/s/article/limit-instances-based-conditions?topic=Common_Workflows_Scripting)・[末尾](https://support.hudl.com/s/article/show-the-last-number-actions-sportscode)・[ラベルモード](https://support.hudl.com/s/article/label-mode-sportscode) | 部分対応。合成アーカイブで抽出→元場面に移動→ラベル付け→更新・保存→コールド再生を scripts/e2e-report-return.mjs で確認。場面の確認・選択 UI は Sportaglytics の補助。純正 UI の再現、同時刻の順位、追加入力順や負の一般形、未解明リンクの動作は未確認。 |
| Report で時間と比率を確認 | [保持率の計算部分](https://support.hudl.com/s/article/percentage-ball-possession-bar-sportscode)・[時間](https://support.hudl.com/s/article/calculate-time-length?topic=Common_Workflows_Scripting)・[平均](https://support.hudl.com/s/article/scripted-building-blocks-average-instance-length?topic=Common_Workflows_Scripting)・[件数合算](https://support.hudl.com/s/article/run-timer-count-instances?language=en_US) | 部分対応。合成 CWcode2SC の直接オープン、選択中の Timeline で場面の削除と取消、集計更新、元バイト保持と STCW 別名保存、再起動後の映像確認を scripts/e2e-report-metrics.mjs で検査。純正アプリでの同一ファイル比較、重複区間や端数の完全一致、チャート描画、Toggle、複合リンクは対象外。 |
| 条件付き集計から映像を確認 | [COUNT](https://support.hudl.com/s/article/count-sportscode?language=en_US&topic=Glossary) 例2・4〜8、[終了秒](https://support.hudl.com/s/article/end-time-sportscode?language=en_US)、[時間帯とボタン ID](https://support.hudl.com/s/article/count-actions-that-happen-in-time-range-sportscode)、[Filter Labels](https://support.hudl.com/s/article/dynamic-filtering-label?language=en_US&topic=Common_Workflows_Scripting) の固定条件。 | 合成ファイルの直接オープン、ラベル修正後の2件、再起動後の映像とプレイリスト ID・秒、追いかけと Capture の確定件数を照合する。件数は重複を除いた場面数。グループ指定、重複時の純正表示、物理キーと実ファイルは未確認。独立した Report で同じ変数の集計と場面指定を読む。純正 Action 種別の解読・動作やリンク連鎖の証拠にはしない。 |
| Code の件数表示 | [COUNT](https://support.hudl.com/s/article/count-sportscode?topic=Glossary) の全件・行名と [コード自身の行](https://support.hudl.com/s/article/dynamically-change-button-color-using-scripted-variables-sportscode) の表示を区別する。記録名に数字を混ぜない。 | 合成 CWcode2SC で複数ラベル付き6場面のうち指定行3、自分の行0。クリックとキーで2場面を追加し8・3・2。再起動と元バイト、追いかけ・Capture の確定区間も照合。Report の場面操作は独自補助。純正実機の更新タイミングや表示位置、集計と他命令の混在は未確認。 |
| 配置・キー・リンク | 重なり、色、表示名、割当と表示フラグを区別。同名の別 ID を含めクリックとキーで同じ区間・ラベルを得る | 生のリンク型と Toggle は世代別の照合待ち。未知の両端と未解釈の命令を実行しない。未対応を警告し、独立したボタンを確認する |
| [Find の検索対象](https://support.hudl.com/s/article/use-the-find-window-sportscode?language=en_US) と [論理検索、未保存条件](https://www.hudl.com/blog/build-save-and-share-advanced-searches-in-the-new-and-improved-find-window) | Front Timeline 上のグループとラベル値を組で絞り、選択場面を Label モードで修正。[検索結果の更新](https://www.hudl.com/releases/sportscode) と再表示を確かめる。 | 合成ファイルでの検証。条件はラベルの AND・OR・除外に既存の自由語を組み合わせる。コードウィンドウからの入口と条件の画面配置は本アプリの設計。複数試合横断、保存共有、Quick Find や Advanced Find 全体は含まない。 |
| [Label モードでの複数行移動](https://support.hudl.com/s/article/label-mode-sportscode?language=en_US) | 再生位置を指定し複数行を選択。Tab／Shift+Tab で時刻順に選択・シークし、クリックと割当キーで選択場面だけに付与。 | `scripts/e2e-label-mode-removal.mjs` の合成 .CWcode2SC と .stcw で原本・別行・再起動後の全場面を比較。境界、同時刻順、実機 IME と純正アプリ比較は別。 |
| 通常のタギングと録画 | 同じファイルで録画済み映像と追いかけの再生位置、明示した収録時計、シーク後と再開後を検査。入力中の Space は文字、Return 確定直後の Space は選択先だけを操作 | ファイル名から用途を決めない。映像・タイムライン・コードウィンドウ間の移動、別試合への誤送信、IME、ノートとラベルの各編集欄を別々に判定する |
| 2アングル・複数タイムライン | 同時開始の連続映像と、下記の時差・途中停止を分ける。同名の記録がある2文書を切り替え、片方の編集が他方に漏れない | Sportaglytics の macOS・Windows 合成試験と、純正生成の .SCVideo で同一配置が復元できるかを別々に記録する |
| オンライン連携 | ローカルの動画、文書、スクリプト、書き出しをネットワーク操作に依存させない | Hudl アカウント、共有、クラウドへの同期・投稿はこのローカル互換の判定に含めない |

### Code Window の読み取り・実行・操作の対応表

参照点は macOS の Hudl 公式資料と #607 統合時の実装。検査用の合成アーカイブは Hudl の実保存標本ではありません。下表の「確認」は Sportaglytics の検査範囲です。

| 根拠 | 読み取る設定 | 共通の実行処理 | 操作・証拠 | 保留 |
| --- | --- | --- | --- | --- |
| [開始前](https://support.hudl.com/s/article/add-lead-time-to-a-button-sportscode)・[終了と延長](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode) | 個別開始前、終了秒、再押下の有効フラグと値を別々に保持 | 手動終了、固定長、再押下延長。確定後だけ集計 | [#607 Mac](https://github.com/Kou-ISK/sportaglytics/actions/runs/50556468344/job/155996881953) の録画済み・追いかけ・Capture。今回の `state-text` は固定長と手動の行から割合も照合 | 既定時間の継承、終了0の解釈、純正時計と物理機器の差 |
| [停止リンク](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)・[タイマー](https://support.hudl.com/s/article/run-timer-count-instances) | 原本の端点、方向、数値型を保持 | 未分類の両端を起動しない。集計でもリンク付きの行・色・出力を除外 | `nativeCountColor.test.ts` で各端点と独立コードの対照 | 同一保存世代で方向・型を分離した純正資料、Toggle とラベル付与順 |
| [2行の割合と色](https://support.hudl.com/s/article/dynamically-change-button-color-using-scripted-variables-sportscode?language=en_US&topic=Common_Workflows_Scripting) | `script_code`、`m_identifier`、`m_backgroundColor.cw`。未知種別の参照は静的データのみ | 自己行2件の件数式と9行の集計式を別々に検証。未丸め値で判定。曖昧な ID、混在命令、不透明度不明は不採用 | `instance-count` でクリックとキー、0/3 → 2/3、削除で2/2、Undo、分子映像、境界変更・別名保存と再開。色の無指定域と分母ゼロは単体試験 | 純正アプリでの表示フラグ・分母ゼロ表示。出力ボタンの操作権限や未知の型は推定しない |
| [入力と操作](https://support.hudl.com/s/article/keyboard-shortcuts-sportscode) | 保存キーと表示を分離。配列差を推測変換しない | 編集中は文字入力を優先。記録中の取消と終了を区別 | [#607 Windows](https://github.com/Kou-ISK/sportaglytics/actions/runs/50556468322/job/155996881950) と今回の E2E でタイムラインと浮動窓を交替。試算欄の Space と割当文字を対照 | 許可済み編集コピーの残る6割当と旧警告の安定 ID 照合、物理キー、日本語 IME の候補確定とメモ保存後の最初の Space |

### 件数表示付きのコードを参照する連動操作

| 根拠 | 保存定義 | 共通処理と操作 | 検証範囲 |
| --- | --- | --- | --- |
| [Hudl の自己行の件数](https://support.hudl.com/s/article/dynamically-change-button-color-using-scripted-variables-sportscode?language=en_US&topic=Common_Workflows_Scripting) と [STATE](https://support.hudl.com/s/article/state?language=en_US) | 自己行の全件だけを表示する単独の式。個別の時間設定と ID を検証 | 確定件数が 0 でも起動中は STATE が 1。閉じると件数を保持したまま 0。連動ラベルをクリックと保存キーで付け、グループと区間をコールド再開後にも確認 | 合成 instance-count と state-text。時刻・ラベル・件数を通常、追いかけ、Capture で比較。公式の各命令を組み合わせた自社試験で、純正実機での組合せは未確認 |
| [BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode)・[RENAME](https://support.hudl.com/s/article/rename-sportscode)・[BUTTON COLOR](https://support.hudl.com/s/article/button-color-sportscode) | 一意な保存名の前・後・両側に定数文字列を付け、同じ状態条件で改名と色を指定したコード | 全組を検証し、条件が一つ成立した場合だけ開始可能。開始時の行で終了。名前や色の参照が不明、競合、命令混在なら実行しない | nativeCounterState.test.ts で ID・順序変更、保存再開、両方起動、途中切替を検査 |
| [STATE](https://support.hudl.com/s/article/state?language=en_US)・[AND](https://support.hudl.com/s/article/and-sportscode?topic=Glossary)・[グループの改名](https://support.hudl.com/s/article/rename-label-group?topic=Common_Workflows_Scripting) | [条件付きラベルの合成例](sportscode-timer-controls.md#記録条件ごとにグループと値と背景色を切り替える)。一方だけ記録中という条件を各命令に明記 | 片側の名前と色、条件別のグループ、透明度を反映。両方停止・両方記録ならこの例では待機。リンクを起動しない | state-text を直接開き、録画済み・追いかけ・Capture のクリックと保存キー、区間・ラベル・原本・再開を検査。両方同時、未知参照、条件不一致は単体と文書試験で区別。本人文書の未分類リンク5件および依存する状態判定、純正実機の評価順、物理入力は未認定 |
| [起動と停止の例](https://support.hudl.com/s/article/run-timer-count-instances?language=en_US) | 参照 ID から端点まで一意に追えてもリンクの型や発火順は不明 | 実行不能の式で直接の IF 条件がリンク付きコードの STATE を読む場合は該当行も案内。画面表示だけに使い、未判明の状態を 0 としない | 識別可能な形式と公式の対応表、または同じ保存世代のリンクなし、起動のみ、停止のみ、排他のみの対照で型ごとに判断。各端点を片側ずつ入れ替え、実際の開始・停止、ラベルの対象、発火順を照合する。旧公開標本の値は流用しない |

### 行とラベルの時間を確認して映像に戻る

[Hudl LENGTH の例1・2](https://support.hudl.com/s/article/length-sportscode?language=en_US&topic=Glossary) を `reportMetric.test.ts` で原文のまま検査する。行の場面集合を変数へ入れた後の `SHOW LENGTH` と、行内の単一ラベルの時間を変数へ入れた後の `SHOW` が対象。場面に付いた対象名が一意の場合にその場面の長さを使う。同一場面で対象名が重なれば「算出不可」とする。ラベル独自の開始・終了や重複時の純正の計算法は未確認。

合成 .CWcode2SC を直接開く `scripts/e2e-label-mode-removal.mjs` で行の時間が削除・取り消しで6→4→6秒、ラベルの時間が訂正で0→2秒となることを検査する。保存した .stcw を別プロセスで再開し、同じ7〜9秒の1場面を再生する。式は Report の読み取り専用。キーやリンクを許可する根拠にはしない。

### 分割映像の検体と未確認の範囲

[Hudl のパッケージ取得](https://support.hudl.com/s/article/download-from-hudl-to-hudl-sportscode)と[複数アングル取得](https://support.hudl.com/s/article/download-multiple-angles-from-league-exchange-sportscode)はサインインを伴う操作。確認した公開資料に、生成版・保存版と配置の正解が判明した複数クリップの実パッケージは見つかっていない。12.95.0 は操作の参照版。合成ファイルの生成版ではない。

| 代表ケース | 今回照合するもの | 純正での確認に必要な一次資料 |
| --- | --- | --- |
| 2角度・4ファイル、別時刻開始と中断 | 下記の撮影日時を確認して配置。通常の開く→編集→再起動→原本を再度開く→場面再生→2画面出力 | 作成・最終保存・再生版と出所が判明した .SCVideo / .scpkg。各カメラの録画開始・停止、タイムラインの0秒、空白前後の対応フレーム。ファイル名、更新時刻、数値 offset だけでは確定しない |
| 2角度、1ファイル内の中断 | 下記の空の編集区間だけで自動配置。副映像の元の300フレームと再開後の150＋150フレームをデコードして順に比較 | 純正でこの編集リストを作ることと、同じ場面 ID・時刻・ラベル・出力画素を確認できる実例。音声やフレーム並べ替えのある入力は範囲外 |
| 未分類のリンク5件 | 実行保留。編集済み文書と旧形式の例は世代の証明に使わない | 同じ保存世代の型・方向・発火条件の仕様、またはリンク1辺ずつの対照とクリック・キーでの開始終了記録 |

両方の映像試験は macOS の開発ビルドと Windows インストール後の検査に含める。Windows は初回と再起動の実行ファイルとパッケージ状態を照合し、同梱の FFmpeg で合成と出力検査を行う。入力選択と日時確認は自動応答、書き出しは実アプリの IPC。OS の手動ファイル選択や純正アプリの再生試験とは区別する。

### 時差と途中停止の独立した対照

`scripts/e2e-multi-clip-playback.mjs` の合成 .stpkg を使う。主映像は A が 0〜6 秒、B が 6〜12 秒。副映像は C が 1〜7 秒、D が 8〜14 秒。開始を含み終了を含まない。副映像の 0〜1 秒と 7〜8 秒は空白とし、主映像はその間も進む。D を 7 秒から詰めて再生せず、C の最終画面も残さない。境界前後で連続再生、往復シーク、アングルの切替、別プロセスでの再開、2画面書き出しの画素を照合する。保存した ID と位置、素材のバイトも比較する。

この対照は秒が明示された作業文書を使う。純正の自動整列や音声による同期推定の合格には数えない。純正 offset から分割区間を一意に配置できない場合、元ファイルを変更せずに止める。以下の確認付き経路を分けて扱う。将来、生成版と撮影時刻が分かる許諾済み標本で、同じ境界が直接開いた時点から復元されることを別途確認する。

### 映像内の明示的な空白による直接オープン

[Hudl 12.95.0](https://www.hudl.com/releases/sportscode) の停止と再開を含む整列を操作の基準とする。ファイル内の時刻は [QuickTime 編集リスト](https://developer.apple.com/documentation/quicktime-file-format/edit_list_atom) と[エントリの定義](https://developer.apple.com/documentation/quicktime-file-format/edit_list_atom/edit_list_table) に従う。各アングルの宣言は映像1本、offset 0。副映像の v0 elst の media time が −1 の区間だけを空白とし、movie と media の時間単位を分ける。日時やファイル名は使わない。

| 操作 | 受入条件 | 検証範囲 |
| --- | --- | --- |
| 通常の「開く」から再生 | 連続した主映像14秒、副映像は1ファイルで0〜1秒と7〜8秒が空白。日時の確認なしで再生し、往復シーク、角度切替、再開直後のローカル時刻を確認 | `node scripts/e2e-sportscode-content-clock.mjs --movie-edits`。合成 MP4 と .SCVideo、macOS Electron、ファイル選択を自動化 |
| タイムラインで編集して再起動 | 4.5〜9.25秒の場面をメモ変更後に同じ原本から再開。場面 ID、時刻、グループ付きラベル、メモと場面再生、2画面書き出しの境界画素、元の全バイトを比較 | 同じ試験。出力はアプリの書き出し IPC。実試合・純正生成ファイルでの採用状況と同等性は未確認 |
| 誤配置を防ぐ | 区間の再使用、開始サンプルのずれ、再生速度変更、音声トラックの消失を伴う分割を拒否 | `sportscodeMovieEdits.test.ts`。この試験はファイル間の中断やゼロ以外の純正 offset の根拠には使わない |

### 分割 .SCVideo の確認付きオープン

[Hudl Sportscode 12.95.0](https://www.hudl.com/releases/sportscode) の収録時差と空白を維持する操作を参照する。[Apple のコンテンツ作成日時](https://developer.apple.com/documentation/avfoundation/avmetadataidentifier/quicktimemetadatacreationdate) に基づく配置は本アプリの選択肢。日時が撮影開始を表すこととタイムライン原点は操作者の確認を要する。Hudl が同じ属性を使うか、各世代の stream.json の offset をどう解釈するかは未確認。

| 操作 | 入力と合格条件 | 証拠の範囲 |
| --- | --- | --- |
| ファイルメニュー → 日時確認 → 再生 | 上記と同じ4区間を合成 MP4 に時差付き日時で記録し、保存値は日時と意図的に異なる値にする。0秒と配置を表示し、アングル切替、空白に戻るシークと D の再開位置を検査 | `scripts/e2e-sportscode-content-clock.mjs`、合成 .SCVideo、macOS Electron。ファイル選択と確認応答を自動化 |
| 編集 → 再起動 → 同じ原本から再開 → 書き出し | 区間をまたぐ場面の ID・時刻・メモ・ラベルを維持。再生と2画面 MP4 で空白両側の映像と黒画素を確認し原本全体をバイト比較 | 同上。書き出しはアプリの IPC を使用。純正生成ファイル、実カメラ同期、書き戻しは未確認 |
| 配置を取り消す、日時が欠ける、素材が変わる | キャンセルは保存先なし。日時なし・重複・共通の空白は拒否。ミュート指定は別途確認。確認後の時刻やコピーした尺の変化を検出。再開時に副映像だけの更新も別作業とする | `sportscodeContentClock.test.ts`。合成の日時と実ファイルシステム |


### 一括受入の確認範囲と残る条件

| 項目 | 今回判定できること | 未確定・別試験 |
| --- | --- | --- |
| 明示ミュートを含む分割映像 | `e2e-sportscode-content-clock.mjs --muted-pair`。合成2角度・4本・2タイムライン。初回の副音声除外と日時の確認、タイムライン切替、空白前後の再生とシーク、編集、再起動、2画面出力。主映像2本のバイト、副映像600フレームと音声なし、出力の440 Hzと880 Hz、元フォルダ、非選択タイムラインを照合 | [Hudl のリリースノート](https://www.hudl.com/releases/sportscode) は映像と音声の角度選択を説明する。パッケージ内の真偽値から行う除外はアプリ独自の明示選択。純正の音量・切替・出力規則やオフセットの単位は未確定 |
| 未分類のボタン間リンク | 公開操作説明と同世代の端点情報を結びつけられない辺は実行しない | 同世代の対照文書と設定の対応が必要。旧形式の数値を流用しない |
| ファイル起動と入力 | [#615](https://github.com/Kou-ISK/sportaglytics/pull/615) は合成の起動・再表示・入力と記録を検査。[#505](https://github.com/Kou-ISK/sportaglytics/pull/505) の使い捨て Mac の別宣言での操作と区別 | 現行候補の Finder での明示選択、既定不変、本人の物理キー・IME は別途実機確認 |

## Code Window の互換契約

互換の方向は **Sportscode → Sportaglytics**。利用者は対応する純正ファイルを変更せずに開く。再登録、ボタンの複製、プロジェクト名・チーム名による分岐を要求しない。同じ機能を .stcw で作成したときも、記録対象・順序・時刻・キーの意味は Sportscode を基準にする。Sportaglytics 独自機能は明示的に選べる追加機能とし、読み込み時に純正の指定を置き換えない。これは目標であり、現時点で全機能に合格していない。

原本のバイト不変、端末内作業文書の再開、記録した Timeline の再読込を別々に検査する。拡張子の変更、純正バイナリへの書き戻し、他製品への逆変換は受入条件外。既存 .stcw は従来の形式で読み、開いただけで記録・書き換え・リンク再分類をしない。実ファイルは最終受入用とし、製品はファイル名や固有のボタン名を識別に使わない。

### Code Window の操作別受入記録

比較の基点は #604 統合後の develop `0cd3bdb7`（tree `0fa0c846`）。[Mac PR](https://github.com/Kou-ISK/sportaglytics/actions/runs/50537807913/job/155938566602) と [Windows PR](https://github.com/Kou-ISK/sportaglytics/actions/runs/50537807852/job/155938566241) は合成素材による Sportaglytics の実アプリ試験。現行 Hudl 実機との一致、作成版・最終保存版を特定した純正検体、署名配布版の試験は別欄で管理する。

| 利用者の操作 | 通った範囲とログの手掛かり | 残る判定条件 |
| --- | --- | --- |
| 開く | ファイル選択から合成 .CWcode2SC を直接開き、配置を持つボタンを編集。両 OS の `e2e-sportscode-window-editable.mjs` で作業文書と原本を区別 | Finder の既定・実ダブルクリック、全フォントの見え方、保存世代別の実物照合は別試験 |
| 入力する | 手動キー、引き継いだキー、クリック。録画済みは両 OS。Mac は追いかけの再生位置 10 秒、Capture、再開後 16 秒で `PASS live notes`。入力中の Space、取消、場面別メモとラベルを照合 | 物理 IME の候補選択とアプリ側の確定、その後最初の Space は別操作。編集済み実ファイルのリンク 5 件とスクリプト 1 件は、旧録画時間警告と安定 ID で突合するまで同じ対象としない |
| 連動・スクリプトを実行 | `PASS manual STATE Code` と `PASS native COUNT AND`。Mac で追いかけ、Capture、再開後に 1、2、3 件。[#603 Mac](https://github.com/Kou-ISK/sportaglytics/actions/runs/50532484547/job/155921905153) の `e2e-report-authoring.mjs` は式を編集して該当映像を確認 | STATE・組み込み集計とリンクの発火は別判定。世代と方向を裏付けられない純正数値リンク、未知条件は実行しない。下表の型別の根拠が必要 |
| 保存して再開 | 原本不変、別名保存した .stcw の再利用、試合の再読込を独立に確認。Mac の `PASS cold Capture notes` は ID・メモ・ラベル・区間を照合。[#603 Windows](https://github.com/Kou-ISK/sportaglytics/actions/runs/50532484588/job/155921905318) でも式の再開を検査 | 端末内の作業状態は原本パスと内容に依存。移動・原本更新・別端末への自動引継ぎを保証しない。持ち運びには別名保存を使う |

### 純正の ID から試合別の名前を反映する

[公式 Batch Rename](https://support.hudl.com/s/article/batch-rename-sportscode) と [機能比較](https://www.hudl.com/products/sportscode/tiers) を操作の根拠にする。認識するのはファイル内の識別子と型で、表示名、チーム名、キー値で対象を選ばない。

| 操作 | 受入試験 | 未確認・対象外 |
| --- | --- | --- |
| 開く・編集 | 合成 `batch-names.synthetic.b64` を .CWcode2SC として直接開く。リンク対象を含むセットの適用拒否、別セットのコード名・ラベル値変更、派生する記録名とグループの確認、Undo を検査 | 現行純正アプリで作った同一標本との比較。リンクの分類は行わない |
| 記録・再開 | `e2e-sportscode-window-editable.mjs --expanded-keys --state-text` で録画済み映像へクリックと割当キーから記録。原本を再選択し、プロセス再起動後も作業文書、場面 ID、行名、区間、ラベル、原本のバイトを照合 | この改名操作と Capture 中の再利用の組合せ、実キーボード、物理 IME は別試験 |

### 保存値から操作結果への照合

対象は Apple keyed archive を読める .CWcode2SC と、その読取情報を保持する .stcw。内部の snapshot v1 と nativeDraft の v1 は Hudl 製品版を示さない。既存 .stcw は形式版1〜5を識別し、純正由来の情報は別途検証する。作成版・最終保存版の不明な公開4標本の構造とハッシュは下表に記録した。12.3.0 の保存境界を全世代での読取保証に使わない。

| 保存された指定 | 実行と検査 | 未達・旧データ |
| --- | --- | --- |
| m_codeButtons、m_codeButtonType、m_identifier、名前、フレーム | アーカイブ参照、スクリプト ID、表示名を分け、元の配置・文字・外観を保持する。実行するコード／ラベルは Code モード用に投影する | 未知のボタン種別は無効。フォントや重なりの全組合せは未照合 |
| m_hotkey → m_keyEvent、m_showHotkey | [割当](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode) と表示を分離。クリックと保存キーで同じボタンの最終区間・ラベルを比較。未割当にはキーを生成しない | 配列差・重複・IME・別窓は [記録キーの境界](native-recording-shortcuts.md) を参照。物理キーボード全種は未確認 |
| [記録時の重複結合](https://support.hudl.com/s/article/merge-overlapping-instances-sportscode?language=en_US&topic=Manipulate_Video_Files) | 合成アーカイブの内側 `$top.m_mergeInstancesDuringCoding` が直接の真偽値 true の場合だけ、確定時に新規区間と同じ行で重なる連続部分を結合。既存のうち最も早い ID、手動結合のメモ・ラベル規則を使う。表示中・非表示のタイムラインと Undo/Redo を検査。合成 `join-row` と `separate-row` で Lead、クリック・キー、集計と再開を比較 | false、欠落、不正値では既存どおり別区間。不正値は未解釈と記録。XML 取込、単に接する区間、無関係な重複は対象外。公式は記録時の設定を説明。保存型、境界、残す ID・メモの純正実測は未確認 |
| [読み取り専用](https://www.hudl.com/releases/sportscode)（12.2.48） | 内側 `$top.m_isReadOnly` の直接の true で編集と作業文書の保存を抑止。Code での試合への記録、Report 閲覧は維持。false と欠落では従来の権限に従う。不正値は警告し保護。いずれも原本再読込で作業文書の古い観測を更新し、勝手に書き戻さない | 公式で編集抑止を確認。別名保存の抑止は本アプリの保護方針。合成標本での型照合であり、純正実物・別世代は未確認 |
| [窓の不透明度](https://www.hudl.com/blog/hudl-sportscode-update-august-2020) | 内側 `$top.m_windowOpacity` の直接の有限値を `windowOpacityRaw` として保存し、再開時に保持 | 保存単位・適用対象と全画面時の条件を確定できず、未解釈リストに残す。ボタンの不透明度とは分け、描画に未適用 |
| 警告後のラベル記録 | 合成 `state-text` の記録中に未解釈の状態参照をクリック。警告の表示と解除で次のラベルの中心を動かさず、元の座標で押せることを確認。Capture では1.5秒の期限内に13入力、全6クリックの宛先、保存済みの全10ラベルを照合 | 本アプリの入力保護。未解釈のリンクを実行しない。合成入力と物理キー・実IMEは別検査 |
| Capture 時刻の有効期限 | 直前の取得開始から500msで入力可能表示を取り下げ、次の有効な応答で復帰。応答待ちを疑似時刻にせず、遅延 PUSH の強制実行や自動再送をしない | 自アプリの時計保護。遅延応答と表示の不一致は制御時計で再現。過去のキー待ちとの因果は未確定 |
| ウィンドウ既定 Lead（[旧公式マニュアル](https://static.hudl.com/craft/SportsCodeManual-2.pdf#page=45)） | 内側の `$top.m_defaultLeadTime` に直接保存された有限・非負の秒数を `nativeDraft.defaultLeadSeconds` に保持。個別指定が明示 false のときだけ継承し、個別の明示0秒も優先。合成 zero-lead は圧縮原本から5キーの候補、旧作業文書、2〜4秒と別名保存を検査。window-lead は0.75秒の開始補正、個別0.5秒、1秒の自動終了を録画済み・追いかけ・Capture・再開で照合 | UID・真偽値・負数・非有限値を秒と解釈しない。単独の旧コピーの未解析値は解除しない。原本からの再読込時だけ解決できた項目の旧警告を取り除く。アーカイブの版やリンク番号の根拠にはしない。合成試験と純正実測を分ける |
| [Lag と再押下](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode)・[個別 Lead](https://support.hudl.com/s/article/add-lead-time-to-a-button-sportscode)・[旧版の既定値](https://static.hudl.com/craft/SportsCodeManual-2.pdf#page=45) | Lag が明示 false なら延長・期限を設けず手動終了。合成 dormant-lag 原本を開き、1秒を越えた後のラベル、クリックと割当キー、個別0.5秒、作業文書、追いかけ・Capture・再起動を照合。unread-lead は既定値の未解読と明示0秒を区別 | 個別 Lead が無効で既定値の記載もないときは押下位置を使用する旨を表示。純正での既定秒数や保存上の省略規則は不明。記載のある未解読の m_defaultLeadTime の継承、自動終了での Lead 不明、延長指定だけがあり Lag の有効・無効が欠ける場合は停止。作業コピーの値は書き換えない |
| m_hasCustomLeadTime、m_customLeadTime、m_hasLagTime、m_lagTime、m_lagTimeIsReactive | 明示された個別リードと正のラグを既存の自動終了処理に渡す。[再押下](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode) 有効時は終了前に再度押すと同じ区間を延長する。[旧マニュアル](https://static.hudl.com/craft/SportsCodeManual-2.pdf) は補助資料。4秒開始、リード1.25、ラグ1.5、5秒再押下で開始2.75、終了は無効5.5／有効6.5を合成回帰にする | 再押下位置からの再計時は本実装の検証値。現行 Hudl の端数丸め・同時刻境界は実測なし。継承値不明の自動終了・矛盾は無効 |
| m_scriptData、script_code、m_primaryName、m_secondaryName | [BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode) と [RENAME GROUP](https://support.hudl.com/s/article/rename-group-sportscode) を含む対応文字列プログラムの全体が解決した後に記録名とグループを検証。空の初期値を明示的に補う合成入力を追加 | 未知命令、未解決・重複 ID、最終値が空の動作を実行しない。条件・任意のスクリプト実行は対象外 |
| m_codeButtonLinks、m_fromButton、m_toButton、m_type、m_applyLabelBeforeDeactivations | [公式比較](https://www.hudl.com/products/sportscode/tiers) の排他を基準に、ローカルの A→B→A は切替時の区間、ラベルとコードの排他は指定コードだけへの付与を検査。最初の排他リンクを新規作成したラベルには対象限定を設定 | 純正の数値型は未同定。方向・順序フラグを保存し、関連ボタンを無効化。旧 .stcw のリンクは自動移行しない。ローカルの開始リンクでの区間複製は純正の独立起動と別。連鎖・停止順は未達 |

新規合成データはリポジトリ内の生成器から作成。旧公開ファイルは同梱しない。単体の照合と、アプリの「開く」からの通し試験を別に記録する。後者は既存の `node scripts/e2e-sportscode-window-editable.mjs --expanded-keys` に追加し、固定・延長・スクリプト指定の3ファイルを使う。純正アプリでの実測と同一とは扱わない。

### 同じ Code Window を録画中と録画済み映像に使う

[Hudl のモード説明](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US)では Code は再生ヘッドの位置への記録、Capture は収録中のリアルタイム記録。ファイル名による切替はしない。Sportaglytics ではコードモードでパッケージの時刻を使う。録画中と停止処理中の一時的な映像末尾でラグを切り詰めず、確定した尺でのみ終了を制限する。

- `node scripts/e2e-live-capture.mjs --native-recording-fields` は合成カメラとネットワークの収録中、続いて同一試合の保存・プロセス再起動後に同一の `reactive-recording.synthetic.b64` 由来の .CWcode2SC をファイルメニューから開く。各回、位置 T でクリック、T+1 で C、T+2 で Shift+C、Space で再生・停止。T は順に10秒、16秒。区間 [T−1.25, T+2.5] が1件だけ増え、スクリプト由来の名称・グループ・ラベル、既存区間の ID と内容、原本バイトを照合する。
- 収録中の対照は位置を固定するため追いかけ再生でタグ付けし、収録自体が進行し続けることを確認する。既存のライブ位置の連続再生検査と別に扱う。純正ボタンを実時間のライブ位置で操作する対照、実カメラ、実 Hudl での比較は未確認。録画済み単一映像の `--expanded-keys` でも同じ区間判定を使う。

#### 操作時刻と収録再開を別に判定する

[Code Window Modes](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US) で区別される再生位置と実時間について、同じ Code Window のまま次の各行を独立に判定する。確認済みの区間は `95df9cb8` の Linux 合成試験。クリックと割当キーで作った記録の ID、区間、グループとラベルを保存後に照合する。

| 操作 | 判定する時刻・結果 | 現在の根拠と不足 |
| --- | --- | --- |
| 録画済み映像で Code | シーク後の再生ヘッドを基準に前後時間を適用 | `--expanded-keys` で通常 2.75–5.50 秒、延長 2.75–6.50 秒。停止後の試合を再度開いた場合も 14.75–18.50 秒を確認 |
| 収録を続けて巻き戻し、過去の位置で Code | 収録末尾が進む間も、選んだ位置に記録する | `--native-recording-fields` で 10 秒から操作して 8.75–12.50 秒を確認。追いかけ再生での結果 |
| 明示的に Capture Mode を選び、実時間で記録 | 巻き戻した映像を表示したまま、同じ操作を収録時刻に反映できるか比較する | `node scripts/e2e-live-capture.mjs --native-recording-fields --capture-clock` で同じ合成ファイルの再生位置と収録時刻、クリック、割当キー、自動終了、再起動後の ID を照合。現行 Hudl の遅延補正・端数処理の同等性は未検証 |

### タイマーの起動と停止の受入例

[Hudl のタイマー手順](https://support.hudl.com/s/article/run-timer-count-instances?language=en_US)（2026年1月22日）で指定された3本の接続を個別に扱う。次の番号は例のボタン名で保存形式の数値ではない。各ケースを個別の初期状態で、クリックとファイル内の割当キーからそれぞれ試す。例の時刻は合成パッケージの秒数。前後の余白はゼロとする。

| 操作 | 対象 Code #2 の確認 | 対照 |
| --- | --- | --- |
| Code #1 → Code #2 の起動 | 4秒で Code #1 を開始。Code #2 は4秒から記録中となり、7秒で直接終了すると [4, 7] が1件 | 起動リンクなしでは開始しない |
| Action Toggle #1 → Code #2 の起動 | 4秒で Toggle #1 を操作。Code #2 を7秒で直接終了し [4, 7] を確認 | 起動元をコードとして別に記録しない |
| Action Toggle #2 → Code #2 の停止 | 4秒で Code #2 を直接開始し、7秒で別ボタン Toggle #2 を操作。対象だけが7秒に終了 | 停止リンクなしでは終了しない |

全ケースで既存の同名別 ID の記録 [1, 2] を保持し、対象 ID・時刻・件数を保存再開後に照合する。文字列スクリプトによる改名を併用する場合は別の対照とし、同名への誤操作や二重起動を検出する。**未達**。純正の型番号・順序・トグルの保存表現は未同定で、リンクを含む純正入力の実行は許可しない。未同定の種別にキーと同名を持たせても、クリック・キー経由で別の記録を終了できないことをコントローラーの負例で検査する。

`recordingLinkEdges.test.tsx` は上の3操作を復号済みの単一リンクとして記録処理に直接渡し、保存処理へ渡る区間を検査するための合成対照。Toggle #1 の例にあるボタン状態の判定や押下状態の変更、連鎖の順序、純正ファイルからの自動接続は含まない。現段階では Toggle の入力は試験内だけで、製品のファイル入口には接続しない。既存 .stcw のコードからの起動リンクは従来どおり同じ区間の複製を維持する。

Toggle の合成対照では開始と停止に異なる操作元 ID を使う。方向が逆、複数の辺、未解明の種類、対象 ID の欠落・重複は実行しない。表示名が変わっても ID を維持し、同名の別ボタンが存在しても一意な ID のボタンを開始できる。ただし既に別の記録が同名行を使用中なら、その記録を上書き・停止しない。合成の意味が確定した単一操作の対照と、純正保存形式から操作元を識別して実行する試験の合否を分ける。後者は未対応で、前者も統合試験の実行結果を別に記録する。

純正由来のコード・ラベルを操作したときは、アプリ設定にある同名の起動・停止・排他を暗黙に当てない。元のコードと無関係な行の作成や終了を防ぐ。アプリで作成した通常ボタンからの設定リンクは従来どおり使う。

## 作業フロー別の判定

「対応済み」は記載した合成条件で最終結果を検査した範囲に限る。「部分対応」は入口・内容・保存のいずれかに制限がある。「未対応」は実行経路がないもの、「検証不可」は正規の比較環境や版付き実物が必要なもの。公開版の判定にはその版のリリース記録を使い、開発中の試験と区別する。[Hudl の現行機能比較](https://www.hudl.com/products/sportscode/tiers)は操作の分類に使う。保存形式の仕様や全契約での提供を示す資料ではない。

| 操作 | 判定と結果を検査する入口 | 未達・次の対照 |
| --- | --- | --- |
| .SCVideo → 表示を選択 → 編集 → 再開 | 対応済み（合成2映像・2文書）。`e2e-sportscode-native-import.mjs --retain-timelines` でファイルメニューから2件目を選び、1件目へ切替。映像進行、同じ元IDの分離、ノート・ラベル・時刻保存、重複オープンの復帰、再起動後のフォルダ選択とドロップ、原本全バイトを照合。 | 部分対応。全件を端末内で保持。別端末・改名・原本更新で自動継承しない。日時確認による分割配置は別試験。純正 offset・純正の音声選択と同じ動的な切替・純正書き戻しは未対応。 |
| .CWcode2SC → 通常の開く／ドロップ → 編集 → 再開 | 部分対応。`e2e-native-working-path.mjs` と `e2e-sportscode-window-editable.mjs` で配置・記録・端末内の再開を検査。持ち運びには .stcw で別名保存。 | Finder 一覧と既定選択後のダブルクリックは検証不可。隔離 Mac で未割当と他社既定を各々維持し、起動前・起動後の受渡しを検査する。OS イベント注入だけでは合格にしない。 |
| .SCpkg の手動選択／.SCTimeline／.TLCodes → 映像と関連付け | 部分対応。下表の構成で変換。選択中の .SCTimeline の書出しは空行・ID・色・ラベル・区間を再読込して照合。 | 書き出し済み XML と映像1本の直接再開は下記。それ以外の変換不要の再開は未対応。全世代での純正再読込は検証不可。 |
| Code／Label → キー・クリック → 保存 | 部分対応。[割当表](native-recording-shortcuts.md)と `e2e-code-window-package-focus.mjs`、`e2e-code-window-recording-keys.mjs` でモード・重複・入力中・Space・別試合を分離。記録結果と再生状態を判定する。 | 実 JIS 配列切替、実 IME、OS が渡さないキー、全原本割当の比較は検証不可。 |
| [Code Window での全確定と全取消](https://support.hudl.com/s/article/keyboard-shortcuts-sportscode) | 合成 state-text の手動・固定・延長の3行を同時に開始。Esc で全取消、再操作後 Tab で全確定。クリック・割当キー、付与したラベル、既存区間不変、収録後の再起動と保存コピーのツールバー操作を照合。 | キーは浮動 Code Window 本体でのみ有効。終了予定と同時なら期限を優先し、複数同時終了後は最後の1行を推定しない。純正アプリの同時処理順、実機配列・IME は未照合。 |
| ボタン参照・時間指定・リンク | 部分対応。既知の参照と時間指定を `e2e-code-window-script-names.mjs`、`e2e-native-button-timing.mjs` で改名・開始終了時刻まで照合。 | 未解釈スクリプトとリンク依存動作は未対応。表示・保存と実行を区別し、警告を維持する。 |
| Timeline → Matrix／Find → 再生・Playlist | 部分対応。`e2e-front-timeline-matrix.mjs`、`e2e-front-timeline-find.mjs` で表示中の対象と結果を検査。 | Quick Find 候補、Advanced Find 論理条件、Saved Searches の同等性は未確認。 |
| Report → 条件・集計 → 根拠場面 | 部分対応。`e2e-code-window-report.mjs` で .stcw テンプレートの 2/4、0/4、0/0、別試合への再割当と ID・時刻を照合。 | 独自テンプレート。純正 Chart 全構文や Statistical Window との互換は未確認。.stad と PDF／PNG は独立して維持。 |
| Playlist → シーク・並替・スライド・動画 | 部分対応。下表の .stpl を検査。純正 .SCPlaylist 読込は未対応。 | 参照型・独立型と行名オーバーレイは下記の実物対照待ち。 |
| 再生 → 6倍往復 → 解放 → 再開 | 部分対応。`e2e-held-reverse.mjs` と `e2e-low-rate-reverse.mjs` の合成映像で検査。 | 許諾と同一性を確かめた長尺実物で冷・温別に逆方向初画面と連続時の最大間隔を測る。 |

### 公開仕様から再現できる操作

ライセンスや純正文書の入手を待たず、次の合成入力を実アプリで検査する。
2026 年 1 月 21 日付の Hudl Support と[製品比較表](https://www.hudl.com/products/sportscode/tiers)を期待動作の根拠とする。
[現行の更新履歴](https://www.hudl.com/releases/sportscode)のリンク表示修正から保存値の意味は判断できない。
以下の時刻、キー、名前はテスト用。保存値の復号や純正での再生結果まで確認できたことを意味しない。

| 根拠と操作 | 合成入力と確認する結果 | 検査の境界 |
| --- | --- | --- |
| [ボタンの種類](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)と製品比較表のラベル先限定 | 9〜10秒に Recorded、9.5〜11秒に Secondary を記録。両方が動く間に通常ラベルをクリックし、Secondary だけを指定したラベルを J で押す。両方が記録を続け、保存された Phase/Open は両方、Result/Won は後者だけ。8〜9秒の同名コードは無変更。 | 明示したローカルのリンク。コード同士の排他 A→B→A と一方向停止の検査も維持。自動起動の連鎖順や純正の番号との対応は未確認。 |
| [通常ラベルの付与先](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)（記録中または最後に記録中だったコード） | リンク・スクリプトなしで A を2秒、B を3秒に開始し、B を4秒、A を5秒に終了。6秒に通常ラベルを押す。Code と Capture のそれぞれでクリックと割当キーを別々に試し、保存・再開後に付与先（最後に開始した B、最後に終了した A、またはなし）を記録する。ラベル操作による新規区間と別タイムラインの変更はともに0件。 | 選択済み場面に付与する Label Mode とは別。正規の参照環境で未検証のため、開始順と終了順が異なる場合の対象は未確定。推測で実装しない。 |
| [ボタンへのキー割当](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US) | 合成 Code Window を開き、C でコードを記録、Shift+C でラベル付与。別名保存・再起動後に対応を照合。 | 修飾単独は割当対象外。文字と物理キーの配列差や OS が奪う組合せは別検査。 |
| [Passing Matrix の例](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes)（2016 年の資料） | team-a の表示名を編集し、BUTTON NAME 参照と RENAME が作る名前を保存・再開。存在しない参照は診断。 | ローカルで扱える構文だけ。旧記事の条件分岐・状態判定を含む全文や実行順の互換を主張しない。 |
| [映像ファイルの取り込み](https://support.hudl.com/s/article/import-a-video-file-sportscode?language=en_US) | 同じタイムラインに2アングルがある合成 .SCVideo を通常の「開く」から開く。両方の再生、ノート保存、フォルダ選択とドロップで再開、原本不変を照合。 | 複数アングルを同じタイムラインで使えることを確認。Hudl の新規作成時の移動・変換・並べ替えとは別の操作。 |

リポジトリ直下で `pnpm e2e:prepare` 後、各行の順に実行する。

```sh
node scripts/e2e-multi-clip-playback.mjs
node scripts/e2e-sportscode-window-editable.mjs
node scripts/e2e-code-window-script-names.mjs
node scripts/e2e-sportscode-native-import.mjs
```

### 純正リンクの実行を許可するための比較

[旧版マニュアルのリンク説明](https://static.hudl.com/craft/SportsCodeManual-2.pdf#page=50)は比較項目に限定する。現行の正規利用環境で版・ビルドを控え、A→B 起動、A→B 停止、A/B コード排他、L とコードのラベル先限定を各1辺の独立文書にする。逆向き、ラベル順序、連鎖、循環は別々に比較する。各々クリックとキーで開始・終了順、区間、付与先 ID と重複数を記録する。保存値との対応を確認するまで色や番号から推測しない。代替はリンクに依存しない手動の記録・ラベル操作。現行版の比較は検証不可。

## 既存の個別検証記録

| 入口 | 現在の実装・検証単位 | 次の実物検証 |
| --- | --- | --- |
| Code Window → 開く → 純正 .CWcode2SC | 元のボタン ID を表示名から独立させ、編集コピーで配置・色・フォント・重なりを保持。A/B を参照する改名、ローカルのコード・グループ付きラベルを記録し、別名保存・終了・再開する。#424 の回帰試験と #425 のリンク端点・方向の表示を参照。 | Hudl で異なる ID に同じ表示名を付け、重なるボタン・矢印を配置する。19原本で m_hotkey → m_keyEvent と m_showHotkey が独立し、割当ありは表示88・非表示35だった。#432 は合成データで「割当あり・表示」「割当あり・非表示」「未割当・表示」の3ケースを保存し再開した。配列を替え、同じ物理キーから異なる文字を入力する試験で発火規則を確認する。未対応スクリプトには理由を表示する。 |
| 起動 → .SCVideo | タイムラインを明示選択。各アングルに開始位置0の連続映像1本が宣言された場合に取り込み、シーク・終了・再開を検査する。複数保持を選ぶ #429 は別々のタイムライン文書を保存し、切替前の編集を確定して再開できる。#433 は角度ごとの音声設定で true・false・指定なしを区別して保存し、ミュートが指定された角度を取込前に表示する。 | 合成 .SCVideo の2タイムライン切替とコールド再開は #429 で検証済み。同一場面 ID を含む Hudl 側の2タイムラインでも各文書の独立性を照合する。音と映像の識別用に各アングルに異なる音と時刻を入れる。分割境界の直前・境界・直後、0以外の開始位置、無音設定を通常再生・シーク・再開・書き出しで照合する。 |
| .SCpkg／単体 .SCTimeline／.TLCodes | .SCpkg は対応する XML と選択した素材を使う。#426 は確認済み構造の単体 .SCTimeline と利用者が選んだ映像を変換。.TLCodes は確認済み世代の XML plist に限定する。 | 参照素材を別の場所に置き、同名で長さが等しい別映像も用意する。キャンセル時はコピーを作らず、明示選択した映像が再開後も使われることを確認する。未確認の世代・描画・時刻の意味を推定しない。 |
| .SCPlaylist | Sportaglytics のプレイリスト文書で再開・編集・書き出しを検査。純正参照型／独立型のコンテナ読込は未確認。 | 同じ合成2クリップとスライドを参照型・独立型で保存し、映像を移動した場合も検査する。参照先と同梱素材、順序、開始終了、ノート、スライド、音声を照合し、コピーを再開する。 |
| Code Window → レポート、Matrix、Find | #427 の対象は選択したパッケージの1タイムライン。コード行を分母、グループ付き複数ラベルの AND を分子にする。該当映像を再生し同じ場面をプレイリストに送る。 | ラインアウト10件中、指定2条件の両方に該当する5件を用意する。別グループの同名ラベル、条件片方だけの場面を除外し、結果の件数・ID・時刻を照合する。#427 の合成データで5/10件を確認。#434 の Find は2ページ目から全120件、#436 の Matrix はグループ付き行から10件を .stpl に保存して場面IDと時間を照合した。複数ソースの Report、ネイティブの計算スクリプト実行は別々に検証する。 |
| プレイリスト → Organizer／Sorter → 書き出し | 合成素材でシーク、並べ替え、スライド、行単位・全体の MP4 を検査する。#422 は Sportaglytics の Organizer の現在行名を使用する。 | 行の移動・改名と元タイムラインの改名を分けて操作し、プレビューと書き出しの画素を照合する。Sportaglytics の合成映像を実際に書き出した #431 では、元行だけの改名は文字の差0画素、Organizer 行だけの改名は30画素。下記の手順で Hudl 側の挙動を判定する。 |

チーム名は任意である。A/B は合成例の参照先で、パッケージの必須項目や固定された二つのチームを意味しない。

## 映像が欠落した試合の移行

同じ映像に複数タイムラインを使う運用を対象とする。[Hudl のタイムライン間の行コピー](https://support.hudl.com/s/article/copy-rows-between-timelines-same-video?language=en_US)

1. 合成の `.SCVideo` から最初に開くタイムラインを選ぶ。別映像を選ぶ操作を取り消し、保存先に何も作られていないことを確かめる。
2. 全タイムラインの保持を選び、同名・同じ尺で内容の違う2本のうち指定した映像を使う。コピーされた映像のバイト、両文書の行・色・区間・ラベル・ノート、重複する元の場面 ID の分離を照合する。
3. コピーで別タイムラインへ切り替え、アプリを終了する。選んだ映像の元パスを切り離してコピーを開き、同じタイムラインが選ばれて実映像を再生できることと、元の両文書が変わっていないことを確かめる。

この試験は、既に観測した JSON 構造を合成して行う。純正ファイルの世代、分割・オフセット、純正プレイリストの交換は個別に照合する。コード付けは[ユーザー定義キーの検証表](native-recording-shortcuts.md)と[コードウィンドウの設定](code-window-settings.md)を参照。

## 保存した版と再読込の判定

[Hudl のリリースノート](https://www.hudl.com/releases/sportscode)には異なる境界がある。Code Window は 12.3.0 で開いて編集すると以前の版では開けない。Playlist は 12.57.0 以降で**新規作成**した文書に別の制約がある。古い文書を新しい版で開いただけの場合と、編集して保存した場合を分ける。拡張子や入手日から作成版・最終保存版を決めない。

各試験で以下の3欄を独立に記録する。未実施の欄に他の合格結果を転記しない。

1. **原本から開く**。元のままファイルメニュー・ドロップ・Finder の各入口で開く。原本と全内包ファイルの相対パス・バイト長・SHA-256 を前後比較し、表示・操作結果も照合する。形式変換が必要なら直接オープンには含めない。
2. **端末内で再開**。作業内容を変更し、プロセスを終了。同一プロファイルで同じ原本を開き、編集・選択・区間・付与先を再確認する。別名で保存した .stcw／.stpl／.stpkg を開く検査は別記する。
3. **純正へ返す**。書き出した別文書を指定版の正規 Sportscode で開き、同じ入力でレイアウト、リンク順、ラベル、区間、再生と出力を比較する。原本の再読込や Sportaglytics 内部での往復から合格を推定しない。純正出力がない場合は未対応。

| 資料・試験 | 作成版 | 最終保存版 | 読み込み版 | 原本から開く | 端末内で再開 | 純正へ返す |
| --- | --- | --- | --- | --- | --- | --- |
| [Passing Matrix 公式記事](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes) の [legacy サンプル](https://static.hudl.com/craft/Passing_Matrix.CWcode2SC) | 不明 | 不明 | 下記 CLI のみ | 構造を確認、画面未検証 | 未実施 | 未対応 |
| [Hudl 公式記事の入力文書と出力文書3点](https://www.hudl.com/blog/sportscode-building-blocks-scripted-video-analysis-with-sportscode-elite)（legacy） | 不明 | 不明 | 下記 CLI のみ | 構造を確認、画面未検証 | 未実施 | 未対応 |
| Code Window の旧版作成文書の複製 | 12.3.0 未満の実測版を記入 | 元の版／12.3.0 での編集保存を分ける | Sportaglytics の版と比較用 Hudl の旧版・12.3.0 以降を各記入 | 実物未実施 | 実物未実施 | 未対応 |
| Playlist の参照型／独立型 | 12.57.0 前後を分ける | 編集保存した実測版を記入 | 読み込んだ製品・版を各記入 | .SCPlaylist 未対応 | 未対応 | 未対応 |

実測時は OS、製品のビルド、入口、期待した結果、実測値、キャンセル・失敗後の原本不変も添える。私物のファイル名・パス・ハッシュ・スクリプトは公開記録に含めない。公開サンプルを取得した場合だけ取得元とハッシュを記録し、旧資料だけで現行リンクの数値を解釈しない。

### 旧公開サンプルの構造検査（2026-12-13）

Linux で Sportaglytics `dd974196` の `python3 scripts/inspect-sportscode-window.py <ファイル>` を使用した。対象は公式記事から入手した Apple binary plist 4点。読み取り前後に `sha256sum` で同一性を照合した。表の数は順に `buttons` 件数、空でない `scriptSource` の件数、`links` 件数。全件で `issues` は空。本文と原本は同梱しない。

| 公開ファイル | バイト | ボタン / スクリプト / リンク | SHA-256 |
| --- | ---: | --- | --- |
| [Passing_Matrix](https://static.hudl.com/craft/Passing_Matrix.CWcode2SC) | 8870 | 10 / 5 / 11 | `91d96f90f2a2906f1fd41c47e8760c7202e05070000d05b0fa811fa5a32f8178` |
| [basicplaytype](https://static.hudl.com/craft/basicplaytype.CWcode2SC) | 17250 | 15 / 0 / 9 | `0758d9185d341b60722bc6f34a991eb9665f28a3e342388b1b0dcced3e89cb67` |
| [Basic-Pick-and-Roll](https://static.hudl.com/craft/Basic-Pick-and-Roll.CWcode2SC) | 190014 | 5 / 1 / 0 | `9a9a90c095981214b9727b41ab56574058284a45044ce48958596df5018e4f90` |
| [Synergy-Pick-and-Rolls](https://static.hudl.com/craft/Synergy-Pick-and-Rolls.CWcode2SC?v=1472850150) | 219269 | 45 / 40 / 0 | `57fb6b4b3ede9e9d8d03358028009ae78899eea3acfb73c080145d61c286c33b` |

`fromObjectKey` と `toObjectKey` をボタンの `objectKey` で引き、保存された **起点ボタン種別・リンク種別・終点ボタン種別** の順に `kindCode` を数える。Passing_Matrix は (0, 1, 1) が8件、(0, 0, 0) が3件。basicplaytype は (1, 1, 1) が9件。旧記事の説明と複数辺の保存値だけでは現行版のリンク型・操作順・ラベルの適用先を確定できない。スクリプトの実行も検査外。公開ファイルが差し替わった場合は別の標本として扱う。

### 公開図と保存された個別辺の再照合

上表の4ファイルと [basicplaytype の図](https://static.hudl.com/craft/sportscode-building-blocks-image-1.jpg)、[Passing Matrix の図](https://static.hudl.com/craft/codewindow.png) をリポジトリ外の同じディレクトリに元のファイル名で保存し、`python3 scripts/check-hudl-public-edges.py /path/to/public-samples` を実行する。クエリはファイル名に含めない。6点の SHA-256 を固定し、図を目視転記した行・列と `m_frame.cg` の座標を照合する。画像認識やスクリプト実行はしない。出力は辺の UID、保存方向のボタン UID と座標、両端と辺の種類、図の線、終点の停止前適用。起点の同フラグは全辺 false。UID は標本内限定。

| 図の対応 | 辺 UID（列順） | 保存されたボタン UID（from → to） | m_type | 終点の停止前適用 |
| --- | --- | --- | --- | --- |
| basicplaytype 左列・緑上向き | 395,398,399 | 186,209,232 → 2 | 1 | false |
| 中列・緑上向き | 400,401,402 | 255,278,301 → 78 | 1 | false |
| 右列・緑上向き | 403,404,405 | 324,347,370 → 53 | 1 | false |
| Passing Matrix 中段から上段 TO・緑上向き | 313,314,315,318 | 2→166, 56→194, 83→222, 277→250 | 1 | true |
| 中段から下段 FROM・緑下向き | 306,309,310,316 | 2,56,83,277 → 138 | 1 | false |
| 中段の紫線・矢印なし | 311,312,317 | 2→56, 56→83, 83→277 | 0 | false |

[プレー種別の記事](https://www.hudl.com/blog/sportscode-building-blocks-scripted-video-analysis-with-sportscode-elite) は方向ラベルから種別ラベルへの起動を説明する。9辺ともスクリプトなし。[パスの記事](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes) の上段4個は対応する中段の識別子を各1件参照する。下段中央の緑は保存名が PLAYER 3 でも y=124 の UID 138 で、[Inspector 図](https://static.hudl.com/craft/Inspector.png) と同様に4件の参照、状態による改名と START の件数条件を持つ。図の START と同名の灰色コード（y=164、UID 110）は接続されない。中段4個は個別リード10秒・ラグ5秒、再押下延長なし。TO と FROM の順序差をリンク数値だけで説明できない。

緑17辺は保存方向と図の矢印が一致。紫3辺は端点だけ一致し、操作方向や排他効果の実測ではない。4標本とも内外の NSKeyedArchiver の `$version` は 100000、外側のクラスは共通で、不透明な16バイト値の意味は未確認。作成・最終保存した製品版を一意に判別できず、記事年、標本名、ハッシュ、配置、数値で製品のリンク実行を有効にしない。

[Action を介した起動と停止](https://support.hudl.com/s/article/links-code-action-buttons?language=en_US&topic=Common_Workflows_Scripting)では、開始と停止を担うコードと、これを仲介する2つの Action を分けている。上表で緑の9辺はラベル間、8辺はコードからラベル、紫の3辺はコード間で、該当する仲介役を比較できない。停止前適用の真偽もリンクの起動・停止を表す属性には使えない。現在の保存形式の照合には、同じ外側クラス・文書版・内部レコード構造の原本と、どの辺で誰が開始・停止するかを判別できる同一例の設定図または操作結果が必要。公式手順だけで現行の数値や状態参照を解禁しない。

### 図から検証した動作と形式識別の限界

[現行機能表](https://www.hudl.com/products/sportscode/tiers)にある起動・停止・排他は操作の意味を示す。旧マニュアルの緑・赤・紫の凡例も図の解釈に使える。いずれもファイルの列挙値の定義ではない。プレー種別の図と原本の照合記録では、方向ラベルを選ぶと上の種別ラベルも起動する。中段から上段に起動するパスの例では、同じ緑でも前後の適用順で対象が変わる。

- `scripts/tests/generate-authoring-fixture.py` の label-fans は左・中・右の UID、型、向き、停止前適用だけを上表から転記した。名前、グループ、キー、コード、配置、コンテナは合成。元ファイルの複製ではない。
- `classifiedRecordingEdges.test.tsx` では、図で照合した方向を試験側で渡す。録画済み・追いかけ・Capture の各時計で9辺をクリックとキーで操作し、区間に方向と種別が1件ずつ、種別を直接選ぶと種別だけになることを照合する。同じラベルを再押下しても重複せず、開いている区間がないときの対象は推測しない。1辺でも逆向き、分類漏れ、重複、順序不明ならその連結成分を停止する。
- **識別の反例**　旧読取処理（#626）では、外側の root のクラス名だけを変えた2つの binary plist で、原本 ID が変わっても全ボタンと nativeDraft が一致した。由来を保存していない編集 JSON のみから元のクラスを復元できない。これは情報の消失を示す実験であり、別世代で実際に数値の意味が変わった証拠ではない。既存の標本照合記録には外側と内側の完全なクラス階層・属性型の対照がない。3本の矢印が集まる形と種類1だけでは、この反例を排除できない。
- 自動判定を加える場所は、外側と内側を同時に確認できる直接読み取り時。対応形式を区別する属性の組、未知フィールドの扱い、参照の一意性、端点と順序を検証し、再開時も同じ原本で再検証する。作業 JSON の自己申告やファイル名、ハッシュによる実行許可は使わない。
- 既存の公式原本がある環境の `--hudl-samples-dir` 検査では、9辺とパスの11辺を個別に照合し、読み取り後の原本バイトを比較する。公式原本での実行、純正アプリ上の挙動照合、合成アーカイブでの実行は別判定とする。

### 原本の構造と再開時の照合

[ADR 0092](adr/0092-native-code-window-archive-provenance.md) に沿って、構造の識別と記録許可を分ける。原本から新たに確認した根拠だけを実行判定に渡す。今回追加した構造情報だけで自動実行を認める数値リンクは0種類。

| 段階 | 受入と証跡 | 残る判定 |
| --- | --- | --- |
| 原本を開く | 内外の keyed archive、両方の版、外側の固定キー・クラス記述と参照、圧縮有無を正規化前に検査。ボタン・辺・スクリプトのクラス階層、UID と属性の型を記録。例として 8>d は UID の参照先が辞書。archiveProfile.test.ts の合成対照で別クラスを区別 | nested-keyed-100000 は入れ物の識別まで。属性の欠落や上限到達を issues に残す。作成版・最終保存版は不明 |
| 操作 | 合成 archive-profile の9辺は既存の図との照合記録から端点を転記。クラス・配置・キーは合成。分類済みの実行モデルの試験と、クリック・割当キーで未確認の辺を実行しないアプリ試験を分離 | 同じ端点やクラス名、JSON の自己申告では動作を決めない。公式旧原本が利用できる場合に限り --hudl-samples-dir で保存構造を照合。5割当・状態参照4件に適用できる現行形式との対応は未確認 |
| 保存と再開 | 作業文書への別名保存と再開で archiveProfile、リンク、ボタン定義と原本バイトを比較。原本経由の再開では毎回由来を再構成し、原本の生の辺と残る端点を照合。未読項目4種は双方の和集合を保持。importDraft.test.ts で旧IDと矛盾時の停止を確認 | 単体の .stcw は由来を表示・保持できるが、失われた情報の再構築には原本が必要。純正への書き戻しは対象外 |

実機の受入は、通常接続でロックが解除されている Mac で許可済み作業コピーと使い捨ての2試合だけを使う。起動前と起動中に明示したアプリで開き、旧警告の録画時間、現在のリンクと状態参照を安定 ID ごとに分ける。録画済み、追いかけ、実時間 Capture ごとにクリックと物理 JIS キーで行・区間・ラベルを保存再開後まで照合する。タイムラインと浮動窓を切り替え、IME 候補中の Space・割当文字・Return で再生・記録・早期保存が起きないことを確かめる。変換確定後に別操作でメモを保存し、次の Space が対象試合だけに一度効くこと、原本バイトが不変であることを確認する。合成イベントはこの合格に含めない。

### 旧アーカイブと編集済み JSON の照合境界

| 判定材料 | 旧公開 .CWcode2SC の構造検査 | 取り込み後の .stcw の保持範囲 | 判定 |
| --- | --- | --- | --- |
| 保存世代 | 上記4点は外側と内側が binary plist の NSKeyedArchiver。共通のアーカイバ版と不透明な値 | JSON の version と nativeDraft.format は Sportaglytics の文書構造を示す。Hudl の作成・最終保存ビルドを証明しない | 年代や対応する表示名だけではアダプターを選べない |
| 端点・動作 | m_codeButtonLinks のオブジェクト UID、m_fromButton / m_toButton の参照、m_type の保存値 | nativeDraft.links の ref / from / to / kind / unresolved と nativeOrigin.ref。実行用の明示リンク buttonLinks と分離 | 旧図で起動を確認した17辺を、同じ数値の未知の辺に置き換えない。紫線3本は起動・停止・排他のどれかを確定できない |
| 適用順 | m_applyLabelBeforeDeactivations はボタン属性。旧 Passing Matrix の緑の終点で真と偽が混在 | 読めたときだけ nativeOrigin.applyLabelBeforeDeactivations を保持。未保存を偽とみなさない | この属性単独では対象コードや排他の順序を確定できない |
| 状態とスクリプト | m_identifier と m_scriptData の script_code。表示名と UID は別物 | scriptIdentifier、scriptSource と nativeOrigin.role。STATE の参照とリンクの接続を別に検査 | 許可済み編集文書で既報のリンク関連5割当と状態参照4件は別の単位。状態を確定できない場合は停止中の 0 として扱わない |

既存の編集用 STCW v4 の照合記録では archiveProfile がなく、リンクには参照番号・両端・種類の数値・未解決フラグだけが残る。リンクに触れる5割当について、各辺がどの操作を発火するか、どの世代のクラス定義かは復元できない。4つの状態読み取りは、このうち2つのコードを改名と色で各1回参照する。参照が解決しても実際の起動状態を確定できない。接続のない1件のスクリプトと録画時間の診断は別に扱う。旧警告との安定 ID 照合、実際に作った区間、物理入力は件数から判定しない。明示 PUSH の経路をこれらの数値リンクの代用には使わない。

この比較は上記ハッシュの既存検査記録、現行デコーダーと作業文書の型、編集コピーの既報に基づく。私物の生データを再取得していない。公式手順や動画で操作が分かっても、同じ版のファイルと結び付かない場合は保存値の根拠に使わない。必要な対照は[最小の一次資料](#次の判定に必要な最小の一次資料)に記載。

### ファイルから実行までの判定

外側は `bplist00` の NSKeyedArchiver で、`$top.root` の `a8p73;'mfv;` が false、`973rbp[ag` が内側のバイト列である形式を読む。内側は直接または zlib 展開後の binary plist。これらは読み取り位置を決める印で、保存した Hudl 製品の版やリンク命令を示す印ではない。

| 入力 | 確定した範囲 | 実行境界 |
| --- | --- | --- |
| basicplaytype | 1→1 のラベル同士の緑9辺と方向を図で照合。命令なし | 接続を保持して端点を診断。上記の手動 Code 同士の命令はない |
| Passing Matrix | 0→1 の緑8辺、前後適用の差、0→0 の紫3辺とスクリプト5件 | 順序・対象を一括して再現できないため接続は停止。TO と FROM の自動付与は未達 |
| Basic-Pick-and-Roll、Synergy-Pick-and-Rolls | それぞれ接続0、スクリプト1件と40件 | リンク実行の対照にはならない。各レポートの全命令・結果は未検証 |
| 直接開いた文書の明示的な条件命令 | 操作元は STATE の参照 ID。受け手は PUSH の記述先。手動 Code 同士の条件を検証 | 保存された種類番号に依存せず、意味を確定できた場合だけ記録開始・停止処理を共有。編集 JSON の未分類5割当や4参照を解除しない |

Hudl の[現行の起動リンク設定](https://support.hudl.com/s/article/create-an-activation-link-sportscode)、[タイマー例](https://support.hudl.com/s/article/run-timer-count-instances?language=en_US)、[公式入門動画集](https://www.youtube.com/playlist?list=PLJILUg20z1uRgfPUNDt2BqdOe07w7TvSf)の公開情報から、操作の説明と同じ保存版・同じ設定の未変換ファイルを一組として確認できなかった。公開図の緑17辺のうち手動 Code 同士の例は0件。作業コピーの JSON、ローカルの buttonLinks、未分類の m_type をこの条件命令に変換しない。

### 公開標本の適用範囲

- [プレー種別と出力の公式記事](https://www.hudl.com/blog/sportscode-building-blocks-scripted-video-analysis-with-sportscode-elite) の入力例はラベル間の接続です。上表の9件は Code 同士や Toggle からの起動・停止を切り分ける対照を含みません。出力例 Basic-Pick-and-Roll は対象映像の再生・件数表示の説明で、既存の検査でリンク0件、スクリプトを持つボタンは1件でした。説明上の3方向をそのまま3本の保存スクリプトと数えません。Synergy もリンク0件です。これらの出力例は Action Toggle の識別根拠には使えません。
- [公式のヒートマップ記事](https://www.hudl.com/blog/sportscode-building-blocks-scripting-heat-maps-in-output-windows)にも[出力用の標本](https://static.hudl.com/craft/example_heatmap_scripts.CWcode2SC?mtime=20161128155447)があります。今回の環境では取得できず、構造・リンク有無・対応命令は未確認です。上表の4標本の既存記録と区別します。
- 編集した .stcw を別世代の純正保存形式の証拠にしません。保存元の世代識別と単一辺の対照がそろうまで、同じ番号を理由に既存の接続を有効にしません。[記録条件に応じたグループ・値・色の変更](sportscode-timer-controls.md#記録条件ごとにグループと値と背景色を切り替える)は接続を必要としない独立の組み込み命令に限定しています。

## 純正プレイリストの世代と素材の所在

Hudl は 12.57.0 で Sorter／Organizer の保存モデルを更新しました。12.57.0 以降で新規作成したプレイリストは、それ以前の Sportscode では開けません。また、参照型は元のタイムラインの映像にリンクし、独立型はパッケージに映像を含められます。参照型から独立型にする場合は別名で保存できます。[Hudl の 12.57.0／12.58.0 変更履歴](https://www.hudl.com/releases/sportscode)・[参照型から独立型への変換](https://support.hudl.com/s/article/Convert-a-Reference-Playlist-as-a-Standalone?language=en_US)

| 純正ファイルの作成版 | 参照型で確認すること | 独立型で確認すること |
| --- | --- | --- |
| 12.57.0 より前 | 元の合成素材がある状態で開き、所在が変わった場合の挙動を記録する。 | 元の素材を含まない別の作業場所で開き、2クリップとスライドを再生する。 |
| 12.57.0 以降 | 同じ内容を新規作成して、参照先・並び・行名・クリップ時間を記録する。 | 別名の独立型を保存し、パッケージだけで再生・保存再開できるかを確認する。 |

各欄は純正実物による検査待ちです。手元にある版で、色と時刻を見分けられる合成動画、2行・2クリップ・1スライドを使い、アプリの版、元の所在、内蔵素材の有無、順序、開始／終了、ノートを控えます。参照元の移動は使い捨ての合成コピーに限定します。Sportaglytics の `.stpl` 回帰や Hudl の公開手順だけからは、純正 `.SCPlaylist` 内部の配置・キー名・時間単位を決定できません。

[Hudl の参照型から独立型への変換手順](https://support.hudl.com/s/article/Convert-a-Reference-Playlist-as-a-Standalone?topic=Troubleshooting_Sportscode) と [独立型の素材確認手順](https://support.hudl.com/s/article/fix-standalone-playlist-red-lines-video-not-working?topic=Troubleshooting_Sportscode) は、素材を参照するか内部に持つかの根拠です。両形式の同一場面に対する保存レコードと再生結果の対応は未確認です。拡張子や素材の並びを場面の順序とみなす読み込みは行いません。

### 参照から映像付き文書へ渡す操作

[Hudl の別名保存手順](https://support.hudl.com/s/article/Convert-a-Reference-Playlist-as-a-Standalone?topic=Troubleshooting_Sportscode)で確認できるのは、参照型から映像を含む独立型を作る操作。Sportaglytics では既存の `.stpl` を使用する。純正 `.SCPlaylist` の読込、書き戻し、同じ再圧縮方式の証明には用いない。

| 実行入口 | 照合する結果 | 検体と限界 |
| --- | --- | --- |
| ファイルを開く → 2タイムラインから選択 → ノート確定 → 再起動 → 場面を右クリックして追加 | 4.5〜9.25秒の場面が両アングルを参照し、対象 ID と編集したノートが一致 | `e2e-sportscode-content-clock.mjs --muted-pair` の合成 .SCVideo。ファイル選択・確認だけを自動応答 |
| Playlist → 名前を付けて保存 → スタンドアロン → 新規プロファイルのファイルメニュー | 0〜4.75秒。両カット前後の色、途中の黒画面、主音声と副音声の除外、タグ・メモ・順序、参照版と元フォルダの不変。作業パッケージ移動後、内蔵映像で分割境界の先へ再生 | `e2e-scvideo-standalone.mjs`。実機の Finder や物理入力は対象外 |
| 保存層の独立対照 | 後続素材のみ、空白のみ、2音声の間の無音、時差補正、配置・後続素材の変更時に保存拒否 | `splitEmbedded.integration.test.ts`、`embeddedTimeline.test.ts`、合成素材 |

公開4標本で構造を確認した Code Window と本人の編集コピーは別に扱う。今回、既存割当を持つ純正生成文書で録画済み・追いかけ・保存再開を通した新規証拠はない。ボタン間リンク・物理キー・IME・純正分割時刻の未確定条件は引き続き上表のとおり。

## オーバーレイの行名を判定する手順

| 入口 | Sportaglytics の合成回帰 | 純正との照合範囲 |
| --- | --- | --- |
| Report から一部の場面を転送し .stpl で再開 | e2e-filtered-report で元行の2・3番、ID、区間、切替後のラベル・ノートを検査。e2e-matrix-playlist は行・列・交点のノートも検査 | 元行と場面番号の表示は公式変更履歴に記載。タイムラインを後から編集した場合の追従は未確認 |
| 別のテーマ行で映像と出典を見比べて MP4 に出力 | e2e-export-menu で出典と再生表示を区別し、実際の出力画素を確認。移動・改名・ノート変更・スライドへの切替は PlaylistInstanceText.test で検査 | [公式 Organizer 実演の映像表示](https://www.youtube.com/watch?v=uXgvNkYJJ7M&t=146s) に合わせて現在の行を表示。番号の再採番規則や純正 MP4 との一致は未確認 |


Hudl の手順では Organizer でインスタンステキストを表示し、対象を選んで映像を書き出す。公式変更履歴には Organizer が元のタイムラインの行名と番号を表示するという記録がある。行名を変更・移動した後に書き出す MP4 の表示元までは、これらの記述から特定できない。[Hudl の書き出し手順](https://support.hudl.com/s/article/export-video-from-a-playlist-with-effects-slides-and-instance-text-sportscode)・[Hudl の変更履歴](https://www.hudl.com/releases/sportscode)

1. 合成映像1本に行 SOURCE と単一の場面を作り、Organizer の行 TARGET に入れる。元行名と Organizer 行名が同じ対照例も用意する。
2. インスタンステキストのうち行名を有効にする。元タイムライン、Organizer 内、再生プレビューの各表示を記録する。
3. 行単位と全体を書き出し、同じ場面の同じ時刻の画素を読む。元行だけ変更、Organizer 行だけ変更の順に1条件ずつ再試行する。
4. Hudl のビルド、設定、出力別の表示文字と採取時刻を Mac に残す。Sportaglytics の合成 E2E 結果は比較欄に記録する。

## 公式仕様と照合する入口

- Hudl のタイムライン選択と切替。[Change Timelines within a Package](https://support.hudl.com/s/article/change-timelines-within-a-package-sportscode)
- Code Mode での記録と Report Mode のデータソース。[Code Mode](https://support.hudl.com/s/article/code-mode-sportscode)・[Code Window Modes](https://support.hudl.com/s/article/code-window-modes-sportscode)
- Matrix と Find の対象ソース・結果の受け渡し。[Use the Matrix](https://support.hudl.com/s/article/use-the-matrix-basics-sportscode)・[Find の結果を送る](https://support.hudl.com/s/article/send-instances-playlist-fw-sportscode)

- キー割当と Label Mode。Hudl の説明では C と Shift+C を個別に割り当てられる。Label Mode では選択済みの場面にラベルを付ける。#432 は通常記録と Label Mode を別々に操作した。キーボード配列を実際に切り替えた場合の規則と OS 日本語 IME の実入力は Mac 内で確認する。[ボタンのホットキー](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US)・[Label Mode](https://support.hudl.com/s/article/label-mode-sportscode?language=en_US)
- Hudl のプレイリスト書き出しには全角度・表示中・既定の選択がある。元ファイルのストリーム開始値の単位、各角度のミュートが書き出した音声へどう反映されるかは、識別音を付けた2本を使って実物で確認する。[プレイリストの書き出し](https://support.hudl.com/s/article/export-video-from-a-playlist-sportscode?language=en_US)


## 複数アングルの直接オープン

[Hudl の機能比較](https://www.hudl.com/products/sportscode/tiers) にある複数アングル再生を参照。保存先の分離は Sportaglytics の仕様です。ここでは全アングルが開始位置0秒の連続ファイルかつミュートなしの試験を扱います。既存の読取上限は8アングルです。

合成2アングルで、両方の映像が進むこと、各映像のコピーと配置、ノート保存、同一ウィンドウへの復帰、別プロセスでのフォルダ選択とドロップ、場面の時刻・ラベル・元ファイルの不変を検査します。単一映像の従来の保存先と、副映像だけが更新された場合の分離も検査します。3〜8アングルの実再生、純正アプリとの同一文書比較、分割・非ゼロオフセット・ミュートの復元、純正形式への書き戻しはこの試験の対象外です。

### 合成1辺の保存値だけを取り出す

正規 Sportscode が使用可能な環境でだけ実施する。新規の空文書に、スクリプト ID が A、B のコードと L のラベルを置く。スクリプト本文・時間補正・自動操作は付けない。リンクなしの原本から次の4コピーを作る。実物の比較には同一の合成映像、同じ2秒・4秒・6秒の操作時刻を使う。ラベル先の限定だけは両コードを開始してから L を押す。キー割当とクリックは別々に試す。

| コピーに設定する操作 | 記録する結果 |
| --- | --- |
| A から B を起動 | B の開始、A を止めた後の B、逆向き入力の結果 |
| A から B を停止 | B が動作中／停止中の両方で、A を開始・停止した時の B |
| A と B を排他 | A → B → A で行 ID、停止・開始の順、区間、重複数 |
| L の付与先を A に限定 | A・B ごとのラベルグループと値、操作後の記録状態 |

各コピーを閉じた後、端末内で次を実行する。バージョンには実際の最終保存版を指定する。

```sh
python3 scripts/inspect-sportscode-window.py synthetic.CWcode2SC --probe-single-link "$SAVE_VERSION"
```

出力の版は申告値。ボタンとリンクの数値・保存方向だけを原本と突き合わせる。順序と効果は別途実測し、作成版・最終保存版・再読込版とビルドを記録する。リンク数違い、欠けた参照、スクリプト本文あり、ID 重複などは失敗とする。未検証の数値は実行用マッピングに使わない。手順の検査は `python3 scripts/tests/inspect-sportscode-window.py`。合成の番号は任意のテスト値であり、Hudl の値を示さない。

タイマーのコード2個とアクション2個は、[接続なしと1接続の合成対照](sportscode-timer-controls.md)で比較する。操作元の状態、保存方向、再生時計をそれぞれ検査する。

### 交代時に直前の場面へ付けるラベル

[Hudl の Passing Matrix 解説（2016 年）](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes) にある、停止前に直前の保持者へラベルを付ける結果を比較する。現行の純正アプリとの往復は未検証。

`node scripts/e2e-package-safety.mjs` では、Sportaglytics の「リンク先だけ」に設定した TO / B ラベルに、Holder A の停止と Receiver B の開始を明示する。クリック、割当 J、両コードを手で停止・開始する対照の順に試す。切替時刻は3秒、9秒、15秒。最初の2組は A にだけ TO / B が1件あり、手動対照は両方0件。6区間の ID・開始・終了・ラベルを保存後に別プロセスで再検査する。

これはローカル設定で同じ付与先を作る例。純正 B コードからラベルを連鎖起動する保存形式、任意の起動順、純正リンクの数値対応は検証外。

### 純正リンクの方向とラベル順序を分けて観測する

Hudl の説明では、[起動](https://support.hudl.com/s/article/create-an-activation-link-sportscode)と[停止](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)の矢印は手動で操作するボタンから対象へ向く。[ラベルとコードの排他](https://support.hudl.com/s/article/create-an-exclusive-link-sportscode)はラベルの対象を限定する。いずれもアーカイブの整数値を定義する資料ではない。

許可済みのファイルがある端末で `python3 scripts/inspect-sportscode-window.py example.CWcode2SC --link-structure` を使う。両端の種類、両端それぞれの `m_applyLabelBeforeDeactivations`、保存方向、リンク数値、自己参照の有無ごとに集計する。未保存は null、明示的な無効は false。有効な順序フラグだけで起動や停止を推定しない。未解決の参照や不正な値があれば集計を返さない。氏名、キー、スクリプト、パス、ハッシュは集計に含めない。結果は構造上の観測に限定し、操作結果の確認とは分けて記録する。

### グループなしのラベル（合成アーカイブで確認）

[旧版 Hudl マニュアルの Label Column](https://static.hudl.com/craft/SportsCodeManual-2.pdf) はグループを指定しないラベルボタンを説明し、[公式リリースノート](https://www.hudl.com/releases/sportscode) にも ungrouped label と同名グループの区別がある。公開資料から現行アーカイブの全表現や押下順の意味は確定できない。

- この実装では、既知の純正ラベルで保存した `m_secondaryName` が空文字の場合だけ、グループなしとして扱う。項目欠落、空白のみ、明示的に空を返す RENAME GROUP、未解釈の命令、未解明のリンクはグループなしへ置き換えない。対応する命令で有効なグループが確定すればその値を使う。
- グループなしの異なる値を個別に保持し、同値の再入力を重複させない。グループ付きの同名ラベルと共存する。Label モードで選択場面を変更するとき、既存のタイムライン上でグループ省略と空文字は同じグループなしとして照合する。起動・読み込み時に既存項目を書き換えない。従来の自作ボタンのグループ選択は維持する。
- 録画済みは `node scripts/e2e-sportscode-window-editable.mjs --expanded-keys --ungrouped-labels`、収録中の追いかけと終了後の再起動は `node scripts/e2e-live-capture.mjs --native-recording-fields --ungrouped-labels`。同一合成原本の時刻指定・再押下、クリックと D、V、Shift+C を使い、区間と3ラベル、元ファイルのバイトを照合する。競合する Space は従来の再生停止が優先され、ラベルを追加しないことを確認する。通常の Space は追加オプションなしの従来試験で確認する。合成入力であり、現行 Hudl 実機や実利用ファイルでの同等性は未確認。

### 純正ラベルのグループ変更とボタン名の参照（0.42.0 からの範囲）

[BUTTON NAME](https://support.hudl.com/s/article/button-name-sportscode) は名前の取得、[RENAME](https://support.hudl.com/s/article/rename-sportscode) は現在のボタンの改名、[RENAME GROUP](https://support.hudl.com/s/article/rename-group-sportscode) はグループの改名。両方を使う例は [2016年の Hudl 解説](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes) にある。同記事の状態条件やリンク実行を再現するものではない。

- 対応済みの純正ラベルが他 ID に依存せず空でないグループだけを変更するとき、同じウィンドウの別ボタンから ID でそのラベルの元の値を参照できる。参照先自身も名前を変更する場合、依存順序が必要な場合、命令不明、重複 ID は対象外。
- コード・ラベルモードのキャンバスは、解決した記録名とラベル値を表示する。タイトル非表示やキー表示の設定は個別に尊重し、編集モードの原文と原本は変更しない。純正の値やグループが自作テンプレートのチーム置換記号に似ていても、そのまま使用する。従来の自作ボタンは既存の置換を続ける。
- 合成 `resolved-titles.synthetic.b64` をファイルから開き、非表示の参照元を B で操作、コードはクリック後にタイムラインから C で延長、ラベルはクリックと Shift+C。表示、区間、グループ違いの2ラベル、リンク抑止、原本バイトを照合する。録画済みは `node scripts/e2e-sportscode-window-editable.mjs --expanded-keys --resolved-titles`、収録中の追いかけと再起動は `node scripts/e2e-live-capture.mjs --native-recording-fields --resolved-titles`。別原本の `--ungrouped-labels` とは別々に実施する。

### 書き出し済み XML と連続映像だけを含む .scpkg

[Hudl の XML 入出力](https://support.hudl.com/s/article/import-or-export-a-sportscode-xml-sportscode?language=en_US) はタイムラインの交換手順です。以下は Sportaglytics が直接開く限定構成で、任意の .scpkg 内部仕様を保証するものではありません。

- フォルダ内に対応する Edit List XML 1件と連続映像 1本だけがあり、時刻は XML の秒数をそのまま使う場合に対応します。元映像との対応を名前で推定しません。別途時刻調整が必要な場合は「Sportscodeデータから作成」を使います。
- SESSION_INFO の開始日時、未知項目、統合が必要なデータ、複数候補、映像欠落、追加のデータファイル、シンボリックリンク、尺を超える区間があれば自動作成しません。候補が複数なら XML・映像を選ぶ既存の手順を維持し、開始日時や項目の省略に関する警告がある場合も確認画面で止まります。独自バイナリや分割データは未対応です。
- 作業先は端末のプロファイル内で、映像のコピー分の空き容量が必要です。原本への書き戻しはありません。元の場所・XML の内容・映像の識別情報が変わると別作業になり、前の編集を自動継承しません。Finder 既定や登録に変更はありません。
- Mac PR の `node scripts/e2e-sportscode-import.mjs --direct-xml` では合成原本でファイルメニュー、再生、ノート編集、重複オープン時の同一窓への復帰、再起動後のパッケージ選択とドロップ、ID・時刻・ラベル・原本バイトを照合します。続いて従来の明示的な取込を別に検査します。実ファイルや Hudl 実機との同等性は未確認です。

### 公開版 0.44.1 の記録中コード ID に応じたラベル名・グループ

[#575 の Mac 統合検査](https://github.com/Kou-ISK/sportaglytics/actions/runs/50213983133/job/154890233509) で、合成ファイルを使った録画済み映像、追いかけ再生、Capture、コールド再開の各操作に合格した。

[Dynamic Button Name](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US&topic=Common_Workflows_Scripting)、[State](https://support.hudl.com/s/article/state?language=en_US)、[Rename Label Group](https://support.hudl.com/s/article/rename-label-group?topic=Common_Workflows_Scripting) の条件例を対象にする。[2016 年の Passing Matrix](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes) は条件付き改名の旧用例。リンク種別や実行順の根拠には使わない。

- 同じ文書にある一意のコード ID が記録中のときだけ、ラベルの `IF (BUTTON #"id" STATE = 1, …)` を評価する。単引用符と OR に対応。空文字で初期化した変数への代入と RENAME・SHOW、条件付き RENAME・RENAME GROUP が対象。グループだけを切り替える場合は保存済みの空でない値を使う。表示とクリック、割当キーは同じ投影を使い、原本や保存するスクリプトには結果を書き込まない。
- 条件の不成立、同じ出力への複数の成立、参照の重複・欠落、リンク付きまたはスクリプト付きコード、不明な種別、純正と自作をまたぐ状態参照、別窓の状態は実行しない。停止直後も直前の記録に後付けしない。一般の IF、STATE = 0、Action Toggle、リンク連鎖、スクリプト間の順序は対象外。
- 合成 `state-text.synthetic.b64` を通常のファイル選択で開く。記録中だけ SHOT が表示され、クリックで FROM / Loose head、V でグループなしの Loose、Shift+C で Set Piece / SHOT が付く。再押下で延長した 1 件の開始・終了時刻と全ラベル、他の場面、原本バイト、別名保存の原定義、再起動後の再操作を照合する。録画済みは `node scripts/e2e-sportscode-window-editable.mjs --expanded-keys --state-text`、収録中の追いかけ・収録時計と保存後のコールド再開は `node scripts/e2e-live-capture.mjs --native-recording-fields --capture-clock --state-text`。個人の実ファイルと現行 Hudl アプリでの動作一致は未確認。


### 個別の合成試験と未確認範囲

0.44.1 の [署名済み公開実物](https://github.com/Kou-ISK/sportaglytics/actions/runs/50319505004/job/155229069512) の試験には下表の追加分を含まない。端末内に保存した原定義と、実行時に表示・記録する値を区別する。ファイル名、チーム名、例のキー文字は処理の判定に使わない。

| 操作・根拠 | 対象にするファイルと合成試験 | 部分対応と次の確認 |
| --- | --- | --- |
| 記録状態の強調と連動 | [Count Events & Possession](https://support.hudl.com/s/article/count-events-possession) の自己状態による強調と [Time Label](https://support.hudl.com/s/article/time-label) の初期色指定。合成の `m_scriptData.script_code`、`m_identifier`、`m_backgroundColor.cw` を直接開く。クリックとキーで手動記録を開始・終了し、背景色、条件付きラベル、時間指定コード、メモを検査。追いかけ、Capture、保存再開と原本バイトを `--state-text` で照合 | [#606 の統合基点](https://github.com/Kou-ISK/sportaglytics/pull/606)。記事の強調部分のみ。静的な不透明色に限定。現行純正アプリの実測、Toggle、未分類のリンク、記事全体の動作は未確認 |
| [STATE](https://support.hudl.com/s/article/state?language=en_US) と [IF](https://support.hudl.com/s/article/if-sportscode) を使ったラベル | 純正由来の同一文書内で、一意かつ記録状態の分かるコード ID を参照。0 は停止中、1 は記録中。AND だけ、または OR だけで連結する。真偽の両枝がある場合は両方とも値を改名するか、両方ともグループを改名する。引用符内のカンマを保持する | 混在演算子、入れ子、NOT、Toggle、他のスクリプトの実行順は未対応。未選択の枝も検査し、不明な命令や参照があれば全体を実行しない。従来の自作ボタンで解釈する命令は増やさない |
| [Dynamic Button Name](https://support.hudl.com/s/article/dynamic-button-name-change?topic=Common_Workflows_Scripting) と [名前・不透明度](https://support.hudl.com/s/article/dynamic-button-name-opacity-change-report) | 純正ラベルの先頭に1回だけ置く `IF` で、同一文書の一意なコードを単独または OR で参照。両枝の `BUTTON OPACITY` は整数 1〜100%。後続の条件付きテキスト処理とは記録可否を分離する。合成 SHOT は停止時15%・名前なし・条件待ち、どちらかの記録中は100%・名前あり、停止後に再び空欄 | 不透明度が100%でも名前の条件を満たさなければ記録しない。参照不明、同一IDの重複、競合する代入、未知命令で部分実行しない。0%のクリック可否と任意の命令順は未確認。録画済み・追いかけ・収録時計・別名保存後の再開を既存の `--state-text` に追加。実機検証は別途行う |
| 編集用 .stcw のキー棚卸し | 下記の読み取り専用 CLI は、製品のファイル検査・記録用投影・キー優先順位で Code / Label の件数を返す。実名・キー・識別子・命令本文は出力しない | 既定設定で記録開始前の静的候補。実際の発火、独自設定、物理配列、フォーカス、OS からの配送は未判定 |
| 分割 .SCVideo の安全側の拒否 | 2カメラ各2区間で、片方は逆行、もう片方は小幅に増える保存値を持つ合成資料を使う。プレビューと取り込みの両方で全対象を明示して止め、原本と出力先を照合 | 生の値を秒と決めつけると区間が重なり最終タグを収められない場合がある。既知の秒数を持つ自製パッケージの空白再生試験とは区別する |
| 純正リンクと状態参照 | [起動リンク](https://support.hudl.com/s/article/create-an-activation-link-sportscode) の操作説明と上記の公開標本で確認できた保存方向を分離。リンクで状態を確定できないコードを合成ラベルから参照し、クリックと割当キーの両方でラベルが増えないこと、別名保存後もリンクを保持することを検査 | 対象不明を停止中と解釈しない。公開図と一致する緑17辺も世代識別ができず、実行未対応。正規の版が分かる記録で種類・向き・停止前の付与先を個別照合するまで、保存値だけで有効にしない |
| [XML](https://support.hudl.com/s/article/import-or-export-a-sportscode-xml-sportscode) と [行の設定](https://support.hudl.com/s/article/rows-sportscode?language=en_US) | 書き出し済みの XML と連続映像1本のフォルダ形式 .scpkg で、宣言行があり場面一覧が空のときも行を保持して作業を開始。編集とコールド再開で ID・順序・色・場面数、原本不変を検査 | この直接オープンは Sportaglytics の補助機能。純正コンテナ全般の対応を意味しない。補正・未知項目の確認が必要な場合は従来の確認手順を使う |

合成 `state-text.synthetic.b64` では、上記の3件に加え、片方だけ記録中のときに `Phase / One, active` が1件付くことを確認する。Code での録画済みと収録中の追いかけ、明示的な Capture、終了後の再開は同じ定義を使う。記録対象がない場合は偽側の表示が出ても直前の場面へ書き込まない。合成ファイルからの試験は現行 Hudl と同じ原本での比較を代替しない。

追加の [STATE と不透明度](sportscode-timer-controls.md#state-と-button-opacity-の表示対照) の受入条件は、同じ `--state-text` で Pass の表示が記録前 40%、interval 記録中 100%、終了後 40% になること。画面の計算済みスタイルと表示名を確認し、録画済み・追いかけ・再開ではクリック、収録時計ではファイルの G 割当で、既存4件に加えて Play / Pass が1件だけ保存されることを検査する。原本・別名保存の定義と場面時刻の照合も継続する。この追加条件の実アプリ検証は別途実施する。

### 編集コピーのオフライン監査

`manualTiming` は Code モードのキー候補の内訳。手動終了で延長設定が残る候補を `dormantReactive`、個別 Lead が無効で既定値が不明な候補を `unspecifiedLead`、既定値を継承した候補を `inheritedLead` として数える。複数に該当する候補があるため合計しない。これらは静的判定で、実機入力と開始時刻の純正一致を示さない。

承認済みの作業コピーがある Mac 上で、同じ版のソースと導入済みの esbuild を使用する。リポジトリ直下から実行する。追加の依存・アプリ起動・外部通信は不要。下の `STCW_COPY` は作業コピーを指すローカルのシェル変数で、監査プロセスにはパスを渡さない。

```sh
(
  set -eu
  audit_dir="$(mktemp -d)"
  trap 'rm -f "$audit_dir/audit.cjs"; rmdir "$audit_dir"' EXIT
  node_modules/.bin/esbuild scripts/audit-stcw.ts --bundle --platform=node --format=cjs \
    '--define:navigator={"platform":"MacIntel"}' --outfile="$audit_dir/audit.cjs"
  node scripts/tests/audit-stcw.mjs "$audit_dir/audit.cjs"
  node "$audit_dir/audit.cjs" < "$STCW_COPY"
)
```

標準入力の UTF-8 JSON をメモリ上だけで処理し、32 MiB 超、4096 ボタン超、不正な文書、重複する内部 ID は `STCW_AUDIT_REJECTED` で終了する。成功時は固定項目の整数 JSON 1行。Apple 用の既定設定は `appleDefaults=1` で確認する。`buttons` は `assignments`、`unassigned`、`unreadable`、`indeterminate` の合計。割当ごとに各モードで代表理由を1件だけ数え、`code` と `label` の各合計はそれぞれ `assignments` と一致する。Label でコード用の候補は `otherMode` となる。

`conditionalCodes` は、キー割当があり、自身が未分類リンクの端点ではない純正コードを別に集計する。`parsedPairs` は条件付きの改名と色の組を構文として読めたボタン数。そのうち条件待ちが `waiting`、実行不能が `blocked`。最初に止まった行を代入、改名条件、色、その他の順に `nameRead`、`stateRead`、`colorRead`、`other` に分ける。行の分類だけで原因を断定しない。`linkedStateReads` は別途検出した未分類リンクへの状態参照数、`linkedStateSources` はその参照先の重複を除いた数。先行する行が失敗した場合も含むため、割当ごとの代表理由には加算しない。

`archivedCandidate` と `manualCandidate` は候補であり、実際の記録結果を保証しない。特に手動キーの物理位置と OS 予約は、保存文字列だけでは判定できない。Cocoa 由来の物理位置込みの組み合わせ数と手動アクセラレータ数は別集計する。重複件数は該当するボタン数で、集計対象は解釈できた割当。未対応リンクなどで現在候補外の割当も含む。個別のアクションプリセットや利用者設定は読み込まない。待機状態と競合、不明な種類、リンク、録画時間、解釈できない命令は実行可能な件数に含めない。

### macOS 26 日本語入力での候補確定とノート保存（実機未確認）

[Apple 日本語入力プログラムユーザガイド](https://support.apple.com/ja-jp/guide/japanese-input-method/jpim10265/6.3/mac/26) の候補表示と Return による候補確定を基準にする。以下は Sportaglytics の受入手順。実機で候補を出せない場合は未確認とし、入力ソース・ライブ変換・ショートカット設定は変更しない。

1. 既に日本語入力を使える隔離環境で、映像の色と場面を区別できる合成パッケージ A・B を別々に開く。両方とも再生を停止し、異なる位置に再生ヘッドを置く。既存の合成 Code Window で通常なら記録できる文字キーを確認する。両試合の場面 ID、区間、ノート、ラベルと再生位置を記録する。
2. A の Timeline の場面から編集ダイアログを開き「ノート」に日本語を入力する。Space で変換候補を表示し、候補が出た状態で Space、割当済み文字キー、Return をそれぞれ試す。候補が閉じたら次の操作の前に再度表示する。各入力は日本語入力欄だけが受け取り、確定途中でダイアログが閉じたり、ノートが保存されたり、どちらかの試合で再生・記録開始・場面作成・ラベル変更が起きたりしないこと。Return で候補を確定しても編集を続けられ、変換終了後の通常 Return は改行になることを確認する。
3. Timeline では「保存」を明示的に押し、別のクリックや Tab、フォーカスの手直しを挟まず直ちに Space を1回押す。編集元へのフォーカス復帰と、A の通常再生が元の位置から1回だけ始まることを確認する。文字入力、二重切替、別試合 B の操作は失敗。次の Space で停止し、両窓の役割を交換して繰り返す。
4. Playlist は別に、2つの合成リストで異なるクリップを選択し、同じ候補操作を「クリップのノート」で試す。候補確定後、さらに通常 Return でアプリの編集を確定し、直後の最初の Space で対象の選択クリップだけが1回再生されること。各リストを保存する。
5. 正常終了して新しいプロセスで再度開き、確定したノートと意図した改行のみが対象に残り、対照のノート、場面 ID、件数、区間、ラベルは不変と確認する。OS・アプリ版、キーボード配列、入力方式と各操作の合否のみを記録する。

`useTimelineWindowController.test.tsx` は合成イベントで、編集中は命令が出ず、「保存」直後に編集元へ戻り、更新1件と再生切替1件が順に送られるところまでを検査する。Playlist の `PlaylistNoteEditor.test.tsx`、`e2e-inspector-return.mjs` とは別の経路。合成イベントでは Apple の候補ウィンドウ、実際の改行入力、複数試合の配送先、映像の動き、再起動後の保存結果は証明できない。

`e2e-sportscode-window-editable.mjs --expanded-keys --state-text` は合成アーカイブを開き、2試合を同時に表示する。Timeline のノートで Chromium の変換中に Space、割当の記号と複数修飾キー、Return を送り、変換確定とアプリの保存を分けて検査する。保存前の IPC と両試合の再生・記録、保存直後の最初の Space による編集元だけの再生開始回数と時刻進行、再停止後のノートと全場面の不変部分を照合する。対象試合は別プロセスでも再読込する。この自動試験では OS の変換候補や物理キーの操作は未確認。

## 分割映像の端末内照合

`python3 -B scripts/inspect-sportscode-segments.py "$SCVIDEO_COPY"` で、許可済みローカルフォルダの `Video/StreamNNNN/stream.json` の各要素と、直接参照された通常ファイルの [movie header](https://developer.apple.com/documentation/quicktime-file-format/movie_header_atom)・映像の [edit list](https://developer.apple.com/documentation/quicktime-file-format/edit_list_atom)・タイムコードトラックの有無を読む。映像本体をデコードせず、名前・生の時刻・パスを出力せず、件数だけを返す。複数映像トラックや断片化したコンテナは拒否する。編集リストの空白は単一ファイルの提示区間に関する証拠で、ファイル間の中断とは別に扱う。

`boundaries` は同一アングル内での隣接境界数。作成時刻が両方にある場合だけ、その差を次の3仮説の所要時間と比較する。作成時刻は秒単位なので差が1秒以内の件数を数え、ゼロ件は省略する。

- `contiguousConsistent` は直前の尺のみ。
- `gapBeforeConsistent` は直前の尺に次の区間の非負の保存値を足す。
- `stageDelayConsistent` は全アングルで分割数が等しい場合に限り、同じ番号の区間の最長終了（尺と保存値の和の最大）から自アングルの保存値を引き、次の保存値を加える。比較数は `parallelComparisons` で示す。

後二者は保存値を仮に相対的な秒数と置いた比較。コンテナの作成時刻が収録時計である保証はなく、時刻が欠落・逆行する場合もある。仮説が一致してもインポートや配置を許可しない。[Hudl 12.95.0](https://community.hudl.com/releases/sportscode) の記録時刻と空白の説明だけでは、この型の保存単位・基準点・世代は特定できない。合成対照は `python3 scripts/tests/inspect-sportscode-segments.py`。実装の合格には、開始差・中断・再開を独立に確認できる標本と再生・シーク・角度切替・保存再開・書き出しの境界照合を要する。

### 単一リンクの解釈と操作の境界

[タイマーの接続例](https://support.hudl.com/s/article/run-timer-count-instances?language=en_US) と [停止](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)・[排他](https://support.hudl.com/s/article/create-an-exclusive-link-sportscode) の説明から、起動、停止、コード同士の排他を別の操作として扱う。操作の説明だけではファイル内の番号を決定できない。

`classifiedRecordingEdges.test.tsx` は合成バイナリを製品デコーダーで開き、コード2件の表示名だけを区別した作業文書を JSON から再読込する。次に、試験側がその読み取りに属する単一の辺に限り、意味、方向、両端の役割を独立に指定する。画面クリックとファイルに保存したキーから、同じコントローラーと記録完了処理を経てタイムラインへ渡す区間を確認する。録画済みと追いかけは再生位置を使い、収録時計は再生位置を1秒に固定して以下の時刻に40秒を加える。キーの対照はクリックの10秒後に行う。

| 明示した接続 | 合成操作と期待区間 |
| --- | --- |
| Code A から B を起動 | A を2秒に開始、3秒に終了。B だけが6秒まで続く。A の区間を複製しない |
| Code A から B を停止 | B を2秒に開始。4秒に A を押し B は終了、A は7秒まで継続。逆向きの停止なし |
| A と B が排他 | B が2〜4秒、A が4〜5秒、再び B が5〜8秒。境界は同じ時計を1回だけ読む |
| Action Toggle から B に起動操作 | 2秒に開始し、同じ起動通知が3秒に来ても時刻を変更せず6秒に B を終了。操作元には行を作らない |
| 別の Action Toggle から B に停止操作 | 2秒に B を開始し4秒に停止。操作元には行を作らない |

`resolveRecordingLayout` の分類は内部の引数で、保存データから指定できない。製品では実証済みの分類器がないため渡さない。アーカイブの同じ数値で異なる3種類の操作を試す。JSON への自己申告、再読込前の分類、役割・ID・方向の不一致、接続の重複や連鎖、同名コード、スクリプト付きの端点は対象外。操作元の押下・解除状態そのものや再押下時にいつ通知が発生するかは未確認。既存の自作 .stcw の起動による複製と、未確認の純正リンクの停止を維持する。合成の時計・キー・通信と保存要求までの試験であり、物理入力や純正アプリでの動作比較には数えない。

全種類を比較する実験案の一つは、同一作成版・保存版で作った、スクリプトなしの無接続 C1/C2/T1/T2 と、同じ配置・属性・キーで1辺だけ増やした C1→C2 起動、C1→C2 停止、C1↔C2 排他、T1→C2 起動、T2→C2 停止の計6文書。各有向接続について逆向き操作が発火しないことも区間で照合する。Toggle と他の Action を区別するには、無接続で T1 の動作種別だけ変えた対照を加える。世代をまたぐ場合は保存版ごとに独立に照合する。比較方法は [純正リンクの対照手順](sportscode-timer-controls.md) を参照。既存の編集済み文書の形状や矢印だけでこの対照を代用しない。

### 排他グループとラベルの記録先

参照した操作は Hudl の [ポゼッション切替](https://support.hudl.com/s/article/calculate-possession-chart?language=en_US&topic=Common_Workflows_Scripting)、[3コードの排他](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US&topic=Common_Workflows_Scripting)、[排他リンク](https://support.hudl.com/s/article/create-an-exclusive-link-sportscode)、[通常のラベル](https://support.hudl.com/s/article/button-types-sportscode)。ボタン記号は比較用で、名前やキーから機能を決めない。

| 比較操作 | Sportaglytics の判定と期待結果 | 証拠の範囲 |
| --- | --- | --- |
| 3コード間の各ペアを排他にして A→C→A→B→C→B→A | 切替のたびに前の1区間だけを閉じ、同じ時刻から次の1区間を開始。最後は同じボタンで終了。辺が1つでも欠けた鎖、重複、混在、未分類ならグループ全体を実行しない | 意味を別途与える合成試験。別に実アプリで既存のローカル明示 ID リンクを使い A→B→A、A→C→A の計6区間を保存 |
| A と B を記録中に通常と A 限定を操作 → A 終了 → B のみ → B 終了直後 | 通常は両方、限定は A のみ。B のみのとき限定は何もしない。全停止直後、限定は B の末尾へ流さず、通常だけが直近の B の ID を対象にする。限定の入力で区間を増減させない | 合成の分類済み単独辺で比較。A が最後だったときの限定ラベルの扱いは純正未確認のため、限定は開いた対象にだけ許可。選択場面用 Label モードを含まない |
| B 自身の開始と A の記録中を条件とする書き込み | A→B では両区間に付与。B→A では付与しない。A の後発開始で B の命令を再実行しない | このアプリでの開始時評価を固定した比較。純正の再評価時点や複数命令の発火順は未確認 |

`classifiedRecordingEdges.test.tsx` は合成作業文書の再読込後に分類を試験側だけで与え、録画済み・追いかけ・収録時計で画面のボタン、合成キー、保存要求を比較する。`e2e-multi-clip-coding.mjs` の実アプリ操作はローカル設定に限定する。純正の保存形式、現行世代の数値、実機キーの証明には使わない。

### コードボタンの制約と行の事前作成

[旧公式マニュアル p.46](https://static.hudl.com/craft/SportsCodeManual-2.pdf#page=46) の記録操作と、[リリースノート](https://www.hudl.com/releases/sportscode) の Populate code in Timeline、[位置固定の手順](https://support.hudl.com/s/article/lock-position-of-a-button-sportscode) を、許可済み原本で確認された直接の真偽値と照合した。実行試験は合成アーカイブ。現在の純正アプリとの比較、実キーボードと日本語変換は別途確認する。

| 直接保存された属性 | 操作と境界 | 回帰試験 |
|---|---|---|
| m_populateTimeline | コード／Capture に入った時に解決できるコードだけを記録先に追加。既存行の ID と色を保ち、重複追加と架空の区間を作らない。入力不能なコードや後から条件が成立した名前は自動生成しない | useTimelineSessionController の表示先と別タイムライン、Undo/Redo、保存。verifyButtonGuards の初回押下前の行 |
| m_blockDeactivateAll | 一括確定から除外。取消、個別終了、時間満了や記録停止時の後処理は従来どおり | verifyButtonGuards と useEnhancedCodePanelController の期限・直前のラベル |
| m_blockLabels / m_blockLabelsUnlessLastDown | 禁止を優先。区間ごとに受け付け、同じ記録窓で次の開始後は以前のラベルだけ維持。条件参照用の記録状態は残す。複数窓間の最終押下順、同時に起動する純正リンクの順序は未照合 | verifyButtonGuards の三つの重なる区間、activationLabels、useLabelButtonInteractions の期限境界 |
| m_frameIsLocked | 保存済みの左上位置を保持。位置固定のままリサイズ・名前編集可 | buttonGuards の複数同時編集 |
| m_applyLabelBeforeDeactivations | 従来の属性保持を継続。実行順が不明の辺は起動しない | 既存の nativePushGroups・nativeTimedPush |
| m_showLiveTranscription / m_showLiveTranscriptionOnActivation | 自動メモを有効にしない。音声認識の有効化も行わない | buttonGuards |

上の新規5属性は直接の真偽値だけを読む。欠落は従来動作を維持し、型不正は読み取り不能として保持する。制限が不明な場合は全確定・ラベル付与・移動を許可せず、不明な自動作成は行わない。直接の再オープンで照合するのは同一 ID・参照・種別・役割のボタンだけ。切り離した既存 STCW から失われた設定を推定しない。純正のリンク数値とスクリプトの解決条件は変更しない。

### ボタン種別と映像結果の照合

[Hudl のボタン説明](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)は役割の違いを説明する。純正アーカイブの `m_codeButtonType` と `m_actionType` の組に対応する列挙表は未確認。前者は既存の Code と Label だけを分類し、後者は直接の整数を原本由来情報として保持する。0、欠落、型不明を区別する。実行への適用は未対応のため、診断の未適用フィールドにも残す。旧コピーは原本との照合時に限り、同じ ID・参照・種別の値を復元する。

| 根拠 | 自動で処理する範囲 | 実行を保留する範囲 |
| --- | --- | --- |
| [2022 年のボックススコア](https://www.hudl.com/blog/building-a-basketball-box-score-using-hudl-sportscode) | BUTTON NAME による一意な静的行名、同じ行での LABEL の OR、同じ対象の SHOW COUNT と SHOW。重複ラベルは場面ごとに集約 | 名前の競合、動的な改名、未知のリンクに依存する項目 |
| [旧版のプレー種別の教材](https://www.hudl.com/blog/sportscode-building-blocks-scripted-video-analysis-with-sportscode-elite) | 二つのラベルと一つの行を変数で指定。同一区間の積集合を集計し Report から再生。合成した文法例で確認 | Basic Pick and Roll の既存調査には、図と保存値の個別対応がない。旧版の図や配布ファイルの名前から動作を推定しない |
| 種類未確定の純正入力 | 対応する式の全行が一致する場合に Report に結果を提示。直接のキーやクリックから実行しない | Inactive、Action の Toggle と Make Movie、Chart を識別するには、同世代で各設定の保存前後と操作の対応が分かる標本か形式仕様が必要 |
| 明示 STCW の Make Movie | コード画面で件数を表示し、クリックで同一の場面を再生。別窓の状態信号や記録には使わない | 保存値が不明な純正ボタンを STCW の役割に読み替えない |

`movie-observations.synthetic.b64` はリポジトリ内の合成データから生成した形式対照。実標本の再配布を含まない。通常の開く操作、Report の再生、別名保存後の再開と入力バイト不変を `e2e-native-recording-fields.mjs`、明示した STCW の再起動後の主窓・追加窓を `e2e-paired-recording.mjs` で確認する。監査 CLI の `archiveButtons` は保存値別の集計で、型の同定やキー発火実績を示さない。

### 配色の再利用と小さいボタンの編集

[Hudl Buttons](https://www.hudl.com/sportscode-toolkit/buttons) の別文書への再利用を参考にした部分対応。見本の保存色と有効な寸法のみをローカルのコード・ラベルへ適用する。配布 ZIP は未検証。自作バイナリを使う buttonPalette.test.ts と e2e-link-editing.mjs で確認する。原本を開き直す経路は reconcileArchivedControls.test.ts で作業コピーの編集と原本の観測値を区別する。

m_type の履歴を照合した。scripts/check-hudl-public-edges.py は旧教材の図で緑の有向17辺と紫の方向なし3辺を照合する。合成データ生成時に設定した数値は独立の証拠にならない。別世代の実行には、対象の保存形式を識別できる属性と、同形式の各リンク設定を端点・方向・発火結果まで対応付けた記録が必要。配色や端点の組だけでは判定しない。
