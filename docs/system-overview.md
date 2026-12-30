Timeline検索は下部dockで時間軸の全幅を保ちます。共通desktop compact密度と新候補の検証限界は[評価記録](reports/2026-10-compact-density.md)を参照してください。

試合ごとの codingPanelWindow は主窓に加え、追加の記録窓3枚までと、記録窓ごとに連動ラベル窓1枚を管理する。追加記録窓は同じ試合の controller を文書ごとに分け、既定では主窓と表示タイムライン・履歴を共有する。非表示の記録先を明示したときは useRecordingTargets が試合の世代と対象名を照合し、該当する文書だけを同期更新する。履歴は記録先別に戻し、保存キューと閉じる処理は試合内で共用する。Electron が入力元を照合して表示ごとの識別子を付け、試合側で文書と表示を再確認する。追加窓での入力を主窓に流さない。編集は useRuntimeCodeWindowDocument に集約し、保存先は窓の作業文書に限定する。別名保存では他の開いている文書との重複を検査する。Report の購読は Electron が送信元の窓に割り当て、単一の表示タイムラインとは独立に参照先を保持する。記録中に追加窓だけ閉じても区間は残り、文書の読み替え時に破棄する。

連動ラベル窓からの操作は送信元、窓トークン、区間の組を照合し、ボタン ID を所有側で再評価する。動的な SHOW は一段ずつ公開し、前の評価結果は用いない。参照方向は記録窓からラベル窓だけで、参照名からファイルを自動検索しない。

useWriterReferences は試合ごとに2枠の読み取り元を持つ。参照元は相手の値を読まない。連動ラベルの式で要求された最大512個の値だけを相手から受け取り、記録先やパス、スクリプトは転送しない。連動ラベルの世代をメモ・終了操作から分け、状態の変更と閉じる通知で古い入力を失効させる。

明示した STCW の排他は toggleEdges が両端を照合し、切替時に直結したスイッチだけを解除する。切替前の連動入力は区間トークンを更新して破棄する。記録窓とラベル窓は両方が純正由来か、両方がローカルの明示設定であるときだけ接続する。Report の絞り込みはこの記録状態を書き換えない。

windowGuard は窓名と保存名を対にして、試合内で開いた記録窓4枚までの状態を照合する。instanceSelection は記録中の表示と Report で同じ条件を使い、文字列を命令に再変換しない。連動窓は既存の instanceCounts を ID で参照し、数値は表示だけに渡す。記録側は入力時点で条件を再評価する。

bindButtonText は stateIndex の保存名と ID を別々に照合する。各段の全ボタンを評価し終えてから、末尾の SHOW が返した静的な文字列だけを次段に渡す。最大8段で打ち切り、再評価時に以前の値を引き継がない。改名、グループ変更、起動時の ADD LABEL は同じ文書の評価結果を使う。

compilePushTree は対象の保存順から独立して親 ID と秒数を検査し、各操作元から到達する経路だけを返す。usePushSequence は親の起動予定時刻を基点に期限を求め、同時刻では親を先に処理する。新しく開いた区間の ID はその先の開始予約だけが参照する。終了予約では各受け手の区間 ID を操作時に固定する。

readPushProgram は受け手の全行を読み、bindNativePush が保存名と ID の参照を解決する。受け手を共有する操作元の集合を検証してから起動・停止先と競合相手を構成する。経路を文書に書き込まず、再開時に再構成する。resolveCodeWindowNames には検証した手動の受け手だけが状態を渡す。

自動ラベルの条件は resolveTitleStates で確定した ID と独立した固定名を検証してから束縛する。記録開始の更新内で、対象文書の現セッションから getDueAutomaticRecordingEnd による終了済みの区間を除き、同じ集合で条件と付与先を決める。収録時計に再生映像の上限を渡さない。

Code Window の resolveTitleStates は、検証した無条件の改名、状態を使う改名、ラベルの評価で読み取るスナップショットを分ける。各段階では直前の結果から一意な ID の記録中フラグだけを渡す。表示名からの再参照、再帰、複数段の条件付きコード連鎖は許可しない。負の条件が先にあっても開始時の記録元 ID を保持する。

Code Window の状態参照は stateReferences の文書内索引から保存名と ID を別に解決する。nativePush は同じ操作元への参照をまとめて検証し、activationLabel は操作時点の記録をボタン ID で照合する。SHOW の結果や計算した接続は保存せず、再開時に式から再構成する。

開始画面の状態表示とfocus/scrollはprops駆動View内のDOM操作に限定します。読み込み・再試行・取消の状態源は既存の`useStartPackageOpen`を維持します。映像選択の最低高とoverflowはView側で扱い、選択・作成・同期のデータ契約は変更しません。

# SporTagLytics System Overview

Timeline所有元の通常Close/Quitは`timelineCloseProtection.ts`が調整します。用途限定のpreload bridgeからRendererへflushを要求し、hookが直前の編集と行メタデータを同期的に固定して既存保存queueへ渡します。Mainは各ownerの成功応答とatomic writerの完了を確認してから終了し、失敗時は編集を再開します。Playlistの確認とライブ録画停止を維持します。[保存契約](package-compatibility.md) / [ADR 0068](adr/0068-timeline-close-save-handshake.md)。

