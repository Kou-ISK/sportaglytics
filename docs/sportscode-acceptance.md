# Sportscode 互換の受入条件

対象ファイルを渡したときの挙動と、Sportaglytics が保存したコピーの挙動を別々に記録する。PR では、アプリ版、OS、入口、用いた合成データ、期待値、実測値、原本の変更有無を残す。Hudl で作ったファイルの確認は許可された Mac 上で行い、私物のテンプレート・映像はそこに置いたままにする。

| 入口 | 現在の実装・検証単位 | 次の実物検証 |
| --- | --- | --- |
| Code Window → 開く → 純正 .CWcode2SC | 元のボタン ID を表示名から独立させ、編集コピーで配置・色・フォント・重なりを保持。A/B を参照する改名、ローカルのコード・グループ付きラベルを記録し、別名保存・終了・再開する。#424 の回帰試験と #425 のリンク端点・方向の表示を参照。 | Hudl で異なる ID に同じ表示名を付け、重なるボタン・矢印を配置する。19原本で m_hotkey → m_keyEvent と m_showHotkey が独立し、割当ありは表示88・非表示35だった。#432 は合成データで「割当あり・表示」「割当あり・非表示」「未割当・表示」の3ケースを保存し再開した。配列を替え、同じ物理キーから異なる文字を入力する試験で発火規則を確認する。未対応スクリプトには理由を表示する。 |
| 起動 → .SCVideo | タイムラインを明示選択。各アングルに開始位置0の連続映像1本が宣言された場合に取り込み、シーク・終了・再開を検査する。複数保持を選ぶ #429 は別々のタイムライン文書を保存し、切替前の編集を確定して再開できる。#433 は角度ごとの音声設定で true・false・指定なしを区別して保存し、ミュートが指定された角度を取込前に表示する。 | 合成 .SCVideo の2タイムライン切替とコールド再開は #429 で検証済み。同一場面 ID を含む Hudl 側の2タイムラインでも各文書の独立性を照合する。音と映像の識別用に各アングルに異なる音と時刻を入れる。分割境界の直前・境界・直後、0以外の開始位置、無音設定を通常再生・シーク・再開・書き出しで照合する。 |
| .SCpkg／単体 .SCTimeline／.TLCodes | .SCpkg は対応する XML と選択した素材を使う。#426 は確認済み構造の単体 .SCTimeline と利用者が選んだ映像を変換。.TLCodes は確認済み世代の XML plist に限定する。 | 参照素材を別の場所に置き、同名で長さが等しい別映像も用意する。キャンセル時はコピーを作らず、明示選択した映像が再開後も使われることを確認する。未確認の世代・描画・時刻の意味を推定しない。 |
| .SCPlaylist | Sportaglytics のプレイリスト文書で再開・編集・書き出しを検査。純正参照型／独立型のコンテナ読込は未確認。 | 同じ合成2クリップとスライドを参照型・独立型で保存し、映像を移動した場合も検査する。参照先と同梱素材、順序、開始終了、ノート、スライド、音声を照合し、コピーを再開する。 |
| Code Window → レポート、Matrix、Find | #427 の対象は選択したパッケージの1タイムライン。コード行を分母、グループ付き複数ラベルの AND を分子にする。該当映像を再生し同じ場面をプレイリストに送る。 | ラインアウト10件中、指定2条件の両方に該当する5件を用意する。別グループの同名ラベル、条件片方だけの場面を除外し、結果の件数・ID・時刻を照合する。#427 の合成データで5/10件を確認。#434 の Find は2ページ目から全120件、#436 の Matrix はグループ付き行から10件を .stpl に保存して場面IDと時間を照合した。複数ソースの Report、ネイティブの計算スクリプト実行は別々に検証する。 |
| プレイリスト → Organizer／Sorter → 書き出し | 合成素材でシーク、並べ替え、スライド、行単位・全体の MP4 を検査する。#422 は Sportaglytics の Organizer の現在行名を使用する。 | 行の移動・改名と元タイムラインの改名を分けて操作し、プレビューと書き出しの画素を照合する。Sportaglytics の合成映像を実際に書き出した #431 では、元行だけの改名は文字の差0画素、Organizer 行だけの改名は30画素。下記の手順で Hudl 側の挙動を判定する。 |

チーム名は任意である。A/B は合成例の参照先で、パッケージの必須項目や固定された二つのチームを意味しない。

## 映像が欠落した試合の移行

