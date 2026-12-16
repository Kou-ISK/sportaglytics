# v0.41.4 専用の外部 Mac 検証手順案

[ADR 0091](../../docs/adr/0091-independent-mac-verification.md) は Proposed。採択前は署名・公開・tap のコマンドが停止する。ツールは外部 checkout のまま使用する。製品の main、v0.41.4-rc.1、v0.41.4 はすべて `200429c107e39a249736262a488ff04c46eb4181`、tree は `6db85935f471373f60335e593262154772739db9` に固定。いずれかの不一致、公開済み、検査失敗時は再公開やタグ変更を行わない。

## 読み取りとレビュー

```sh
node tools/independent-mac/release.mjs dry-run
node --test tools/independent-mac/contract.test.mjs
pnpm run check:adr
```

2026-12-16 に親担当が Linux で先頭のメタデータ照合のみ実施。終了値 0、上記3 refs・tree 一致、公開 Release なし、予定工程24。匿名 API から下書きは判定できない。負例試験、VM、ビルド、署名、採択の実績は含まない。2行目以降は Standard で実施する。

- 配布責任者が開発・main レビューと、同一 SHA の RC 実物、Windows の必要な先行検査の証跡を個別に確認する。新規料金や権限追加を必要とする作業は進めない。配布予約を一つに限定し、Actions と他の外部実行を同時に起動しない。Actions の concurrency lock は外部から取得できない。
- 外部ツール全体、固定 workflow と5つの実行用コピーの差分、負例結果をレビューする。GitHub ホスト限定の検査を専用 VM の照合に置き換え、更新試験の呼出先を同じコピーに向ける。検査本体・閾値・ビルド入力は維持する。レビュー済みのツール commit 全40桁を TOOL に設定する。CLI 引数は操作の明示であり、第三者署名を検証する機構はない。
- 既存の隔離済み VirtualMac、非管理者のコンソールアカウント、ローカルの専用ホーム、クリーンな PATH とツールキャッシュを使用する。共有ホーム、利用者の端末、長期運用 VM は使わない。Apple Silicon、Node 22.12.0、pnpm 9.1.0、Python 3.12、Xcode、Swift、git、curl、gh と GUI を確認する。初回に使い捨て VM の由来、個人データがないことと破棄計画を管理記録で確認する。モデル名と UID だけでは使い捨てを証明できない。

## 実行

```sh
node tools/independent-mac/release.mjs mac-unsigned "$TOOL" --approve-mac-unsigned
```

上記は任意の独立対照。Finder の前後確認を含めて未署名の工程まで実施し、公開用の完了記録を作らない。次の正式検証は別の新規 VM で最初から行う。既存の Developer ID Application が一意で、既に登録済みの公証プロファイルを APPLE_KEYCHAIN_PROFILE で参照できること。証明書・パスワードの取込はしない。gh は既存のキーチェーン認証のみを利用。認証値を CLI、ログ、資料に貼らない。

```sh
node tools/independent-mac/release.mjs verify "$TOOL" --approve-verify
```

実行は匿名の新規製品 checkout を作成し、lockfile 固定、監査、型、lint・境界・デザイン、単体、ADR、Storybook、アプリ、preload、メディアと native、llama と試験モデル、全ソース E2E、同じ入力の未署名対照を通す。署名前に refs・作業差分・下書きを含む重複の有無を再確認する。両 DMG 内のアプリを署名・公証・staple・Gatekeeper・同梱比較で照合し、arm64 の実物全 E2E、公開 0.27.0 と 0.31.0 からの隔離更新、Finder 比較、対応ソース生成まで同一実行で行う。Intel の実行試験は含まない。

成功時の UUID を RUN、照合用 SHA-256 を SEAL として承認記録と照らす。`~/.sportaglytics-release/$RUN` は 0700。fd 3 を含む各工程の詳細ログ、署名済み実物、固定原本、検査レポートは既存の非公開保管のみで90日保持し、保管先や容量が確保できなければ開始しない。ログや VM 自体を外部転送しない。作業ディレクトリを公開しない。公開用の要約・チェックサム・ソース・両 DMG・ノート・生成 Cask をレビューし、別担当が UUID と SEAL を記録する。SEAL は改変検出用で、独立した署名証明ではない。

## 個別承認後の操作

```sh
node tools/independent-mac/release.mjs publish "$TOOL" --approve-publish "$RUN" "$SEAL"
node tools/independent-mac/release.mjs tap "$TOOL" --approve-tap "$RUN" "$SEAL"
node tools/independent-mac/release.mjs readback "$TOOL" --approve-readback "$RUN" "$SEAL"
```

各行を別々に承認し、同一 VM の保存済み実物を使う。publish は `gh release create --verify-tag` のみで作成し、Latest と全公開資産の再ダウンロード・ハッシュを確認する。中断時は再作成せず公開状態と下書きを確認する。tap は公開実物を再確認後、旧 Cask 0.41.3 と tap workflow 不在を確認し、既存 blob SHA 指定で Cask だけを更新する。既に一致すれば書き込まない。失敗時は公開実物を保持し tap だけを調査する。readback は GitHub 公開実物とリモート Cask 本文を再照合する。利用者の Mac は操作しない。
