# Architecture Exceptions

このドキュメントは、AGENTS 規約からの一時的な例外を記録する台帳です。

## 記録ルール

1. 例外は必ず issue / ticket に紐づける。
2. `理由 / 影響範囲 / 解消期限 / 担当` を必須記載する。
3. 解消済みになったら `状態` を `Closed` に更新する。
4. 同一例外を恒久化しない。期限延長時は理由を追記する。

## 例外一覧

| ID               | 作成日     | 規約               | 例外内容                                              | 理由                             | 影響範囲               | 解消期限   | 担当   | チケット | 状態 |
| ---------------- | ---------- | ------------------ | ----------------------------------------------------- | -------------------------------- | ---------------------- | ---------- | ------ | -------- | ---- |
| (例) ARCH-EX-001 | 2026-03-01 | Feature Public API | `src/pages/X.tsx` から feature deep import を一時許容 | 緊急障害対応で公開面準備が未完了 | `src/pages/X.tsx` のみ | 2026-03-15 | @owner | #1234    | Open |

| ARCH-EX-002 | 2026-10-18 | Feature Public API | `scripts/benchmark-synthetic-timeline.mjs`の専用loaderから純粋関数`timelineReviewSearch.ts`を推移的compileして読込 | 実際の検索処理を計測し、計測専用の本番公開APIや検索実装の複製を増やさないため | Node計測ツール1本のみ。アプリの実行時import・UI・保存形式は変更しない | 2026-11-18までにfeature内benchへの移動または限定した正式な計測入口を判断 | maintainers | [PR #237](https://github.com/Kou-ISK/sportaglytics/pull/237) / [F10受入](synthetic-workloads.md#次の受入条件) | Open |

| ARCH-EX-003 | 2026-10-20 | Release branch routing | v0.17.13準備以降の限定再生修正版について、mainを基点とするrelease branchからmainへPRを作る | developで進行中の未公開モデル配布方針を、今回の再生修正へ混在させないため | v0.17.19は逆方向キー解放時の要求消失の退行修正・回帰・告知だけを選ぶ。修正とrelease準備は先にdevelopへ統合し、CI・レビュー・署名・公証・公開検証を保持する | v0.17.19公開後の記録同期でClose。期限2026-11-03 | maintainers | [PR #258](https://github.com/Kou-ISK/sportaglytics/pull/258) | Open |

| ARCH-EX-005 | 2026-11-05 | Release branch routing | v0.17.20の限定修正と、その監査停止を解消するv0.17.21の限定修正をmain基点のrelease branchからmainへPRで取り込む | developの未公開モデル配布方針を公開済み版に混ぜず、既存v0.17.20 tagを変更しないため | [PR #262](https://github.com/Kou-ISK/sportaglytics/pull/262)の再生・保存修正、[PR #264](https://github.com/Kou-ISK/sportaglytics/pull/264)の依存監査修正と必要なrelease準備のみ。develop先行統合、両PRのCI・レビュー、署名・公証と実機受入を維持する | v0.17.21公開後の記録同期でClose。期限2026-11-19 | maintainers | [PR #262](https://github.com/Kou-ISK/sportaglytics/pull/262), [PR #264](https://github.com/Kou-ISK/sportaglytics/pull/264) | Open |

| ARCH-EX-006 | 2026-11-06 | Release branch routing | v0.17.22の検証改善とrelease準備のみをmain基点のrelease branchからmainへPRで取り込む | 未公開モデル配布方針を混ぜず、既存v0.17.21 tagを変更しないため | [PR #267](https://github.com/Kou-ISK/sportaglytics/pull/267)と必要なrelease準備のみ。develop先行統合、CI・レビュー・署名・公証と実機受入を維持する | v0.17.22公開後の記録同期でClose。期限2026-11-20 | maintainers | [PR #267](https://github.com/Kou-ISK/sportaglytics/pull/267) | Open |

| ARCH-EX-007 | 2026-11-06 | Release branch routing | v0.17.23のmacOS書き出し修正とrelease準備のみをmain基点のrelease branchからmainへPRで取り込む | 未公開モデル配布方針を混ぜず、既存v0.17.22 tagを変更しないため | [PR #270](https://github.com/Kou-ISK/sportaglytics/pull/270)と必要なrelease準備のみ。develop先行統合、CI・レビュー、署名・公証および配布版検証を維持する | v0.17.23公開後の記録同期でClose。期限2026-11-20 | maintainers | [PR #270](https://github.com/Kou-ISK/sportaglytics/pull/270) | Open |

| ARCH-EX-008 | 2026-11-14 | Release branch routing | v0.17.24 / PR #273 の最終レビュー済みcommitの書き出し・取消・逆再生修正と必要な版準備のみをmain基点のrelease branchからmainへPRで取り込む | developで進行中の未公開モデル選定方針を今回の修正に混在させないため | [PR #273](https://github.com/Kou-ISK/sportaglytics/pull/273)と必要なrelease準備のみ。モデル選定方針・catalog・lockの差分は除外し、develop先行統合、双方のPRのレビュー・CI、署名・公証・実機および配布物検証を維持する | 公開・配布照合後の記録同期でClose。期限2026-11-28、超過時は解消計画を確定 | maintainers | [PR #273](https://github.com/Kou-ISK/sportaglytics/pull/273) | Open |

| ARCH-EX-009 | 2026-11-15 | Release branch routing | v0.17.25のnative v2時間丸め修正と必要な版準備のみをmain基点release PRで取り込む | developの未公開モデル選定方針を既存配布へ混在させないため | [PR #277](https://github.com/Kou-ISK/sportaglytics/pull/277)と版準備のみ。develop先行統合、両PRのレビュー/CI、署名・公証・配布物検査を維持し、モデル方針/catalog/lockを除外する | 公開・配布確認後Close。期限2026-11-29 | maintainers | [PR #277](https://github.com/Kou-ISK/sportaglytics/pull/277) | Open |

| ARCH-EX-010 | 2026-11-15 | Release branch routing | v0.17.26の配布E2E計測修正と必要な版準備のみをmain基点release PRで取り込む | developの未公開モデル選定方針を今回の配布に混在させないため | [PR #280](https://github.com/Kou-ISK/sportaglytics/pull/280)と必要な版準備のみ。develop先行統合、両PRレビュー/CI、署名・公証と同一配布物検査・修正された丸め区間の受入を保持。モデル方針/catalog/lockをmainから除外する | 公開・配布確認後Close。期限2026-11-29 | maintainers | [PR #280](https://github.com/Kou-ISK/sportaglytics/pull/280) | Open |

| ARCH-EX-011 | 2026-11-15 | Release branch routing | v0.17.27の独立タイムライン選択同期修正と必要な版準備だけをmain基点のrelease PRで取り込む | developの未公開モデル選定方針を既存配布に混在させず、未公開v0.17.26 tagを保持するため | [PR #282](https://github.com/Kou-ISK/sportaglytics/pull/282)と必要な版準備のみ。develop先行統合、両PRのレビュー/CI、署名・公証・同一配布物E2E/丸め区間検査を維持し、モデル方針/catalog/lockを除外する | 公開・配布確認後Close。期限2026-11-29 | maintainers | [PR #282](https://github.com/Kou-ISK/sportaglytics/pull/282) | Open |

| ARCH-EX-012 | 2026-11-15 | Release branch routing | v0.17.28の行メニューfocus修正と必要な版準備のみをmain基点release PRで取り込む | developの未公開モデル選定方針を混在させず、未公開v0.17.27 tagを保持するため | [PR #284](https://github.com/Kou-ISK/sportaglytics/pull/284)と必要な版準備のみ。develop先行統合、両PRレビュー/CI、署名・公証・同一配布物E2E/丸め区間検査を維持。モデル方針/catalog/lockをmainから除外する | 公開・配布確認後Close。期限2026-11-29 | maintainers | [PR #284](https://github.com/Kou-ISK/sportaglytics/pull/284) | Open |

| ARCH-EX-013 | 2026-11-15 | Release branch routing | v0.17.29のpublicationテスト準備修正と必要な版準備のみをmain基点release PRで取り込む | developの未公開モデル選定方針を混在させず、未公開v0.17.28 tagを保持するため | [PR #286](https://github.com/Kou-ISK/sportaglytics/pull/286)と必要な版準備のみ。develop先行統合、両PRレビュー/CI、署名・公証・同一配布物E2E/丸め区間検査を維持。モデル方針/catalog/lockをmainから除外する | 公開・配布確認後Close。期限2026-11-29 | maintainers | [PR #286](https://github.com/Kou-ISK/sportaglytics/pull/286) | Open |

| ARCH-EX-014 | 2026-11-16 | Release branch routing | v0.17.30のオーバーレイ折り返し修正と必要な版準備のみをmain基点release PRで取り込む | developの未公開モデル方針とPR #288の未完成な再生を混在させず公開済み0.17.29を保持するため | [PR #289](https://github.com/Kou-ISK/sportaglytics/pull/289)と版準備・同一配布物の出力比較E2Eのみ。develop先行統合、両PRのレビュー/全CI、署名・公証・同一配布物E2E/hashを維持し、モデル方針/catalog/lockを除外する | 公開・配布確認後Close。期限2026-11-30 | maintainers | [PR #289](https://github.com/Kou-ISK/sportaglytics/pull/289) | Open |

| ARCH-EX-015 | 2026-11-16 | Release branch routing | v0.17.31の保存後終了E2E同期と必要な版準備のみをmain基点release PRで取り込む | 未公開v0.17.30 tagを保持し、developの未公開モデル方針とPR #288を混在させないため | 実Mainの保存完了を待つE2E修正と版準備のみ。develop先行統合、両PRの全CI、製品の保存/終了ガード、署名・公証・同一DMG E2E/hashを維持し、モデル方針/catalog/lockを除外する | 公開・配布確認後Close。期限2026-11-30 | maintainers | [PR #291](https://github.com/Kou-ISK/sportaglytics/pull/291)の未公開候補を継承 | Open |
| ARCH-EX-016 | 2026-11-19 | Git / release | 0.17.32 に限り develop 先行統合後、main 基点の限定 release PR を使用する | 未公開モデル方針・catalog・lock の混入を防ぐ | PR #294 と必要な版・配布文書だけ。PR #288 を除外し両PRの品質ゲート、署名・公証・実機受入を維持 | 0.17.32 の配布確認または 2026-12-03 の早い方 | maintainers | [#294](https://github.com/Kou-ISK/sportaglytics/pull/294) | Open |

| ARCH-EX-017 | 2026-11-19 | Git / release | 0.17.33のみdevelop先行統合後にmain基点の限定release PRを使用 | 未公開0.17.32タグを保持し、モデル配布方針の混入を防ぐ | PR #298・#301の停止中シーク修正・検査と必要な版準備のみ。両PRのレビューとCI、署名・公証・同一DMGの実機受入を維持 | 0.17.33の配布確認または2026-12-03の早い方 | maintainers | [#298](https://github.com/Kou-ISK/sportaglytics/pull/298) / [#301](https://github.com/Kou-ISK/sportaglytics/pull/301) | Open |

| ARCH-EX-018 | 2026-11-22 | Git / release | 0.17.34 に限り、0.17.33 の実機受入を確認した後に main 基点の限定 PR で音声同期修正を配布する案 | 未公開モデル方針を配布に混ぜず、既存候補と不変タグを保つため | [#303](https://github.com/Kou-ISK/sportaglytics/pull/303) と版準備のみ。develop 先行、両 PR のレビュー・CI、署名・公証・同一 DMG の受入、更新確認を維持 | 0.17.34 の配布照合または 2026-12-06 の早い方 | maintainers | [#303](https://github.com/Kou-ISK/sportaglytics/pull/303) | Proposed |
| ARCH-EX-019 | 2026-11-23 | Git / release | 0.17.35 に限り develop 統合後に main 基点で限定リリース PR を作成する | 未公開のモデル配布方針の混入を避ける | [#306](https://github.com/Kou-ISK/sportaglytics/pull/306) の Organizer・スライド・関連検証と版準備のみ。両 PR の CI・レビュー、署名公証、同一配布物の E2E、更新・配布検査を維持する | 0.17.35 の配布照合または 2026-12-07 の早い方 | maintainers | [#306](https://github.com/Kou-ISK/sportaglytics/pull/306) | Proposed |
| ARCH-EX-020 | 2026-11-23 | Git / release | 0.17.36 のスライド保存互換修正を develop 統合後、main 基点の限定 PR で配布 | 未公開のモデル配布差分を除き、未公開の 0.17.35 タグは保持 | 互換修正・回帰・必要な版準備のみ。両 PR の CI とレビュー、署名、公証、同一 DMG の受入、更新確認を維持 | 0.17.36 の配布照合または 2026-12-07 の早い方 | maintainers | [#308](https://github.com/Kou-ISK/sportaglytics/pull/308) | Proposed |
| ARCH-EX-021 | 2026-11-24 | Git / release | 0.17.37 を develop 統合後、main 基点の対象限定 PR で配布 | 未公開のモデル配布方針と再生試作を分離 | #310 の旧形式移行・Sportscode XML と映像の読み込み、回帰、必要な版準備のみ。CI・レビュー・署名・公証・同一配布物の受入・更新確認を維持 | 0.17.37 の配布照合または 2026-12-08 の早い方 | maintainers | [#310](https://github.com/Kou-ISK/sportaglytics/pull/310) | Proposed |
| ARCH-EX-022 | 2026-11-24 | Git / release | v0.17.38 の版準備を develop に先行統合し、main 基点の限定 PR で反映 | 未配信の v0.17.37 タグを維持し、未公開のモデル変更を除く | #311 と #313 を含む main に対する版、配信ノートと関連検証・文書のみ。署名・公証・同一 DMG の受入・v0.17.36 からの更新確認を維持 | v0.17.38 の配布照合または 2026-12-08 の早い方 | maintainers | [#311](https://github.com/Kou-ISK/sportaglytics/pull/311)、[#313](https://github.com/Kou-ISK/sportaglytics/pull/313) | Proposed |
| ARCH-EX-023 | 2026-11-24 | Git / release | v0.17.39 の版と配信ノートを develop 統合後、main 基点の限定 PR に反映 | 未配信タグを保持し、未公開モデル方針の混入を防ぐ | [#317](https://github.com/Kou-ISK/sportaglytics/pull/317) を含む main の版準備・ノート・関連検証に限定。双方の PR の CI・レビュー、署名・公証、同一 DMG の検査、v0.17.36 からの更新確認を維持 | v0.17.39 の配布照合または 2026-12-08 の早い方 | maintainers | [#317](https://github.com/Kou-ISK/sportaglytics/pull/317) | Proposed |

| ARCH-EX-024 | 2026-11-25 | Git / release | v0.17.40 だけを main 基点の限定PRに反映 | develop 限定のモデル配布変更を混ぜない | #320（README）、#321（回帰テスト）、#322（DOM時計丸め）と版・ノート | 対象外の差分なし、CI・配信前検査を確認 | v0.17.40 の配布照合または2026-12-09の早い方 | maintainers | [#322](https://github.com/Kou-ISK/sportaglytics/pull/322) | Proposed |
| ARCH-EX-025 | 2026-11-25 | Git / release | 未配信v0.17.40を保持しv0.17.41のみmain基点に限定反映 | develop限定モデル配布変更を混ぜない | 2アングル冷間シーク・回帰テスト・版とノートのみ | 通常CI・署名候補・既存遅延基準と公開版照合 | v0.17.41の配布照合または2026-12-09の早い方 | maintainers | [.41配信前基準](../.github/RELEASE.md) | Proposed |

| ARCH-EX-026 | 2026-11-25 | Git / release | 未配信 .40 / .41 を保持し .42 を main 基点で限定反映 | develop 限定のモデルポリシーを混ぜない | 初回サンプルの検証・診断、版・変更案内のみ。製品変更を混ぜない | 通常CIおよび .41 と同一の署名・フレーム・配信前後の検査 | v0.17.42 の配布照合または2026-12-09の早い方 | maintainers | [.42配信前基準](../.github/RELEASE.md) | Proposed |

| ARCH-EX-027 | 2026-11-26 | Git / release | v0.17.43 を develop 統合後に main 基点の限定 PR で反映する提案 | 未配信の既存タグを保持し develop のモデル配布ポリシーを混ぜない | #331 の時計補正、#333 のプレイリストの倍率と再開順序、片側ファイル切替時の同期補正・各回帰試験と版準備のみ。レビュー・全CI、署名公証、同一DMGでの既存受入と更新・公開照合を維持 | v0.17.43 の配布照合または 2026-12-10 の早い方 | maintainers | [#331](https://github.com/Kou-ISK/sportaglytics/pull/331) | Proposed |

| ARCH-EX-028 | 2026-11-27 | Git / release | v0.17.44 を main 基点の限定 PR で準備 | develop の未配信モデル方針を除外する | develop 統合済み #335 の5ファイルと版準備のみ | 通常 CI・署名公証・同一 DMG の取込と再生の受入・更新と配布物照合 | v0.17.44 の配布照合または 2026-12-11 の早い方 | maintainers | [#335](https://github.com/Kou-ISK/sportaglytics/pull/335) | Proposed |

| ARCH-EX-029 | 2026-11-28 | Git / release | v0.17.45 を main 基点の限定 PR で準備 | develop の未配信モデル方針を除外する | #337 の再生・プレイリスト・UI修正、検証と必要な版準備のみ | 通常 CI、署名公証、同一 DMG の E2E、更新と配布物照合を維持 | v0.17.45 の配布照合または 2026-12-12 の早い方 | maintainers | [#337](https://github.com/Kou-ISK/sportaglytics/pull/337) | Proposed |

| ARCH-EX-030 | 2026-11-28 | Git / release | v0.17.46 の版と音声試験素材修正のみを main 基点で反映 | 未配信 v0.17.45 タグを保持し develop のモデル方針は除外 | 既存 main の製品差分は不変、音声同期試験の入力変更と版準備のみ | 通常 CI、全署名前・同一DMG E2E、署名・公証、公開後の照合 | 2026-12-12 または配布照合まで | maintainers | [v0.17.45 失敗ログ](https://github.com/Kou-ISK/sportaglytics/actions/runs/46042843845) | Proposed |

| ARCH-EX-031 | 2026-11-28 | Git / release | v0.18.0 を develop 先行統合後、main 基点の限定 PR で配布 | develop の未配信モデル方針とコードスクリプト試作を除外 | #341〜#344 と版準備のみ。通常 CI、署名・公証、同一 DMG のコード記録・保存回帰、配布物照合を維持 | 配布照合または 2026-12-12 の早い方 | maintainers | [#342](https://github.com/Kou-ISK/sportaglytics/pull/342) / [#344](https://github.com/Kou-ISK/sportaglytics/pull/344) | Proposed |

## 月次レビュー

- 毎月 1 回、Open の例外を見直して優先順位を更新する。
- 期限超過の例外は次スプリントで必ず解消計画を確定する。

| ARCH-EX-004 | 2026-10-23 | 未使用経路の削除 | 再生用コピーを短尺qualificationの段階接続として置く | 長尺採用前に原本・全時刻・取消・実機効果を検証するため | `electron/src/playbackCache`の検証基盤。v0.17.15でコピー操作のView/Controller/Storyは撤去。原本の識別・復帰に使う共通関数は保持 | 2026-10-30、merge/release前にqualification結果と長尺対応・撤去を判断 | maintainers | [CACHE-1](playback-cache.md#cache-1-activation-gate) | Open |

| ARCH-EX-032 | 2026-11-30 | Release branch routing | v0.18.1 を main 基点の限定 PR で配布する | 未公開モデル方針や別機能を混ぜない | develop 統合済みのシーク、タイムライン表示、ウィンドウ連動の修正と版準備のみ。通常 CI・レビュー・署名・公証・配布物検査を維持 | 配布照合後に終了。期限 2026-12-14 | maintainers | [PR #348](https://github.com/Kou-ISK/sportaglytics/pull/348) | Open |

| ARCH-EX-033 | 2026-11-30 | Release branch routing | v0.18.2 を現行 main 基点の限定 PR で配布する | v0.18.1 タグを保持し、未公開モデル方針や実験を混ぜない | 戦術盤の停止フレーム取得修正と検査、版準備のみ追加。通常 CI・署名・公証、同一 DMG の E2E、旧版互換と配布物照合を維持 | 配布照合後に終了。期限 2026-12-14 | maintainers | [PR #351](https://github.com/Kou-ISK/sportaglytics/pull/351) | Open |
| ARCH-EX-034 | 2026-11-30 | Git / release | v0.18.3 を main 基点の限定 PR に反映 | develop の未公開変更を分離し、公開済み v0.18.2 からの再生修正だけを配布するため | 2アングルの6倍戻し、回帰テスト、版準備のみ。CI・署名・公証・同一 DMG 検査を維持 | v0.18.3 の配布照合または 2026-12-14 の早い方 | maintainers | [#353](https://github.com/Kou-ISK/sportaglytics/pull/353) | Proposed |
| ARCH-EX-035 | 2026-11-30 | Release branch routing | v0.19.0 を現行 main の限定 PR で準備し、未配布候補の修正を v0.19.2 へ継承 | develop の無関係な未公開変更を配布に混ぜないため | プレイリスト修正と読み取り専用検査、配布前 E2E で検出した行メニュー修正、読み取り専用ワーカーの配布内容修正、関連検証・版準備のみ。通常 CI、署名・公証、同一 DMG の E2E、既存版からの更新検査を維持 | 公開版の照合後に終了。期限 2026-12-14 | maintainers | [#354](https://github.com/Kou-ISK/sportaglytics/pull/354)・[#356](https://github.com/Kou-ISK/sportaglytics/pull/356)・[#357](https://github.com/Kou-ISK/sportaglytics/pull/357) | Proposed |
| ARCH-EX-036 | 2026-12-01 | Release branch routing | v0.19.4 を main 基点の限定 release PR で準備 | develop の未公開変更を配布に混ぜないため | #362 の長押しキー解放修正・回帰・文書と版準備のみ。develop 先行統合、両 PR の CI・レビュー、署名・公証・同一 DMG の E2E と配布照合を維持する | 公開・配布照合または 2026-12-15 の早い方 | maintainers | [#362](https://github.com/Kou-ISK/sportaglytics/pull/362) | Proposed |
| ARCH-EX-037 | 2026-12-02 | Release branch routing | v0.19.5 を main 基点の限定 release PR で準備 | develop の未公開変更を配布に混ぜないため | #364 のフォーカス・狭幅・保存修正と版準備のみ。両 PR の CI・レビュー、署名・公証・同一 DMG の検査を維持 | 配布照合または 2026-12-16 の早い方 | maintainers | [#364](https://github.com/Kou-ISK/sportaglytics/pull/364) | Proposed |
| ARCH-EX-038 | 2026-12-05 | Release branch routing | v0.19.6 を main 基点の限定 release PR で準備 | 未配布の v0.19.5 に監査修正を加え、develop の未公開変更を配布に混ぜないため | 依存修正と版準備のみ。通常のCI・署名・公証・同一DMG・隔離更新の検査を維持 | 配布照合または 2026-12-19 の早い方 | maintainers | [候補run](https://github.com/Kou-ISK/sportaglytics/actions/runs/47450903360) | Proposed |
| ARCH-EX-039 | 2026-12-06 | Release branch routing | v0.20.0 を main 基点の限定 release PR で準備 | develop の未公開モデル方針や今回の範囲外の変更を混ぜないため | #378 の既検証互換範囲と develop 統合済み #384、版準備・同一DMG回帰のみ。双方のCI・レビュー、署名・公証・隔離更新と公開照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#378](https://github.com/Kou-ISK/sportaglytics/pull/378) / [#384](https://github.com/Kou-ISK/sportaglytics/pull/384) | Proposed |
| ARCH-EX-040 | 2026-12-06 | Release branch routing | v0.20.1 を main 基点の限定 release PR で準備 | 既公開の書き出し仕様を維持し、未配布の develop 変更を含めないため | develop 統合済み #379 と版準備のみ。通常 CI・レビュー、署名・公証・隔離更新、公開照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#379](https://github.com/Kou-ISK/sportaglytics/pull/379) | Proposed |
| ARCH-EX-041 | 2026-12-06 | Release branch routing | v0.21.0 を main 基点の限定 release PR で準備 | 既配布のOrganizerを保ち、未配布のコードウィンドウ機能やモデル方針を含めないため | #387 の先行統合後、その差分と版準備のみ。通常 CI・レビュー、署名・公証・隔離更新、公開照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#386](https://github.com/Kou-ISK/sportaglytics/pull/386) / [#387](https://github.com/Kou-ISK/sportaglytics/pull/387) | Proposed |
| ARCH-EX-042 | 2026-12-06 | Release branch routing | v0.22.0 を main 基点の限定 release PR で準備 | 既配布の内容を保ち、未配布のモデル方針などを混ぜないため | v0.21.0の配布検証後、develop 統合済み #388 と版準備・署名済みの追加検証のみ。通常のCI・レビュー・署名・公証・隔離更新・配布照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#388](https://github.com/Kou-ISK/sportaglytics/pull/388) | Proposed |
| ARCH-EX-043 | 2026-12-07 | Release branch routing | v0.23.0 を main 基点の限定 release PR で準備 | 外観互換を単体で提供し他の未配布変更を入れないため | v0.22.0の配布検証後、develop 統合済み #390 と版準備のみ。通常のCI・レビュー・署名・公証・隔離更新・配布照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#390](https://github.com/Kou-ISK/sportaglytics/pull/390) | Proposed |
| ARCH-EX-044 | 2026-12-07 | Release branch routing | v0.24.0 を main 基点の限定 release PR で準備 | 埋め込みボタン画像のみを安全に配布するため | v0.23.0の配布検証後、develop 統合済み #392 と配布ファイル・版準備のみ。通常のCI・レビュー・署名・公証・隔離更新・配布照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#392](https://github.com/Kou-ISK/sportaglytics/pull/392) | Proposed |
| ARCH-EX-045 | 2026-12-07 | Release branch routing | v0.24.1 を main 基点の限定 release PR で準備 | 旧形式の書体読み取りと端末での書体表示を一緒に直すため | v0.24.0 の配布検証後、develop 統合済み #393・#395 と版準備のみ。通常の CI・レビュー、署名・公証・隔離更新・配布照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#393](https://github.com/Kou-ISK/sportaglytics/pull/393) / [#395](https://github.com/Kou-ISK/sportaglytics/pull/395) | Proposed |
| ARCH-EX-046 | 2026-12-07 | Release branch routing | mainの検証済み差分からv0.25.0を限定配布 | developの未公開変更を混ぜず試合コーディング互換を配布するため | v0.24.1以後の #397・#398・#399 と版準備のみ。レビュー、Mac・Windows CI、既存の署名・公証、隔離更新を維持 | 配布照合または2026-12-20の早い方 | maintainers | [#398](https://github.com/Kou-ISK/sportaglytics/pull/398) / [#399](https://github.com/Kou-ISK/sportaglytics/pull/399) | Proposed |
| ARCH-EX-047 | 2026-12-08 | Release branch routing | v0.26.0 に限定して main 基点の配布PRを使用 | 未公開v0.25.0を変更せず、正常終了・再起動を確認した次候補を作る | #397・#398・#399・#402・版準備のみ。#401や他の未公開変更を除外。既存の全CI・署名・公証・隔離更新・Homebrew照合を維持 | 配布照合または2026-12-20の早い方 | maintainers | [#402](https://github.com/Kou-ISK/sportaglytics/pull/402) | Proposed |
| ARCH-EX-048 | 2026-12-08 | Release branch routing | v0.27.0 を main 基点の限定 release PR で準備 | ファイル取込の検証済み単位を他の未配布変更と分けるため | develop 統合済みの #404・#405・#406・#408 と版・配布準備のみ。レビュー、通常 CI、署名・公証、v0.26.0 からの隔離更新と配布照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#404](https://github.com/Kou-ISK/sportaglytics/pull/404), [#405](https://github.com/Kou-ISK/sportaglytics/pull/405), [#406](https://github.com/Kou-ISK/sportaglytics/pull/406), [#408](https://github.com/Kou-ISK/sportaglytics/pull/408) | Proposed |
| ARCH-EX-049 | 2026-12-08 | Release branch routing | v0.28.0 を main 基点の限定 release PR で準備 | Finderからの既存互換形式の入口だけを配布するため | develop 統合済みの #409 と版・配布準備のみ。通常 CI、署名・公証、v0.27.0 からの隔離更新、既定不変と実OS入力、配布照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#409](https://github.com/Kou-ISK/sportaglytics/pull/409) | Proposed |
| ARCH-EX-050 | 2026-12-08 | Release branch routing | v0.29.0 を main 基点の限定 release PR で準備 | チーム名を前提にしない記録・分析だけを配布し既存プロジェクトを保つため | 公開版 v0.27.0 との差は develop 統合済み #410 と版準備のみ。配布を見送った v0.28.0 の Finder 登録は除外。通常CI、署名・公証、旧版からの隔離更新、記録・再開と分析・CSVの照合を維持 | 配布照合または 2026-12-20 の早い方 | maintainers | [#410](https://github.com/Kou-ISK/sportaglytics/pull/410) | Proposed |
| ARCH-EX-051 | 2026-12-26 | Release branch routing | v0.45.0 の署名版検査修正を main 基点で限定昇格 | develop に入った次版 #662 を配布に混ぜないため | rc.6 からの差分は文書起動・描画検査と検査回帰、例外記録のみ。develop へ先に取り込み、両 PR の検査とレビュー、候補タグと公開用の署名・公証・インストール・全操作・隔離更新を維持する | 配布照合または 2027-01-09 の早い方 | maintainers | [rc.6](https://github.com/Kou-ISK/sportaglytics/actions/runs/51937362631) | Proposed |
| ARCH-EX-052 | 2026-12-27 | Release branch routing | 未配布の v0.45.0 を固定し、v0.45.1 を main から限定昇格 | develop の次版 #662・#665・#668・#669 を混在させないため | v0.45.0 からの変更はリンク編集の操作検査と失敗行の記録、回帰試験、版と既存のモデル非選択の確認、文書のみ。develop に先に取り込み、同一差分を main に反映。両 PR の全検査・レビュー、候補タグ検証後の正式タグ、署名・公証、旧版からの更新、Windows のインストールと配布物照合を維持 | 配布照合または 2027-01-10 の早い方 | maintainers | [v0.45.0 の配布検査](https://github.com/Kou-ISK/sportaglytics/actions/runs/51965444768) | Proposed |
