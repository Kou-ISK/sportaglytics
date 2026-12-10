# Code Window Report で試合をまたいで分析できる範囲

2026年12月10日。Sportaglytics の確認対象は develop の `3b3a0e2c4f0694c89ad6cc699b1073fb042c3903`。比較には公式資料、ソース、合成試合の実アプリ回帰を用いた。

**現状では、集計条件を選んだ後の「数字を見る → 根拠場面を再生 → 同じ場面をプレイリストに保存」は使える。** 一方、「試合Aで定義した分子・分母をテンプレートに保存し、試合Bの対象タイムラインへ適用する」という前半は、Code Window Report として未成立。現在の Code Window の「成功率レポート」は、同じ試合の分析ウィンドウを開く入口である。[ツールバー](https://github.com/Kou-ISK/sportaglytics/blob/3b3a0e2c4f0694c89ad6cc699b1073fb042c3903/src/features/videoPlayer/app/CodingPanelWindowToolbar.tsx#L97)・[分析ウィンドウへの転送](https://github.com/Kou-ISK/sportaglytics/blob/3b3a0e2c4f0694c89ad6cc699b1073fb042c3903/electron/src/codingPanelWindow.ts#L142)

| 利用者の操作 | 現行 Sportaglytics でできること | Code Window Report で残る確認・実装 |
| --- | --- | --- |
| 同じテンプレートを別試合で開く | コードウィンドウの作業ファイルを保存して開ける。成功率画面の行、条件、対象結果、成功結果は画面内の状態として保持する。 | レポートの計算条件をテンプレートと一緒に保存し、新しいプロセスで試合Bに再適用する。一般の純正集計スクリプトの読解・実行も未確認。 |
| 対象タイムラインを選ぶ | 試合の映像画面で表示タイムラインを切り替えられる。成功率画面は開いているタイムラインを入力にする。 | レポート内で対象を明示する。切替後の件数・再生・送信先がすべて新しい対象になることを確認する。他試合、フォルダ、複数タイムライン、データベースの指定は別の対応範囲。 |
| 分子・分母を確認する | 行全件＋グループと値のAND条件、または指定した結果だけを分母にし、その中の指定結果を成功にする集計がある。分母0件と成功0件を区別する。 | 同じ条件をテンプレートから復元し、試合Bにない行・ラベルを示す。別試合の古い値や「該当なし」を誤って0%と表示しない。 |
| クリックして根拠場面を再生する | 「該当クリップを再生」で分子に入った場面を再生する。 | Code Window 上の数値・チャート・スクリプト付きボタン自体から再生する経路、および分母に入った全場面を確認する経路は別途検証が必要。 |
| プレイリストへ送る | 「該当クリップをプレイリストに追加」で、分子の場面をその区間で渡せる。 | テンプレートを別試合で開いた後も、再生した場面のID・時刻・素材と保存した項目が一致することを通しで確認する。 |

集計条件と再生・送信は同じ場面集合を参照する。合成ラインアウトは2条件を同時に満たす **5/10 = 50%**。合成スクラムは10場面中、勝ち・相手反則・負け・自チーム反則の4場面だけを対象とし、勝ちと相手反則の **2/4 = 50%**。後者では同じ2場面の保存IDと区間を検査し、0/4と分母0件も区別する。これらは Sportaglytics の実アプリ試験で、Hudl 固有の語彙を仮定しない。[集計・再生・送信実装](https://github.com/Kou-ISK/sportaglytics/blob/3b3a0e2c4f0694c89ad6cc699b1073fb042c3903/src/features/videoPlayer/components/Analytics/AnalysisPanel/components/LabelRateReport.tsx#L83)・[ラインアウト試験](https://github.com/Kou-ISK/sportaglytics/blob/3b3a0e2c4f0694c89ad6cc699b1073fb042c3903/scripts/e2e-label-rate-report.mjs)・[スクラム試験](https://github.com/Kou-ISK/sportaglytics/blob/3b3a0e2c4f0694c89ad6cc699b1073fb042c3903/scripts/e2e-scrum-rate-report.mjs)

## Hudl との対応

- **Report Mode** は指定したタイムラインやデータベース等を入力にして、コード済み場面からの出力を表示する。Hudl Replay の資料にはレポートのボタンから場面を再生してプレイリストに入れる例がある。これは Replay の実例で、デスクトップの全操作やスクリプト互換の証明には用いていない。[Code Window Modes](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US)・[Replay での場面再生と追加](https://support.hudl.com/s/article/live-output-reports-hudl-replay-replay?language=en_US)
- **Matrix** はクロス集計から該当場面を確認する入口。**Statistical Window** は定型集計を表として再利用する独立ウィンドウで、12.93.0 のリリースノートにも文書を再度開く際の修正がある。Sportaglytics の独立分析画面、既製メトリクス、`.stad` 読み込み、PDF/PNG、⌘⇧A は維持する。両製品の分析文書のファイル互換は未確認。[Hudl Matrix](https://support.hudl.com/s/article/use-the-matrix-basics-sportscode?language=en_US)・[Statistical Window の公式説明](https://www.hudl.com/blog/key-updates-announced-in-hudl-sportscode)・[12.93.0 リリースノート](https://www.hudl.com/releases/sportscode)
- **Find** は今回、現在表示中のタイムラインに対する場面検索の入口を整理した。ツールバーの Saved Searches、Quick Find のコード／ラベル／グループ候補の絞り込み、Advanced Find の論理条件はそれぞれ別の機能である。[Find の公式手順](https://support.hudl.com/s/article/use-the-find-window-sportscode?language=en_US)・[Quick Find と Saved Searches の更新](https://www.hudl.com/releases/sportscode)・[Advanced Find](https://www.hudl.com/blog/key-updates-announced-in-hudl-sportscode)

## 設計を決める前の受入例

試合Aで行・ラベル・分母条件を定義したテンプレートを閉じ、別プロセスで試合Bとともに開く。試合Bには名前が共通で場面ID・時刻が異なる2本のタイムラインを用意する。対象を切り替え、分子と分母の件数、再生したIDと区間、保存済みプレイリストのIDと区間を各タイムラインの期待値と突き合わせる。欠けたラベル、分母0件、成功0件、未対応命令も別々に表示できることを確認する。ここまで通れば、成功率を普段の Code Window から運用できるかを判断できる。

この比較で分析画面の統合や廃止は決定していない。タイムラインの編集・トラック・再生、他画面の独自機能を維持する。

## 実装する最初の単位と受入基準

Code Window に Report モードを用意し、定義と配置は Sportaglytics の .stcw に保存する。既存のコード／ラベルを含む文書にも追加でき、レポートだけの文書も扱う。通常のコード・ラベル・編集面に配置パレットを常設しない。Report 表示中は記録キーとコーディング操作を無効にする。テンプレートには結果・場面ID・映像パス・試合IDを保存しない。純正 .CWcode2SC のスクリプトとは別の文書表現を使う。[Hudl 機能比較](https://www.hudl.com/products/sportscode/tiers)・[Code Window Modes](https://support.hudl.com/s/article/code-window-modes-sportscode)・[Chart と Action ボタン](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)

| 機能 | 位置付け | 初回または後続の判定 |
| --- | --- | --- |
| ラインアウト／スクラム成功率 | 初回の Report テンプレート | 同梱例を選択し、コピーに行・グループ＋値・集計条件・配置を保存。別試合で同じ定義を再評価。数値を選ぶと分子または分母の場面が再生・送信される。 |
| ダッシュボードの件数・時間・割合・差分比較 | 一般化は後続 | 初回は成功率とその件数。時間、別系列との比較、計算モードごとの分母を個別に照合する。 |
| 複数系列、棒・積み上げ・円、推移 | 後続 | 系列と集計軸、時刻、チャート要素から参照する場面の契約が必要。 |
| ポゼッション／モメンタム | 現行分析に維持 | 時間・チームの扱い、既存アルゴリズムの入力、区間と根拠場面の対応を別途定義する。 |
| Matrix | 現行に維持 | 行列とセルの選択・再生・送信がある。初回の率カードで置換しない。 |
| Statistical Window、.stad、既製メトリクス、PDF/PNG、⌘⇧A | 現行に維持 | ファイル読込、複製、出力とショートカットを保護する。 |

1. 新規作成時のみ標準例を提示する。編集・保存先はユーザーが選んだ複製。既存ファイルは従来の入口で開き、新フィールドがない .stcw と純正取込を回帰する。
2. 入力は1パッケージの選択中タイムライン。対象名を表示し、切替や切断で古い数値・場面ID・操作を失効させる。試合Bで語彙が足りなければ未割当とし、別名を明示的に対応付ける。チーム名は任意。
3. 行全件では選んだ成功条件をすべて持つ場面を数える。結果限定では分母候補のいずれかを持つ場面に限定し、成功候補いずれかを持つ場面を分子にする。各場面は一意。グループの異なる同名ラベル、重複ラベル、元の順序・区間を保持する。
4. 未設定／未割当、分母0件、成功0件を区別する。10件中5件、10件中2/4、0/4、0/0を同じ入力で現行分析と照合。分母・分子の条件と件数を確認し、それぞれ送ったプレイリストを保存しID・時刻を比較する。
5. 別プロセスでコピーを再度開く。別試合に同名と別名の行・ラベルを用意し、再割当の前後、タイムライン切替後の再生・送信、原本のバイトが不変であることを検査する。

クロス集計は既存 Matrix が担当する。タイムラインから表示中の Matrix を直接開く入口、行・ラベル・交点の再生、場面ID・時刻を保つプレイリスト追加は独立した変更で検証する。Report テンプレートに汎用クロス集計器を追加しない。[現行 Matrix の基本操作](https://support.hudl.com/s/article/use-the-matrix-basics-sportscode?language=en_US)・[旧版マニュアル p.60](https://static.hudl.com/craft/SportsCodeManual-2.pdf#page=60)

明示的に確定した行と「グループ＋値」の対応は保存できる。スクラムで勝ち・負けを結果とし、勝ちを成功と確定したテンプレートを負け L のみの試合で開けば 0/1、分母は L のみとなる。他行で勝ちが出現しても両集合は同一。未確定の場合は対象行の語彙だけを調べる。別行の出現を対応の根拠に使わない。対応の根拠がない場合、宣言済みの空行、入力未設定は個別の状態とする。
## 同梱テンプレートを使う

試合を開き、「ファイル → 新規 → Report テンプレートから…」でラインアウトまたはスクラムを選び、自分の .stcw として保存する。コピーが Code Window の Report モードで開く。「割当を編集」で実際の行名とラベルのグループ・値を選び、集計名、順番、幅を保存する。通常の Code Window にも Report モードから集計を追加できる。

対象タイムラインは Report 内で指定できる。試合や表示タイムラインが替わったら現在のソースを取り直す。数値をクリックすると分子の場面を再生する。分母を確認するには「分母」を選び、「選んだ場面を再生」または「プレイリストに追加」を押す。別試合で名称が一致しない条件は未割当と表示する。集計カードの保存先は作業用 .stcw で、Report 内で対象を切り替える操作は試合ファイルに書き込まない。

既存の .stcw はそのまま開ける。Report を追加した文書は定義と配置を保存する形式 v5 を使う。この2つの例は Sportaglytics 用で、純正 Code Window の Report スクリプトを実行する機能は別の互換範囲になる。集合と場面の原本はタイムラインにあり、テンプレートに試合情報を埋め込まない。
