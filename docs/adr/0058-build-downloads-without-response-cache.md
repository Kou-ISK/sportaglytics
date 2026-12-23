# 0058 Build downloads without HTTP response caching

## Status

Accepted

## Date

2026-10-04

## Context

Releaseは`pnpm audit && pnpm audit --prod`を必須とする。builder 26.16.1は`@electron/get` 3.1.0 → got 11.8.6 → cacheable-request 7.0.4 → http-cache-semantics 4.2.0を解決する。[GHSA-ch52-4w7c-c8xp](https://github.com/advisories/GHSA-ch52-4w7c-c8xp)には公開修正版がなく、[上流PR #58](https://github.com/kornelski/http-cache-semantics/pull/58)も未マージで追加のstale再利用経路への対応が議論されている。

builderのダウンロードはgotのproxy agent・timeout・streamingを使うが、HTTP response cacheは指定しない。Electronのzipを再利用するchecksum付きファイルキャッシュは`@electron/get`の別機能である。builder 26.17.0もget 3系列に依存する。get 5への単純overrideはgot用agent/timeoutオプションをfetchへ渡し、ビルドの通信・timeout契約を失うため採用しない。

## Decision

- got 11.8.6だけにpnpmの内容hash付きパッチを適用し、未使用のHTTP response cacheのimport・構築・request・error経路とmanifest依存を除去する。cache指定、またはbeforeRequest hookによる再有効化は通信前に拒否する。
- pnpm 9の`.pnpmfile.cjs`の`readPackage`で同じversionのmanifestを補正し、cacheable-requestとhttp-cache-semanticsを実際の解決グラフから除去する。監査結果の除外、advisory ignore、severity変更は行わない。
- Electron/get/builderのversionと、proxy・timeout・TLS・checksum・ファイルキャッシュ・progress・redirectの処理を維持する。
- ビルド依存の回帰は`scripts/tests/build-downloader.mjs`で、合成bytesとloopback HTTPを使って検証する。`test:run` / `test:ci`は既存Vitest完了後にこの検査も実行する。

## Consequences

配布アプリ、IPC、文書形式、モデル、UIは変わらない。`electronDownload.cache`は従来通りzipの保存先として使える。gotの`downloadOptions.cache`によるHTTP response cacheはビルドで利用できない。新しいHTTP cache consumerを導入する場合はこの制約を再検討する。

限定した第三者パッチを保守する責任が増える。担当はKou-ISK、次回確認期限は2026-10-31。上流の正式修正版または互換性を保つbuilder/get移行が利用可能になったら、パッチとmanifest hookを一緒に除去し、full/prod audit、frozen install、合成ダウンロード、Windows/macOS packagingを再検証する。対象versionやpatch内容の変更はlockfileのhashとテストで検出し、未検証の別majorへ拡大しない。

`@types/jest`はVitestのテスト・型設定から使われないため除去し、bracesへの唯一の経路も除去する。undici、fast-uri、brace-expansionとwait-onのaxiosは既存major内の修正版へ固定する。必要な監査を満たす実際の依存修正として扱い、dev依存であることを免除理由としない。

## 2026-10-10: Proxy dependency audit update

正式Releaseのfull auditで、global-agent 3.0.0 → roarr 2.15.4 → sprintf-js 1.1.3に[修正版のない指摘](https://github.com/advisories/GHSA-hp3w-g68c-fv3c)を確認した。`@electron/get@3.1.0>global-agent`だけを上流4.1.3へ固定し、roarr/sprintf-jsの依存経路を除去する。global-agent 4の[変更](https://github.com/gajus/global-agent/releases/tag/v4.0.0)は型の移行、TLS既定値・socket処理等を含む。getが利用するCommonJSの`bootstrap()`と環境変数契約を実packageで確認し、loopback proxyとNO_PROXYを子processで検証する。ログ実装は上流版へ移行する。未知のmajor全般を許容するoverrideにはしない。

Electron/get/builder/Gotのversionと既存のGot patchは維持する。HTTP agent、timeout、redirect、checksum、progress、ファイルcacheの既存7ケースに、実際のget自動bootstrapを使うHTTP proxy/NO_PROXYの2ケースを加える。配布runtimeへglobal-agentを同梱しない。上流getが互換な更新へ移行したら、このscoped overrideも再確認する。

同時に、[source-map-js](https://github.com/advisories/GHSA-68fv-2mgg-jv7q)を1.2.2、[Joi](https://github.com/advisories/GHSA-wr44-6hxh-3jwq)を18.2.9、[shell-quote](https://github.com/advisories/GHSA-pqg4-j6r4-53mv)を1.11.0へ固定する。advisory除外やseverity変更でauditを通す方法は採らない。

## Packaging dependency compatibility

[GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp) covers plist below 5.0.1. The locked 3.1.0 and 3.1.1 tarballs lack the separate binary parser described by the advisory. No application exposure was demonstrated. Keep the audit mandatory and scope the fixed version to app-builder-lib 26.16.1 (exact 3.1.0 upstream), @electron/osx-sign 1.3.3 and @electron/universal 3.0.6 (3.x ranges). These are development dependencies used for packaging.

The Node entry of [plist 5.0.1](https://www.npmjs.com/package/plist/v/5.0.1) (MIT, integrity in pnpm-lock.yaml) exports named functions. The three added lines in patches/plist@5.0.1.patch also export the same parse and build functions as a default object for the universal and provisioning-profile imports. No parser or signing logic is patched. This bridge relies on Node 22.12 or newer and is for build tools only. Remove the scoped overrides and bridge when those upstream consumers support the fixed module. Recheck scripts/tests/build-plist.mjs, both audits, actual packaging and the separate signing gate on changes.
