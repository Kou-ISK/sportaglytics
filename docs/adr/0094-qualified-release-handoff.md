# 0094 Qualified release handoff

## Status

Proposed

## Date

2026-12-30

## Related ADRs

- Supersedes: N/A
- Superseded by: N/A
- [0032 Immutable release artifacts](0032-immutable-release-artifacts.md)
- [0063 Independent macOS release](0063-independent-macos-release.md)

## Context

同じソースでも再ビルド、署名、公証後のバイト一致は保証できない。非公開診断では Windows を作らず、成果物をランナー外に残さない。従来の両 OS 同時公開では候補検査後に再構築が必要になる。

## Decision

通常の手動実行を既定のまま維持し、両 OS を一緒に検査し保存する明示的な選択を追加する。公開前の Actions 成果物の保存承認がある場合だけ使う。成功した同一試行の Windows インストール、署名前後の各44操作、署名、公証、旧版更新、Finder、対応ソース等をすべて要求する。既存の証跡用 Actions 成果物は90日間の設定を維持する。

公開リポジトリの [Actions メタデータ](https://docs.github.com/en/rest/actions/artifacts) と既存の contents 権限で読める [Release 下書き](https://docs.github.com/en/rest/releases/releases) を組み合わせる。別実行の Actions ZIP をダウンロードする権限を追加せず、下書きから個々のファイルを取得する。復元するファイル名はローカルの許可リストで決める。外部アーカイブを展開しない。

成功した実行の独立したジョブ名に、コミット、tree、候補タグと参照、試行、検査項目、成果物の ID とダイジェスト、下書き ID、全ファイルの ID・名前・長さ・SHA-256 をまとめた照合値を固定する。これはレビュー済みの GitHub Actions とリポジトリを信頼する設計で、GitHub と独立した第三者証明ではない。

## Consequences

正式タグ前に実メタデータと再取得バイトで照合できる。公開時には同じ照合を再度行い、公開後の全ダウンロードを検査してから Tap を更新する。権限追加、未検査ファイルへの切替、暗黙の再構築を行わない。候補の下書きは外部公開しない。Actions のダウンロード可能範囲は下書きより広い。既定の診断はこの処理から分離する。実行証跡の欠落、保存期限切れ、API の失敗、工程名の変更、途中まで作成された下書きは自動復旧しない。運用は[配布手順](../../.github/RELEASE.md#検査済みバイトの引渡し)に従う。
