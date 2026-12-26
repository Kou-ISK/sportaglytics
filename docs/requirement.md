# SporTagLytics - 技術仕様書

同じ試合で明示的に開いた1つの記録窓から、読み取り専用のラベル窓へ文字列出力、保存名、記録状態を渡す。表示中の文書名を完全一致で照合し、他試合の窓、重複、循環、停止済み区間、参照不能な状態では付与しない。連動ラベルの操作先はその時点の記録中の全コードに限る。

連動ラベルは複数の記録状態がすべて判明した場合だけ条件判定する。保存名の変数を行とラベルの役割に従って解決し、確定した同じ区間を一度だけ数える。別窓へ渡した件数には記録操作を割り当てない。

コードウィンドウ内の保存名から静的な文字列出力と識別子を区別して取得する。ボタンの並び、計算後の表示名、直前の表示値には依存しない。参照元と異なる由来のボタン、未知のリンク、名前の衝突、循環参照からはラベルを記録しない。

同じ操作元を参照する複数の手動 Code の即時・遅延開始と、別々の開いた区間の遅延終了を扱う。開始の条件は親の新規起動、終了の対象は操作時に開いていた同じ区間に限定する。未分類リンクや競合を含む経路を部分実行しない。

Code Window の手動コードは、別々の操作元に対する即時 PUSH 命令を同じ受け手に保存できる。相反する条件の同時成立では新しい操作を開始しない。受け手の実際の記録状態は表示と自動ラベル条件で共用し、未確定のリンク先は参照しない。

Code Window の自動ラベルは自分の開始時に限り、同一文書で検証した ID または保存名の記録中・停止中をまとめて判定する。未確認を停止と同一視しない。時間指定の延長では再付与しない。

純正 Code Window の記録状態は、明示的な ID を通じ、保存名から改名した独立コード、条件付きコード、ラベルの順で伝える。対になる改名と色の条件は一つの記録中の ID と他の停止条件を許容する。未分類のリンク端点は停止とみなさない。

取り込んだ Code Window の BUTTON STATE は保存名とスクリプト ID を区別する。手動コードの連動開始・終了と自動ラベルは一意に確認できた対象に限る。表示を更新しただけでは記録しない。

Timeline所有元を通常Close/Quitするときは、直前の編集を含む最新snapshotと実ファイル書込の完了を待つ。保存失敗・応答失敗では終了を取り消し、画面の編集を保持して再試行できる。独立TimelineだけのCloseは所有元を終了しない。強制終了・電源断・Renderer reloadの保護は別条件とする。[保存と復旧の契約](package-compatibility.md)。

ライブ録画中は操作画面を隠してコード付けを継続できること。新規録画は確定区間を先読みして連続再生し、記録中のパッケージの時刻・Code Window接続を保つ。[現行ライブ仕様](live-coding.md)。

ライブ映像を最大4入力まで取り込み、標準パッケージに保存しながら共通時刻でコーディングします。対応入力・制約・エラー時の契約は[ライブ仕様](live-coding.md)を正本とします。

