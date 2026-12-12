# Sportscode の文書を開く

| 元文書 | 読み取りと操作の範囲 | 作業を保存する場所 |
| --- | --- | --- |
| .CWcode2SC | ファイルメニューと OS の「開く」から同じ処理で対応する配置、キー、コード・ラベルを読み込む。リンクや時間設定などの実行制限はボタンごとに表示する。 | 通常の保存はアプリのユーザーデータ内。次回も同じ場所の同一内容の原本を開く。持ち運ぶ場合は別名保存で .stcw を選ぶ。 |
| .SCVideo | 「パッケージを開く」でフォルダを選ぶ。タイムライン1件と開始位置0秒の連続したローカル映像1本（ミュートなし）なら、そのまま再生・編集できる。複数構成や参照切れは選択画面で確認する。 | 単一構成の初回は映像を含む作業パッケージを端末内に作る。同じ場所の同じ元パッケージを開くと保存した編集を再開できる。[作業先と元ファイルの関係](package-compatibility.md#sportscode-scvideo-を開く) |
| .SCpkg | 対応する XML と選んだ映像を取り込む。拡張子だけでは内容を判別できない。 | .stpkg への取り込み。#401 のウィザードへの転送だけでは直接開きにはならない。 |
| .SCTimeline / .TLCodes | 確認済み内部構造のタイムライン／コードを使用する。他のファイル構造の互換は未確認。 | 取込先の試合。単独文書として直接保存する機能は未確認。 |
| .SCPlaylist | 参照型／映像同梱型および Sorter / Organizer の構造に依存する。純正参照型・独立型コンテナの読込は未対応。 | 純正への書き戻しは未確認。 |
| Sportscode XML | 既存のインポートとエクスポート。 | 明示的に指定した出力先。 |

コードウィンドウの作業保存は元のファイルの場所と内容に対応する。改名・移動した .CWcode2SC や別の Mac で開く .CWcode2SC は新しい作業になる。以前の編集を引き継ぐ場合は、移動前に作業文書を .stcw として別名保存し、それを開く。内容が変更された原本は別の版として開き、以前の作業文書を保持する。ユーザーデータを削除する前や別の端末へ移るときは、必要な作業文書を別名保存する。通常の保存で純正ファイルに書き戻す機能は提供していない。

Hudl の公式資料では複数の Timeline と、映像への参照を持つ Playlist・映像同梱の Playlist が区別されている。[Hudl Sportscode リリースノート](https://www.hudl.com/releases/sportscode)・[Reference と Standalone の違い](https://support.hudl.com/s/article/Convert-a-Reference-Playlist-as-a-Standalone?language=en_US)

## Mac の文書型と確認範囲

許可を得て Mac 上にある .CWcode2SC ファイル25件の型メタデータを照合した。Spotlight の型は全件が動的識別子 dyn.ah62d4rv4ge80g75dr7wgnqxxqq で、代表1件の URL の contentType と拡張子からの型も一致した。その環境の既定は Hudl Sportscode 12.10.0。同アプリは CWcode2SC を拡張子で宣言し、役割は Editor、順位は Alternate で、該当する固定の型識別子を宣言していなかった。

最初の試験では Viewer / None で既定は維持されたが、使い捨て Mac の候補一覧に掲載されなかった。Viewer / Alternate は候補に載った一方、未割当の既定がアプリに変わった。製品案は安全側の Viewer / None に戻し、両条件を満たすまで Finder のリリースを保留する。実測された動的識別子を固定値として埋め込まず、新しい型の所有権を登録しない。Apple は None を自動選択の対象外、ドロップの受入対象と説明している。Finder で選べることはこの文言だけでは確定できない。このため、OS の候補一覧、登録前後の既定、署名版への文書受渡しを別々に検査する。[Apple の型宣言と順位](https://developer.apple.com/library/archive/documentation/General/Reference/InfoPlistKeyReference/Articles/CoreFoundationKeys.html)・[候補を返す NSWorkspace API](https://developer.apple.com/documentation/appkit/nsworkspace/urlsforapplications(toopen:)-ualk)

Finder の「このアプリケーションで開く」と、情報ウィンドウから利用者が既定を選ぶ操作は別の確認項目。署名候補での実際のメニュー選択と、使い捨てファイルだけに既定を指定したダブルクリックは手動検証待ち。[Apple の Finder での選択手順](https://support.apple.com/guide/mac-help/mh35597/mac)

[None の候補・既定照合](https://github.com/Kou-ISK/sportaglytics/actions/runs/48793877150/job/150013773674)・[Alternate の候補・既定照合](https://github.com/Kou-ISK/sportaglytics/actions/runs/48794229055/job/150015024360)

使い捨て Mac の合成 bplist でも拡張子と実ファイルから判定した型が一致した。Finder の実行、アクセシビリティ API と入力イベント配送の既存権限を確認できた。Viewer / None は未割当を維持し、OS の通常候補には現れなかった。[リモート Mac の実測](https://github.com/Kou-ISK/sportaglytics/actions/runs/48816157670/job/150092297753)