CSVの文字列処理はpureな`src/utils/csv.ts`へ集約し、Timeline・分析データ・マトリクスの出力時に適用します。式開始文字への接頭辞はCSVだけの表現であり、数値・保存文書・JSON/SCTimelineは変更しません。[出力契約と制限](sctimeline-implementation.md#表計算ソフト向けcsvの文字列)を正本とします。日本語UIのHTML言語は`ja`で指定し、個別の操作や設定は増やしません。

画面上のリンク作成・記録範囲はSporTagLytics自身の操作として説明します。Sportscode XMLの対応subsetとSCTimeline JSONの外部往復未検証は別の契約であり、[互換性](package-compatibility.md)と[由来の確認台帳](provenance-review.md)を参照してください。文言変更によってimport/export・保存形式や参照資料の由来は変更しません。

Playlistの映像同梱保存は `embeddedTimeline.ts` で再生と同じパッケージ配置を読み、書き出しと共通の区間分割を使います。単一素材では対象の素材内時刻を使い、境界・空白を含む場合は `composeEmbedded.ts` でアングルごとに生成します。Main は配置と素材の同一性を manifest 置換時にも確認します。[受け渡し](playlist-features.md)・[ADR 0082](adr/0082-accurate-embedded-playlist-cuts.md)。

Code Window の複数試合検索は表示中の試合と独立した読み取り専用スナップショットを使います。Playlist に送るときは Main が発行した選択キー、タイムライン位置、区間 ID だけを受け取り、映像と時刻を保存元から解決します。追加の確認前後に同じ文書・記録先・追加先であることを照合し、送信前にファイルの変更を検出します。元パッケージ ID の新設はしません。同期オフセットは Report、Playlist、書き出しで共通のアングル再生順を使います。

複数場面の MP4 結合では、同じストリーム構成・時刻単位のときは既存の無変換結合を使います。構成が異なるときは `exportMixedClips.ts` が素材ごとに元の時刻単位で復号する処理を組み、先頭の画面サイズ、共通のフレームレート、音声構成に揃えます。区間境界の累積時間でフレームとサンプルを割り当てます。中間ファイルの映像フレーム数と各トラックの開始・長さを検査し、結合時に音声を一度だけ AAC 化します。容量監視とキャンセルは共通の書き出し処理を経由します。

Playlistの保存済み文書ロードと追加配送はRendererごとの文書境界で処理します。外部文書listenerを先に登録し、ロード中の追加はsnapshot適用後にFIFOで処理します。新しい編集・ロード・syncがあれば古いdisk snapshotは適用しません。MainはWindow別ticketに対するRendererの採用応答を受けて保存先を確定し、read完了では保存先やdirtyを変えません。初回open intentも採用前の保存先にはしません。既存commandに用途限定の応答を追加し、Session宛先・文書形式は維持します。[ADR0059](adr/0059-playlist-renderer-delivery-readiness.md)。

配布runtimeは同じ43 majorのElectron43.8.1へ固定し、[GHSA-jr5w-w6x2-84p9](https://github.com/electron/electron/security/advisories/GHSA-jr5w-w6x2-84p9)を含む監査対象の修正版を使用します。既存のsandbox・contextIsolation・webSecurity、IPC公開面、protocolと署名設定は維持します。開発用wait-onのJoi18.2.9 overrideは配布runtimeに含めません。ビルド用gotの未使用HTTP response cacheは[ADR 0058](adr/0058-build-downloads-without-response-cache.md)に従って依存・実行経路から除去し、checksum付きファイルキャッシュと必須auditを維持します。

組み込みdashboardは固定IDを維持し、利用者の編集は新IDのコピーへ保存します。`useDashboardPersistence`は既存`useSettings`のboolean結果と進行状態を扱い、Controllerは成功後にのみ編集終了・切替を反映します。正規化はcount/durationを保持し、既存移行は継続します。[ADR 0056](adr/0056-built-in-dashboard-editing-contract.md)。

分析UIは既存の集計とcallbackを維持し、データに一致しないチャートの表示だけを縮めます。初回案内のprops-only Viewは共通UI patternsへ配置し、完了状態の保存・外部イベントは従来のControllerが所有します。

Dashboardのpieとbarは集計結果の`calcMode`を受け取り、割合tooltipには集計済みの元値を件数・秒数で併記します。元値のない場合は割合から推定しません。

分析上部のタブとDashboard操作欄は表示層で構成し、`DashboardFilterControl`は既存フィルターEditorの開閉だけを所有します。半円のレイアウトはRechartsの描画領域に合わせ、本体とレポートで共用します。集計値・指標・保存モデルには関与しません。

分析PNGは入れ子のスクロール領域と表を一時展開し、横長の表の祖先の幅・overflow制限とスクロールバーを一時解除します。同じscroll rootに撮影ごとに異なる検証模様を配置し、既存`capture-window-region-png`でMainの`beginFrameSubscription`が受け取った画像内の模様・位置・倍率を確認します。一致したcallback画像そのものから検証帯を除いて切り出し、別の`capturePage`は呼びません。rootをrelative配置でnative pixel原点へ移し、検証帯・cropもpixel境界へ揃え、実際にclampされたscroll末尾まで合成します。出力中はメニューの終了遷移とチャートのJSアニメーションを無効化し、失敗・閉じる・保存取消でも一時styleとscrollを復元します。PDFは従来の別window/printToPDF経路です。[ADR 0057](adr/0057-verified-analysis-frame-capture.md)。

起動画面・新規作成の表示は既存のprops-only Viewで構成し、開始操作・履歴・ロード復旧のcallback境界を保ちます。[起動画面](start-workspace.md)に表示と操作をまとめています。

Timeline reviewは既存文書を読み取る派生表示です。検索・ページ・開閉はhook、描画はprops-only Viewへ分離し、既存Timeline controllerの選択・シーク・編集とPlaylist callbackへ接続します。Windowメニューの分析もRendererの既存分析open/snapshot経路を使用します。[操作](timeline-review.md) / [ADR 0055](adr/0055-timeline-review-without-document-filtering.md)。

パッケージを開くGatewayはMainの互換preflightを通し、以前の編集コピーを含めて内容を確認し、既知の旧構造を検証済みstagingから元パスへ設置してからSessionを確保します。更新前の原本はjournal付きバックアップに残します。Timeline保存は検証済みloadを条件とし、失敗状態とretryを映像・独立Timelineへ同期します。テキスト保存は同じディレクトリの一時ファイルと順序付きrenameを使います。拡張子なしの旧フォルダは、元の内容を使う初回更新で .stpkg の保存名も選べます。Sportscodeパッケージは読取専用とし、XMLと対応映像を新規プロジェクトに取り込みます。Sportscode XMLは専用Controller/Domain/GatewayとMain serviceで、明示映像・秒補正から別プロジェクトを作ります。[互換・原本保護の契約](package-compatibility.md)。

開始位置0の映像が各アングル1本の .SCVideo では、対応する副映像の編集リストから明示された空白を復元し、作業コピーで表示区間ごとのフレーム数と尺を照合します。複数ファイルに分割された .SCVideo の直接オープンでは Main が宣言済みの各映像から時差付きのコンテンツ作成日時と尺を読み、利用者が確認した時刻を既存のクリップ配置へ渡します。時刻と尺を再照合してから作業コピーを確定します。適用条件は[パッケージ互換性](package-compatibility.md#分割映像の日時を確認する)を参照してください。

ライブキャプチャは専用RendererのUSB取り込みとMainのIP入力を、確定済みMP4区間へ統一し、通常パッケージのアングルへ追記します。コードは既存の共通時計を使います。[ライブ仕様](live-coding.md) / [ADR 0053](adr/0053-live-capture-package-timeline.md)。

録画の所有ウィンドウは非表示で存続し、パッケージとコマンドの接続先だけを共有します。fragmented MP4をMediaSourceへ先読み追記し、区間境界で再生成しません。録画中の映像ウィンドウはバックグラウンドでの時計抑制を無効にします。

Playlist v5は参照元package ID・相対位置と各クリップのdefaultAngleを保存します。MainのmediaReferences AdapterがOS bookmarkと端末内の登録先から移動を解決し、Rendererへ型付きIPCで渡します。既定アングルはクリップ進入時と単一ファイル書き出しで共用します。[参照・アングル仕様](playlist-features.md#参照先の移動と再接続)。

Playlistの新規埋め込みでは指定範囲の映像・重なる音声を変換し、出力の時刻とトラックを検査してからmanifestを公開します。Mainが受け付けた変更のない埋め込み素材は再利用し、文書世代・素材・保存先が処理中に変わった場合は保存を失敗させます。[保存契約](playlist-features.md#stpl-の保存契約)。

出力テキストのレイアウト規則はsharedを正本とし、Mainの映像サイズ検査・FFmpeg書き出し・静止画プレビューで共有します。Mainの測定Adapterが同じFFmpeg/fontfile/ピクセルサイズで得た行幅を注入し、sharedはI/Oを直接行いません。回転後の単一出力とSAR正規化後の結合幅を使い、プレビューは検査済みレイアウトをそのまま描画します。専用IPCはsenderとpayloadを検証し、上限超過は保存先選択前に拒否します。[ADR 0049](adr/0049-bounded-export-text.md)。

Playlistの自由記述は文書v4のnoteに統一します。Timelineの保存フィールドは維持し、旧Playlistのメモは共有の読込境界で移行します。書き出しテキストの有無はウィンドウ内の一時状態で、毎回明示選択します。[ノート仕様](playlist-features.md#ノートの編集と映像出力) / [ADR 0048](adr/0048-playlist-instance-notes.md)。

Playlistの再生順は文書の`presentationOrder`を正本とし、Sorterのソートを保存・Undo・再生・書き出しへ共通反映します。`rows`はOrganizerの所属を保ち、検索や列表示はウィンドウ状態へ分離します。旧文書の再生順をロード時に移行します。[Playlist仕様](playlist-features.md#文書の正規順序) / [ADR 0047](adr/0047-playlist-sorter-presentation-order.md)。

SporTagLytics の現行アーキテクチャ概要です。詳細規約は `AGENTS.md` を正とし、本書は実装トレース用の要約に限定します。

関連する入口:

- [ドキュメント索引](README.md)
- [ドキュメント運用ガイド](documentation-guide.md)
- [Docs Impact Matrix](documentation-guide.md#docs-impact-matrix)
- [プロジェクト構成](project-structure.md)
- [ADR](adr/README.md)
- [Testing and Quality Gates](testing.md)
- [Privacy and Data Handling](privacy-and-data-handling.md)
- [自動イベント検出](event-detection.md)

メイン・参照Playlist・書き出しは `shared/media/mediaTimeline` の共通時刻変換を使います。Mainの `mediaTimelineSource` がパッケージの現行配置とアングル補正を読み、型付き `media:resolve-timelines` でPlaylistへ渡します。Playlistの `media/` はソース切替・読込待機・共通時計を担当し、Paintの表示フレームも元ファイル内の時刻から変換します。[ADR 0040](adr/0040-shared-media-timeline-clock.md)。同期編集は`useAngleSyncSession`を状態源とし、型付きTimeline IPCを介して独立タイムラインの既存再生ヘッドと映像を接続します。通常のCodingツールバーに同期操作を統合し、再生用Settingsのアングル切替キーを両ウィンドウで共用します。アングルごとの連続時計を使い、Sync Pointを揃えてから配置と補正を一緒に保存します。映像Windowの背景描画制限を無効化し、Timeline操作中も時計を進める。選択外の同期プレビューも描画可能な最小領域を保つ。映像の読み込みイベントでも最新の要求時刻を反映し、シーク中のフレームを同期点に使用しません。実フレームの近傍PTSは型付き `media:frame-window` でMainから取得し、UIと分離します。[アングル同期仕様](angle-synchronization.md) / [ADR 0041](adr/0041-angle-sync-point-workflow.md)。

Codingの記録時刻も共通時計を使います。`VideoPlayerScreen`が`CodingPanelRuntime`へ渡す`codingTime`を`useCodingTime`が読み、開始・終了・リンク処理へ同じgetterを供給します。getterの参照を固定し、毎フレームの更新で別ウィンドウのIPC購読を張り直しません。元動画の`currentTime`やアングル1の存在から時刻を推定せず、パッケージ未選択・同期調整中は`null`として記録を保留します。保存形式は既存の共通時刻のままです。

`usePackagePlaybackClock`は現在位置にある通常ファイルのネイティブ動画の読み込み・シーク待ち中、時計の進行と全アングルのネイティブ再生を保留します。再生指示は保持し、準備できたら一緒に再開します。待機時間を復帰後の差分へ持ち越さず、先に準備できた映像が単独で進むことによる補正シークも防ぎます。アングル補正を含む実クリップの範囲だけを対象とし、空白・終了済みフレーム・終端エラー・ネイティブ動画要素を持たない経路は従来の時計を維持します。録画MSEのblobソースも、次の記録や空白の通過に時計の進行が必要なため待機の判定元から除外します（通常ファイルへfallbackした場合は判定します）。空白中はMSEへシークを要求せず、次の実クリップへ入る際は古い未完了シークを置き換えます。

複数クリップの再生位置は`useMediaTimeSync`が元動画へ適用します。デコード中の要求は最新位置へまとめ、再生中のずれ補正は最低250ms間隔・再生速度を考慮した許容差で行います。停止時と明示的なシークは精密に合わせます。デコーダーが停止位置を実フレームへ補正した場合、同じ要求を完了通知から繰り返さず、位置変更・読み直し・明示操作で再適用します。一度到達した位置がソースの読み込み復元で後からリセットされた場合も、未解決要求とは区別して再補正します。`useVideoTimeController`から同じプレイヤーへ二重にシークしません。速度キーはsharedの`useHeldPlayback`で操作前の再生状態・速度を保持し、MainとPlaylistがそれぞれの再生APIへ適用します。[ADR 0046](adr/0046-coalesced-playback-corrections.md)。アングル同期プレビューでもデコード中のseekを中断せず、未到達の同じ停止要求を繰り返さない。新しい時刻・元動画・再生から停止への変更は適用し、到達済みの位置が読み込みで戻された場合は再補正する。非ゼロ先頭PTSと遅延通知はHook試験と3/4アングルE2Eで確認する。

Timelineの`useTimelineViewport`は、同じポインター位置での連続拡大中に論理時刻のアンカーを保持し、OSのスクロール位置の丸め誤差を累積させません。手動スクロール・ポインター移動・表示幅変更・端への到達時は表示位置からアンカーを取り直します。

## レイヤー構成

- 依存方向: `pages -> features -> shared`
- `pages` はルーティングと feature 合成のみ担当
- `features` は `Screen / Controller(or Hook) / View / Gateway / domain` を機能単位で内包
- shared 相当は `src/components`, `src/hooks`, `src/utils`, `src/types`, `src/contexts`, `src/shared`, `src/report`
- feature 外から feature を参照する場合は `src/features/<feature>/index.ts` の公開 API のみ利用
- Electron、URL、永続化、OS file dialog などの外部依存は Gateway / Controller / Hook に閉じ込める
- Storybook 対象は描画専用 `View` と `src/components/ui`。View は `window.electronAPI` を直接使用しない
- Atomic Design はアプリ全体のフォルダ規約ではなく、shared UI 設計時のメンタルモデルとしてのみ利用
- `src/design-system/` はfoundation / semantic tokenとMUI Themeの正本、`src/components/ui/` はprops-only shared patternの配置先
- UI変更は `check:design-system` とStorybook a11y/buildで検証する

## Electron 構成

### Main process

`electron/src/main.ts` は起動と各handler/windowの組み立てに集中します。実処理はドメインごとに分割します。

代表例:

- `electron/src/ipc/fileHandlers.ts`
- `electron/src/ipc/reportHandlers.ts`
- `electron/src/ipc/dashboardHandlers.ts`
- `electron/src/ipc/codeWindowHandlers.ts`
- `electron/src/ipc/exportHandlers.ts`
- `electron/src/ipc/llamaHandlers.ts`
- `electron/src/ipc/eventDetectionHandlers.ts`

Window runtime:

- `electron/src/analysisWindow.ts`
- `electron/src/codingPanelWindow.ts`
  - ファイルを開く要求は各試合側の `useRuntimeCodeWindowDocument` が受け取る。起動時の保留とイベントのうち同じ通知を消費した経路からのみ読み込み、検証後に浮動画面を開く。再開モードは作業文書の世代に対応させて同期する。ウィンドウの所有者と送信元の検査は維持する。
- `electron/src/playlistWindow.ts`
- `electron/src/timelineWindow.ts`
- `electron/src/settingsWindow.ts`
- `electron/src/exportProgressWindow.ts`

Packageを扱うWindowは `electron/src/packageSessionRegistry.ts` のPackage Sessionに所属する。Main Window、Timeline、Analysis、Coding Panel、Playlistはpackage単位で所有・IPC送信先を分離する。Settings、Help、Export Progressはapplication-globalとして扱う。OSからの `.stpkg` openはMain Processのキューで処理し、既存Sessionをfocusするか、空Sessionの再利用または新規Main Windowを選ぶ。

Main Window作成時にSessionを保持し、`closed` では破棄済みWindowから再検索せず、そのSessionの補助Windowを閉じて登録とパス予約を解放する。Registryのパス検索とsender検索も、所有Main Windowが破棄済みのSessionを返さない。同じファイルの再openと遅延IPCの両方で生存する所有者だけを扱う。

通常メニューの通知は`menuCommandDelivery.ts`へ集約し、BrowserWindowとWebContentsの両方の生存を確認する。WindowsでWebContentsが先に閉じる場合や送信直前の破棄も無視し、他のWindowへの通知を継続する。破棄以外のIPC例外は隠さない。

配布版はMainの外部npm依存を同梱しません。`build:electron-main`で未同梱依存を検査し、FFprobe応答などのMain側の入力は型ガードで検証します。Renderer/preloadのライブラリはbundle内で解決します。

ビルド時のproxy bootstrapは、@electron/get 3.1.0経由のglobal-agent 4.1.3へ限定して固定します。配布runtimeの依存構成は変更しません。[監査と互換性検証](adr/0058-build-downloads-without-response-cache.md#2026-10-10-proxy-dependency-audit-update)。

### Preload

映像書き出しメニューはPackage Sessionから対象Timelineを解決し、PlaylistではそのWindow自身へ通知します。Timelineを新規表示する場合、Reactの書き出し購読が準備できるまで要求をMainに保持します。`clip-export-ready`は型と送信元を検証してMainで消費し、映像側へ転送しません。[ADR 0042](adr/0042-document-owned-export-menu.md)。

`electron/src/preload.ts` は用途別bridgeを合成します。Renderer は `window.electronAPI` のみ使用し、`electron` / `ipcRenderer` を直接 import しません。

Mainの`packageOpenDelivery`は`isLoading()`がtrueの場合に`did-stop-loading`でパッケージ通知を送ります。`did-finish-load`直後もロード状態がtrueの期間があるため、次の`did-finish-load`を待ちません。閉じたWindow/WebContentsには通知しません。

起動時のパッケージ通知は `packageOpenBridge` がpreload開始時から受信します。画面が購読する前の最新1件をウィンドウ内で保持し、現在の購読者へ一度だけ渡します。画面の再購読で消費済みの通知を再生しません。Main側のパッケージ別ウィンドウ振り分けと既存の用途限定APIを維持します。[ADR 0045](adr/0045-buffer-startup-package-open.md)。

### ローカル編集と書き出しの検査

Timelineの分割・結合は`shared/timelineRangeEditing.ts`の純粋関数で全体を計算し、`useTimelineRangeEditing`が所有runtimeへ1回だけcommitする。独立Timelineは`split-item` / `merge-items` commandを送り、結果の選択IDも所有runtimeから同期する。文書形式・履歴の所有者は変えない。

書き出しは`exportPayloadValidation.ts`でIPCの型、`exportSourceSelection.ts`で使用映像、`exportPreflight.ts`でローカルファイルと保存先を確認する。仮想Timelineは`exportVirtualTimelineSource.ts`で構成を読み、全必要ファイルの確認後に要求範囲だけを準備する。`exportSourcePreparation`がインスタンス・アングルごとの範囲と進捗を管理し、`exportTimelineRange`の共通時刻から`exportTimelineComposition`が必要な合成を行う。`exportPreparedClipRenderer`が各インスタンス・アングルの素材と原点をFFmpeg実行層へ渡し、単画面・2画面とも同じ時計を保持する。`exportStreamCopy`がコーデック・時刻基準・切断境界を確認し、可能な場合だけ無再圧縮でコピーする。[ADR 0050](adr/0050-instance-scoped-export-preparation.md)。`exportHandlers.ts`は進捗と実行の組み立てを担当する。クラウド・追加runtime依存はない。

### Typed IPC

Rendererへ公開するIPC contractの正本は `src/renderer.d.ts` です。用途別のpayload型は `src/types/ipc/` などで定義し、公開APIから参照します。Main process は sender window と payload を検証し、preload も inbound payload を guard します。

共通sender guardは、生存するBrowserWindow/WebContents、呼出元mainFrame、`getRendererUrl()`のentry documentを照合します。hash routeだけを同じ文書とし、子frame・別のfile/data/http文書は許可しません。既存のexpected-window/session比較を重ね、Settingsも同じguardを使います。個別handlerと正規rendererからのpath操作は引き続き別途検証が必要です。[脅威モデルと範囲](adr/0070-renderer-document-and-frame-trust.md)。

## BrowserWindow セキュリティ

全 BrowserWindow で以下を適用します。

- `contextIsolation: true`
- `sandbox: true`
- `nodeIntegration: false`
- `webSecurity: true`
- `window.open` を拒否
- 許可されないnavigationを拒否

rendererのtop-level navigationとmain-frame redirectはアプリのentry documentへ限定します。YouTube iframeの移動、MediaPipeのBlob/WASM資産、Mainが生成するpreloadなしのHelpは別の正規経路として維持します。Mainの明示的な`loadURL`はnavigation制限を通らないため、IPCでも文書/frameを検証します。

外部binaryはrendererから直接起動せず、main process配下のmanager/runner境界で管理します。

## パッケージ / 映像モデル

`.metadata/config.json` の `angles[] -> clips[]` を現行の映像構成正本とします。

- 最大8アングル
- 各アングル最大16クリップ
- local / YouTube source
- 各clipに `timelineStartSeconds`
- optional `durationSeconds`
- アングル単位の同期補正は `syncData.angleOffsets[]`

ローカル映像は元クリップを仮想timeline上で切り替えます。クリップ間空白は再生時に黒画面・無音で扱い、書き出し時だけ必要な一時合成を行います。

旧 `tightViewPath` / `wideViewPath` だけのpackageはロード時migrationで現行 `angles[].clips[]` へ吸収します。

## Playback authority と分離Timeline

Video.js player、再生時計、Timeline document、Undo/Redo履歴はメイン動画windowを唯一のauthorityとします。

複数クリップの時間通知callbackの更新は、映像プレイヤーのライフサイクルから分離します。画面の再描画中も映像の読み込みを継続します。

TimelineはPackage Sessionごとに1つの専用BrowserWindowです。

- packageを開いた時に自動表示
- 閉じた後は `ウィンドウ > タイムラインを表示` で再表示
- document/selection sync、高頻度clock sync、編集commandを別payloadにする
- 新しい文書がまだ未選択でも、空の選択を同じ文書内の時計更新ごとに作り直さない。追加の記録窓は主窓の選択を引き継がない。場面選択・記録状態・参照先の変更と窓からの再同期要求は引き続き配信する。
- Timeline window側のhotkey commandもmain video runtimeへ戻す

関連ADR: [0021 Detached Timeline and Playback Authority](adr/0021-detached-timeline-playback-authority.md)

## Timeline model

`timeline.json` の現行formatはversion 2です。

```text
TimelineDocument
├ rows[]
└ instances[]
```

- 行が名称・色・表示順を所有
- `TimelineData` は `actionName / startTime / endTime / memo / labels / color` と任意の `provenance`
- 旧 `actionType` / `actionResult` はロード時に `Type` / `Result` labelへmigration
- 保存は現行formatのみ

新規の検出候補は実resultのモデル・元候補情報と `reviewStatus: unreviewed` を保持します。欠落した旧データは由来・人確認が不明のままで、編集から確認済みへ昇格させません。元候補スコアと現在の編集区間を分け、結合では全出所と由来不明の混在を保持します。通常の場面検索の詳細で表示します。[保存・交換の範囲](event-detection.md#timeline変換)、[ADR 0069](adr/0069-timeline-detection-provenance.md)。

`NewTimelineData = Omit<TimelineData, 'id'>` を一括追加入力に使用します。`addTimelineDatas()` は複数eventを1回のstate updateで追加するため、自動Codingで多数eventを追加しても1回のUndoで戻せます。

タイムラインの行選択とインスタンス選択は操作対象を切り替える状態です。キー操作はタイムライン内に限定し、入力欄・ダイアログを除外します。行内全選択や範囲選択後はインスタンス選択へ切り替えます。操作コマンドは`useTimelineInstanceCommands`、行のメニュー／確認表示はprops-onlyの`TimelineRowActionsView`へ分離します。

## Code Window / Coding runtime

映像・Timeline・浮動窓は `useGlobalHotkeys` の workspace 設定を使い、押下時のキー位置と終了処理を窓ごとに保持する。該当キーの解放、押下時に使った Command の解放、または窓の blur で一度だけ終了する。変換中のイベントは `workspaceComposition` で捕捉し、浮動窓の記録キーと再生キーに共通の判定を適用する。既存の IPC と文書 ID の照合、Playlist の独立した操作は維持する。

`scriptedLayout` は純正の由来とローカルの由来を区別し、未分類リンク・不完全な読み取り・重複 ID を除外してから `buttonText` に同一文書の読み取り範囲を渡す。静的な保存名から独立した文字列 SHOW を先に計算し、ID で参照する出力は値としてのみ渡す。表示・記録名・手動コード開始時の自動ラベルと、一括改名時のプレビューは同じ解決結果を使う。別文書への参照、出力の再帰評価、命令の文字列置換は行わず、解決結果を保存フィールドに戻さない。[操作と対象範囲](sportscode-timer-controls.md#保存名と文字列出力の使い分け)

一括改名は `planBatchRename` で CSV の ID を解決し、`previewBatchRename` が純正由来の作業文書について保存前後の `resolveRecordingLayout` を照合します。元の保存名と実行時の記録名を区別し、履歴には選択した固定名だけをまとめて渡します。未解明なリンクやスクリプトの実行条件は変えません。

編集時の `editShortcutIssues` は記録開始前のドラフトを `resolveRecordingLayout` に渡し、記録時と同じ `resolveCodeWindowKeys` と `nativeShortcutNotices` で使用できない割当を示します。キーのリスナーは追加しません。Inspector はフォーカスされた欄でのみキーを受け取り、対象 ID の割当、コピー元のキー情報、解除時の表示変更を一緒に履歴に残します。既存の純正キー情報には書き込みません。

`.stcw` は独立ドキュメントとして扱います。コード／ラベル／編集モードは対象Code Window内で切り替え、アプリ全体のmodeにはしません。

Report の順序指定は reportSlice が式全体を読み、reportSlices がタイムラインを並べ替えずに開始時刻順の対象集合を作ります。選択要求では所属文書・参照元・同期番号・単一 ID を所有元で照合します。元場面の時刻を所有元で再取得し、選択とシークだけを行います。ラベル変更は既存のラベルモードに限定します。

`bindActivationLabels` は [複数のラベル付与条件](sportscode-timer-controls.md#手動コードの開始時に付けるラベル) をデータとして読み、コードの一意な ID と照合します。追加の条件は同じ文書の独立した手動 Code のみを参照し、表示用ラベルには書き込み元の記録状態だけを渡します。取り込んだ文書の操作可否を検査した後、タイムライン所有側だけが記録開始時に同じ文書の開いた区間へラベルを加えます。追跡 ID は個々の記録セッションで保持し、保存時はグループと値だけを渡します。表示の再計算や文書の読み直しでは記録しません。

記録中のメモはタイムライン所有側がコード開始ごとに発行した ID で管理します。Code Window は現在の文書と記録集合の識別子、対象 ID、平文だけを set-live-note で送ります。所有側が期限と一致を再確認し、場面確定時だけメモを既存の timeline の memo に渡します。テンプレートや連動先の複製行には保存しません。

自動入力は STCW v9 の明示的なコード属性 `notePrompt`（`activation` または `deactivation`）で指定します。既存の手動操作とは独立に、記録窓ごとに入力待ちを管理します。所有側が発行した先頭の要求にだけ `answer-code-note` で応答できます。確定前は記録に保持し、確定後は保存処理が返した区間 ID と行名で既存のメモへ追記します。結合を取り消すと旧区間に同じ ID が残るため、確定時点の履歴を戻した場合も応答を無効にします。別タイムラインの記録窓には専用の履歴を使います。文書を替えると入力待ちは消えます。

ReportFormulaEditor は対象文書・タイムライン・ボタンIDと編集開始時の原文を照合し、試算時だけ仮レイアウトを通常の記録可否判定と集計処理に渡します。入力変更で結果を破棄し、元データの変更では再計算します。試算中は操作者の再生要求だけを既存の report-evidence に送ります。適用時にその1ボタンの scriptSource を変え、保存は既存の文書操作に任せます。

Code の COUNT で指定された GROUP は、同じ場面にあるグループをラベル名と独立に検査します。件数、Report の移動、再生、プレイリストは同じ matchesCount を使用します。Find のラベル対の照合には影響しません。

Report の LENGTH は行の場面集合を束縛する形式と、行内の単一ラベルの時間を束縛する形式を読み取ります。対象名が同じ場面に複数あれば秒数を確定せず、通常の場面数の計算は維持します。

Report の時間・割合は shared/codeWindowScript/reportMetric が式全体を検査し、先に求めた数値だけを参照する演算列に変換します。Controls の reportMetrics が選択中の文書のタイムラインから毎回算出し、同じ条件を ReportEvidence の再生・プレイリスト選択に渡します。値や参照先の試合は保存しません。スクリプトから IPC や外部処理を呼び出せません。

ラベルモードでは、行を選択した直後の Tab / Shift+Tab はタイムライン所有元が同じ選択要求を確認した時点で一度だけ移動します。浮動パネルとタイムラインの受信順が違っても前の行集合には送りません。確認待ちに対象文書・セッション・選択要求が変わった場合や、確認時に行のフォーカスがない場合は移動を破棄します。記録・削除は保留しません。

浮動 Code Window の全確定・全取消は既存の文書別 IPC で記録の所有元へ指示します。所有元は対象文書内で開始された未確定コードの集合を一時 ID で照合し、一度取得した再生位置または収録時刻を全行に適用します。終了予定を過ぎたコードは期限で確定します。文書、編集可否、モードや対象集合の変更後に届いた古い指示は適用しません。一時 ID は保存文書に含めません。

Action buttonには `leadTimeSeconds` / `lagTimeSeconds` を保存できます。未設定は0秒です。Button clickとhotkey codingは同じ `resolveRecordingRange()` を通ります。明示的な1クリックモードではラグを押下後の自動終了時間として扱い、パッケージ時刻で確定します（[ADR 0089](adr/0089-one-click-code-recording.md)）。ラベルのリンク限定モードはボタンIDで付与先を解決し、ラベルを保存してから次の独立した記録を開始します。

## 分析

分析windowの主要view:

- Dashboard
- Momentum
- Matrix
- AI Analysis

AI実行ファイルはOSとCPU種別ごとに検証して同梱します。モデル重みは別途指定します。AI Analysisはローカル `llama.cpp` を使い、Timeline / labels / memo / statistics を根拠として分析文と推奨clipを生成します。映像frameそのものをLLMへ解釈させる機能ではありません。

## 自動イベント検出

比較用model pack（schema 2）は `evaluationBasis: reference-coding` を必須とし、既存Codingとの一致・再検出として表示します。`verified`にはできず、schema 1の旧consumerはこのpackを読み込みません。評価表示はpropsだけを受け取る `EventDetectionModelEvaluationView` に分離しています。契約は [ADR 0034](adr/0034-reference-coding-model-evaluation.md) を参照してください。

自動イベント検出はLLM分析とは別のローカル映像処理です。SporTagLyticsは**配布済みmodel packを安全に実行するconsumer**であり、model training/evaluationは別private R&D repositoryの責務です。

目的は、通常Timelineを初期Codingして手動分析開始を早めることです。実作業では高Precisionな一部候補だけを出すのではなく、**実イベントをほぼすべて候補として出し、人間が不要候補を削除する**workflowを優先します。

Mainの `eventDetection/resultCache.ts` は正常終了した検出候補だけを有効期限付きで再利用します。映像・モデルのmetadataと解析条件で無効化し、ディスクへの追加保存は行いません。

### Renderer

`src/features/videoPlayer/eventDetection/`:

- `components/EventDetectionPanelView.tsx`: props-only View。model status、評価値、experimental warningを表示
- `hooks/useEventDetectionController.ts`: model/angle選択、confidence設定、実行、Timeline反映
- `gateway/eventDetectionGateway.ts`: `window.electronAPI.eventDetection` のみ使用し、model listをruntime guardで再検証
- `domain/eventDetectionMappings.ts`: event mapping、manifest初期threshold、ユーザー入力の正規化
- `domain/candidatesToTimeline.ts`: confidence filter、lead/lag、重複除外、Timeline変換

モデル一覧取得と初期mappingの生成は解析画面の初回表示に紐づけます。背景の映像・コードウィンドウ更新でフォームを再読み込みせず、ユーザーが入力した設定を保持します。

UIは `分析 > 自動イベント検出…` からSession別の独立ウィンドウを開きます。`useEventDetectionWindowHost`が所有元のsnapshotとコマンドを橋渡しし、`EventDetectionWindowScreen`が表示を合成します。Mainは`eventDetectionWindow.ts`で所有関係と送信元を検証します。終了・背景実行・再表示の契約は[ADR 0038](adr/0038-detached-event-detection-window.md)を参照してください。検出後のeventは通常 `TimelineData` になり、専用AI Timelineやreview queueは持ちません。

新規作成時のパッケージルートとクリップのパスは、mainが返したメタデータの実保存先から解決します。入力名とmainが補う拡張子の差をRendererへ持ち込みません。`electron/src/eventDetection/inputValidation.ts`で全入力ファイルの存在・種類・読み取り権限を確認し、失敗時はランナーや一時リクエストを作成する前に対象パス付きで通知します。

同一run内の重複候補はconfidence順で選び、採用後に時刻順へ並べます。既存Timelineの編集内容は優先して保持します。モデル側の精度比較は前処理・走査間隔・重複抑制・thresholdを固定した評価に基づきます。詳細は[検出精度の改善と評価](event-detection.md#検出精度の改善と評価)を参照してください。

持続する1プレーの区間判定はmodel runnerが所有し、既存の任意フィールド `detectedStartTime` / `detectedEndTime` で返します。Rendererはその区間にlead/lagを適用します。clip境界・信頼度の谷・最大長を使う判定と評価設定はmodel packへ固定し、手動Timelineの結合処理に置き換えません（[ADR 0036](adr/0036-event-episode-consolidation.md)）。

確認済み映像から学習する補正重みもmodel pack内に閉じ込めます。過去のTrain特徴を使って既存判定を保ち、補正後の区間判定と同一Codingイベントの保持を評価します。製品側のIPC・Timeline保存契約は共通です（[ADR 0037](adr/0037-reviewed-model-refinement.md)）。

クラスを限定した時間方向の補正もpack内で実行します。前後8秒の特徴を使う`reviewed-temporal`はスクラムを保持してリスタート・ラインアウトだけを補正し、特徴抽出は共用します。公開画像の比較結果と採用判断は[モデル改善の仕様](event-detection.md#前後の映像と公開画像を使う補正)を正本とします。

再学習では既存Codingの出典・時間軸と、追加Trainカメラの同期を確認します。メタデータ未記録をCoding不足とは扱いません。R&Dの比較用checkpoint、本体に採用したmodel pack、配布済みモデルの状態を区別し、Validation上の一致度改善だけで配布モデルを置き換えない運用です。

model statusは `verified | experimental` の2状態です。experimentalを選ぶと`試験` badge、誤検出・見逃しの警告、Recall / Precision / evaluated matches / baseline confidence thresholdを表示します。confidence thresholdは0.00〜1.00でrunごとに変更できます。

### Shared contracts

- `src/types/eventDetection/core.ts`
- `src/types/ipc/eventDetection.ts`
- `src/shared/eventDetection/modelQualityGate.ts`

初期対象event type:

- `restart`
- `scrum`
- `lineout`

`maul` / `goalKick` はshared contractには定義できますが、model packで独立に評価され、statusごとのeligibilityを満たした場合だけproduct UIへ出します。

### Electron / local runner

`electron/src/eventDetection/`:

- `modelDiscovery.ts`: model pack / manifest探索、status別eligibility、runner integrity検証
- `eventDetectionManager.ts`: runnable model解決
- `processRunner.ts`: child process実行
- `requestRegistry.ts`: cancel管理
- `types.ts`: internal manifest / runnable model型

Runner contract:

```text
runner --request <request.json> --output <result.json> --model-dir <model-directory>
```

verified/experimental共通制約:

- `shell: false`
- finite timeout
- bounded stderr/result size
- cancel可能
- request/result temporary fileは完了後削除
- runner executableはmanifestのSHA-256と一致必須
- path traversal拒否
- main IPC sender/payload validation
- renderer gatewayでmodel metadata validation

ML runtime（ONNX Runtime等）はrunner内部の実装詳細として交換可能にし、rendererを特定ML frameworkへ直接依存させません。

### Status別 eligibility

`verified` model packはclass単位で最低限以下を満たす必要があります。experimental対応でこの基準は緩和しません。

- Recall >= 0.95
- unseen evaluation matches >= 5
- Precisionは0〜1の有限値として記録
- confidence thresholdは0〜1の有限値

`experimental`はverified gate通過扱いにせず、宣言eventごとのmetricsが有効で、current platform runnerが共通セキュリティ検証を通過した場合だけ別statusのまま利用可能にします。

高Recall operating pointでのfalse positives per match、処理時間、manual edit operations、手Coding比の作業時間削減はprivate R&D qualificationで確認します。秒単位の厳密なevent onsetは主目的ではありません。

### Model pack staging

`resources/event-detection-models/` はrelease/local build用の任意staging pointです。model pack本体は`.gitignore`で除外し、`electron-builder`が存在するpackだけを`event-detection-models`へ`extraResources`として配置します。stagingが空でも通常buildは成立します。

配布用packは`afterPack`で[由来記録と全ファイル](event-pack-provenance.md)を照合してからmacOS runner署名へ進みます。sidecarの配布判断はruntime manifest schema 1/2の品質statusから独立し、既存ローカルpackの実行条件は変えません。[ADR 0061](adr/0061-event-pack-distribution-provenance.md)。

詳細: [自動イベント検出](event-detection.md)、[ADR 0023](adr/0023-external-rugby-event-model-rd-boundary.md)、[ADR 0024](adr/0024-experimental-event-detection-production-lane.md)

## Event Model R&D boundary

SporTagLytics public repositoryには以下を置きません。

- 元動画 / `.stpkg` / Coding dataset
- dataset preparation / training / fine-tuning
- hard-negative mining
- model family比較
- threshold / NMS / stride探索
- held-out qualification
- private source diagnostics
- frames / checkpoints / runs
- deployable model binary / checkpoint

一般ユーザーPCごとの自動fine-tuningや暗黙のtraining data uploadも初期製品では行いません。

## Playlist / Clip export

Timeline・Find・Report・Matrix の追加時に、送信元が選択集合とそのタイムライン全体を shared/playlist/buildPlaylistItemsFromTimeline へ渡します。shared/timeline/sourceInstance は Timeline 書き出しと共通で、同じ行の開始時刻順（同時刻は元の配列順）を求めます。ID が重複するか行・区間が一致しない場合は番号を記録しません。文書の actionName と任意の sourceInstanceNumber は追加時の出典です。別タイムラインや古い文書の順序から後付けしません。再生の場面テキストは MP4 と同じ buildPlaylistTextClips / formatOverlayLines で現在の行と番号を組み立てます。表示切替はウィンドウ内で完結し、保存内容や出力設定を変えません。

Playlistは独立BrowserWindowで扱い、`.stpl` documentを正本とします。Timelineからの追加とAI Analysisからの追加は共通playlist APIを利用します。

パッケージ参照の`usePlaylistMediaTimeline`は有効なアングルの実時計を共通時刻へ変換してから他アングルを同期します。RAFは観測の契機であり、映像のある区間を独立に進める時計ではありません。`TimelineVideoAdapter`は確認済みの時計と画像のreadinessを分け、bufferingを逆シークに変えません。初期位置・アイテム切替・明示シーク・注釈の静止位置は画像の到達まで保留します。同じmetadataのfocus再検証は再生を止めません。

初回表示とreloadでは、Mainがclip追加と同期をWindowごとに保持します。Rendererは全item/sync listenerを登録した後に既存の`request-sync`を送信し、Mainは検証済みの送信元Windowの保留通知だけを送信順に届けます。文書ロード用の`playlist:ready`は外部ファイル購読の準備を表し、item listenerの準備とは分けます。[ADR 0059](adr/0059-playlist-renderer-delivery-readiness.md)。

「ファイル > 開く > プレイリスト…」はMainの`playlistWindow/fileOpen.ts`でネイティブ選択・文書検証を行い、既存のWindow管理へ渡します。IPCのロード操作も同じパッケージ選択を使います。メニュー要求を全Rendererへ配信せず、操作元のPackage Sessionと編集中の文書を保持します。

Clip exportは `src/shared/clipExport/` にpure service / contractを集約し、main processのFFmpeg runnerで実行します。進捗は専用export progress windowへ通知し、main app操作をblockしません。

Paint動画出力は、Rendererがクリップとの表示区間の交差とソース時刻の補間を計算し、アングルごとの描画を検証済みIPCへ渡します。Mainの単画面／2画面FFmpeg runnerが図形合成、芝色処理、静止挿入を行い、2画面は合成後に高さを揃えます。[Paint書き出し](tactics.md#映像への書き出し)を参照してください。

配布版FFmpeg/FFprobeは固定source/hashからbuildしたverified toolchainのみ利用し、main processでtimeout/output上限を適用します。macOSのオフライン書き出しはVideoToolboxのハードウェアとソフトウェアを許可します。[ADR 0083](adr/0083-macos-offline-encoder-fallback.md)。WindowsのH.264はOS提供Media FoundationのCPU経路を使い、`windowsH264Capability.ts`が実フレームで不足を検出します。Windows NにはMedia Feature Packが必要です。[ADR 0062](adr/0062-windows-media-foundation-h264.md)。

## Persistence / migration

互換性は最新domain型へlegacy fieldを残すのではなくロード時migrationで吸収します。

- settings: `src/types/settings/normalizers.ts`
- coding panel: `src/types/settings/codingPanelNormalizers.ts`
- timeline labels: load-time migration
- package config: legacy media model migration

保存時は最新formatへ統一します。

## Quality gates

通常PRで必須:

```bash
pnpm exec tsc --noEmit
pnpm exec tsc -p electron/tsconfig.json
pnpm run lint
pnpm run check:architecture
pnpm run test:run
```

ADR変更時:

```bash
pnpm run check:adr
```

GitHub Actions `quality-check` は `main` / `develop` / `feat**` 宛てpull requestで上記相当の検証を実行します。Model R&DのCIはprivate repository側で管理します。

## 開始画面・再生UI・Paintの境界

UIの正本は `src/design-system/` のsemantic tokenとprops-only Viewです。開始画面の構成は `VideoPathSelector`、開く操作の単一状態源は `useStartPackageOpen`、IPCとロード時移行は `packageGateway` に置きます。初回・履歴・検索・ロード・エラーは[起動画面の仕様](start-workspace.md)を参照してください。

パッケージ読込で自動表示するTimelineは`showInactive()`を使い、読込元の再生画面からフォーカスを奪いません。メニューなどの明示的なTimeline表示は従来どおり前面化します。ネイティブ窓名は「再生画面」「タイムライン」の役割を保ち、共通HTMLタイトルの再読込で同名になりません。補助窓からは`ウィンドウ > 再生画面を表示`で同じSessionの主画面へ戻れます。

`applicationWindowActivation.ts`はアプリ内のフォーカス変更時に表示中のウィンドウを`moveTop()`でまとめて前面へ移し、操作対象を最後に上げます。常時最前面や別ウィンドウへのfocusは使わず、非表示・最小化ウィンドウはその状態を保ちます。通知対象も表示状態を再確認し、閉じた後に遅れて届いたfocusで再表示しません。

専用 Find は映像・タイムライン・コードウィンドウから同じ試合のウィンドウを使います。検索語とラベル条件だけを Electron の試合セッション内で文書世代に結び、再表示時には現在のタイムラインから結果を計算します。検索条件の IPC は場面操作と区別し、結果の選択と移動は既存のタイムライン経路、タグ修正は既存のラベルモードを使います。文書ファイルには条件を書き込みません。

[ラベルモードの行指定](adr/0091-label-mode-row-navigation.md)では、試合の所有画面が対象行と場面を解決します。タイムラインとコードウィンドウは同じ移動位置を共有し、文書やモードの変更時は以前の要求を無効にします。

TimelineのTabアクション巡回は選択と本体/タグのフォーカスを条件にし、ジャンプ先のDOMフォーカスも揃えます。入力・検索・通常コントロールとOSのTab組合せを守る範囲は[Timeline review](timeline-review.md)を正本とします。

`MovieTransportView` は再生・送りのcallbackとラベルだけを受け取り、メイン映像・Playlist・Paintから合成します。メイン映像のウィンドウ比率は[ADR 0030](adr/0030-video-window-aspect.md)、Playlistは自由リサイズです。Timelineはrulerと行でスクロール座標を共有し、再生線を1本描画します。初期行色はアクションボタンから引き継ぎ、既存行の色は行モデルが所有します。

Timelineの `useTimelineSeek` は上部つまみと時間目盛りが使用します。行内の通常クリック・区間作成はシークせず、修飾キーによる端の伸縮だけが共通時計へプレビュー時刻を通知します。区間の変更はlane hook内でプレビューし、確定時だけ永続化・履歴へ渡します。履歴のUndo/RedoはReactの描画待ちに依存せず保存対象を同期的に返します。明示的なジャンプと再生ホットキーは既存の経路を使います。空白クリックは選択IDとフォーカス枠を同時に解除し、範囲選択直後のclickでは選択結果を消さないよう抑止します。

端の編集対象は押下したインスタンスIDで決まり、選択IDに依存しません。操作中は対象を一時的に強調し、修飾キー付きのclickで既存の複数選択を変更しません。対象の削除や他経路からの時刻変更、Esc・blurで未確定の編集を取り消します。修飾キーは押下時に操作を決定し、途中で解除してもマウスの左ボタンを離すまで継続します。最後のmouseup座標を反映して確定し、直後のclickによる選択変更を抑止します。

Paintは同じ映像DOMとPlaylist履歴を使い、Window-onlyな選択・ツール・パネル状態と、保存する注釈を分離します。`useStudioEditor` は編集の合成、`useStudioGesture` は描画ジェスチャー、`useStudioKeyframes` は位置キーの選択・時刻編集を所有します。ViewはIPC・永続化・URLを参照しません。

描画ジェスチャーは開始時刻とpointer IDを保持し、明示的なシークのrevisionを再生時計と分離します。`useVideoFrameDrawing` は各映像のフレームcallbackから`mediaTime`を受け、その場でCanvasを更新します。再生時計のReact更新で表示中のフレーム位置を上書きせず、停止中は編集時刻を使います。保存する時刻・座標・キーフレームの形式は共通です。

追尾は独立デコーダーで解析し、成功時に自動適用、部分結果は明示的に適用/破棄します。開始後の編集を古い結果で上書きしません。表示図形と独立した追尾範囲の判断は[ADR 0031](adr/0031-tracking-target-selection.md)、保存契約は[ADR 0029](adr/0029-tactics-motion-and-plane-contract.md)です。

通常再生・編集・PNGで共通レンダラーを使用し、動画出力ではソース時刻上のmotion overlayとアングル別の芝色処理を静止挿入より前に合成します。[Paint仕様](tactics.md)に型・上限・実装入口を、[Playlist仕様](playlist-features.md)に文書・順序・Sessionをまとめます。

## Windowsの実行境界

[Windows版](windows.md)と[ADR 0033](adr/0033-windows-desktop-runtime.md)に従い、描画・保存・追尾は共通実装、OS差分はElectronの映像処理・縦横比・loopback音声とshared shortcutへ集約する。file URLはNodeの変換またはパス成分のエンコードを通し、Windowsドライブや予約文字を壊さない。

書き出し進捗ウィンドウは内容領域基準の初期サイズを持ち、Windowsのタイトルバーが加わっても完了時の「閉じる」を見切れさせません。

進行中の書き出しは進捗ウィンドウから中止でき、Mainはそのウィンドウと対象ジョブを検査します。停止と後始末の完了後に結果を表示し、既に確定した出力は保持します。[書き出し](native-export.md)。

### Paintの俯瞰図

戦術盤は[Paintの保存契約](tactics.md#戦術盤と映像からの配置)に従うクリップ・アングル別メタデータです。Viewはpropsのみ、編集履歴はHook、動画の読取・同梱モデル実行・PNG保存はGatewayに分離します。認識は明示操作時の停止フレームだけを対象とし、サーバー・新しいIPC・クラウドAPIを追加しません。[ADR 0039](adr/0039-local-tactical-board.md)を参照してください。

分析窓の初期データは所有sessionでcacheし、Rendererの受信listener登録後のready requestで再送します。希望viewはopen前に確保し、実reloadでも同じ手順を使います。別sessionの要求は拒否し、Main終了時にcacheを除去します。[ADR0055](adr/0055-timeline-review-without-document-filtering.md)。

## OSSと配布物の境界

アプリのMITとモデル・学習データの公開範囲は[モデル台帳](model-distribution.md)、第三者codeの告知と対応sourceは[配布手順](third-party-distribution.md)を正本とします。既存のprivate R&D / public consumer分離は維持します。

## Macの公開境界

[正式公開の照合と取得範囲](../.github/RELEASE.md#検査済みバイトの引渡し)を参照してください。別実行への引渡しは合成試験専用です。`node --test scripts/tests/qualified-release-bytes.mjs scripts/tests/qualification-handoff.mjs` で照合、欠落・変更の拒否と公開後の再取得を検査します。

Releaseは既存Mac署名・公証認証をCI内で消費する手動workflowです。Mac単独ではWindows CIから独立し、両OSを選んだ場合は同一commit・同一runのWindows新規buildとインストール後検査も公開条件になります。署名前payloadと最終DMG内アプリを検査し、arm64署名済みアプリで登録済みE2Eを実行します。明示した公開runだけが新しいReleaseとHomebrewを更新します。Macのsource archiveは同梱する2 targetのmanifestに対応します。[ADR 0063](adr/0063-independent-macos-release.md)と[手順](../.github/RELEASE.md)を参照してください。

Macのelectron-builder publisherは`mac.publish: null`で明示的に無効化する。`--publish never`だけでは既存GH_TOKENから更新用`app-update.yml`が自動生成されるため、DMG出力そのもので署名前の同梱物検査を実行する。公開は検証後の既存`gh release create`工程だけで行い、同梱物の許可リストは緩めない。

移行先の選択・marker照合は`packageMigrationTargets`、端末内の保存先索引は`PackageMigrationIndex`へ分離する。録画MediaSourceの全体尺と近傍バッファ、保存完了EOSは別に管理する。[ADR 0065](adr/0065-unified-project-open.md) / [ADR 0066](adr/0066-capture-playback-bounds.md)。

## リリース時のモデル選定

公開model catalogとapp-to-model lockはrepo側の配布計画で、runtime discoveryやユーザーのローカルpackとは分離します。最新の承認済み・アプリ版対応・全target対応候補を版順で決定し、hashと根拠を照合する基盤を持ちます。現在は空catalogで、実pack取得・同梱・rollback例外は未実装です。[契約と境界](event-model-release-policy.md)、[ADR 0071](adr/0071-release-time-model-selection.md)。

パッケージopenの履歴列挙はWindow/requestに所属する専用progress/取消を持ち、reload・crash・close後の結果を採用しません。Sessionのbind/releaseも要求を照合します（[ADR 0072](adr/0072-cancellable-package-history-read.md)）。[再生用コピー基盤](playback-cache.md)はMain側policy/jobとprops-only Viewに分離し、単一の短尺MP4を対象に固定変換と停止中の再生切替へ接続しています。原本の保存形式は変更せず、自動変換・自動採用は行いません。長尺の実機効果は別途検証が必要です。

取消された履歴列挙のOS処理が残っている間は、同じ親pathへの再列挙を重ねません。バックアップ名の列挙と移行候補の型付き列挙は同じ所有権管理と待機取消を使います。再試行は古い結果を採用せず、処理終了後に新しく列挙します。候補選択後にも取消を照合し、更新開始前に止めます。既に始まった更新・復旧commitは中断しません。これはOSの列挙速度を改善する保証ではありません。再生用コピーの内容不一致はHW再生検査の前に拒否しますが、正常候補の全検証は維持します。

再生用コピーの保存adapterはアプリ専用領域に隔離し、原本・タグ時計・package保存形式を変えません。全体hash・proof結合・中断stagingを含む容量計算とatomic公開を一時ファイルで検査していますが、通常アプリの短尺生成/停止中再生切替へ接続しています。既存manifestは採用済み証明ではなく、再検証する候補として扱います。

再生用コピーの所有process runnerは停止要求と終了確認を分離し、終了未確認中はコピー準備をbusyに保ちます。通常再生・package保存形式・原本は変更しません。固定recipe/validator/IPCを短尺範囲へ接続しています。Mac主窓のnative音声選択をコピー/原本双方で復元し、読戻し不一致は採用を拒否します。成功artifactの実変換時間・全列/HW観測はMain内だけに保持します。

再生用コピーには明示的な保存済み候補の再検証を接続しています。生成・再利用は全時刻/音声validatorを共有し、生成は全尺HW、再利用は毎回新規の区間HW適合性を確認する。原本と候補の実hashを再照合してから停止中の選択ticketへ渡します。再利用は変換や既存readyの削除を行わず、長尺の高速な再利用は未実装です。

再生用コピーではstream field_order欠落時のdisplay scan仮分類をMainの有界decoded prefixへ分離しています。raw metadataは補完せず、全尺frame照合が終わるまで生成しません。長尺対応・実音声同期・物理scrubの確認をこの短尺判定で代替しません。

再生用コピーの全内容proofはMainメモとprivateな認証付き記録で最大8件を保持する。実bytes全hashとruntime一致を毎回確認し、再起動後は同一app.asarも照合する（[ADR 0075](adr/0075-persistent-complete-content-proofs.md)）。HW検査は生成full/再利用compatibilityを区別し、過去のHW成功を再利用しない。詳細は[再生用コピー](playback-cache.md#保存済みコピーの明示再利用)。

再生用コピーの候補digestは同じMain Job内の隣接検査だけで共有し、消費時のhandle/path照合とclose完了を必須とする。毎回の全hash、HW後と最終採用境界の確認、全内容proofのビルド/環境無効化は維持する。詳細は[候補digest引渡し](playback-cache.md#同じ要求内の候補digest引渡し)。

長尺の初回待ちを減らす区間方式は[ADR 0077](adr/0077-demand-driven-playback-ranges.md)で検討中。現段階は有界MP4構造検査だけで、区間生成・MSE・先読みは製品へ接続していない。全尺proofとbyte範囲を混同せず、既存の保存・原本時計・exportは維持する。

区間再生のRenderer側基盤は、source/Session寿命とseek要求寿命を分離し、video/URLごとのregistryから共通時計へreadinessを返す。停止中も必要区間を要求する。通常の再生用コピー採用は従来経路のままで、Mainの検証済み読込leaseとMSE切替への接続は未完了である。

区間キャッシュのMain基盤は、一回限りの検証ticketからSession専用の再読可能leaseへ引き換え、最大2 batchで生成と検証・供給を重ねる。現時点では通常UI・正式IPCへの接続、実再生の速度保証は未完了。設計と保証範囲は[ADR 0077](adr/0077-demand-driven-playback-ranges.md)を参照。

Apple標準再生はAVPlayerが読み出し・復号・音声・時計を所有し、AVPlayerItemVideoOutputの画像を既存DOM表示面へ渡します。Mainの文書/IPC/終了所有権と最大3画像の転送は保持し、独自FFmpeg復号・PCM窓・供給回復は削除します。[ADR 0080](adr/0080-apple-player-playback.md)と[仕様・適用範囲](native-playback.md)を参照してください。

長押し逆再生は、対応AVPlayerItemの連続負rateと、能力非対応時に表示完了を待つ直列シーク代替に分けます。開始済みの負rateが失敗した場合は、確認済み原本へ戻して停止し、自動でシーク反復へ移りません。後者は表示中1要求・最新希望1件を保持し、画像到着だけで次を送信しません。IPC/画像の操作sequenceと配送順序は単調増加、PTS/確認時計は再生方向に従います。停止はネイティブの実停止時計で確定し、nativeのシーク代替は最後の希望位置まで完了します。HTMLのシーク代替はキー解放時に未発行の旧希望を破棄し、発行済みシークの提示完了を待ちます。短い再押下はその確定位置を起点とします。発行済みのブラウザシークは取り消せない場合があります。[設計](adr/0081-held-reverse-presentation.md)と[仕様](native-playback.md)を参照してください。

macOSのCommand＋左の解放は、ローカル入力とRendererの受理をMainで照合し、停止画像の確認後に操作を確定します。別操作時は旧所有者の終了を待ち、最新の操作を原本へ引き継ぎます。

タイムラインのドラッグ中は表示確認を待って最新位置へ進みます。解放時は最終位置を厳密にシークします。タグ/保存時計は要求値でなく確認済み時刻です。相対入力は最新要求へ加算し、旧gestureは新sourceへ伝えません。

Native表示は既存PlayerSurface・overlay・全画面要素を共有します。非対応入力/操作と厳密な文書末尾は、実停止時計・process/pipe/GPU終了を確認した後に既存互換経路へ渡します。原本・保存形式は変えず、再生用コピー作成や方式選択を通常UIへ表示しません。

配布runtimeはDeveloper IDで検証したappと同teamの固定helper・receiverを照合します。資源欠落や署名不整合をunsignedへ降格させません。任意の診断は固定数値・ローカル保存に限定し、状態源や終了成功の代わりに使いません。

### Native export候補

対応する単一角度・合成なし区間は[条件付きApple passthrough](native-export.md)で再圧縮を避けます。合成・連結・未確認形式は既存経路を維持し、独立metadata検査と原本不変・非上書き公開を必要とします。確認済み音声選択をsourceごとに同期し、未確定選択や複数angleの競合を別sourceへ流用しません。

### Held native export publication

The native v2 single-cut candidate can transfer its qualified descriptor directly to the enclosing Main output transaction. The capability and lifetime contract, including platform limitations and retained partial outputs, is described in [ADR 0084](adr/0084-held-export-publication.md). The lease is internal to Main and adds no renderer IPC authority.

独立タイムラインの複数選択は所有者のdocument世代・source連番・要求UUIDで確認します。読み込み成功時にloading leaseを失効し、履歴の新入力採用まで編集・行補完と項目の送信を停止します。描画の準備状態と操作受付のcommit状態を分け、同内容の再読み込みも空表示のまま残しません。旧同期で選択を戻さず、未確認が5秒続けば既知の選択へ戻して再同期します（編集の自動再送なし）。実装境界と未保証範囲は[ADR 0085](adr/0085-detached-selection-receipts.md)を参照してください。

行メニューでインスタンスを選択した場合は、メニューのfocus復元が終わったcommitでタイムラインへfocusを戻します。閉じただけの場合のMUI標準動作や、編集Dialogのfocus管理は変更しません。

主画面の単一映像では、停止位置周辺の短区間をドラッグ表示に使用できる。音声・通常再生・保存の時計は原本が所有する。[ドラッグ用プレビュー](playback-cache.md#主画面のドラッグ用プレビュー)

### 排他の記録先

`resolveRecordingLayout` は未分類の辺を遮断したまま、読み取りごとに独立した分類情報がある場合に限り、接続成分ごとに操作可否を検査します。コード間は全ペアが明示された排他グループだけを認め、ラベルからコードへの単独の排他は記録先の制約に限定します。連鎖や推移的な排他を生成しません。製品の読み取り経路は未確定の分類情報を渡しません。[合成対照と実機の境界](sportscode-acceptance.md#排他グループとラベルの記録先)を参照してください。

### 記録状態とスクリプトの色

`bindActiveCodeColors` は直接開いたコードの自己参照と色指定だけから成る式を先に検査します。両方の静的な参照が確定した場合だけ、記録中の内部 ID による真偽と固定名を同じ文書の状態参照へ渡します。画面には色だけを反映し、記録時計、既存の行、文書の外観やスクリプト原文は変更しません。

### 件数に応じた表示色の共有

`selfCountingCodes` が、リンク・同一 ID の重複・記録時間の検査を通過し、自己行だけを数える純正コードを先に確定します。STATE の記録状態、行参照と割合の表示では同じ集合を使用します。名前を動的に上書きする式や任意の COUNT の連鎖は許可しません。`linkedStateNotices` は実行判定後に未対応の参照を説明するだけで、リンクやスクリプトを実行する経路を持ちません。

`bindCountColorSources` は保存 ID を文書内で解決し、記録可能で自己行だけを数える純正コードと、操作を伴わない背景色データを分けます。`parseCountColor` は式全体から集計と色の条件を生成します。コード画面は既存 IPC の確定件数、Report は対象タイムラインの場面集合を使い、両方が `evaluateMetric` で同じ条件を適用します。式を書き換えた場合も既存の試算と文書保存を通し、色や集計結果は永続化しません。

### コードウィンドウの場面数

`shared/codeWindowScript/instanceCount` は対応するプログラム全体を読み取り専用の対象指定へ変換する。記録可否は既存のリンク、時間、役割の判定を通す。Controls の `collectInstanceCounts` は確定場面を行別に一度だけ集計し、録画中も同じ投影を使う。浮動ウィンドウへの通常同期ではボタン ID と件数のみ追加する。Report は明示的に選択したソースから再計算し、ユーザーの再生・追加操作を既存の文書 ID、タイムライン名、場面 ID の照合に渡す。数値を作業ファイルに書き戻さない。

行・ラベル ID は同一レイアウト内で一意な静的ボタンに限定し、参照した名前を再解析しない。集計、Report の再生とプレイリスト送信は `matchesCount` で行・ラベル・開始終了秒を照合する。件数と場面を同じ変数から表示する組は `reportOnly` で記録投影と分離し、対応する短いプログラム全体を読めた場合だけ Report で利用する。純正ボタンの種別やリンクの数値から実行権を与えない。

### SCVideo の作業用音声

通常のオープンで明示されたミュートを反映するときは、メイン側の確認と再検査したマニフェストからアングル ID を決める。`sportscodeMutedAngles` が初回の一時領域で該当する音声を除外し、再検査後に既存の作業パッケージ作成・原本照合を通す。再生と書き出しは同じローカル素材を使う。従来の音声付き取込要求と保存済みの試合は変更しない。

### Code Window 編集の検索と置換
編集画面の CodeWindowFindReplace が現在の作業文書から検索索引を作り、Inspector に一意のボタンを渡す。リンクは inspectNativeLinks、停止中の状態参照は linkedStateReads の診断結果を使い、実行用の型分類には渡さない。置換は CSV 改名と共通の previewNameChanges で参照整合性と記録時の名前を確認し、編集履歴に1回だけ適用する。[手順と制限](sportscode-timer-controls.md#ボタンを探して記録名を修正する)

### 同じ文書での状態連動出力
Code Window の記録用投影で、独立して検証できたラベルの条件付き SHOW を一時的に ID 別に保持し、同じ記録状態を使う別のラベルに1段だけ渡す。読めない出力と条件待ちを区別する。出力文字列をコマンドに戻さず、アーカイブやボタンの保存値には書かない。[受入例と制限](sportscode-timer-controls.md#記録中の状態によって別のラベルの値とグループを切り替える)

### Code Window の条件付き起動と停止
`scriptedLayout` の `bindNativePush` は読み取り済みの手動 Code と単一の条件式を照合する。受け手のスクリプトから操作元 ID を引き、`resolveRecordingLayout` が起動または停止の `RecordingRoute` を記録操作に渡す。操作時点の文書と記録 ID で対象を再確認し、同じ時計で記録する。復元時の自動記録やアーカイブの数値型の分類はしない。[操作と対応条件](sportscode-timer-controls.md#スクリプトで別コードの開始と停止を連動させる)

条件式からの Label 起動と、独立に意味を確認したラベル間の起動は `linkedLabel` で受け手と停止前適用を検査する。記録に使う値は `selectRecordingLabel` で直接操作と共通化し、グループごとの選択とグループなしの集合を分ける。追跡 ID を持つ ADD LABEL の蓄積とは別に扱う。数値リンクの分類を保存しない。[対象と制限](sportscode-timer-controls.md#コード開始時にラベルを連動させる)

原本読み取りワーカーの `openNativeEnvelope` は内外の辞書を分け、`inspectArchiveProfile` が型とクラスの観測結果を作る。Main の `reconcileNativeDraft` が直接再開のときだけ原本と作業文書を照合する。Renderer の記録処理に保存された分類や実行許可を渡さない。[ADR 0092](adr/0092-native-code-window-archive-provenance.md)

nativePush が保存された ID と即時の条件式から同じ操作元の受け手を束ねる。useCodePanelInteractions は記録の所有者を確認し、1回の時刻取得で同種の対象に適用する。作業文書への実行経路の書き込みは行わない。

### Code Window の遅延実行

`bindNativePush` は保存された STATE 条件と PUSH 命令から一意な手動コード列を復元する。`usePushSequence` は記録を所有する画面だけで、同じ記録時計の期限と区間 ID を照合する。描画の遅れは期限で補い、時計の不連続や所有者の変更時は残りを破棄する。実行状態と生成経路は文書に書き込まない。[対応範囲](sportscode-timer-controls.md#遅延と連鎖)

### Code Window の系列と状態

`reportChart` は静的な系列を既存の計算手順と場面選択に変換し、Report と式の試算が同じ結果を使う。未知の純正ボタンに記録権限を付与しない。明示的な Toggle は [ADR 0093](adr/0093-code-window-local-switch.md) に従い、実行中の状態を文書とタイムラインから分離する。

### 原本と作業文書のキー

STCW v11 の作業用キーは workingShortcut で保持する。原本照合の後に記録可能なボタンだけを resolveCodeWindowKeys で割当へ投影し、映像・タイムラインと独立したコード窓に同じ手動キーを渡す。未解釈の式や未知のリンクを入力設定が有効にすることはない。[設定手順](code-window-settings.md#取り込んだコードとラベルのキーを変更する)と[設計判断](adr/0092-native-code-window-archive-provenance.md)を参照。

抽出映像のフラグはアプリ設定とタイムラインを分けて保存する。操作と対応範囲は [Code Window の契約](code-window-contract.md#映像を作成して区間を再確認する操作) を参照。

### Code Window の時間と割合

Report の時間集計は選択中のタイムラインの確定区間に限定する。重なりの秒数と選択した元区間は別に計算する。固定桁の表示文字列は数値の後続演算に使わない。自作の Inactive の割合表示は同じ時間計算から生成し、別窓の記録信号に加えない。純正リンクの解釈は従来どおり入力文書の構造照合を経る。

Code Window では、条件を評価する前にすべての参照先を確認する。時間ラベル式の件数と最終 SHOW の映像は別の条件として保持し、各画面で対応する場面を再取得する。グラフの表示範囲は作業文書の設定を優先する。[統合受入表](code-window-contract.md#code-window-の統合受入表)を参照。

#### Code Window の時間割合と参照条件

`durationShare` は時間の測定、合計、丸めを既存の計算手順に変換し、Inactive の表示とチャートに同じ選択条件を渡す。`matchesOpenGuard` は開いている試合のタイムライン一覧から条件を評価し、一覧不明と不一致を区別する。表示と別窓への集計要求に同じ判定を適用し、書き込み権限は変更しない。

動的な選択は shared の stateGroups と dynamicSwitch が状態式と表示定義を読み、Controls の dynamicSwitches が文書 ID、排他リンク、追跡 ID を照合する。浮遊窓は記録状態の識別子を添えて主窓へ送信し、主窓が有効な区間を再確認する。保存するのは宣言であり、一時的な選択は復元しない。

Report の外部試合の再生は、検証した試合とタイムラインごとの場面を保持する。再生画面で共有する場面を選ぶ際はこの集合だけを使う。検索結果と共通の ReportPlaylist を通し、メイン側で元データ・追加先と承認を再確認する。再生位置や映像 URL を転送の根拠にしない。
