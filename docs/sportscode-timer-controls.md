# 純正リンクと映像時刻を切り分ける対照試験

この手順は、記録の起動・終了が合わないときに、ボタンの接続、記録時計、映像の配置のどこまでを比較できるか確かめるためのものです。記録時間は合成試験用です。製品のキーや判定規則には使いません。

## 何を根拠にするか

| 対象 | 公開された説明 | ファイルでの確認状況 |
| --- | --- | --- |
| 起動と停止 | [起動](https://support.hudl.com/s/article/create-an-activation-link-sportscode)と[停止](https://support.hudl.com/s/article/create-a-deactivation-link-sportscode)は異なる接続。[タイマーの例](https://support.hudl.com/s/article/run-timer-count-instances)にはコードからの起動と、別々のアクションからの起動・停止がある | [旧公開標本の照合記録](sportscode-acceptance.md#公開図と保存された個別辺の再照合)では緑の矢印17本の保存上の向きと種類を照合できた。同じ世代の無接続対照、現行の世代識別子、停止と Toggle の保存値は確定していない |
| Action Toggle | [ボタンの種類](https://support.hudl.com/s/article/button-types-sportscode)では操作元の状態が影響する。[複数のボタンを介する例](https://support.hudl.com/s/article/links-code-action-buttons)もある | 操作元の上下状態、押す回数、対象の記録状態を分ける。単一の辺の有無から連鎖や再押下の順序を決めない |
| パッケージ | [映像の取り込み](https://support.hudl.com/s/article/import-a-video-file-sportscode)と[複数のタイムラインの結合](https://support.hudl.com/s/article/combine-multiple-movie-packages-with-combine-timelines-sportscode)は別操作 | 複数タイムラインを保持して切り替える操作は結合に相当しない。ファイル名・列挙順から映像の連結順を決めない |

## 端末内で比較する手順

許可済みの合成記録がある場合に限り、同じ作成版・最終保存版の、接続なしの対照と、1接続だけ変えたコピーを使います。4個の合成 ID は C1・C2（コード）、T1・T2（アクション）です。これは試験の役割を区別するための約束です。保存された型を証明するものではありません。

```sh
python3 scripts/inspect-sportscode-window.py baseline.CWcode2SC \
  --compare-with single.CWcode2SC --probe-timer-link "$SAVE_VERSION"
```

保存版は申告値です。アーカイブの参照番号が変わっても ID で照合し、向きは保存順のまま読みます。ボタンの種類や停止前ラベル設定が同時に変わった場合は比較をやり直します。スクリプト付きや比較不能な入力は対照に使いません。成功しても `behaviorVerified` は false のままです。元データ、ボタン名、キー、スクリプトを共有する必要はありません。

## 通常の「開く」からの受入条件

1. 作成版・最終保存版・読込版を別々に記録。合成の無接続版と C1→C2、T1→C2、T2→C2 の3つのコピーをそれぞれ直接開く。各コピーを初期状態からクリック、ファイルに保存したキーの順で独立に試す。同名で ID の違う過去の記録 [1, 2] は固定する。
2. 前後に余白のない条件で C1 または T1 による開始を4秒、C2 の手動終了を7秒とする。T2 による終了は C2 を4秒で手動開始し、T2 を7秒で操作する。C2 の [4, 7] が1件、T1/T2 自身の記録は0件、対照の [1, 2] は不変。無接続、逆向き、対象が既に記録中または停止中の条件を分ける。再押下とスクリプト併用は別々に比較する。
3. 録画済み映像と収録中の追いかけは再生位置、明示した Capture は収録位置で試す。両位置が違う状態で開始・終了の時刻を照合する。元のバイト、作業コピーの再起動後の ID・時刻・件数、別試合に記録がないことを確認する。未知の接続は両端を停止したままにし、無関係の対応ボタンだけが動くことを確認する。
4. 合成映像の2アングル・2タイムラインで片方だけ同名の行を更新し、切替、シーク、保存、再起動後も他方が不変か照合する。次の差分は副アングルのみミュート、開始位置が0以外、分割映像の順に1条件ずつ追加する。ミュートは個別の識別音で再生と書き出しを別々に測る。現在は音声を引き継げない場合の明示確認を維持し、分割や開始位置の単位が不明なら自動連結・補正を行わない。

現状の合格範囲は [受入表](sportscode-acceptance.md) に記載しています。上の3種類の純正リンクを読み取って実際に動かす試験は未実施です。合成の記録処理、公開標本の構造、現行版の動作比較は別々に判定します。

## 未解明の接続が記録に混入しないことを確認する

`electron/src/testing/timer-controls.synthetic.json` は本リポジトリの試験用に Python 標準ライブラリだけで生成した5件の合成アーカイブです。外部の文書・映像は含みません。生成元は `scripts/tests/inspect-sportscode-window.py` の `runtime_timer_controls`、JSON の SHA-256 は `5562736c11e986ec51be290efe25c7a0abe5b57f445723a47c8598975689d445` です。T1・T2 は不明な種別の対照で、571 を Action Toggle の番号とはみなしません。

1. `python3 scripts/tests/inspect-sportscode-window.py` で全件の保存構造を生成元と比較し、無接続との比較で4ボタンの値が同じことを確認します。
2. `pnpm exec vitest run src/features/videoPlayer/components/Controls/hooks/nativeTimerControls.test.tsx` で同じバイト列を製品のデコーダーに渡します。全4ボタンを同名にし、無接続では C1・C2、T1→C2・T2→C2・C2→T2 では C1 だけが操作可能で、C1→C2 では全ボタンを止めたままにします。未対応ボタンのクリック・割当キー・遅れて届く操作命令で同名の記録が変わらないことを検査します。C1 はクリックで開始して割当キーで終了し、再生位置では4〜7秒、収録時計では44〜47秒になります。

この検査は合成のウィンドウ間通信と時計を使い、保存要求の引数までを確認します。実録画、ディスクへの保存、OS での起動、純正アプリでのリンク効果は上記の別の試験で確認します。
