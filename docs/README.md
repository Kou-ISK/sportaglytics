# SporTagLytics Documentation

- [Code Window の原本構造と再開](adr/0092-native-code-window-archive-provenance.md)
- [出力テキストの早い折り返し: 原因と検証](reports/2026-11-export-text-wrap.md)

はじめて使う場合は[合成サンプルのクイックスタート](quickstart.md)へ進んでください。公開版の状態は[Releases](https://github.com/Kou-ISK/sportaglytics/releases)、sourceの変更は[CHANGELOG](../CHANGELOG.md)、配布検証は[Release手順](../.github/RELEASE.md)で区別します。日付付きの検証記録は、その版・環境での証拠です。

OSS導線の改善項目と受入条件は[2026-10 OSS改善記録](reports/2026-10-oss-remediation.md)、通常終了時の保存は[ADR 0068](adr/0068-timeline-close-save-handshake.md)を参照してください。

- [compact density評価](reports/2026-10-compact-density.md): Timelineの下部検索ドック・共通フォームの変更と検証範囲。
- [Timelineの場面検索とレビュー](timeline-review.md): 検索、全文確認、編集・Playlistへの移動。
- [UX評価と改善の検証記録](reports/2026-10-ux-review.md): 実Electronの代表導線、before/after、測定と未評価範囲。
- [由来の確認台帳](provenance-review.md): コード・画像・モデル等の確認状態、互換性の限界、旧配布物の未解決事項。
- [Event packの配布前レビューと由来記録](event-pack-provenance.md): 同梱packの出典、全ファイルhash、権利レビューと署名の境界。
- [将来リリースのモデル選定](event-model-release-policy.md): 最新適格候補、app-to-model lock、CI基盤と実同梱までの未実装事項。

ライブ撮影中の分析は[ライブキャプチャとコーディング](live-coding.md)を参照してください。設計判断は[ADR 0053](adr/0053-live-capture-package-timeline.md) / [ADR 0054](adr/0054-continuous-capture-playback.md)です。

Sorterの再生順と旧ファイル移行は[ADR 0047](adr/0047-playlist-sorter-presentation-order.md)を参照してください。

このディレクトリは SporTagLytics のドキュメント入口です。実装規約の正本はリポジトリルートの `AGENTS.md` です。本ページは、利用者、開発者、AI contributor が必要な情報へ最短で辿れるように整理します。

再生時刻の補正方針は[ADR 0046](adr/0046-coalesced-playback-corrections.md)を参照してください。

ダッシュボードの固定テンプレートと複製・保存の契約は[ADR 0056](adr/0056-built-in-dashboard-editing-contract.md)を参照してください。

## Start Here

| 目的                           | 読むもの                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| アプリを試す                   | [合成サンプルのクイックスタート](quickstart.md)                                                  |
| アプリを使う                   | [ユーザーガイド](user-guide.md)                                                                  |
| 開発環境を作る                 | [開発ガイド](development.md)                                                                     |
| 現行アーキテクチャを把握する   | [システム概要](system-overview.md)                                                               |
| ファイル配置を判断する         | [プロジェクト構成](project-structure.md)                                                         |
| 設計判断の背景を見る           | [ADR](adr/README.md)                                                                             |
| ドキュメントを更新する         | [ドキュメント運用ガイド](documentation-guide.md)                                                 |
| 実装変更時の docs 更新先を見る | [Docs Impact Matrix](documentation-guide.md#docs-impact-matrix)                                  |
| ADR の採番・命名を確認する     | [ADR Operations](documentation-guide.md#adr-operations)                                          |
| テスト/品質ゲートを確認する    | [Testing and Quality Gates](testing.md)                                                          |
| AI agent / Copilot で実装する  | [AGENTS.md](../AGENTS.md), [.github/copilot-instructions.md](../.github/copilot-instructions.md) |

## User Documentation

- [合成サンプルではじめる](quickstart.md): 公開ZIPで開く・追加・修正・保存再開・MP4出力を試す。素材の由来と再生成手順も掲載。

- [通常のCodingタイムラインでの同期](adr/0044-sync-in-coding-toolbar.md): 同期ボタンと設定済みホットキーの共用。
- [アングル同期](angle-synchronization.md): Sync Point、コマ送り、前後半、ウィンドウ比率、保存契約。

- [Windows版](windows.md): 導入、OS間の操作・文書互換、ランタイムと検証。

- [パッケージ互換・原本保護・Sportscode XML取り込み](package-compatibility.md): 対応形式、バックアップ付き同パス更新、保存エラー復旧と検証限界。
- [Sportscode 互換の受入条件](sportscode-acceptance.md)
- [起動画面とパッケージを開く操作](start-workspace.md): 履歴検索、ドロップ、読み込み状態と復旧。
- [Paint](tactics.md): 描画、追尾範囲、位置キー、ホットキー、芝色・平面・素材、保存と制約。

- [合成サンプルのクイックスタート](quickstart.md): モデル不要の初回体験、保存再開・出力と再生成recipe。
- [ユーザーガイド](user-guide.md): パッケージ作成、タグ付け、分析、プレイリスト、エクスポート。
- [Privacy and Data Handling](privacy-and-data-handling.md): ローカル保存、外部送信、AI 分析時のデータ境界。
- [Homebrew quickstart](homebrew-quickstart.md): Homebrew Cask での導入。
- [プレイリスト機能](playlist-features.md): プレイリスト画面と関連操作（関連 ADR: [0008](adr/0008-dedicated-sub-window-runtime-and-synchronization.md), [0010](adr/0010-ffmpeg-clip-export-execution-boundary.md), [0025](adr/0025-playlist-document-presentation-order.md)）。

## Product Research

- [市場価値を高める改善案（2026-09）](reports/2026-09-product-value.md): 現行競合との比較、改善の優先順位、検証指標。

- [AIモデルの公開範囲・配布台帳](model-distribution.md): モデルカード、学習・評価の公開記録、取得先と不足情報。

## Developer Documentation

- [合成Timelineの限定負荷測定](synthetic-workloads.md): Node上の検証・検索・保存の再現手順、生データ、実画面・OS別性能との違い。

- [画像・アイコン・fixtureの由来](asset-provenance.md): ファイルhash、公開Gitと合成素材の根拠、未確認事項。

- [第三者コンポーネントの配布](third-party-distribution.md): 告知inventory、FFmpeg対応ソースと既存Releaseの確認範囲。
- [公開履歴の限定点検](reports/2026-10-oss-audit.md): 対象範囲、修正と未確認事項。

- [ビルド用ダウンロードの依存境界](adr/0058-build-downloads-without-response-cache.md): HTTP response cacheを除去し、監査・checksum・ファイルキャッシュを維持する判断。
- [最初の貢献](../CONTRIBUTING.md#最初の貢献): 小さな課題、必要な根拠、検証と公開時の注意。
- [開発ガイド](development.md): セットアップ、品質ゲート、開発ワークフロー。
- [Testing and Quality Gates](testing.md): Vitest、品質ゲート、テスト追加判断。
- [システム概要](system-overview.md): Feature-First、Electron IPC、shared contracts の現行構造。
- [プロジェクト構成](project-structure.md): ディレクトリ構成と新規ファイルの配置判断。
- [デザインシステム](design-system.md): MUI theme と shared UI の運用。
- [Architecture exceptions](architecture-exceptions.md): `AGENTS.md` からの一時例外台帳。
- [ADR](adr/README.md): 長期的な設計判断。
- [起動時のパッケージ通知](adr/0045-buffer-startup-package-open.md): 画面の準備前に届いた通知の保持と一度だけの配送。
- [インスタンス単位の書き出し準備](adr/0050-instance-scoped-export-preparation.md): 不要区間と中間圧縮の削減、共通時計とコピー条件。
- [オーバーレイ付き書き出し性能](reports/2026-09-export-performance.md): Sportscode公式調査、再現可能な合成素材での比較と品質上の制約。
- [映像書き出しメニューの所有者と準備待ち](adr/0042-document-owned-export-menu.md): Package Sessionによる通知先とTimelineの購読準備。
- [Release artifactの不変性](adr/0032-immutable-release-artifacts.md): 公開済みタグとDMGを保持する配布契約。
- [Release手順](../.github/RELEASE.md): 作業ブランチからの候補準備、対象OSを選ぶ手動dispatch、署名・公証・最終DMG検査と公開後の確認。
- [Docs Impact Matrix](documentation-guide.md#docs-impact-matrix): 実装変更時に同時更新する docs の対応表。
- [ADR Operations](documentation-guide.md#adr-operations): ADR の採番、命名、更新 lifecycle。

## Feature / Specification Notes

- [技術仕様書](requirement.md): 機能要件と仕様メモ。
- [AI Analysis and Local LLM Setup](ai-analysis.md): ローカル llama.cpp / GGUF model のセットアップと運用。
- [自動イベント検出](event-detection.md): 外部model packの条件、品質ゲート、候補の確認とTimelineへの追加、runner contract。
- [Analysis Report Export](analysis-report.md): 分析レポート PDF / PNG / summary export の境界。
- [音声同期オフセット仕様](audio-sync-offset-specification.md): 音声同期 offset の計算・適用とマルチアングル保存契約（関連 ADR: [0016](adr/0016-multi-angle-audio-sync-offset-persistence.md)）。
- [コードウィンドウ編集](code-window-settings.md): `.stcw` ドキュメントと独立編集ウィンドウ。
- 純正コードウィンドウの開き方、保存先と持ち運びは[Sportscode の文書を開く](native-document-open.md)を参照。
- [SCTimeline 実装](sctimeline-implementation.md): SCTimeline JSONと専用XML取り込みの区別（関連 ADR: [0009](adr/0009-timeline-import-export-interoperability.md)）。
- [タイムライン行モデル](adr/0017-row-owned-timeline-presentation.md): 行が名称・色・順序を所有する保存形式と行・区間の編集操作。
- [カスタムファイルアイコン](custom-file-icons.md): 独自ファイル形式と icon / bundle 設定。
- [Homebrew distribution](homebrew-distribution.md): Homebrew Cask 配布手順。

LLM model artifact distribution is governed by ADR: [0012](adr/0012-llm-model-artifact-distribution-boundary.md).

## AI Contributor Map

AI agent は次の順で参照してください。

1. `AGENTS.md`: MUST / SHOULD / MAY の正本。
2. `.github/copilot-instructions.md`: AI / Copilot 向け入口と品質ゲート。
3. `.github/instructions/*.instructions.md`: 対象ファイル別の差分ルール。
4. [システム概要](system-overview.md): 現行実装のトレース。
5. [プロジェクト構成](project-structure.md): 新規ファイルの配置判断。
6. [ADR](adr/README.md): 変更してはいけない設計判断、変更する場合に更新すべき判断。
7. [ADR Operations](documentation-guide.md#adr-operations): ADR の採番、命名、更新 lifecycle。

設計・ユーザー影響・ドキュメント運用が変わる変更では、[Docs Impact Matrix](documentation-guide.md#docs-impact-matrix) に従って同期してください。

- [Playlist instance notes (ADR 0048)](adr/0048-playlist-instance-notes.md)
- [映像出力テキストの高さ・文字サイズ制限](adr/0049-bounded-export-text.md)
- [Playlist Studio annotation contract (ADR 0028)](adr/0028-playlist-studio-annotation-contract.md)

- [Paintの機能範囲と公式調査](tactics.md)
- [Tactics motion and plane contract (ADR 0029)](adr/0029-tactics-motion-and-plane-contract.md)

- [ADR 0034: 既存Codingとの比較用モデル](adr/0034-reference-coding-model-evaluation.md)

- [ADR 0035: 自動検出結果の再利用](adr/0035-event-detection-result-reuse.md)

- [ADR 0036: 持続するイベントの区間判定](adr/0036-event-episode-consolidation.md)
- [ADR 0037: 確認済み映像による補正モデル](adr/0037-reviewed-model-refinement.md)

- [ADR 0039: 端末内戦術盤とフレーム単位の較正](adr/0039-local-tactical-board.md) — 保存契約、モデル同梱、認識候補の確認。

- [複数クリップの共通時刻契約（ADR 0040）](adr/0040-shared-media-timeline-clock.md)

- [Portable playlist references (ADR 0051)](adr/0051-portable-playlist-references.md)
- [Playlist default angles (ADR 0052)](adr/0052-playlist-default-angles.md)

分析PNGのフレーム同期と画素境界の判断は[ADR 0057](adr/0057-verified-analysis-frame-capture.md)を参照してください。

Windows H.264のOS提供CPUエンコーダーへの変更は[ADR 0062](adr/0062-windows-media-foundation-h264.md)を参照してください。

- [Macの独立リリース判断](adr/0063-independent-macos-release.md): 既存認証の利用とOS別の公開境界。

- [共通の開くと移行先再利用](adr/0065-unified-project-open.md)
- [ライブ録画の再生範囲と終了処理](adr/0066-capture-playback-bounds.md)

- [検出候補の由来と未確認状態（ADR 0069）](adr/0069-timeline-detection-provenance.md): 旧データを推定せず、元候補と人確認を区別する任意保存契約。

- [再生用コピーの基盤と有効化条件](playback-cache.md): 未接続の段階実装、時刻・原本保護、CACHE-1作業票。

- [ADR 0074: 再利用時のHW適合性](adr/0074-bounded-cache-hardware-compatibility.md): 全内容証明、観測範囲、無効化と復旧。

- [再起動後の内容proof](adr/0075-persistent-complete-content-proofs.md): 再生用コピーの内容検査を安全に再利用する条件と限界。

- [必要範囲から準備する再生方式](adr/0077-demand-driven-playback-ranges.md): MSE能力確認、依存範囲・原本時計と長尺性能の未達条件。

- [長押し逆再生のクラウド検証・実機測定手順](reports/2026-11-held-reverse.md): 実復号、合成IPC、未検証を区別した記録。

- [埋め込みPlaylistの正確な切り出し](adr/0082-accurate-embedded-playlist-cuts.md): 指定範囲の変換、受諾済み素材の再利用と保存時検証。

- [Apple標準再生の統合境界と受入条件](native-playback.md): 対応sourceの標準自動選択、内部fallback、機能inventoryと残る品質条件。

- [Native clip export](native-export.md): 条件付きApple passthrough、精度・取消・既存経路への復帰。

- [ADR 0080: AVPlayerを再生中核にする](adr/0080-apple-player-playback.md)。

- [Held native export publication (ADR 0084)](adr/0084-held-export-publication.md): candidate ownership, retention and platform boundaries.

- [ADR 0085: Detached Selection Receipts](adr/0085-detached-selection-receipts.md)
