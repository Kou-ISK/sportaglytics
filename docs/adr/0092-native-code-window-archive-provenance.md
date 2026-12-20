# 0092 Native Code Window archive provenance

## Status

Proposed

## Date

2026-12-21

## Context

原本のクラス階層を落とした作業文書では、異なるラッパーから同一の端点・種類・順序が得られる。[Apple の説明](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/Archiving/Articles/archives.html)によると、キー付き保存でクラスの版は自動管理されない。[Hudl の変更履歴](https://www.hudl.com/releases/sportscode)には Code Window の保存互換の境界がある。アーカイバの版だけでアプリケーションの命令を復元すると誤記録につながる。

## Decision

通常の直接読み込みと読み取り専用の検査で二重のアーカイブを同じ手順で開き、正規化前の構造を観測する。上限内で外側の形式、内外のアーカイバ版、圧縮、クラス階層、フィールドの型、対象 UID を保存する。構造を識別できても数値リンクの意味は別に検証する。観測情報は任意の追加フィールドとし、単独の作業文書を命令の根拠にしない。

原本からの再開時は原本を再読し、保存済みの生の接続、残る端点と照合する。未読フィールドは両方の集合を維持する。矛盾した場合は元のファイルと作業文書を変更せず通知する。通常編集の名前・キー・配置・スクリプトは作業文書から読む。

## Consequences

既存の v4 と Report 付き v5 は読める。由来のない古い作業文書は原本から開いたときにメモリ上で補える。保存後の JSON の値では製品版、認証、起動順を証明できない。クラスをインスタンス化せず、実行時は従来の式の解釈、判定済みの接続と未分類の診断を分離する。詳細は[受入表](../sportscode-acceptance.md#原本の構造と再開時の照合)を参照。