映像へのノート焼き込みは、全表示項目を合わせて高さ20%以内、1080p換算30〜24pxとする。各出力の実映像プレビューと全クリップの超過検査を行い、読み込み・エラー・超過中は書き出しを開始しない。詳細は[Playlist](playlist-features.md#ノートの編集と映像出力)。

手動同期の操作・フレーム精度・前後半・ウィンドウ比率の要件は[アングル同期仕様](angle-synchronization.md)を正本とします。

複数クリップはアングルごとに順次再生し、共通時刻から `globalTime + angleOffset - timelineStartSeconds` で元映像内の時刻を求める。メイン、参照Playlist、Paint、単一/全アングル/2画面出力で同じ契約を用いる。空白と不足する末尾は黒画面・無音で保持する。組合せの自動判定、重複部分の自動トリム、録画クロックの時間伸縮補正は対象外。操作は[マルチアングル同期](user-guide.md#マルチアングル同期)を参照。

## 1. プロジェクト概要

### 1.1 目的

スポーツ映像、特にラグビーの映像Codingと分析を効率化するdesktop application。映像中のイベントをTimelineへ記録し、ラベル、統計、プレイリスト、レポートへつなげることで、分析者が映像探索ではなく判断へ時間を使える状態を目指す。

### 1.2 対象ユーザー

- スポーツアナリスト
- コーチ・監督
- 選手
- ビデオ分析担当者

### 1.3 技術基準

| Category        | Technology                                  |
| --------------- | ------------------------------------------- |
| Frontend        | React 19                                    |
| Language        | TypeScript 5 strict（解決版はlockfile参照） |
| Desktop         | Electron 43                                 |
| UI              | Material UI 7                               |
| Video           | Video.js 8                                  |
| Package manager | pnpm 9.1.0（packageManagerと同じ版）        |
| Build           | Vite                                        |

実装規約の正本は `AGENTS.md` とする。

---

## 2. 機能要件

### 起動画面

既存パッケージ・新規作成・単一`.stpkg`ドロップへ到達できること。履歴を名称・チーム・保存場所で検索でき、読み込み状態・失敗・再試行を同じ画面で扱う。履歴削除はファイル削除と分離する。操作と上限は[起動画面](start-workspace.md)を正本とする。

## 2.1 映像再生

### マルチアングル

- 最大8アングル
- 各アングル最大16クリップ
- local video / YouTube source
- 同一アングル内でlocal/YouTubeを混在させない
- `timelineStartSeconds` をclipのglobal timeline絶対開始位置とする
- clip間空白は再生時に黒画面・無音として扱う
- 空白のための常設再生用動画は生成しない
- 旧packageはload-time migrationで現行angles/clipsへ変換する

### 同期

- local videoは音声解析による自動同期を提供する
- YouTubeを含む場合の音声補助は対応platformで表示中音声だけを一時解析する
- 手動同期を必ず残す
- angle offsetはpackage metadataへ保存する

### Playback control

- 再生/一時停止
- forward/reverse variable-speed playback
- seek
- multi-angle view切替
- 主な操作はshortcut keyを中心とする
- 再生Toolbarは補助操作とし、機能を過剰に集約しない

---

## 2.2 Code Window / Manual Coding

映像・タイムライン・浮動 Code Window は、一押しで一つの操作だけを行う。浮動窓の編集・Report は入力欄外で設定済みの Space と左右矢印による再生を許し、記録キーを実行しない。変換中、Tab によるボタン選択時、手動割当が一つの入力に複数一致する場合の優先順位は[キーの対応表](native-recording-shortcuts.md)に従う。

### Action / Label button

Code Window buttonは少なくとも次を持つ。

- action / label type
- display name
- position / size
- color / text style
- hotkey
- team/group metadata
- button link

### Recording range

Action buttonごとに開始前・終了後を含める秒数を設定できること。

```ts
leadTimeSeconds?: number;
lagTimeSeconds?: number;
```

UI表現:

- `開始前に含める秒数`
- `終了後に含める秒数`

挙動:

```text
finalStart = min(startPress, endPress) - lead
finalEnd   = max(startPress, endPress) + lag
```

- startは0未満にしない
- media durationが既知ならendをduration以内にclamp可能
- field未設定のlegacy設定は0秒として従来挙動を維持
- click codingとhotkey codingで同一ロジックを使う
- recording開始時に設定値をsessionへcopyし、記録中の設定変更でrangeを変えない
- Activate link targetはsource actionと同じ確定rangeを使用する

複雑なrecording mode名は導入せず、ユーザーが前後秒数を直接設定する。

---

## 2.3 Timeline

### Data model

Current persisted format:

```text
TimelineDocument v2
├ rows[]
└ instances[]
```

`TimelineData`:

- id
- actionName
- startTime
- endTime
- memo
- labels
- color

Timelineへ追加されたeventは、manual/autodetectedを問わず同一data modelとして扱う。

### Editing

- create/update/delete
- range edit（修飾キーによる端編集では映像をプレビューし、確定時に1操作1履歴。Escで未確定の区間変更を取消）
- row create/rename/color/reorder/delete（行削除は確認必須、取消対象外）
- instance move/copy
- multi-select、行内の全インスタンス選択、空白クリック／Escapeで選択とフォーカス枠を解除
- Delete/Backspaceの削除対象を行／インスタンスの選択に一致させ、入力欄・ダイアログを保護
- 通常シークは最上段の目盛りクリック・ドラッグとつまみ操作で受け付ける。行内の通常クリックではシークせず、Cmd/Ctrl + Option/Altによる端編集では調整位置を映像でプレビューする
- memo/label edit
- Undo/Redo
- playlist追加
- import/export

### 区間の分割・結合

- 再生位置が選択した1件の内側にある場合に2分割し、同じ行の複数区間は間の空白を含めて1つに結合する
- ラベル・メモを保持し、1操作につき1履歴でUndo/Redoする。保存形式はTimelineDocument v2を維持する
- 右クリックとTimeline内の`Cmd/Ctrl+Shift+K`（分割）/`Cmd/Ctrl+Shift+J`（結合）を提供する。入力欄・ダイアログでは実行しない

### Detached Timeline window

- package open時に専用Timeline BrowserWindowを自動表示
- playback/timeline/history authorityはmain video runtime
- Timeline windowを閉じた場合は `ウィンドウ > タイムラインを表示` で再表示
- video surface上に常設の「タイムラインを表示」buttonを置かない

### Bulk insert

複数eventを1操作で追加するAPIを持つ。

```ts
addTimelineDatas(items: NewTimelineData[]): string[]
```

自動イベント検出による多数event追加は1 history entryとし、直後なら1回のUndoでまとめて戻せること。

---

## 2.4 自動イベント検出

設定・進捗・結果はPackage Sessionごとの独立ウィンドウへ表示し、映像の比率に依存させない。背景実行・再表示・取消の契約は[解析ウィンドウ](event-detection.md#解析ウィンドウ)に従う。

比較用model packは既存Codingとの一致率を一般的な精度として表示しないこと。schema 2 / `reference-coding` は試験モデル専用とし、検証済みモデルへの偽装と旧アプリでの誤表示を拒否すること。

### 目的

自動イベント検出は戦術判断を自動化する機能ではない。映像中の明確なラグビーイベントを検出して通常Timelineを初期Codingし、その後の手動分析を早く開始できるようにする。

実作業では、少数の高Precision候補だけを自動作成するより、**実際のイベントをほぼすべて候補として出し、人間が不要候補を削除する**workflowを優先する。

### Initial target classes

優先:

1. Restart
2. Scrum
3. Lineout

`Restart` は50mキックオフ、22mドロップアウト、トライライン/ゴールラインドロップアウト等を含む。

Contract上の拡張候補:

- Maul
- Goal Kick

以下は現在のproduction対象外:

- player trackingを前提としたheatmap / width / depth
- ball tracking
- jersey/player identity
- contact pose estimation
- tackle quality / dangerous tackle自動判定
- LLM/VLMによるvisual event recognition
- ユーザー端末ごとの自動fine-tuning
- 暗黙のtraining data upload

### User flow

1. packageを開く
2. `分析 > 自動イベント検出…`
3. installed verified modelを選択
4. local video angleを選択
5. event type / Timeline action name / before-after secondsを確認
6. local detectionを実行
7. verified confidence threshold / duplicate suppressionを適用
8. candidatesを通常Timelineへ一括追加
9. false positiveを削除し、必要なら見逃しeventを追加
10. 通常のmanual edit / labeling / dashboard / playlistへ進む

専用AI Timelineやreview queueは必須としない。

### Verified-only policy

Product UIへ出るmodel/event classは最低runtime基準を満たすものだけとする。

Minimum per class:

| Metric                    |            Requirement |
| ------------------------- | ---------------------: |
| Recall                    |                >= 0.95 |
| unseen evaluation matches |                   >= 5 |
| Precision                 | 0〜1の有限値として記録 |
| confidence threshold      |           0〜1の有限値 |

Precisionの固定最低値や秒単位の厳密なevent onsetをruntime gateにしない。

Model packが `status: verified` を名乗るだけでは利用可能にしない。Applicationはminimum runtime metricsを再検証する。

### Product usability qualification

Modelを`verified`へ昇格する前に、別private R&D repositoryで少なくとも次を検証する。

- Recall 95% / 98% / 99%近傍でのPrecision
- false positives per match
- missed events per match
- wall-clock inference time / video minute
- AI候補の削除と見逃し追加を含むmanual edit operations
- 通常の手Codingと比較した作業時間削減

処理時間と修正時間を合わせても作業効率化にならないmodelは採用しない。

### R&D boundary

SporTagLytics public repositoryはevent modelのconsumerとする。以下は別private R&D repositoryで管理する。

- dataset discovery / preparation
- training / fine-tuning
- hard-negative mining
- model family比較
- threshold / NMS / stride探索
- validation / held-out qualification
- private source diagnostics
- model export

元動画、`.stpkg`、Timeline Coding、frames、checkpoints、runsをpublic Git repositoryへcommitしない。

### Local execution boundary

Renderer:

```text
EventDetectionDialogView
  ↑ props
useEventDetectionController
  ↓
eventDetectionGateway
  ↓
window.electronAPI.eventDetection
```

Electron:

```text
preload bridge
  ↓ typed IPC
eventDetectionHandlers
  ↓
eventDetectionManager
  ↓
verified child-process runner
```

Runner constraints:

- local execution
- `shell: false`
- finite timeout
- cancel
- bounded stderr/result output
- temporary request/result file cleanup
- runner path traversal prevention
- platform/architecture-specific runner
- SHA-256 verification before execution

ML frameworkはrunner内部のimplementation detailとし、rendererを特定runtimeへ直接依存させない。

### Detection result -> Timeline

Candidateごとに:

1. enabled eventのみ残す
2. verified confidence threshold未満を除外
3. detector rangeまたはanchor timeを取得
4. configured lead/lagを適用
5. same action nameで近接/高overlapのexisting eventをduplicateとして除外
6. `NewTimelineData`へ変換
7. bulk insert

Timelineへ入った後はmanual eventと区別しない。

---

## 2.5 分析

Analysis window:

- Dashboard
- Momentum
- Matrix / cross-tab
- AI Analysis

Dashboard/MatrixはTimeline/labelsを基礎dataとする。

AI Analysis:

- local llama.cpp
- Timeline / labels / memo / statisticsを根拠とする
- visual frameをLLMへ直接理解させる機能ではない
- automatic event detectionとは別機能

---

## 2.6 Playlist

- 「ファイル > 開く > プレイリスト…」から保存済みの `.stpl` を選択できる。起動画面から使用でき、現在の未保存文書は置き換えない。取消・不正文書では新規Windowを作成せず、同一ファイルは既存Windowを表示する。

- 自由記述はノートに統一し、Sorter/Inspectorでの直接編集・Undo/Redo・保存・映像出力を共通化する。旧メモはロード時に内容を保持して文書v4へ移行する。
- 出力テキストは実フォントの文字幅と出力サイズで折り返し、明示改行・空行と左右余白を保持する。利用可能幅または高さ予算を超える場合は切り捨てず拒否する。[配置仕様](playlist-features.md#ノートの編集と映像出力)。
- Timeline/Playlistの映像書き出しは、毎回テキストを含めるか明示確認する。常設のオーバーレイ設定は持たず、Paint/フリーズとは独立して扱う。

- dedicated BrowserWindow
- Timeline selected eventsから追加
- AI Analysis suggested clipsから追加
- `.stpl` document
- reference / embedded storage
- drawing / freeze frame / memo
- clip export
- multi-window support
- Organizer / Sorter / Paintの切替と共通の文書順序
- Paintの位置キー編集、範囲指定による追尾、クリックによる2〜15点の選手リンク
- Paint内でBackspace/Deleteの対象を点/描画に限定し、クリップ削除を防ぐ
- 芝色のアングル別合成、部分ピッチを指定する4点較正、フレーム再確認、端末内プリセット
- クリップ・アングル別の静止戦術盤、選手・ボール・矢印の直接編集、PNG保存
- 同梱モデルによる端末内の人物・ボール候補検出と俯瞰投影。チーム識別・自動カメラ追従・空中位置推定は対象外

制限と保存契約は[Playlist](playlist-features.md)と[Paint](tactics.md)を正本とする。

---

## 2.7 Import / Export

Timeline:

- JSON
- CSV（Timeline・分析データ・マトリクスの文字列は式解釈を抑える接頭辞と引用処理を共用する。数値・保存元は維持。表計算ソフトの再保存後までの保証は対象外）
- SCTimeline JSON（既存場面の入出力。XML形式とは別。既定名`timeline.SCTimeline`）
- Sportscode Edit List XMLと対応する連続映像1本を選び、時刻を確認して新規 `.stpkg` を作成。フォルダ形式の `.scpkg` から選ぶ方法と、XML・映像を個別に指定する方法に対応する。独自タイムラインの直接読み込み、圧縮 `.sczip` の読み込み、XML出力は対象外。

保持項目、文字列への接頭辞、JSONとの使い分けは[入出力仕様](sctimeline-implementation.md)を正本とする。これらの交換形式は`.stpkg`の完全バックアップを代替しない。

Clip export:

- 情報表示をダイアログで切り替え、安全に元の圧縮データを保持できる場合はコピーで出力する。フレーム境界・描画・同期空白を保つ必要がある場合は再エンコードする。準備範囲と進捗は[高速書き出し仕様](user-guide.md#元の画質を保つ高速書き出し)に従う

- selected/all instances
- instance/action/combined modes
- overlay
- single/multi angle
- dedicated progress window
- 書き出し時は各出力アングルの必要なローカル映像・仮想Timelineの元クリップ・時刻範囲・保存先権限をエンコード前に確認し、既存出力と同名なら連番を付ける。容量見積もりと自動再試行は対象外
- Paintのアングル別描画・区間途中の追尾・複数フリーズと音声同期を保持。異解像度の2画面は縦横比を保って高さを統一し、描画生成失敗や欠落アングルを通知

---

## 2.8 Settings

- theme
- hotkeys
- clip overlay
- Code Window settings
- analysis dashboard settings
- local AI analysis settings

Legacy compatible fieldはdomain typeへ残し続けずload-time normalizerで吸収する。

---

## 3. 非機能要件

## 3.1 Local-first / Privacy

- source videoをcloudへ自動uploadしない
- automatic event detectionはlocal process
- AI Analysisはlocal llama.cpp
- telemetry / cloud analyticsを前提にしない
- model training用user dataの暗黙収集を行わない

## 3.2 Security

All BrowserWindow:

- `contextIsolation: true`
- `sandbox: true`
- `nodeIntegration: false`
- `webSecurity: true`
- unsafe navigation/window.open拒否

IPC:

- typed explicit APIs
- sender validation
- payload guards
- generic event busをpreloadへ公開しない

External process:

- rendererから直接spawnしない
- main process manager境界
- timeout/output limits
- path/hash validation where applicable

## 3.3 Compatibility

- 既知の旧SporTag packageは原本を保持してcopy migration。未知version・不正Timeline・参照不在は拒否（[互換仕様](package-compatibility.md)）
- Timelineのload失敗中は自動保存/変更を抑止。保存失敗は変更とエラーを保持してretry可能
- settingsの既知旧形式はload-time migration
- saveは最新modelへ統一
- deprecated route/old duplicate implementationは残さない

## 3.4 Performance

- playback UIをheavy inferenceでblockしない
- event detectionはchild processへ分離
- inference runtimeをproduct usability benchmarkの対象にする
- Timeline high-frequency clock syncとdocument syncを分離
- bulk event追加はsingle state update

## 3.5 Quality

共通PRゲート、UI/ADR変更時の追加検証、CIとの差分は [Testing and Quality Gates](testing.md#required-quality-gate) を正本とする。実行環境・結果・未実施範囲をPRへ記録する。

Pull request CIは `develop` を含む通常統合先で実行する。Model R&DのCIはprivate repository側で管理する。

---

## 4. 関連資料

- [ユーザーガイド](user-guide.md)
- [システム概要](system-overview.md)
- [Project Structure](project-structure.md)
- [Testing and Quality Gates](testing.md)
- [自動イベント検出](event-detection.md)
- [ADR 0021 Detached Timeline and Playback Authority](adr/0021-detached-timeline-playback-authority.md)
- [ADR 0023 External Rugby Event Model R&D Boundary](adr/0023-external-rugby-event-model-rd-boundary.md)

## デスクトップ対応OS

macOSに加えWindows 11 x64を配布対象とする。映像・音声同期・Timeline・Playlist/Paint・Code Window・分析・レポート・ローカルAIは共通機能モデルを用いる。Windowsの導入条件、model packのプラットフォーム条件、操作差と配布検証は[Windows版](windows.md)を正本とする。

プロジェクトは共通の「開く」から内容判定し、安全な移行と完成先再利用を行う。保存済みライブ録画は全体尺へのシークと録画終端からの再開を可能にする。[互換契約](package-compatibility.md)、[ライブ契約](live-coding.md)。

通常再生では原本を直接開き、再生用コピー作成を要求しません。

### Native export候補

単一区間のpassthrough候補は[設計と未達gate](native-export.md)に記載します。通常利用は既存出力を維持し、再圧縮回避だけを理由に精度や描画・音声機能を省きません。

## Native標準再生

長押し逆再生は0.5/2/4/6倍の押下中に異なる元映像PTSが逆順に表示されることを要求します。時計だけの進行、解放後だけの移動、押下初期だけの画像更新を合格としません。対応素材はAVPlayer連続逆再生、非対応/HTML/Playlist/複数アングルは表示完了までの直列シークを使用します。[受入手順と未検証範囲](reports/2026-11-held-reverse.md)。

対応するmacOS arm64の単一local映像はAVPlayerを標準使用します。通常スクラブは確認済み近傍時刻、コマ送り・明示時刻指定は厳密位置を用い、タグ/保存/出力時計を要求値で偽りません。非対応構成は内部互換経路で機能を維持します。[範囲と受入](native-playback.md)。Windowsへの新方式移植は後日扱い、既存機能は維持します。

Sportscode Code Window の直接再開時は、原本の生のリンクと作業文書のリンクを照合する。両方で判明した未読項目を保持し、未知の数値命令を発火させない。作業文書 v4、Report 付き v5 の保存形は維持し、由来情報を任意とする。[受入条件](sportscode-acceptance.md#原本の構造と再開時の照合)

同一文書の純正手動コードの開始に対し、独立した同種の PUSH をまとめて処理する。異なる行の同時開始、同時終了、異なるグループのラベル付与を分け、順序に依存する組み合わせを部分実行しない。

### 時間差のある記録

[条件付きの遅延命令](sportscode-timer-controls.md#遅延と連鎖) はクリックと割当キーで同じ記録時計を使う。開始前秒数を後続の期限に重ねて適用しない。中断、再開、別文書への切替後に古い予約が別の区間を変更しない。

### Code Window の系列と状態

[受入条件](sportscode-acceptance.md#chart-の確認範囲)の CHART は Report の表示専用とし、同じ選択条件で値と映像を検証する。試算中は作業文書を変更しない。未知の命令を捨てて部分実行しない。Toggle は明示したローカル型のみ。記録中のラベルが参照でき、クリックとキーで同じ状態遷移を行い、スイッチ操作単独で場面を生成しない。
