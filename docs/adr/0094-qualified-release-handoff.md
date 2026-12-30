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

配布ワークフローの入力、権限、起動条件、保存先と対象は変更しない。両 OS の正式公開時に、署名前後の各44操作と配布8ファイルの照合を追加する。タグ・コミット・tree・実行・試行・ファイル名とダイジェストを一つの照合値に固定する。実行内だけで比較し、公開先からの全件再取得に成功した場合だけ Tap を更新する。

候補の両 OS 保存と別実行への引渡しはオフライン検証に限定する。Windows ジョブの読み取り権限では、インストール検査後の実物を Mac に渡す経路が閲覧可能な Actions 成果物になる。後続の Release 下書きによる制限はこの時点の公開を取り消せない。署名秘密を渡したり権限を拡大したりしない。

## Consequences

診断時は引き続き配布物を保存しない。正式タグの実行では両 OS の全検査を実施する。既存の正式公開の過程で Windows の成果物を取得できる時点は変わらない。確認失敗時に自動で公開のやり直しは行わない。実行をまたぐ時間短縮には、Windows からのアクセス制限付き受渡しが別途必要になる。[配布手順と取得範囲](../../.github/RELEASE.md#検査済みバイトの引渡し)を参照。