同じ映像に複数タイムラインを使う運用を対象とする。[Hudl のタイムライン間の行コピー](https://support.hudl.com/s/article/copy-rows-between-timelines-same-video?language=en_US)

1. 合成の `.SCVideo` から最初に開くタイムラインを選ぶ。別映像を選ぶ操作を取り消し、保存先に何も作られていないことを確かめる。
2. 全タイムラインの保持を選び、同名・同じ尺で内容の違う2本のうち指定した映像を使う。コピーされた映像のバイト、両文書の行・色・区間・ラベル・ノート、重複する元の場面 ID の分離を照合する。
3. コピーで別タイムラインへ切り替え、アプリを終了する。選んだ映像の元パスを切り離してコピーを開き、同じタイムラインが選ばれて実映像を再生できることと、元の両文書が変わっていないことを確かめる。

この試験は、既に観測した JSON 構造を合成して行う。純正ファイルの世代、分割・オフセット、純正プレイリストの交換は個別に照合する。コード付けは[ユーザー定義キーの検証表](native-recording-shortcuts.md)と[コードウィンドウの設定](code-window-settings.md)を参照。

## 純正プレイリストの世代と素材の所在

Hudl は 12.57.0 で Sorter／Organizer の保存モデルを更新しました。12.57.0 以降で新規作成したプレイリストは、それ以前の Sportscode では開けません。また、参照型は元のタイムラインの映像にリンクし、独立型はパッケージに映像を含められます。参照型から独立型にする場合は別名で保存できます。[Hudl の 12.57.0／12.58.0 変更履歴](https://www.hudl.com/releases/sportscode)・[参照型から独立型への変換](https://support.hudl.com/s/article/Convert-a-Reference-Playlist-as-a-Standalone?language=en_US)

| 純正ファイルの作成版 | 参照型で確認すること | 独立型で確認すること |
| --- | --- | --- |
| 12.57.0 より前 | 元の合成素材がある状態で開き、所在が変わった場合の挙動を記録する。 | 元の素材を含まない別の作業場所で開き、2クリップとスライドを再生する。 |
| 12.57.0 以降 | 同じ内容を新規作成して、参照先・並び・行名・クリップ時間を記録する。 | 別名の独立型を保存し、パッケージだけで再生・保存再開できるかを確認する。 |

各欄は純正実物による検査待ちです。手元にある版で、色と時刻を見分けられる合成動画、2行・2クリップ・1スライドを使い、アプリの版、元の所在、内蔵素材の有無、順序、開始／終了、ノートを控えます。参照元の移動は使い捨ての合成コピーに限定します。Sportaglytics の `.stpl` 回帰や Hudl の公開手順だけからは、純正 `.SCPlaylist` 内部の配置・キー名・時間単位を決定できません。

## オーバーレイの行名を判定する手順

Hudl の手順では Organizer でインスタンステキストを表示し、対象を選んで映像を書き出す。公式変更履歴には Organizer が元のタイムラインの行名と番号を表示するという記録がある。行名を変更・移動した後に書き出す MP4 の表示元までは、これらの記述から特定できない。[Hudl の書き出し手順](https://support.hudl.com/s/article/export-video-from-a-playlist-with-effects-slides-and-instance-text-sportscode)・[Hudl の変更履歴](https://www.hudl.com/releases/sportscode)

1. 合成映像1本に行 SOURCE と単一の場面を作り、Organizer の行 TARGET に入れる。元行名と Organizer 行名が同じ対照例も用意する。
2. インスタンステキストのうち行名を有効にする。元タイムライン、Organizer 内、再生プレビューの各表示を記録する。
3. 行単位と全体を書き出し、同じ場面の同じ時刻の画素を読む。元行だけ変更、Organizer 行だけ変更の順に1条件ずつ再試行する。
4. Hudl のビルド、設定、出力別の表示文字と採取時刻を Mac に残す。Sportaglytics の合成 E2E 結果は比較欄に記録する。

## 公式仕様と照合する入口

- Hudl のタイムライン選択と切替。[Change Timelines within a Package](https://support.hudl.com/s/article/change-timelines-within-a-package-sportscode)
- Code Mode での記録と Report Mode のデータソース。[Code Mode](https://support.hudl.com/s/article/code-mode-sportscode)・[Code Window Modes](https://support.hudl.com/s/article/code-window-modes-sportscode)
- Matrix と Find の対象ソース・結果の受け渡し。[Use the Matrix](https://support.hudl.com/s/article/use-the-matrix-basics-sportscode)・[Find の結果を送る](https://support.hudl.com/s/article/send-instances-playlist-fw-sportscode)

- キー割当と Label Mode。Hudl の説明では C と Shift+C を個別に割り当てられる。Label Mode では選択済みの場面にラベルを付ける。#432 は通常記録と Label Mode を別々に操作した。キーボード配列を実際に切り替えた場合の規則と OS 日本語 IME の実入力は Mac 内で確認する。[ボタンのホットキー](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US)・[Label Mode](https://support.hudl.com/s/article/label-mode-sportscode?language=en_US)
- Hudl のプレイリスト書き出しには全角度・表示中・既定の選択がある。元ファイルのストリーム開始値の単位、各角度のミュートが書き出した音声へどう反映されるかは、識別音を付けた2本を使って実物で確認する。[プレイリストの書き出し](https://support.hudl.com/s/article/export-video-from-a-playlist-sportscode?language=en_US)
