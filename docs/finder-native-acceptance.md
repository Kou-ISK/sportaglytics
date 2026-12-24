# 純正コードウィンドウを Finder から受け取る

## これまでの観測と採用範囲

[Apple の文書型登録](https://developer.apple.com/library/archive/documentation/General/Reference/InfoPlistKeyReference/Articles/CoreFoundationKeys.html) はハンドラーの順位と表示、[macOS のファイル選択手順](https://support.apple.com/guide/mac-help/choose-an-app-to-open-a-file-on-mac-mh35597/mac) は一回だけの選択・文書個別指定・種類全体の変更を区別する。Finder の候補掲載、未割当の維持、明示選択後の起動は別々に判定する。

| 根拠 | 判定 |
| --- | --- |
| [#505 Alternate](https://github.com/Kou-ISK/sportaglytics/actions/runs/48794229055) | 候補掲載と同時に未割当の既定を取得したので採用しない |
| [#505 None](https://github.com/Kou-ISK/sportaglytics/actions/runs/48793877150) | 既定は維持、通常候補に載らなかった。旧方式の拡張子宣言は検査用に限定 |
| [文書個別の実ダブルクリック](https://github.com/Kou-ISK/sportaglytics/actions/runs/48848479772)・[アイコンへのドロップ](https://github.com/Kou-ISK/sportaglytics/actions/runs/48852264979) | 旧未署名製品、使い捨て環境での結果。個別指定は API。署名済み候補での手動指定・作業保存の証拠はない |
| [通常宣言の対照](https://github.com/Kou-ISK/sportaglytics/actions/runs/48854951363) | アプリのアイコンにドロップしても起動せず。アプリ内ドロップと区別する |

通常の electron-builder.json と配布時の既定維持検査は変えない。署名候補の通常リストと既定維持を同時に確認できるまで製品設定へ昇格しない。リンクの未知型やスクリプトの権限も変更しない。

## アプリ内で照合するもの

既存のテスト用ビルドで `node scripts/e2e-sportscode-window-editable.mjs` を実行する。異なるフォルダーで同名・同一バイトの自作 A/B を使う。A を編集して保存し、新しいプロセスで A を開いてから同じプロセスで B → A を開く。画面のボタン名、2つの作業パスと保存内容、両原本のバイトを確認する。拡張キー版を使う時だけ `--expanded-keys --finder-sibling` を指定する。通常の起動引数や合成通知、パッケージ版の open -a はどれも Finder のクリック実績には含めない。

## 署名済み候補での観測手順

既存の承認済み使い捨て GitHub hosted Mac に限定する。通常の CI に署名情報や画面操作権限を追加しない。実際に Finder を操作できる環境がない段階は未検証のままとする。個人端末では実行しない。検査コードはアプリを登録せず、関連付けの変更、画面取得、入力注入もしない。

1. 隔離した同一チェックアウトで `node scripts/macos/finder-candidate.mjs prepare`、次に `node scripts/macos/finder-candidate.mjs before`。新規の RUNNER_TEMP/finder-trial に合成 A/B と candidate.json が生成される。既存の同名フォルダーは使わない。
2. 承認済みの署名環境でのみ、通常の macOS パッケージ工程に `--config "$RUNNER_TEMP/finder-trial/candidate.json" --publish never` を指定する。候補は output 配下。署名後の変更、配布、既存アプリの入替は禁止。通常の署名・公証検査は別途必要。
3. 以後の観測コマンドは `node scripts/macos/finder-candidate.mjs STEP MODE "$APP"`。APP は生成した .app の絶対パス。MODE は一回だけの選択なら once、文書個別なら individual で、別の使い捨て環境で各経路を試す。STEP を discovery とし、両方の既定維持と候補一覧の listed を記録。false は候補掲載未達。true でも Finder の通常メニューに実際に表示されることを別途確認する。
4. once は毎回 Finder の通常リストから明示選択する。「その他」への迂回は別記する。individual は検査者が合成 A だけを「情報を見る」で指定し、種類全体には適用しない。実際にダブルクリックする。B には触れない。ユーザーの選択を自動化しない。
5. 各段階で開いたコード窓が一つだけであること、直前の名前が表示されることを目視し、次の名前に変更して「保存」する。対応する STEP を実行する。

| STEP | 開く直前 | 表示する先頭ボタン | 保存名 |
| --- | --- | --- | --- |
| cold | 製品未起動 | Same name | Finder cold A |
| warm | コード窓だけ閉じた後 | Finder cold A | Finder warm A |
| restart | 製品終了後 | Finder warm A | Finder restart A |

署名・バンドル ID、実行ファイル・Info.plist・app.asar の合算指紋、起動 PID、両原本、既定、原本に対応した作業ファイルを照合する。同じ PID や前回の保存ファイルだけでは通らない。観測成功だけではクリック経路や画面表示を証明できないため、検査者の実操作記録も必要。異なる版の結果は流用しない。検査ディレクトリやパスを外部に送らない。
