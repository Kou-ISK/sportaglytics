# Release Process

デスクトップReleaseの正本です。配布方針は[ADR 0063](../docs/adr/0063-independent-macos-release.md)、Homebrewは[配布手順](../docs/homebrew-distribution.md)を参照してください。

## アプリのバージョニング

[Semantic Versioning 2.0.0](https://semver.org/lang/ja/) を基に、これからのリリースに適用します。SemVerの0.xは初期開発段階であり、以下はこのプロジェクトの0.x向け運用です。過去の番号は再分類・振り直ししません。

| 変更 | 0.xの付け方 | v0.17.46を基準にした例 |
| --- | --- | --- |
| 既存の文書、操作、入出力に互換性がある不具合修正のみ | パッチを1つ進める | 0.17.47 |
| 互換性を保つ新機能、または対応する取り込み形式の追加 | マイナーを1つ進め、パッチを0にする | 0.18.0 |
| 互換性を壊す変更がどうしても必要 | 0.xの間はマイナーを進める。互換維持を先に検討し、破壊的変更、影響する版・文書、移行・バックアップ・旧版へ戻す条件をリリースノートに明記する | 0.18.0（互換性の注意を明記） |

修正と新機能が混在する場合は最も影響が大きい変更で決めます。直前の公開版からの全変更を見て分類し、リリースPRに基準版、変更の分類、文書・入出力への影響、移行と検証結果を書きます。番号の例は予約ではありません。正式タグが既にある番号は、未公開候補であっても使い回しません。候補は正式タグではなく、別の `vX.Y.Z-rc.N` タグで識別します。公開済みタグ、DMG、ハッシュを差し替えず、失敗候補の修正には未使用の上位版を使います。文書の更新のみでは番号を上げず、タグや配布を作らないことができます。

アプリの版番号、[自製文書のスキーマ](../docs/package-compatibility.md)、Sportscode取り込み対応範囲は独立です。取り込める入力を増やすことやアプリのファイル名が変わることだけで、自製文書のスキーマを進めません。製品の版はタグ・`package.json`・配布物・Homebrew Caskで一致させます。既存の署名・公証・検証・公開手順は変更しません。

### 1.0.0の判断

1.0.0は互換性を壊すリリースの名前ではなく、安定版で守る契約を初めて明示する節目です。すべてのSportscode形式への対応は条件ではありません。次を満たした時点で候補にします。

1. 開く・保存・再読込を保証する自製文書の形式と既存版の範囲、対応OS、取り込み・出力の範囲、未対応を公開文書へ明記する。内部JSONの全フィールドや未文書化の挙動を一律に保証しない。
2. 直前の公開版と代表的な旧版で作った `.stpkg`・`.stpl` を署名済み候補で開き、映像参照、同期、行・ラベル・ノート・順序・描画など文書に含まれる情報を再保存／再起動で検証する。移行が必要なら原本の退避と復元を確認。古いアプリで新しい形式を読み書きできるとは仮定せず、切り戻し条件を明記する。
3. 安定サポートと表明するSportscodeの組合せは、明記したSportscode版で書き出した、再配布可能な合成素材の実ファイルで検証する。検証範囲外は実験的または未対応と明示し、製品の安定版とは区別する。
4. 通常の署名・公証・同一DMGでの検証と、直前のTap配布版からの隔離更新を通す。

1.0.0以降は、公開した互換契約に対し、後方互換の修正はパッチ、後方互換の追加や非推奨化はマイナー、後方互換のない変更はメジャーを進めます。メジャーではマイナーとパッチを、マイナーではパッチを0へ戻します。

署名前の Electron E2E は、ランタイム・試験モデル・ビルドの開始と成功、続いて固定 manifest 各項目の `START/PASS/FAIL source-scenario` を出力します。詳細ログは使い捨てランナー内に保持します。署名後は従来の `START/PASS/FAIL scenario` を確認し、公開用の再構築でも両方の全項目が必要です。

## 0.38.0 の配布準備

直前の公開版は v0.37.0 です。.CWcode2SC の通常の「ファイルを開く」とドロップ、原本を起点とした作業保存・再開が増えるため、マイナー版とします。#504 の Space と同じ試合のコード・ラベルキーの配送、#506 の通常の開く操作、#507 の明示的な開始前時間と固定ラグを使った記録を検証します。ファイルパスと内容に対応した作業文書を端末内に保存し、既存 .stcw の書式と Finder の既定を維持します。Finder の候補登録と純正リンクの自動実行は対象外です。

v0.37.1 の2つの RC は未配布です。RC.2 は署名シナリオを通過しましたが、同じソースで早戻しの最初の要求が表示位置より先に進む場合がありました。新しい候補では署名前・署名済み arm64 の両方で通常映像と 1080p・59.94 fps の長い GOP を別シナリオとして実行し、低フレームレートの方向切替も確認します。Windows では実インストール後も長い GOP の同じ操作を行います。Mac の署名・公証、録画中の非シーク waiting 0、公開 v0.27.0 と v0.31.0 からの隔離更新、Finder の既定維持、Windows の実インストールを検査し、公開用の再構築でも配布実物を再検査します。

## 0.37.1 の配布範囲

v0.37.0 の取込と書き出しに、#350 の方向切替とプレイリストのシーク修正を加えたパッチ版です。対応範囲は連続した単一ローカル映像の HTML 再生とプレイリストです。長い GOP の連続逆再生の間隔短縮と Apple の AVPlayer 経路の高速化は未確認です。

Mac と Windows の実操作では早送り、6 倍早戻し、停止・再開、停止中の定規 2 箇所からの早戻し、3 回のプレイリストシーク、画像が届かないときの停止とエラーを検証します。候補と公開用再構築で既存の署名・公証、録画中の再生、旧 2 版の隔離更新と Finder の比較を実施します。

RC.1（`0259aa31`）は Mac の署名前検証で、定規の 2 箇所目からの早戻しに失敗しました。後続候補では、停止中の同じ定規位置への再要求と、#500 の 16 fps 合成素材の連続早戻しも検証します。正式タグの作成には新しい不変 RC と同じ main SHA の全ゲート合格が必要です。

## 0.37.0 の配布範囲

公開 v0.36.1 からの追加は、対応する純正パッケージの映像が未接続の場合に、利用者が選んだ映像と複数タイムラインを作業コピーに保存する機能（#480）です。書き出し画面の読み込み終了と完了通知の競合修正（#484）も含みます。既存文書形式、元パッケージ、Finder 登録は保持します。空のモデルカタログと未同梱のロックをこの版で再確認します。

未接続の合成パッケージを開き、映像選択の中止・明示選択、タイムライン切替、元素材を切り離した後の再起動・再生を確認します。書き出しでは通常メニューの完了表示、再書き出し、MP4 の復号と順序を検査します。同一 SHA の候補と公開用再構築の署名・公証、旧 2 版からの隔離更新、Finder、Windows 実インストールを維持します。逆再生の実験はこの版に含めません。

## 0.36.1 の配布範囲

公開版 v0.35.0 に対する機能追加は以下の 0.36 系の範囲です。v0.36.0 は非配布 RC の Mac と Windows に合格しましたが、選択場面の文字なし MP4 書き出しで端数を含む区間に失敗したため、正式タグを固定したまま公開用ジョブを配布前に中止しました。修正版は未使用のパッチ番号 0.36.1 とし、文書の形式は共通です。[中止した公開用ビルド](https://github.com/Kou-ISK/sportaglytics/actions/runs/48677351087)

#492 の映像時刻の修正に加え、44.1 kHz 系 AAC の途中からの切り出しを検査します。2 秒の選択場面で保存した音声の長さが 2 サンプル以内に収まることと、先頭からの対照を確認します。合成 H.264/AAC のパッケージを開き、端数のある場面を選び、文字なし MP4 の映像・音声を最後まで復号します。Mac arm64 の配布実物で、候補生成前の判定と整数秒の対照も確認します。同一 SHA の Windows 実インストール、Mac の署名・公証、全シナリオ、旧2版からの隔離更新、Finder 既定の照合は引き続き必須です。公開用に再構築した DMG でも同じ検査を通します。

## 0.36.0 の範囲（未配布）

Windows の旧パッケージ移行では開始時刻の照合に同じ UTC ticks を使い、現プロセスの問い合わせを共有します。所有者の確認エラー、別 PID の再照合、元のパスとバックアップの保全を検査します。録画・再生の実装と受入基準は公開 v0.35.0 を引き継ぎます。旧版更新は初回画面・スキップ操作・保存状態のどこで止まったかを識別します。

対応する純正コードウィンドウの編集コピーで、キー未割当のコード・ラベルボタンをクリックして記録できます。保存して開き直しても未割当のままです。読み取れないキー、未知のスクリプト、連動リンク、自動終了などが必要なボタンは理由を表示します。ラベルモードでは選択中の場面に適用します。

「ファイル」から SCTimeline（JSON）を書き出すと、選択中のタイムラインの空行・行 ID・色・順序と場面のラベル・区間を保持します。書き出した実ファイルを「Sportscodeデータから作成」で読み直すまでを検査します。Hudl 本体での逆方向の読み込みと別世代のファイルは未確認です。

固定した main と RC、公開用の再構築を順に検査します。Mac の両 DMG の署名・公証・同梱物、arm64 の全シナリオ、ライブ録画の非シーク waiting 0、v0.27.0 と v0.31.0 からの隔離更新・Finder の既定を確認します。同じ main を Windows に実インストールし、クリックによる記録、SCTimeline の往復、Sorter の MP4 のフレーム順序も確認します。

## 0.35.0 の配布範囲

公開版 v0.34.0 から、表示中のタイムラインから Matrix を開く機能（#467）と、ローカル副映像の同期補正時の停止修正（#473）を含む互換マイナー更新です。文書のスキーマは従来どおりです。配布用ワークフローには #476 の署名前シナリオ別診断を含みます。

別パッケージと複数タイムラインを使い、Matrix の行・列・交点から再生・保存したプレイリストの場面 ID と区間を照合します。再生では副映像のシーク補正と実際のデコーダー待ちを個別に検証します。候補と公開用の各ビルドで、両 DMG の署名・公証・同梱検査、arm64 の全シナリオ、非シーク waiting 0、旧公開版からの隔離更新、Finder 既定の前後一致を確認します。Windows では同じソースの実インストール版で検証します。

## 0.34.0 の配布範囲

#466・#469 の成功率計算と、Code Window の Report モードで編集できる Sportaglytics 用テンプレート2種を対象にします。新しい定義は作業用 `.stcw` v5 に保存します。Report を含む文書を旧版で編集する場合は旧版用のコピーを使ってください。純正 Report スクリプトやチャートの対応範囲、Matrix、既存の統計ウィンドウと出力は[対応表](../docs/code-window-report-templates.md)で確認できます。

署名候補と公開用 DMG の arm64 全シナリオ、Windows 実インストール版で、同梱テンプレートからの複製、別試合への再割当、保存・再起動、根拠場面のIDと区間、原本保持を検証します。両 DMG の署名・公証・同梱検査、非シーク waiting 0、旧公開版からの隔離更新、Finder 既定の照合は配布の受入条件です。

## 0.33.0 の配布範囲

#463 の純正コードウィンドウの対応割当・手動割当の保存再開と、#464 の表示中タイムラインの専用 Find を対象にします。Find は現在のタイムラインの場面を対象とします。Hudl の Quick Find 候補一覧、Advanced Find の論理条件、Saved Searches はそれぞれ別の機能です。予約入力・配列・IME・未解釈の設定は[キーの対応表](../docs/native-recording-shortcuts.md)に従います。イベントモデルの選択は空で、既存の配布物検査を適用します。

候補と公開用の両 DMG に署名・公証と同梱検査を適用し、arm64 の全シナリオで元ボタンのキー実行、手動割当のコールド再開、専用 Find からの再生・保存を検証します。録画再生、v0.27.0 からの隔離更新、v0.31.0 が保存した2タイムラインと手動割当、Finder 既定の検査を引き続き実施します。Windows では実インストール版を検証します。

## 0.32.0 の配布範囲

基準版は公開 v0.31.0。純正コードウィンドウの録画用コピーで対応するキーを使えるようにする後方互換のマイナー版です。[#459](https://github.com/Kou-ISK/sportaglytics/pull/459) の対象は C と Shift+C で、文字・修飾・キー位置の一致を確認します。旧文書は再設定不要で開けます。新しい任意フィールドを利用するコピーは旧版でキーを実行できず、再保存で割当が失われる場合があるため、旧版で編集するときは別名で保存してください。

同じ main の Windows 実インストール、非配布候補と公開用再構築の署名・公証、arm64 の全シナリオ、v0.27.0 からの隔離更新・Finder 既定照合を確認します。両 DMG でイベントモデル非同梱と Paint モデルの固定ハッシュを照合します。候補・公開の両実行で v0.31.0 の公開署名済み arm64 DMG も固定 SHA-256 で取得し、専用プロファイルで2タイムラインの v3 パッケージと手動 C・Shift+C のコードウィンドウを保存します。署名候補で同じプロファイルから開き、選択の切替・ラベルの追加・別名保存・再起動後の行・時刻・キーを照合します。

## 0.31.0 の配布範囲

公開基準は v0.27.0。正式タグ v0.30.0 は公開用の再構築で署名済み全体試験に失敗したコミットに固定しています。0.31.0 は互換機能を追加したマイナー版です。製品変更は develop の #432・#449・#451 まで。#450 は純正プレイリストの確認手順、#452 は再開試験の終了処理、#453 は署名済み試験の診断です。#454 の実験は別PRです。

空のイベントモデル catalog と mode none を維持し、Paint の同梱モデルは別途ハッシュを照合します。RC の非配布実行は成果物を保存しません。公開実行は同じコミットから再構築し、その実物の署名・公証・Gatekeeper、arm64 の全シナリオ、公開済み v0.27.0 からの隔離更新、Finder の一致と両DMGのチェックサムを確認してから公開します。Windows は同じコミットの実インストールで検証します。

## 0.30.0 の通常ルート準備（未配布）

基準は公開済み v0.27.0。develop の [多角度コピー #413](https://github.com/Kou-ISK/sportaglytics/pull/413)、[旧 TLCodes #416](https://github.com/Kou-ISK/sportaglytics/pull/416)、[複数タイムラインの選択 #417](https://github.com/Kou-ISK/sportaglytics/pull/417) は対応する入力を増やすため、独立したマイナー版として扱います。既存の v0.29.0-rc.4 は従来のソースを指します。モデル選定 lock は 0.30.0 の空 catalog を参照し、追加 event pack を含めません。Paint の EfficientDet-Lite2 と WASM は従来どおり実配布物で照合します。

develop への準備 PR で品質・macOS・Windows CI を確認し、次に develop → main の差分と実マージ結果をレビューします。新候補の署名済み arm64 DMG で v0.27.0 からの隔離更新、既存文書の再保存・再起動、チーム設定あり／なし、音声同期、プレイリスト MP4 の行名、アプリ内の純正取込と原本保持を確認します。両 DMG の同梱物と Info.plist を照合し、隔離 Mac で既定の開き先が維持されることを検査します。Windows を公開対象とする場合は、同じソース・run からのインストーラ受入とハッシュ照合が必要です。

[0.30.0-rc.1 の署名済み検証](https://github.com/Kou-ISK/sportaglytics/actions/runs/48254677043/job/148133351357)では arm64 のライブ再生が既存の非シーク waiting 0 件条件を通過し、隔離更新と Finder 照合を含むステップで停止し、最初の失敗行は特定できません。非配布ジョブの詳細ログと DMG は保存していません。隔離更新では FFmpeg と ffprobe のビルド時ハッシュを署名前の検査記録、インストール先のハッシュを署名済み DMG の検査記録と照合します。Apple の codesign_allocate で署名領域の大きさをそろえた一時出力を作り、ヘッダーを含む全バイトを比較します。公開前には同じ候補で文書の再保存・再起動、遅延を組み合わせた再解析、Finder の更新前後の照合まで合格する必要があります。

[0.30.0-rc.2 の非配布実行](https://github.com/Kou-ISK/sportaglytics/actions/runs/48279739969/job/148218817869) は、署名済み arm64 の全試験、v0.27.0 からの隔離更新と Finder 照合に合格しました。[同じコミットの公開用再ビルド](https://github.com/Kou-ISK/sportaglytics/actions/runs/48290707207/job/148257136170) は両アプリの署名・公証・Gatekeeper を通過後、署名済み arm64 の全試験で exit 1。失敗シナリオを特定できる詳細ログと DMG はランナー終了時に失われ、公開工程には進みませんでした。正式タグ v0.30.0 はそのコミットに残します。

署名済みアプリの検査では、詳細をランナー内のログに書き、実行記録にはイメージ照合・起動・各登録シナリオ・再ハッシュ・後始末の固定名と成否を出力します。録画に到達した場合は時計、再生秒数、非シーク waiting 件数、emptied 件数、要素と素材の同一性を記録します。シナリオが失敗しても残りの検査を続け、全体の失敗を保持します。録画の失敗と判定できるのは、そのシナリオを示す証跡がある場合です。

### 次の配布範囲のレビュー

製品ソースは develop の `d8902a6748b290344921e3123f74d9e84458fbe6`（tree `299d99be5dd0e4547d529e11608a6d3c1c5a866c`）を基準とします。[#439](https://github.com/Kou-ISK/sportaglytics/pull/439) は #424 直後の履歴を固定した比較用 Draft です。#435 の通常ファイル再解析修正を含む新しい範囲は次のとおりです。

| 範囲 | 依存と受入条件 |
| --- | --- |
| 純正取込・編集 | #413・#416・#417 を土台に #425・#426・#429・#433。確認できた純正構造で編集コピーを作成し、元ファイルを保持。単一タイムライン v2、全件保持を選んだ新規コピー v3、素材欠落時の選択・取消を検査する。v0.27.0 の文書を複製して更新・保存・再開し、旧版に戻す場合は更新前に退避した文書を使う。 |
| 集計とクリップ | #427 の行全体の分母を維持し、#437 の対象結果を明示する集計を追加。#434 の Find、#436 の Matrix、#422・#431 の Organizer と合わせ、表示・再生・保存・書き出しまで対応する場面を照合する。 |
| 再生と録画 | #435 は通常ローカル映像について、通常と3種の開始遅延を検査する。#438 は録画の合否を維持し、元の blob URL とイベント生成・受信時刻を照合する外部テスト。RC4 の非シーク waiting は公開前の未解決事項。 |
| 診断と仕様 | #428・#430 は受入条件と原本を持ち出さない調査用。#432 の純正ホットキー取込は対象外。未確認のキーボード配列、純正プレイリストの参照・同梱形式、分割映像・非ゼロのオフセットを対応済みと案内しない。 |

0.30.0 は v0.27.0 以降の入力・レポート追加を含む未公開のマイナー版。空 catalog、mode none、追加 event pack なしを維持する。配布前に最終 SHA と候補版、両アーキテクチャの payload・署名・公証、隔離アップグレード、Finder の開き先、対応する Windows インストーラを照合する。

### ライブ録画中の waiting の切り分け

[署名済み RC4](https://github.com/Kou-ISK/sportaglytics/actions/runs/48156492864) は arm64 DMG で非シークの waiting が1件発生し、保留です。[非配布の Mac 比較](https://github.com/Kou-ISK/sportaglytics/actions/runs/48185128692/job/147898029179) は同じ RC4 製品ソース・FFmpeg で、未梱包は25.283秒、未署名パッケージは25.245秒再生し、両方とも waiting 0件、デコーダ再生成0回でした。#419 が扱う副アングルのローカルファイル補正と、このライブ MediaSource の停止を結び付ける根拠は得られていません。

失敗時の署名済み RC4 は保存されていません。次候補の検証は正式タグを作る前に、照合済み main と未使用 RC の同一 SHA で行います。公開 repo の artifact は非公開保管に使えません。既定の非配布実行では同じランナーの中で署名済み DMG まで検査し、バイナリをアップロードしません。各診断用パッケージはその実行で測ったハッシュで識別します。

次の署名候補では合成入力、各ツールのハッシュ、初期バッファ、ウィンドウを隠す操作、25秒の観測区間を揃えます。`e2e-live-capture.mjs` の waiting 時刻・seeking・buffered 範囲、500ms ごとの入力別 segmentCount／recordedSeconds、availableEnd、videoTime／readyState を比較します。入力の伸びが止まったか、入力が進んでも映像のバッファ末尾が伸びなかったか、時刻補正が先行したかを同じ時計で調べ、どの境界で遅延したかを特定します。合格条件はパッケージ時計と映像が各20秒超進行、同じ video 要素・連続 MediaSource、emptied 0、非シーク waiting 0、再生エラーなし、および既存シナリオ全体の成功です。署名済み配布物で未達なら公開を保留します。

## 0.29.0 の版準備

直前の公開版 v0.27.0 を基準に、[チーム名なしで作成・記録・分析する変更 #410](https://github.com/Kou-ISK/sportaglytics/pull/410) を独立して配布するマイナー版です（ARCH-EX-050）。取り込める形式と既存パッケージのチームデータは変えません。Sportscodeの完全なスクリプト互換・Windowsの新規公開は含みません。

通常CIの後、署名・公証した配布候補で、v0.27.0から同一インストール先への隔離更新、チーム名を持つ旧ファイルの再生と保存・再開、チーム名のない新規作成から通常コードと任意スクリプト名を記録し、分析・出力で誤帰属がなく、複数角度の音声同期が維持されることを確認します。署名済み配布物に未公開のFinder登録が含まれていないことも確認します。

## 0.28.0（未公開）

Finderの「このアプリケーションで開く」対応を候補で検証しましたが、隔離Macで `.SCVideo` の開き先が既存のアプリから変わったため、配布しません。候補に付けたタグは変更・再利用しません。アプリ内からの取り込みは v0.27.0 の動作を維持します。

## 0.27.0 の版準備

公開版 v0.26.0 を基準に、[純正 .SCVideo 取込 #404](https://github.com/Kou-ISK/sportaglytics/pull/404)、[OSからの .CWcode2SC コピー #405](https://github.com/Kou-ISK/sportaglytics/pull/405)、[コピー前の音声確認 #406](https://github.com/Kou-ISK/sportaglytics/pull/406)、[起動中のアプリへのファイル引き渡しとインストール版検証 #408](https://github.com/Kou-ISK/sportaglytics/pull/408)、版準備のみを取り込むマイナー版です（ARCH-EX-048）。develop への先行統合と、限定配布 PR のレビューを行います。複数アングル・分割映像の同期、圧縮 .sczip、ネイティブプレイリスト、既定アプリの変更、新規Windows配布は含みません。

品質・macOS・Windows CI に加え、署名・公証、直前公開版 v0.26.0 からの隔離更新で、合成ファイルの .SCVideo 実再生・保存後の再起動と元ファイル不変、既存コードウィンドウの記録・コピー、旧 .stpkg の再読込を確認します。配布後は両アーキテクチャのハッシュとHomebrewを照合します。

## 0.26.0 の版準備

公開版 v0.24.1 から見て、コードウィンドウの記録機能を加える互換マイナー版です。v0.25.0 は配布前の Electron 検査が両候補で停止し、署名・公開に進んでいません。タグは変更しません。[検証修正 #402](https://github.com/Kou-ISK/sportaglytics/pull/402) は冷間再起動の検査を維持し、終了・再起動を有界化したものです。通常の macOS CI で場面検出と旧形式の保存・再読込を確認しました。アプリ本体・文書形式には追加変更がありません。ARCH-EX-047 に限定し、#401 の別形式の入口や他の開発中の変更は含めません。

既存の署名・公証、同一DMGでの検査、v0.24.1 からの隔離更新も改めて実行します。両チームの記録と片方だけの改名、過去クリップの保持、再起動後の照合が合格してから macOS のみ公開し、両アーキテクチャのDMGとHomebrewを照合します。

## 0.25.0 の版準備（未公開）

公開 v0.24.1 から、[配布ノート整理 #397](https://github.com/Kou-ISK/sportaglytics/pull/397)、[折り返し表示 #398](https://github.com/Kou-ISK/sportaglytics/pull/398)、[記録ラベル #399](https://github.com/Kou-ISK/sportaglytics/pull/399) と版準備を配布します（ARCH-EX-046）。Sportscodeから取り込んだラベルボタンの明示的なコピーと、対応する `RENAME GROUP` による記録を加える互換マイナー版です。既存のファイル形式番号や移行手順は変更しません。原本を保持し、条件式・ボタン状態・原本リンクの自動動作は未対応です。旧アプリで追加した命令を利用できるとは保証しません。

品質・macOS・Windows CI、署名・公証、v0.24.1 からの隔離更新を維持します。署名済み arm64 配布物で、両チームの記録、片方だけの改名、既存クリップの維持、試合パッケージの再読込を確認します。macOS だけを配布し、公開後に両 DMG と Homebrew を照合します。

## 0.24.1 の版準備

公開版 v0.24.0 に [#393](https://github.com/Kou-ISK/sportaglytics/pull/393) と [#395](https://github.com/Kou-ISK/sportaglytics/pull/395) の書体修正、および版準備だけを適用します（ARCH-EX-045）。旧形式から書体名・サイズを読み取り、インストール済み書体を PostScript フェイス名でも解決します。未インストールなら従来どおり代替します。ファイル形式・外部接続・スクリプトの挙動は変更しません。

通常の品質・macOS・Windows CI、署名・公証、v0.24.0 からの隔離更新、公開 DMG と Homebrew Cask の照合を行います。

## 0.24.0 の版準備

公開版 v0.23.0 に [develop 統合済み #392](https://github.com/Kou-ISK/sportaglytics/pull/392) の埋め込みボタン画像の取り込みと、必要な配布ファイル・版準備だけを適用します（ARCH-EX-044）。既存ファイルを読める後方互換のマイナー版です。任意フィールドを加えるだけで、ファイル形式番号、読み込み済みのコピーや既存データの移行手順は変更しません。ウィンドウ全体の背景・外部画像・スクリプト実行・別の未配布変更は含みません。

品質、macOS・Windows CI、署名・公証、v0.23.0からの隔離更新を確認します。同一署名済みarm64 DMGで、読み取り専用検査と、画像付きボタンの取り込み・表示・別名保存・再読込・原本不変を確認してから、macOSのみを通常配布します。公開後に、両DMGのチェックサム、公証の証跡、Homebrew Caskを照合します。

## 0.23.0 の版準備

公開版 v0.22.0 に [develop 統合済み #390](https://github.com/Kou-ISK/sportaglytics/pull/390) の取り込み外観と版準備だけを適用します（ARCH-EX-043）。従来の保存データを読み込める後方互換の追加なのでマイナー版です。外観情報は任意フィールドであり、ファイル形式番号や既存データに対する移行手順は変更しません。画像取り込み、スクリプトの実行、別の未配布変更は含みません。

品質、macOS・Windows CI、署名・公証、v0.22.0からの隔離更新と同一署名済みarm64 DMGでの取り込み・外観表示・別名保存・再読込・原本不変の検査後に、macOSのみを通常配布します。公開後は両DMGのチェックサム、公証の証跡、Homebrew Caskを照合します。

## 0.22.0 の版準備

v0.21.0 の公開・照合の完了を前提に、[develop 統合済み #388](https://github.com/Kou-ISK/sportaglytics/pull/388) のCSV一括改名と、版準備・署名済みアプリでの検証だけを取り込みます（ARCH-EX-042）。CSVの読み込みと一括操作を加える後方互換のマイナー版です。元のSportscodeボタンは対象外で、変換したローカルボタンにはCSVのIDを明示してください。スクリプト対応、保存形式、移行条件は変わりません。

署名済みarm64の同一DMGで、一括変更のプレビュー、取り消し、新しい参照名、別名保存、元ファイル不変、再読込を確認します。通常の品質、macOS・Windows CI、署名・公証およびv0.21.0起点の隔離更新を維持し、macOSだけを公開して両DMGとHomebrewを照合します。

## 0.21.0 の版準備

公開版 v0.20.1 を基準に、[develop 先行 PR #387](https://github.com/Kou-ISK/sportaglytics/pull/387) のスクリプト入力プレビューと複数選択時の編集修正、版準備のみを対象にします（ARCH-EX-041）。既存の入力・出力とファイル形式を保つ新機能のためマイナー版です。Sportscode原本スクリプトの実行、対応命令の追加、CSV一括変更、未配布のdevelop変更は含みません。移行は不要です。

通常の品質、macOS・Windows CI、署名・公証・同一DMG検証を維持します。署名済みarm64で旧版の合成 .stcw を開き、入力時のエラーとプレビュー、別名保存、再読込、ソース不変を確認します。v0.20.1起点の隔離更新と旧パッケージ・プレイリストの読み戻しを検証し、macOSだけを公開します。公開後に両DMGとHomebrewのハッシュを照合します。

## 0.20.1 の版準備

公開版 v0.20.0 に、developで検証した[最小ウィンドウのOrganizer修正 #379](https://github.com/Kou-ISK/sportaglytics/pull/379)のみを取り込む互換パッチです（ARCH-EX-040）。既存の行並べ替え、シーク、書き出しの文字、文書スキーマ、Sportscode互換範囲、依存関係は変更しません。

通常の品質、macOS・Windows CI、署名・公証、同一arm64 DMGのE2Eに加え、最小サイズで映像・先頭2行・残りの行へのスクロールを確認します。v0.20.0から隔離更新し、既存プレイリストを再度開いて順序とMP4書き出しを確認後に、macOSだけを公開します。公開後は両DMGとHomebrewのハッシュを照合します。

## 0.20.0 の版準備

公開版 v0.19.6 から既存形式を保持しつつコードウィンドウの取り込み機能を追加するため、マイナー版とします。[互換候補 #378](https://github.com/Kou-ISK/sportaglytics/pull/378) と develop に統合済みの[参照診断 #384](https://github.com/Kou-ISK/sportaglytics/pull/384) および関連する版・配布検査だけを現行 main に載せます（ARCH-EX-039）。元ファイルは読み取りのみで、編集は .stcw の別ファイルに限ります。汎用 Sportscode スクリプト実行、集計、別ウィンドウ参照、未配布のモデル方針は含めません。

品質、macOS・Windows のソース／インストール検査、既存の macOS 2 CPU の署名・公証・配布内容検証を維持。署名済み arm64 配布物でコードウィンドウ取り込み、別名保存・再読込・記録、参照名と診断を検査し、v0.19.6 からの隔離更新でも保存済みデータが開き、書き出せることを確認してから公開します。今回の Homebrew 更新は macOS を対象とし、別途 Windows を配布しません。公開後は両 DMG と SHA256SUMS、検証要約、Homebrew Cask を照合します。

## 0.19.6 の版準備

v0.19.5 は[非公開候補の開発依存監査](https://github.com/Kou-ISK/sportaglytics/actions/runs/47450903360)で停止し、配布していません。既存タグをそのまま残し、開発・配布用ASARの依存修正と版準備だけを、その候補のソースに加えます（ARCH-EX-038）。公開済み v0.19.4 からは、v0.19.5 の入力・狭幅・保存修正、MP4書き出しの端数修正および監査対応を含む互換パッチです。未配布のSportscode互換機能とその他のdevelop変更は取り込まず、新規Windows配布も行いません。

通常のmacOS・Windows回帰と依存監査を維持し、両アーキテクチャの署名・公証、同一arm64 DMGのE2E、公開 v0.19.4 起点の隔離更新を確認します。公開後にGitHub ReleaseとHomebrewの両DMGのSHA-256を照合します。文書形式・移行手順・Electronランタイムは変更しません。

## 0.19.5 の版準備

直前公開版 v0.19.4 に、[フォーカス、狭い幅での操作、安全な保存の修正 #364](https://github.com/Kou-ISK/sportaglytics/pull/364) と版準備のみを適用します（ARCH-EX-037）。既存文書のスキーマと依存は変更しません。Sportscode スクリプト互換と develop の他の未配布変更は含めません。develop 先行統合、通常の CI・レビューと署名・公証・同一 DMG の検査を維持し、macOS だけを配布します。

## 0.19.4 の版準備

直前公開版 v0.19.3 から、[長押し再生の入力欄フォーカス修正 #362](https://github.com/Kou-ISK/sportaglytics/pull/362) と必要な版準備のみを配布します（ARCH-EX-036）。既存の文書形式と依存関係は変更しません。develop での先行統合と main 向け PR のレビュー・通常 CI を維持します。macOS の検証済み配布フロー（署名、公証、同一 DMG での E2E と配布照合）を変更せず、新しい Windows 配布物は作りません。

## 0.19.3 の版準備

v0.19.2 はローカルの署名済みアプリ検証後、公開ワークフローの依存関係検査で止まったため未配布です。検出された開発用依存関係 2 件を修正版に更新し、新しいタグで通常 CI・依存関係検査・署名・公証・配布前検証をやり直します。既存のタグと文書の保存形式は変えません。

## 0.19.2 の版準備（未配布）

v0.19.1 は Electron E2E 通過後、署名前の macOS 配布内容検査で停止したため未配布です。Sportscode 検査ワーカーが実ファイルとして必要とするビルド済み3モジュールだけを ASAR 外に展開し、目録との完全一致とビルド元とのバイト一致を検証します。タグは変更せず、従来の E2E、署名、公証、更新前後の検証を維持します。

## 0.19.1 の版準備（未配布）

v0.19.0 候補では、行メニューからインスタンス選択直後の Backspace がメニューの閉じ処理に取られる経路が配布前 E2E で見つかったため未配布です。v0.19.0 タグを保持し、メニューのフォーカス修正と回帰テストを加えた v0.19.1 に同じ変更を収録します。E2E、署名、公証、同一配布物検証は省略しません。現行公開版は v0.18.2 です。

## 0.19.0 の版準備（未配布）

直前の公開版は v0.18.2 です。未配布の v0.18.3 の再生修正を含む main を基点に、[プレイリストの行](https://github.com/Kou-ISK/sportaglytics/pull/356)、[シーク](https://github.com/Kou-ISK/sportaglytics/pull/357)、[Sportscodeコードウィンドウの読み取り専用検査](https://github.com/Kou-ISK/sportaglytics/pull/354) を限定して配布します（ARCH-EX-035）。読み取り専用検査を追加するため、互換性を保つマイナー版とします。既存の文書形式を変えません。

同一の署名済み arm64 DMG で、Organizerの行移動・保存再読込、連続シーク・クリップ切替、読み取り専用検査を確認します。Organizerの書き出し行名は[Hudl公式実演](https://www.youtube.com/watch?v=uXgvNkYJJ7M&t=146s)の映像プレビューと書き出し設定に基づきます。合成素材のSportaglytics出力で表示と実MP4を照合し、Sportscode実機の出力との直接比較は未検証と明記します。通常CIと既存の署名・公証・公開照合を維持します。新しいWindows版は本リリースに含めません。

## 0.18.3 の版準備（単独配布なし）

公開済み v0.18.2 からの互換性を保つ再生修正です。develop に統合した [PR #353](https://github.com/Kou-ISK/sportaglytics/pull/353) のローカル動画2アングルで早送りから6倍戻しに切り替える処理・回帰テストと、版準備だけを main 基点の限定 PR に反映します（ARCH-EX-034）。保存形式、操作、入出力および互換性は変えません。Sportscode コードウィンドウの検査機能は含めません。

macOS の既存の署名・公証・同一 DMG 検査を維持します。2アングルの切り替え、短押し後の停止位置、通常再生への復帰を確認します。通常の Windows 回帰検査を維持し、今回は Windows 配布しません。

## 0.18.2 の版準備

公開済み v0.18.0 からの互換性を保つ修正です。タイムラインとウィンドウの #349 を含む main を基点に、戦術盤の停止フレーム再取得（#351）と版準備だけを追加します（ARCH-EX-033）。v0.18.1 は公開用の署名済み arm64 の戦術盤テストが失敗したため未配布とし、タグを変更しません。別件の 6 倍戻し実験は含みません。Windows は通常の回帰検査を維持し、新規配布はしません。

既存の署名・公証・最終 DMG の検査を維持します。arm64 の同一署名済み候補で、実シーク直後の戦術盤の回帰に加えて、追加待機を挟まない従来の導線と直前公開版からの隔離更新も確認します。公開用の実行でも同じ必須検査を通し、それぞれの GitHub・Homebrew 配布物を検証します。

## 0.18.1 の版準備（未配布）

公開 v0.18.0 から、develop 統合済みの [PR #348](https://github.com/Kou-ISK/sportaglytics/pull/348) のシーク、タイムラインの表示、同じパッケージのウィンドウ連動と版準備だけを main 基点の限定 PR に反映します（ARCH-EX-032）。既存ファイル・入出力の互換性を変えないパッチです。未公開モデル設定などは含めず、Windowsの新規配布は行いません。

候補のソースはMac・Windowsの通常検査を通過済み。署名候補では、両CPUの同梱物・署名・公証の検査と、arm64の同一DMGでドラッグ中の表示・正確な着地、2アングル、保存保護・別パッケージ分離を含む既存の品質ゲートを維持します。GitHubとHomebrewの実配布は検証後に照合します。

## 0.18.0 の版準備

公開済み v0.17.46 から後方互換の新機能を加えるため、マイナーを進めます。develop 統合済みの #341（版ルール）、#342（コードウィンドウの1クリック記録・結果ラベル）、#343（記録中の名前編集）、#344（.stcw の旧版互換保護）と版準備のみを main 基点で反映します（ARCH-EX-031）。未公開モデル方針や Sportscode スクリプト／純正コードウィンドウ読み込み試作は含めません。

旧版の通常 .stcw、既存 .stpkg は対象版でそのまま開きます。新機能を有効にした .stcw は安全のため v2 で保存し、旧版で開けないことと別名保存での互換コピーの手順を公開ノートに明記します。通常 CI、署名・公証、同一 DMG の Code Window メニュー E2E（隔離した合成データで旧版互換の保存、新機能付き保存と再読込を含む）、その他の既存 E2E、配布照合を維持します。Windows の新規配布は行いません。

## 0.17.44 の版準備

公開 v0.17.43 の main に、develop 統合済みの [#335](https://github.com/Kou-ISK/sportaglytics/pull/335) と版準備だけを反映する限定 PR です（ARCH-EX-028）。macOS arm64・Intel を対象とします。

署名候補の同一 DMG で、公開 .43 の隔離プロファイルからの更新と、.43 の再生・プレイリストを含む8項目の配信前検査を既存基準で実行します。Sportscode XML の検査では別フォルダに同名の合成映像を置き、選択した相対パスと本数の表示、コピーした映像のバイト一致、両原本の保持、再起動後のタグ時刻・ラベル・編集ノートを確認します。Hudl 製 .scpkg 実物は未検証です。

## 0.17.43 の版準備

公開中は v0.17.39。v0.17.42 は逆向きドラッグ直後の等速再生が3秒±0.2秒を満たさず未配信です。既存タグは変更しません。#331 のローカル映像の時計補正、#333 のプレイリスト再生速度と再開順序の修正、片側のファイル切替時の同期補正・各回帰試験と版準備のみ、レビューとCI後に main 基点の限定PRで扱います。Windows新規配布は行いません。

署名済み候補で従来の7ゲートを維持します。往復ドラッグの終端は操作で指定した位置を基準とし、終端シーク要求、各映像の提示フレーム、共通時計、タイムライン表示を同じ8秒以内で確認します。各角度が逆方向ドラッグ直後の3秒で±0.2秒以内に進む条件、フレーム数・更新間隔・ズレを緩和しません。プレイリストは同一の合成入力で、片側ファイル切替前後の0.5倍・1倍・2倍、倍率維持、解放、両アングルの実フレーム番号と最長提示間隔を署名候補で確認します。

## 0.17.46 の版準備

v0.17.45 は署名前の音声同期E2Eの合成素材生成で、出力の終了時にFFmpegの標準入力が閉じる EPIPE が起きたため未配信です。既存タグは保持します。対象を音声同期試験のPCM一時ファイル化と版準備に限り、同期検査条件、製品コード、未配信モデル方針は変更しません。通常CIと署名・公証、同一DMG E2E、公開後照合を再実施します。

## 0.17.45 の版準備

[#337](https://github.com/Kou-ISK/sportaglytics/pull/337) の develop 統合後、ARCH-EX-029 に沿って同差分と版準備だけを main 基点の PR に反映します。0.17.44 のタグ・配布物や develop のモデル配布方針は変更しません。通常 CI と署名済み DMG の回帰、旧版文書の維持、両 DMG と Homebrew の公開後照合を省略しません。

## 0.17.42 の版準備

公開中は v0.17.39。v0.17.41 は署名済み初回シナリオで、ファイル選択の前にテストの Electron Main 評価が失敗した（[候補実行](https://github.com/Kou-ISK/sportaglytics/actions/runs/45667406524)）。原因をアプリのクラッシュまたは単なるページ遷移と断定しない。署名済み候補の成果物は保存されていない。旧タグは変更せず、次候補では実際の初回導線でチュートリアルを閉じ、同一サンプルの保存・再起動・書き出しを通す。既存の .41 署名・遅延・2角度のフレーム・公開照合基準を全て継承し、失敗したものを配布しない。Windows新規配布なし。

## 0.17.41 の版準備

公開更新元は v0.17.39。未配信 v0.17.40 の署名成果物・タグは変更しない。旧候補は2映像の60地点で最長1.25秒、変更前の上限700ms超。通常の署名・公証・自動更新検証に加え、隔離した署名候補で次を満たした場合のみ既存の手順でmacOSを配信する。Windows版は追加しない。

- 合成3分・1080p59.94 H.264/GOP120の2アングルで、実フレーム60/60地点一致、p95 <160ms、最大 <700ms。往復それぞれ90入力で各アングル25フレーム以上、最長更新間隔 <400ms。通常3秒再生は各角度で±0.2秒。リリース・取消・オフセットも確認。
- 2本目だけの読み込みを意図的に900ms遅延。1本目は350ms以内、古い2本目を表示せず、正しい2本目の実フレーム提示後にだけマスク解除・時刻確定。人工待機の900msを通常検査の上限判定に使わない。
- 2画面の通常のドラッグ着地／キャンセル／4秒→2秒クリックの検査は緩めない。同じ合成映像で、JavaScriptの時刻代入後に28msの負荷を与えた場合にも代入中に提出された実フレームと記録時刻を確認する（`E2E_VERIFY_SLOW_REWIND_SETTER=1 node scripts/e2e-multi-clip-playback.mjs`）。
- ARCH-EX-025 の対象以外の develop 変更を混ぜない。旧公開版からの隔離更新・パッケージ・音声同期の回帰と公開後の両CPUの成果物照合を維持する。Hudl純正作成ファイルの互換性は未確認。

## 0.17.40 の版準備

v0.17.39 のタイムラインで、マイクロ秒単位に丸められたDOMの時刻が次のドラッグをブロックする問題のみを対象とします。#322 の動作修正とテスト、#320 の利用案内、#321 の回帰検証、版情報だけを現在の main に載せ、develop の未配信モデル配布ポリシーは含めません。v0.17.39 タグ・既存の公開成果物は変更しません。既存手順で候補の署名・配信前検査と公開版の照合を行い、Windows新規配布は行いません。

## 0.17.39 の版準備

公開版 v0.17.36 から旧形式移行・Sportscode XML 取り込みを含む v0.17.39 に更新します。未配信の v0.17.37、v0.17.38 タグは保持します。配信前検査の変更は [#317](https://github.com/Kou-ISK/sportaglytics/pull/317) にあります。模擬カメラが停止した原因は未特定です。ARCH-EX-023 の範囲で版とノートを develop に統合した後、main 基点の PR を検証します。

配信担当は確定した main SHA と新規タグを照合し、既存の Release desktop を macOS 用に実行します。候補の run ID・artifact ID・アーカイブと両 DMG の SHA-256 を記録し、arm64 と Intel それぞれの署名・公証・staple・Gatekeeper と同梱物を確認します。署名済み arm64 DMG で全 E2E を実行し、編集直後の終了・再起動とライブ録画・保存・再オープンも確認します。

隔離した更新先で、公開版 v0.17.36 で合成の .stpkg と動画のみの .stpl を作成・保存し、同じプロファイルを使う署名済み v0.17.39 に入れ替えます。起動版、映像参照、タグの開始・終了、プレイリストの順序と再保存後の読み戻しを確認します。[前回の更新試験](https://github.com/Kou-ISK/sportaglytics/actions/runs/45404584989) の対象は v0.17.38 です。公開後は GitHub Release と Homebrew Cask の両アーキテクチャの SHA-256 を公開 DMG に照合します。

## 0.17.38 の版準備

公開済み v0.17.36 から更新します。未配信の v0.17.37 タグは保持します。旧形式移行と Sportscode XML 取り込み（[#311](https://github.com/Kou-ISK/sportaglytics/pull/311)）、署名前に検出した検査競合の修正（[#313](https://github.com/Kou-ISK/sportaglytics/pull/313)）は既に main にあります。ARCH-EX-022 の対象はこの main に対する版と配信ノートの準備に限ります。両 PR のレビュー・CI 後、配信担当が確定した main SHA を使い、macOS の署名・公証、同一 DMG での受入、v0.17.36 からの隔離更新、GitHub と Homebrew の両 DMG ハッシュ照合を行います。

## 0.17.37 の旧プロジェクト移行とSportscode取り込み

[PR #310](https://github.com/Kou-ISK/sportaglytics/pull/310) と版準備を develop に統合後、ARCH-EX-021 の限定案をレビューし、main 基点の PR に今回の差分だけを適用します。未公開のモデル配布方針・catalog・lock、再生のDraftは含めません。両PRの品質・macOS・Windows試験とレビュー、署名・公証、同一DMGの隔離インストールと保存後の再起動、v0.17.36からの更新、公開後の両DMGとHomebrewのSHA-256照合を行います。Sportscodeの試験範囲は書き出したXMLと連続映像です。

## 0.17.36 のスライド文書互換修正

未公開の v0.17.35 タグと署名候補は保持します。v0.17.34 で新しいスライド文書を開き保存すると新版で再読込できないため、スライドのある文書に限り旧版が読み込み時に拒否する形式に切り替えます。ARCH-EX-020 の対象に限り develop 統合後に main 基点の限定 PR を作成します。両 PR の品質・デスクトップ CI とレビューを確認し、新規 v0.17.36 タグの署名・公証・同一 DMG の E2E、更新と Homebrew の照合を行います。

## 0.17.35 の Organizer と会議用スライド

対象は [PR #306](https://github.com/Kou-ISK/sportaglytics/pull/306) のプレイリスト操作と必要な版準備です。develop 側のモデル方針・catalog・lock、別 PR の逆再生は配布対象外です。ARCH-EX-019 の限定範囲を両 PR でレビューします。

タグと main の SHA・版を照合し、既存の Release desktop を macOS のみで実行します。署名・公証・arm64 同一 DMG の実 Electron 試験、保存済み文書と直前版からの更新検査、Intel 同梱物検証を維持します。公開後は両アーキテクチャの DMG の SHA-256 を SHA256SUMS と Homebrew Cask に照合します。

## 0.17.34 の音声同期修正（公開準備）

対象は [PR #303](https://github.com/Kou-ISK/sportaglytics/pull/303) と版準備です。公開版は現在 0.17.31、main は未公開の 0.17.33 です。0.17.31 に音声同期修正のみを適用できても、そのコミットは現行の署名ワークフローの対象外です。タグ・checkout・workflow・origin/main の照合は維持します。

1. 既存の 0.17.33 タグが main の先端にある間に、同一の署名済み DMG で単画面・2画面・プレイリストの押下中の表示、離した位置、再生復帰とスピーカー出音を確認します。受入結果を記録します。0.17.33 自体を公開する場合は main を進める前に公開・配布照合まで終えます。受入済みの内容を次版でまとめて配布する場合は、その判断を release PR に明記します。
2. develop に統合した #303 と本版準備のみを対象に、ARCH-EX-018 の限定ルートをレビューします。main 向けの差分で #302、#288、モデル選定方針・catalog・lock が入らないことを確認します。develop のモデル lock は appVersion の整合のみであり、main へ転記しません。
3. 両 PR のチェックとレビュー後、main の版・SHA・未使用タグを再確認します。署名候補は既存の Release desktop を main で明示実行し、`include_windows=false` と `publish=false` を指定します。同一 DMG の署名・公証・staple・Gatekeeper・配布物ハッシュ・インストールを確認します。合成2映像を用い、作成直後と再起動後にともに 1.25 秒の補正が計算され、4 秒へのシークにも反映されることを同梱アプリで確認します。スクラブを含む最終配布物では、画面・出音を含む既存の受入も同一 DMG で実施します。
4. 隔離した更新先で、直前の公開版からのアプリ差し替えと保存済みパッケージの再オープンを確認します。公開実行でも同じゲートを通し、Release の DMG・SHA256SUMS・検証要約と Homebrew Cask の両 architecture のハッシュを照合します。

## 0.17.33 のライブスクラブ候補

0.17.32 は署名前の複数クリップ受入で停止しました。既存タグを保持し、[PR #298](https://github.com/Kou-ISK/sportaglytics/pull/298) と [PR #301](https://github.com/Kou-ISK/sportaglytics/pull/301) の停止中シーク修正と同じシナリオのmacOS PR検査をdevelopに先行統合します。[ARCH-EX-017](../docs/architecture-exceptions.md)に従いmainの0.17.32から今回の修正・回帰と版準備だけを取り込みます。実験用PR #297、逆再生PR #288、未公開モデル方針・catalog・lockは対象外です。

両PRのCIを確認し、mainの最終SHAと新規タグを照合します。まず `publish=false` で署名・公証・配布物E2Eを行い、同一DMGを隔離したMacでドラッグ中の画像、解放時の原本フレーム、2画面・プレイリスト、再生復帰と実出音まで確認してから公開します。

## 0.17.32 のライブスクラブ候補

[PR #294](https://github.com/Kou-ISK/sportaglytics/pull/294)のドラッグ操作と版準備を対象とする。配布範囲の限定案は[ARCH-EX-016](../docs/architecture-exceptions.md)でレビューする。developへの先行統合、main向けPRのレビューと全CI、署名・公証と同一DMGの検査を維持する。未公開モデル関連の変更とPR #288は含めない。

レビュー・CIの完了後、対象のmain SHAと未使用の版タグを照合する。まず `Release desktop` を `publish=false` で実行し、候補のハッシュを記録する。候補を隔離したMacでドラッグ中の画像、解放後の原本フレーム、通常再生への復帰、実出音、2画面とプレイリストの原本再生を検査し、合格時のみ既存の公開手順へ進む。

## 0.17.31の保存完了確認を含む修正候補

0.17.30候補は通常E2Eの保存後Quitで停止し、署名・公証・公開には進んでいません。既存のv0.17.30 tagを保持し、file更新に加えてMainのclean通知を待つ検証修正と必要な版準備をdevelopへ先行統合します。[ARCH-EX-015](../docs/architecture-exceptions.md)に従いmainへ限定した変更を取り込み、PR #288と未公開モデル方針/catalog/lockを除外します。製品コード・終了ガード・15秒期限・全30シナリオを維持します。元runのdirty traceは未採取であり、Linuxの制御診断をそのMac failureの再現とは扱いません。

両PRの全CI後にmain SHAと未使用version/tagを再照合し、既存workflowを`include_windows=false,publish=false`で実行します。署名・公証・同一DMGの全E2Eとhash検査が成功してから、`publish=true`でも同じゲートを繰り返します。公開済み0.17.29、未公開0.17.30 tag、既存Windows配布物を保持します。

## 0.17.30のオーバーレイ折り返し修正候補

公開済み0.17.29を保持し、PR #289の文字幅実測・出力寸法/改行整合と必要な版準備だけを配布します。PR #288は未完成のDraftであり今回に含めません。準備はdevelopへ先行統合し、[ARCH-EX-014](../docs/architecture-exceptions.md)に従うmain基点の限定release PRで未公開モデル方針/catalog/lockを除外します。版0.17.30と公開順を準備PRで共有し、tag/dispatch直前にも他のrelease候補・進行中run・main SHAを再確認します。競合runを取消したり並行起動したりしません。

共通E2Eに登録した`export-text-geometry`は実MainからそのアプリのFFmpegを解決し、単一・回転・SAR結合のpreview/exportを比較します。既存の全ゲート、署名・公証、同一DMGのE2E/hash検査を維持します。まず`include_windows=false,publish=false`で署名済み候補を検査し、成功後の`publish=true`でも同じ検査を再実行します。Windowsの通常/インストール版CIは維持し、既存Windows公開物は変更しません。物理画面・実聴取・重い原本での再生受入は今回のCI成功と混同しません。

## 0.17.29のpublicationテスト準備修正候補

0.17.28の署名済み候補は全ゲートと丸め区間検査を通過しましたが、公開実行は公証通信切断、続く実行はC++テストの外側hook期限で停止し未公開です。既存tagと候補を保持します。PR #286はテストコンパイルを非同期・30秒上限、hookを35秒に整合し、準備中止後の新規起動を抑止して終了未確認の一時物を保持します。6件のpublication安全条件と製品budgetは維持します。develop先行統合後、[ARCH-EX-013](../docs/architecture-exceptions.md)の限定main PRでモデル方針/catalog/lockを除外し、CI・署名・公証・同一配布物E2E/丸め区間検査を再実行します。

## 0.17.28の行メニューfocus修正候補

0.17.27の候補runは通過しましたが、公開runの通常Electron E2Eで4件選択の待機が失敗し、未公開です。tagと候補を保持します。PR #284は実MUI/Controllerのjsdom回帰で再現した行メニュー閉鎖時のfocus競合を修正し、既存の行操作E2EをmacOS PR CIにも追加します。実Electronでの原因と改善はイベント記録/実行結果を別途確認します。develop先行統合後、[ARCH-EX-012](../docs/architecture-exceptions.md)の限定main PRに進み、モデル方針/catalog/lockを除外します。CI、署名・公証、同一配布物E2E/丸め区間検査を維持し、失敗した候補は公開しません。

## 0.17.27の選択同期修正候補

0.17.26の署名済み候補は全ゲートを通過しましたが、公開実行でタイムラインの複数選択/コンテキスト削除E2Eが失敗し、未公開です。tagと成果物を保持します。PR #282の選択同期競合修正・正確なIDでの選択/Undo検証・版準備を先にdevelopへ統合し、[ARCH-EX-011](../docs/architecture-exceptions.md)の限定main PRへ進めます。モデル方針/catalog/lockは除外します。所有者hook/IPC合成回帰を実Electron合格と混同せず、CI・署名・公証・同一配布物E2E/丸め区間の検査を保持します。既存0.17.24の配布物やユーザー映像は変更しません。

## 0.17.26の配布検査修正候補

0.17.25は署名・公証を通過しましたが署名済みアプリE2Eが未達のため未公開です。既存tagを保持し、PR #280のフェーズ別計測と必要な版準備をdevelopへ統合します。[ARCH-EX-010](../docs/architecture-exceptions.md)に従い未公開モデル方針を含めず限定main PRで取り込みます。バッファ復帰の上限2件を維持し、明示停止・再開は各動画最大1件、停止後の安定と再開後の進行・同期を別に確認します。従来の3件目の原因は実測traceで判定し、正常だったと推測しません。既存workflowをinclude_windows=false/publish=falseで実行し、署名済み候補で丸め区間とフェーズ別E2Eを受け入れた後、許可済みpublish=trueで同じ必須ゲートを再実行します。検査失敗・不明の候補は公開しません。

## 0.17.25の時間丸め修正候補

PR #277のnative v2時間丸め修正と必要な版準備のみをdevelopへ先行統合します。[ARCH-EX-009](../docs/architecture-exceptions.md)に従う限定main PRは未公開モデル方針を含めません。既存v0.17.24 tag/配布物は保持します。mainの最終SHA・version0.17.25・未使用tagを照合し、既存workflowをまずinclude_windows=false/publish=falseで実行し、署名済み候補で今回の時間丸めケースを受け入れます。その後、公開が許可された実行をpublish=trueで行い、同じ品質ゲートを再実行します。署名・公証・同一runの配布物検査/E2E/hashを維持し、失敗なら公開しません。ローカル未署名helperの診断を署名済み配布の合格とは扱いません。

## 0.17.24の書き出し・逆再生修正候補

PR #273と必要な版準備をdevelopへ先行統合し、PR #274のARCH-EX-008に従ってmain基点の限定release PRへ取り込みます。未公開event model方針・catalog・lockはmainへ含めません。0.17.24、最終main SHA、未使用tagを照合し、既存workflowを`include_windows=false`で実行します。Windows互換CIは維持し、既存Windows配布物を置換しません。明示的な本人の既存PR統合・リリース指示に基づく準備であり、未実施の実機検査を合格扱いしません。

今回の署名済みrevision 9 hostとdescriptor publicationは同一配布物で検査します。publish=falseでもAppleへの署名アプリ送信を含みます。署名・公証・登録済み配布物E2E・hashの必須ゲートを省略せず、失敗なら公開しません。実機の二画面境界・重い原本の滑らかさ・短尺VideoToolbox・実聴取の残件はRelease noteへ明記します。過去候補の成功を今回の受入へ流用しません。

## 0.17.23の限定修正候補

署名済み0.17.22のIntel runnerでは、ハードウェア必須のVideoToolbox encoderが利用できず書き出しが失敗しました。オフライン書き出しでソフトウェアを許可する修正を0.17.23に含め、[ARCH-EX-007](../docs/architecture-exceptions.md)に従い未公開モデル方針を混ぜずに準備します。既存tagを変更せず、Intel・arm64の署名済み候補の検証と未確認範囲を確認します。

## 0.17.22の限定検証候補

署名・公証済みの0.17.21は未公開のまま保持します。署名済みDMGのCI実行検証を加えた候補は既存tagを変更せず0.17.22とし、[ARCH-EX-006](../docs/architecture-exceptions.md)に従い未公開モデル方針を混ぜずに準備します。CI上の検証と実聴取・実機受入を区別し、必要な受入が未完了なら公開しません。

## 0.17.21の限定修正候補

`v0.17.20` tagは監査停止前に作成されましたが、署名・公証と公開は完了していません。このtagは変更せず保持します。監査修正とrelease準備を先にdevelopへ統合し、[ARCH-EX-005](../docs/architecture-exceptions.md)に従って必要な変更のみをmain基点のrelease branchからmainへPRで取り込みます。未公開event model方針は含めません。修正済み候補の全CI、署名・公証済み配布物の実機受入、依存の由来・ライセンスと配布構成を確認し、未達なら公開しません。

## 0.17.20の限定修正候補

再生・保存修正とrelease準備を先にdevelopへ通常PRで統合し、[ARCH-EX-005](../docs/architecture-exceptions.md)に従ってmain基点のrelease branchへ必要な変更だけを適用してmainへPRを作ります。未公開event model方針は含めず、別のdevelop作業も保持します。mainへ直接pushせず、各PRのレビュー・CIと署名済みアプリの再生・保存・書き出し受入を省略しません。重い素材の逆再生開始待ちは未解決として明記します。公開済み0.17.19・原本・既存プロジェクトを保持します。

main統合後に`v0.17.20` tagを作成しましたが、署名workflowの依存監査で停止しました。署名・公証や公開は行っておらず、このtagを保持したまま上記0.17.21候補で再検証します。

## 0.17.19の限定修正

逆方向キーを離すと要求が消えて開始位置へ戻る退行の修正だけをMacへ配布します。最後に要求した位置への移動を復元します。押下中の画像更新不足、解放後に最大約2.64秒を要した限定実測、未公開Playlist候補の画像更新問題は未解決としてRelease noteへ明記します。公開済み0.17.18とそれ以前の配布物を復旧用に保持しますが、0.17.18には要求消失の退行があるため早戻しの正常版とは扱いません。

修正と0.17.19準備をdevelopへ通常PRで統合した後、[ARCH-EX-003](../docs/architecture-exceptions.md)に従いmain基点の`release/reverse-target-0.17.19`へ該当commitだけを適用し、mainへPRを作ります。未公開event model方針は含めません。以下の既存全ゲートを維持し、main統合後のSHAと未使用`v0.17.19` tagを照合して`version=0.17.19`、`include_windows=false`で既存workflowを実行します。追加credential・料金・権限・セキュリティ設定変更は行いません。

## 0.17.15と公開済み版

0.17.15は再生中核をAVPlayerへ是正し、通常画面の不要なコピー操作・方式表示を撤去するMac向け修正版です。公開済みv0.17.14とv0.17.12のtag・配布物を保持します。公開状態は[GitHub Releases](https://github.com/Kou-ISK/sportaglytics/releases)を確認してください。

修正とrelease準備は先にdevelopへ通常PRで統合します。未公開モデル配布方針を混在させないため、今回もmainを基点とする`release/apple-player-0.17.15`からmainへPRを作り、今回の修正commitだけを適用します。モデル固有lock更新はdevelopに保持し、mainへ持ち込みません。[ARCH-EX-003](../docs/architecture-exceptions.md)に範囲と期限を記録します。mainへの直接push、公開tagの付け替え、同じ公開版への後付けartifactは禁止です。

## MacとWindowsの実行境界

`.github/workflows/release.yml`（**Release desktop**）は既定でMacだけを生成します。`include_windows=true`では同じdispatchのcommitから[`windows.yml`](workflows/windows.yml)を再利用し、Windowsの通常runner・インストール後runnerの全登録シナリオ・CPU MP4 5条件と同梱物の検査を通します。成功した同一runのartifactだけを取得し、source commit/tree、version、実installer hash、同梱media manifestを再照合して両OSを一度に公開します。0.17.15はMacのみの配布として`include_windows=false`を指定します。Windowsの既存配布物は維持し、PR上の既存Windows互換検査は省略しません。以前のCI候補や別versionのinstallerは流用せず、公開済みReleaseへ後付けしません。

Native標準化候補は既存公開versionを再使用せず、main統合後に未使用version/tagを確定します。arm64は`native:build`とmanifestに列挙したAVPlayer資源の検証、Host・Receiver・CommandLeftのDeveloper ID署名、外側app署名、公証、実起動を要求します。署名後も元unsigned manifestと対応sourceを保持します。新defaultの機能・品質受入が未完了なら公開しません。

Macの署名・公証後は、同じrunのarm64 DMGを読み取り専用で開き、隔離したprofileで署名済みアプリの登録済みElectron E2Eを実行します。失敗やDMGのhash不一致は公開を止めます。x64は署名・公証・同梱物の検査のみであり、このCI検査は実聴取や実機・実原本の受入に代わりません。

Macの必須assets:

- `SporTagLytics-<version>-arm64.dmg`
- `SporTagLytics-<version>-x64.dmg`
- `media-tools-sources-<version>-macos.tar.gz`
- `native-playback-sources-<version>-darwin-arm64-<manifest-hash-prefix>.tar.gz`
- `SHA256SUMS.txt`
- `release-verification.json`（この手順の改修以降の新規Release）

`include_windows=true`では`SporTagLytics-Setup-<version>-x64.exe`と`media-tools-sources-<version>-windows.tar.gz`も含め、全配布物を同じSHA256SUMSに記録します。

Mac source bundleは2 targetのmanifestとFFmpeg / FreeType / HarfBuzzの固定sourceを要求します。Windows source bundleは同じrunのインストール済みmedia manifestと、zlibを含む4 sourceを要求します。Macだけを選択した場合はWindows jobとWindows用sourceの取得を省略します。署名後のnative hashと署名前build manifestのhashは別の値です。source bundleは規定のファイルだけを列挙し、uid/gid/mtimeを正規化し、既存出力を上書きしません。生成にはPython 3が必要です。

## 起動方法

署名済みの隔離更新で初回描画・デコーダー開始の試験が失敗した場合、`START audio-…` と `FAIL audio-…` を確認します。シーク書き込みの拒否時は最初の拒否について、角度の区分、準備状態、一時停止の有無、合成映像内の補正量（ミリ秒）も表示します。パス、スタック、エラー本文はランナー内に限ります。

tag pushやmain pushでは起動しません。**GitHub Actionsの明示的なworkflow_dispatchだけ**を使います。実行前に、そのversionのReleaseがまだなく、同じworkflowが進行中でないことを確認します。

1. 準備PRとmain向けPRをレビューし、必要なCIを通して統合します。通常は`develop`→`main`、限定release branchを使う場合は、対象版に対して承認された例外の範囲に従います。
2. `main`の40文字SHAと`package.json`のversionを確認します。正式タグがまだない状態で、そのcommitへ未使用の `v<version>-rc.1` タグを作成します。修正した候補は既存タグを動かさず `-rc.2` などに進めます。正式タグはこの時点で作りません。タグ作成だけでは署名・Apple送信・公開を開始しません。
3. [Release desktop](https://github.com/Kou-ISK/sportaglytics/actions/workflows/release.yml) → **Run workflow** → branch **main**を選びます。
4. `version`には正式版で予定する番号、`candidate_tag`には今回の候補タグ、`expected_sha`にはレビュー済みmainの40文字SHAを入力します。macOSのみの公開では `include_windows=false` を指定します。
5. `publish=false`（既定）は Mac 専用です。`include_windows=true` を組み合わせた場合は Windows ビルドと署名の前に停止します。Runner 上で未署名対照と新規署名・公証済み arm64 アプリを同じ合成入力と FFmpeg で検査し、v0.27.0 の SHA-256 固定 DMG から同一の隔離インストール先・プロファイルへ更新します。旧版で保存した合成文書を候補で再保存・再起動・書き出しし、更新前の退避コピーを照合します。Finder の開き先は両拡張子を更新前後で読み取り比較します。DMG、映像、詳細ログはランナー内に限り、Actions のステップ結果・ハッシュ・数値を検証記録にします。Apple への公証送信を含みます。
6. 署名版を使う隔離更新を含めて合格した後にだけ、同じmain・候補タグのcommitへ正式タグ `v<version>` を作り、同じ `candidate_tag` を指定して `publish=true` を実行します。同じ品質・署名・公証・DMG検証を再実行し、その実行で検査したbytesだけを公開します。先行runのartifactを無検査で流用しません。

CLIでも同じ入力を使います。`RELEASE_VERSION`、`CANDIDATE_TAG`、`REVIEWED_MAIN_SHA` に対象版、その候補タグ、レビュー済み main の40文字SHAを設定します。

```bash
gh workflow run release.yml --ref main \
  -f version="$RELEASE_VERSION" -f candidate_tag="$CANDIDATE_TAG" \
  -f expected_sha="$REVIEWED_MAIN_SHA" -F include_windows=false -F publish=false
```

workflowは入力version、package version、候補タグと公開時の正式タグ、checkout、workflow commit、現在のorigin/mainを照合します。省略・食い違い・既存Release・API読み取り失敗は停止条件です。公開直前にも再確認します。並行runは直列化し、実行中の署名・公証を新しいdispatchでcancelしません。

## 既存認証の利用

| Secret                                                     | 用途                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| `GITHUB_TOKEN`                                             | Release存在確認と公開。Actionsが提供                             |
| `CSC_LINK`, `CSC_KEY_PASSWORD`                             | 既存Developer ID証明書をCIの一時keychainへ読み込み、アプリを署名 |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | builderからAppleのnotary serviceへ送信                           |
| `HOMEBREW_TAP_TOKEN`                                       | 公開成功後の既存Tap更新                                          |

Windowsは既存CIと同じ認証なしのbuildを使用し、実Authenticode状態を検査reportとRelease noteへ記載します。`NotSigned`を署名済みと表現しません。新しいWindows署名証明書や契約はこの手順では取得しません。

公開本文は`scripts/desktop-release-notes.mjs`が再照合済みの`windows-release.json`から生成し、`NotSigned`は「未署名」、`Valid`は「Authenticode署名を検証済み」と明記します。未知の状態では公開を停止します。E2E件数は本文へ固定せず、成功した同一runの全シナリオとログを根拠にします。日本語に隣接したshell変数のロケール依存解釈を避け、UTF-8ファイルを`gh release create --notes-file`へ渡します。

Macは既存`release.yml`と同じ認証方式です。正規の本番実行権限がある担当者は既存Secretsをworkflow内で消費できます。秘密の値をチャット・ローカルMacへ抽出したり、新しく入力・送信したりする手順は不要です。秘密の有効性は実行結果で確認し、値をログへ出しません。Tapのtokenはcheckout actionへ渡し、clone URLへ埋め込みません。

既存Secretsが不足・失効している場合は失敗したstepとsecret名だけを報告します。新規credential、証明書発行、権限拡張、Apple契約への同意、ローカルkeychain ACL変更をこのworkflow準備の一部として追加しません。既存credentialを利用するCIの一時keychain操作と、利用者Macのcredential/security変更を混同しません。

署名は`forceCodeSigning=true`、公証は`mac.notarize=true`を必須にします。`--publish never`はbuilder自身の公開を抑止しますが、Apple送信を抑止しません。署名する対象はhardened runtimeと既存entitlementsを使うアプリです。builderは署名済み`.app`をZIPとしてAppleへ送信し、成功したticketをアプリへstapleしてからDMGを作ります。既存設定の`dmg.sign`は未設定（既定false）なので、DMG container自体が署名済みとは表現しません。

## 公開前のゲート

1. lockfile固定install、full / production audit、型、lint、境界、design-system、ADR、unit、Storybookをすべて通します。
2. renderer / Electron / preloadをbuildし、Mac 2 targetのmedia toolsとllama runtimeを準備します。
3. `E2E_LLAMA_MODEL`と検証済みテストモデルを使ってMacの全Electron E2Eを通します。変数なしのローカル検査はnative AIまで通った扱いにしません。テスト用GGUFは配布物へ含めません。
4. Release専用の`afterPack`が署名前に、ASAR全fileと生成buildの同一性、モデル2配置の固定SHA、WASM、アプリ/JS/nativeの告知、media/llamaのmanifestとnative hashを検査します。通常の`afterPack`検査も引き続き実行します。
5. 現行Mac Releaseはevent packなしです。ASAR/ResourcesのGGUF・私有pack・未知の重みを拒否します。Paintの既製EfficientDet-Lite2は含まれるため、「モデルを含まない」とは表現しません。素材の権利確認は[由来の確認台帳](../docs/provenance-review.md)で別途レビューします。
6. `scripts/macos/verify-dmg.mjs`が最終DMGをread-onlyでmountします。全Mach-Oのarchitecture / Developer ID / hardened runtime / timestamp、strict署名、stapler、Gatekeeperの`Notarized Developer ID`判定、バージョン、実Resources/ASARの告知・モデル・hashを確認します。署名前reportと同梱payloadの一致も確認します。
7. 対応source archive、公開用検証要約、SHA256SUMSを生成します。Actions artifact への保存は公開実行に限ります。`publish=true`のときだけ、新規Release作成とHomebrew更新へ進みます。

`scripts/release-verification-summary.mjs`は最終DMG reportの両architecture・version・source SHA・署名検査件数・公証・staple・Gatekeeper・payload一致を要求し、実際のDMG bytesのSHA256と照合します。Windowsを含むときは検証済みinstallerのsource commit/tree、実bytes、署名状態も照合します。`release-verification.json`には許可した検証値、配布物hash、source commit/tree、Actions run URLだけを保存し、raw log、署名者の個人名、runnerの絶対path、環境変数を転記しません。要約自体もSHA256SUMSに含め、新規Releaseのassetとして残します。

このJSONは配布reportの要約であり、独立したattestationやunit/E2Eの再実行ではありません。品質・E2Eの結果はリンク先の同一workflowで確認します。公開実行で保存した詳細reportを含むActions artifactの保持は90日、公開要約はReleaseのassetとして保持します。既存v0.17.10以前へ後付けしません。GitHubのRelease immutabilityやbranch protectionを設定する処理は含めず、これらの管理者設定は別途確認・判断します。

どれか失敗した候補、未公証候補、検証省略のDMGを一般利用者向け完成Releaseとして扱いません。署名・公証の成功は法的な権利安全性や実機での全操作を保証しません。初回のこのworkflow変更は、本番署名・公証と最終DMGのCI成功が得られるまで「手順準備済み」と「配布検証済み」を区別します。

## 未署名のローカル候補

未署名検査ではworkflowを起動せず、別checkoutとfresh出力を使用します。source外の候補設定に`publish: null`、`mac.identity: null`、`mac.notarize: false`、`forceCodeSigning: false`を明示します。署名自動検出とcredential import用環境変数を無効にし、`--publish never`を指定します。`verify-dmg.mjs`は未署名/未公証アプリを意図的に拒否します。

## 公開後と復旧

0.17.23から戻す場合は、公開済みv0.17.19の同じarchitectureのDMGとSHA256SUMSを取得・照合し、未保存作業を保護してアプリを通常終了した後、既存のインストール管理方法でアプリ本体だけを差し替えます。project・原本・preferencesと公開済み配布物は削除しません。

0.17.18へ戻すと早戻し要求が消える退行も戻るため、早戻しの復旧策とは扱いません。ほかの問題で0.17.19から戻す場合は、公開済みv0.17.18の同じarchitectureのDMGとSHA256SUMSを取得・照合し、未保存作業を保護してアプリを通常終了した後、既存のインストール管理方法でアプリ本体だけを差し替えます。project・原本・preferencesは削除/初期化しません。Homebrew管理のインストールはCaskroomと二重配置にならないよう既存管理と整合させ、公開tagやassetを変更しません。

- GitHub Releaseの全配布物とSHA256SUMSを取得し、公開bytesとActionsの検証reportのhashを照合します。両OS公開ではWindows installerとWindows source archiveも対象です。
- Homebrew Caskのarm64/x64のhashを照合し、clean macOSでインストール・起動・`.stpkg`/`.stpl`/`.stcw`/`.stad`関連付けを確認します。
- Homebrew livecheckは、draft/prereleaseを除き、両Mac DMGのassetがあるReleaseだけを選びます。後のWindows専用ReleaseをMacの最新版として選びません。
- Homebrew更新だけ失敗した場合は、公開済みDMGと確認済みhashからTapを復旧します。workflow全体を再実行して既存Releaseを作り直しません。
- version変更やsource修正が必要なら、新しい版を準備します。初回E2E/署名/公証の失敗を回避するための省略フラグは設けません。

builderの一時keychain unlock失敗では、既存の証明書パスワードと一時keychainのパスワードを取り違えないよう実行ログと固定builder版を確認します。electron-builder 26.16.1は[upstream #10172](https://github.com/electron-userland/electron-builder/pull/10172)の修正版です。secret値を露出させたり、署名を省略したりして回避しません。

Macのelectron-builder publisherは`mac.publish: null`で明示的に無効化する。`--publish never`だけでは既存GH_TOKENから更新用`app-update.yml`が自動生成されるため、DMG出力そのもので署名前の同梱物検査を実行する。公開は検証後の既存`gh release create`工程だけで行い、同梱物の許可リストは緩めない。
