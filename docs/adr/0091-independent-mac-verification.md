# 0091 Independent Mac verification

## Status

Proposed

## Date

2026-12-16

## Context

v0.41.4 の main、RC、正式タグが同じ commit に固定された後も、費用を伴う Actions の起動を避けて公開前の実物検査を行いたい。製品と署名対象を変えず、[0032](0032-immutable-release-artifacts.md) の不変性と [0063](0063-independent-macos-release.md) の Mac 単独の検査を維持する。

## Decision

今回の版に限定し、レビューした外部ツールを独立した使い捨ての Apple Silicon VM で動かす経路を提案する。既存の署名鍵・公証プロファイルが使用でき、通常の配布権限があり、他の配布が停止している場合に限る。通常 workflow と製品 checkout は編集しない。GitHub ホスト限定の5つの検査入口は、別ディレクトリに作った実行用コピーで VM・利用者・専用実行ディレクトリを検査する。実機や共有アカウントは対象外。

署名実行、公開、tap 更新にはそれぞれ別の承認を求める。外部ツール commit と本 ADR の採択を機械的に照合し、承認記録と実行履歴は運用者が照合する。正式タグ作成前の RC 検証や Windows の検証を代替しない。詳細は[手順](../../tools/independent-mac/README.md)を参照。

## Consequences

公開用再ビルドで合格した DMG とソースの実バイトをそのまま公開できる。独立実行の UUID とハッシュを残し、Actions の run URL は生成しない。証明書、機密、権限、課金設定は変更しない。専用 VM の使い捨て運用、同時実行の防止、承認記録の真偽と非公開保管は運用側の責任になる。VM が準備できない場合は停止する。新経路の採択までは既存の配布規則が有効。
