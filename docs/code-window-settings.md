# コードウィンドウ編集機能 実装ドキュメント

### 編集でコードを連動させる

編集モードで自分で作成したコードをダブルクリックし、ボタン Inspector の「リンク設定」を開きます。「リンク先コード」と「追加する動作」を選び「追加」を押します。起動・停止では、ここで選んだ相手が操作されます。排他は双方向です。変更や解除は作成時の起点側で行います。相手の名前を押すと相手の設定へ移れます。同じ行を同時に開始する組み合わせは登録できません。チーム名などが実行時に同じ行に変わった場合も記録を開始しません。

「ボタンを検索・置換」の「リンクと状態参照」で両端の名前や動作を検索できます。編集ツールバーの鎖アイコンで、全リンク、選択したボタンに接続する線だけ、非表示の順に切り替えます。この絞り込みは編集画面専用で、保存した動作を変更しません。原本の数値リンクは保存された参照順と値の確認だけが可能で、動作の割り当てには使いません。

ドラッグで設定する場合は、作成したコードの中央から相手へドラッグします。Windows の場合は Option の位置で Alt を使います。

| 押したままドラッグするキー | 動作 |
| --- | --- |
| Control＋Option | 緑の実線。起点を開始すると相手も同じ時刻に開始します。起点だけを終了しても相手は続きます。 |
| Control＋Shift | 赤い矢印。起点を開始した時点で、記録中の相手を終了します。 |
| Control | 紫の線。コード同士で一方を開始すると他方が終了します。 |

たとえば A から B へ開始、C から B へ停止を設定して別名保存します。開き直してコードモードで A、A、C と操作すると、B は最初の A から C までです。B の先取りと終了後の秒数が独立して反映されます。割当キーとクリックは共通です。収録中にコードを含む作業文書を開くと、初期状態では再生位置に記録します。「Capture（収録時刻で記録）」を自分で選ぶと収録時計に切り替わります。記録中には切り替えられません。ドラッグ途中の Escape は取り消し、編集後の元に戻す・やり直しも使えます。

- 開始の起点は手動、受け手は手動または時間指定のシングルクリックです。受け手が記録中なら区間を延ばさずに維持します。起点から複数の相手に開始できます。開始の連鎖、循環、同じ行を複数のボタンが同時に記録する場合、実行順が未確定な複合リンクは対象外です。連動するコード自身にスクリプトを持たせず、別のラベルから宣言 ID で状態を参照できます。
- 局面の切替を残すには、先に二つの手動コードから同じ固定長コードへ開始リンクを張り、手動コード同士に排他を設定します。局面ごとに別のラベルを作り、まず固定長コードとの排他で付け先を限定し、次に手動コードからそのラベルへ開始リンクを張ります。ラベル値は固定か、開始元の一意な宣言 ID を読む `RENAME #"phaseA"` を指定できます。切替時に前の固定長区間が続いている場合は元の局面を維持して警告します。区間終了後に切り替えてください。
- Inactive に次の2行を指定すると、Attack 行で二つの組が同じ場面にそろう件数を表示します。ボタン自体は記録しません。Report の「場面を再生」で対象映像を確認できます。

  ```text
  $n = COUNT "Place":"Zone 1" AND "Time":"First Half" WHERE ROW = "Attack"
  SHOW $n
  ```

- この開始リンクを使う文書は STCW v7 以降になります。旧版では開けません。従来の Option＋右ドラッグによるコードの区間コピーは緑の破線です。ファイルを開き直しても自動変換しません。純正由来のボタンにこれらのリンクを追加して保存値を読み替えることはありません。
- [Hudl のキー操作](https://support.hudl.com/s/article/keyboard-shortcuts-sportscode)と[2020年講習資料の PDF 5ページ](https://hudl-content.s3.amazonaws.com/craft/intensive-course-digital-workbook-PRO.pdf?mtime=20200322101530#page=5)を参照。ファイル上の start は Sportaglytics の保存表現です。

### Sportscode 原本を開く

1. **ファイル → 開く → ファイル…** で .CWcode2SC を選びます。コードウィンドウ専用の「開く」と OS から渡された「このアプリケーションで開く」でも同じ作業文書が開きます。同じ試合で編集中の原本を選び直すと、保存前の変更を保ったままコードウィンドウに戻れます。
2. **保存**でアプリ内の作業文書に編集を保存します。再起動後も同じ場所の同じ原本を開くと編集結果が戻ります。持ち運ぶときは **別名保存** で .stcw を指定します。
3. 編集モードでは、原本のボタン名（空欄・同名を含む）、配置、スクリプト用のID・原文を編集できます。コードモードで、対応するコード・ラベルボタンをクリックして記録できます。キーが未割当でもクリックでき、元の割当がある場合は対応するキーでも操作できます。未解釈の命令、記録時間、リンクがあるボタンは理由を確認してください。
4. 編集画面のリンク表示を有効にすると、原本の両端を確認できるリンクを破線の矢印で表示します。矢印は保存された向きと現在の配置を示します。記録操作を発火するリンクは、コピーの編集画面で別途設定できます。表示名とリンクの宛先は別で、同名ボタンを統合しません。矩形がない、幅・高さがゼロ、あるいは極端に大きい場合は補助列に置き、負の開始座標は全体を平行移動します。負の幅・高さなど不正な矩形を含む原本は取り込みません。原本の矩形がある場合は元値も保存します。キャンバスとボタンの単色背景・枠色と幅・ボタンの不透明度・名前の文字色、書体名、文字サイズ、下線、折り返しと表示有無を引き継ぎます。書体は端末にインストール済みの個別書体名（PostScript名を含む）を優先し、なければ代替します。書体ファイルの取得や配布は行いません。原本の「Show Identifiers」がオンの場合、対応するコード・ラベルの種別マークを表示します。元ファイル内の対応するボタン背景画像を、透過を保って引き継ぎます。画像のデータを読み込めない場合は色など他の設定のみ引き継ぎます。ウィンドウ全体の背景画像・文字位置の細部・純正の集計表示などは未対応で、外観の完全一致は保証しません。網羅的に元に戻せる形式ではないので原本を保管してください。
5. 編集用コピーは設定内容に応じて `.stcw` v4 以降になります。v1〜v3のみ対応の旧アプリでは開けません。作業文書の保存場所と原本の版を識別する方法は [文書を開く](native-document-open.md) を参照してください。

原本で「Merge Instances During Coding」が有効なら、記録を確定するときに同じ行で時間の重なる場面を一つにまとめます。開始前時間を含めて判定します。端点だけが接する場面、別の行、別のタイムラインは変更しません。メモとラベルは手動の結合と同じ規則で引き継ぎます。元に戻すと結合前の場面に戻ります。過去の作業文書に設定がない場合は、同じ場所にある変更前の原本を開き直してください。

読み取り専用の窓でも、対応するボタンと割当キーで試合に記録し、Report の集計を確認できます。窓の編集・保存・別名保存はできません。読み取り専用の指定が壊れているときも、警告を表示して編集を止めます。

コード種別のボタンに原本の録画設定が含まれる場合、Inspector の「基本」で開始前の個別設定・自動終了までの秒数・再押下での延長を確認できます。「0 秒」と「無効」「不明」は別です。この表示は原本の値です。変更は下記の「作業用の記録設定」で行います。コードモードでは、リンクのない対応コードボタンの開始前時間を適用します。個別の開始前時間、正のラグ時間、延長の有無が明示されたボタンは、1回押すと自動終了します。延長が有効なら終了前に同じボタンを押すと、その時点からラグ時間を計り直し、開始位置を保ちます。無効なら終了時刻を変えません。必要な値が不足する設定や未対応のリンクには理由を表示します。[Hudl の開始前時間](https://support.hudl.com/s/article/add-lead-time-to-a-button-sportscode?language=en_US)・[ラグ時間](https://support.hudl.com/s/article/add-lag-time-to-a-button-sportscode?language=en_US)

自動終了が明示的に無効なら、以前の秒数や「再押下で延長」が残っていても、1回目の操作で記録を開始し、2回目で終了します。作業コピーには元の設定を保持します。個別の開始前時間が有効なら、その秒数だけ開始を早めます。個別指定が明示的に無効なら、ウィンドウに保存された既定の開始前時間（0秒を含む）を使います。手動終了にも自動終了にも適用し、終了時刻は開始前時間の長さに左右されません。以前の作業コピーで既定値が未解析なら、同じ場所の変更していない原本から開き直すと、保存済みの編集を残して読み直せます。保存するまで作業コピーの内容は変わりません。単独の旧コピーには原本だけにある秒数を復元できません。個別指定が無効でウィンドウの既定値が保存されていないときは、押下位置を開始点とする手動記録であることをコード画面に表示します。純正アプリの既定秒数は未確認です。既定値の存在だけ判明していて値を読み取れないときは、これを継承するボタンを停止します。個別に0秒を明示したボタンはこの制限を受けません。

**根拠と境界:** Hudl の[Button Types](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)・[Dynamic Button Name Change](https://support.hudl.com/s/article/dynamic-button-name-change?language=en_US)は、見出し・アクション・コード・ラベルが別の役割を持ち、リンクとスクリプトが動作に関係することを示しています。[Passing Matrix](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes) の配布例との照合は一部の保存種別・配置を裏付けますが、実行順やすべての種別の動作を定義するものではありません。番号や外見から未検証の挙動を割り当てていません。

### 作業文書で開始前時間・自動終了・ラベルの受け取り方を変える

1. 記録終了後、編集モードで対象ボタンの Inspector を開きます。原本と照合できた[対応範囲](code-window-contract.md)のコードには「作業用の記録設定」があります。原本の読み取り専用設定や未確認の動作は変更できません。
2. 開始前時間を 0〜600 秒で指定します。2回目の押下で終了するには自動終了をオフにします。自動終了する場合は 0 より大きく 600 秒までの秒数を指定し、期限前に押したときの延長を選べます。これらの上限は作業用の編集範囲です。
3. ラベルを通常どおり受け取るか、最後に押したコードのときだけか、すべて拒否するかを選びます。全終了からの除外と、コード・収録モードに入るときの行作成も選べます。「記録設定を適用」を押してください。自作コードでは「基本」にもこの3項目があります。
4. 連動するラベルでは、終了する区間に付ける場合に「連動するコードの停止前にラベルを適用」をオンにします。同じグループで値が競合する場合は、先にリンクやラベル設定を見直してください。
5. 保存すると記録設定は作業用 STCW v13 に残ります。同じ原本を開いて再開します。「記録設定を原本に戻す」を押して保存すると、元の設定に戻ります。照合に必要な元ファイルを保管してください。

### コードウィンドウで反応しないボタンを確認する

通常の「開く」で原本を開き、**実行できない純正リンク** を展開します。両端のボタン名と参照番号を見比べると、同名のボタンを区別できます。矢印はファイルが保持する参照順です。「停止前にラベルを適用」はボタンごとの保存情報で、未記載とオフを分けて表示します。

実行条件が分からないリンクは、両端のボタンをクリックしても割当キーを押しても記録しません。参照先が見つからない場合や重複した場合も、同じ名前の別ボタンには振り替えません。関係のないボタンは、それぞれの記録条件とキー割当に従って使えます。

### Sportscode 原本を検査する（読み取り専用）

**ファイル → 開く → Sportscode コードウィンドウを検査…** で `.CWcode2SC` を選ぶ。現在のパッケージやコードウィンドウを置き換えず、別ウィンドウでボタンの表示名・スクリプトID・リンク・名前参照の候補を確認できる。スクロールして一覧を確認する。完全な実行互換ではなく、記録・編集・変換・上書き保存は行わない。

原本側に同じIDが複数ある場合は、そのIDを使った名前参照の着地点を決めない。スクリプトは動かさず、完全一致した限定的な代入行だけを表示する。件数は全件で集計し、表示は各種別の先頭1,024件まで。8 MiBを超えるファイルや未確認の保存形式は理由を示して終了する。OSにPythonをインストールする必要はなく、ネットワークにも接続しない。

#### 開発用 CLI（独立照合用）

```sh
python3 scripts/inspect-sportscode-window.py "/path/to/example.CWcode2SC"
```

Hudl の[パッシングマトリクスの例](https://www.hudl.com/blog/sportscode-building-blocks-script-a-passing-matrix-in-minutes)や実運用ファイルで観測したバイナリ形式に限り、ボタン・リンクを JSON として標準出力に表示する。出力に個別のボタン名やスクリプト本文を含むため、共有時は内容を確認すること。入力は変更せず、別ファイルも作らない。

- `objectKey` は**その原本の中だけ**でリンク先を区別するためのキー。`scriptIdentifier`（設定されていない場合もある）と画面の `name` は別項目。同名ボタンをまとめず、ID のないボタンへのリンクも保持する。異なるファイル・再保存をまたぐ識別子ではない。
- `literalNameReferenceLines` は単独の `$変数 = BUTTON NAME "ID"` または `$変数 = #"ID"` という形の行だけを拾い、現ファイルの ID との完全一致を示す。出力値参照の `@` や複合式は含めない。スクリプトの全参照一覧でも、実行時の解決結果でもない。
- `scriptSource` は文字列として保持するだけ。参照先の名前、実行順や発火時点を推定しない。重複 ID や一覧にないリンク先は `issues` に出力する。原本の数値種別を未確認の動作に割り当てない。
- これは実行用ウィンドウとして開く機能、編集、タグ付け、`.stcw` 変換ではない。読めない形式・壊れた参照・サイズ超過はエラーで終了し、部分的な成功結果を返さない。[Hudl のボタン種別一覧](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)は機能の説明であって、バイナリ保存仕様書ではない。

## 純正ボタンのキー割当と表示

Mac で読み取り確認した19原本で、割当のあるボタンの表示フラグは表示88件・非表示35件でした。編集用コピーには `m_hotkey → m_keyEvent` の文字・修飾を除いた文字・キーコード・修飾フラグを保存します。`m_showHotkey` が真で割当がある場合だけキーを描き、対応する文字属性を適用します。非表示の割当もプロパティで確認できます。対応するコード・ラベルは取り込んだ作業用文書でそのまま使えます。コードモードでコードをクリックして記録を開始し、ラベルを押し、コードをもう一度押して終了します。ラベルモードでは選んだ場面にラベルが付きます。未割当のボタンにはキーを追加しません。記録時間・連動リンク・スクリプトの意味が未確認の場合は操作対象外です。

対応する元の割当、自分で変更したキーの保存再開、入力欄・IME・同じキーの重複・OS予約の扱いは[キーの対応表](native-recording-shortcuts.md)で確認できます。

Hudl は C と Shift+C の個別割当、Label Mode で選択中の場面にラベルを付ける操作を案内しています。キーボード配列を切り替えた際に同じ物理キーと同じ文字のどちらが発火するかは未確認です。配列変更を許可された試験用 Mac で、同じ位置から異なる文字が出る2配列を使い、別位置から元と同じ文字を入力する対照と比較します。[Hudl のキー割当](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US)・[Hudl の Label Mode](https://support.hudl.com/s/article/label-mode-sportscode?language=en_US)

## 概要

SporTagLyticsのコードウィンドウは、`.stcw` ドキュメントとして作成・保存し、独立ウィンドウ上でボタン配置をカスタマイズします。ドラッグ&ドロップによるボタン配置、ボタン間のリンク設定、Undo/Redo履歴管理を行えます。

### Sportscode の文字列スクリプトを検査する

「ファイル > 開く > Sportscode コードウィンドウの検査」で、対応する
`.CWcode2SC` の原本の名前をもとに、文字列スクリプトの `RENAME`（名前）と
`SHOW`（表示）の候補を別々に確認できます。対応範囲は、同じウィンドウへの
`BUTTON NAME` / `#` による ID 参照、`$THIS_BUTTON`、文字列の代入・連結です。
[Hudl の BUTTON NAME の仕様](https://support.hudl.com/s/article/button-name-sportscode?language=en_US)
に沿い、名前が同じでも ID で区別し、重複・欠落・未対応の式は行番号つきで表示します。

これは元の名前での静的な試算です。ボタンの名前・タイムライン・原本を変更しません。
条件分岐・集計・別ウィンドウ参照・実行タイミングはまだ検証対象外です。
この画面から編集可能な `.stcw` への変換はできません。


### 純正ボタンからローカルボタンを追加する

独立したローカルボタンとして作り直す場合は、編集画面のInspectorで対象ボタンを選び、「録画ボタンとしてコピー…」から録画名を確認して「録画ボタンを追加」を選びます。追加されたローカルボタンを使って記録します。未対応のスクリプトや解決できない参照がある場合は追加できません。

ラベルには、Inspector の「ラベルボタンとしてコピー…」を使えます。元のラベル値とグループを引き継ぐか、対応するスクリプトで解決した値をプレビューし、別のローカルボタンとして追加します。コードモードでは手動で押した時点で記録中のコード、ラベルモードでは選択した既存の場面に付きます。原本のリンクや自動付与は引き継ぎません。元グループが空、参照が不明、または未対応のスクリプトを含む場合はコピーしません。

取り込み由来の情報がある編集用コピーは `.stcw` v4 以降です。対応していない旧版で開けるとは限らないため、Sportscode原本は残してください。

### .stcw のボタン名スクリプト

ボタンの Inspector にある「スクリプト」で、表示名とは独立したボタンIDと原文を編集できます。入力中は、解決したボタン名・ラベル値・ラベルグループ・SHOW出力、または行番号付きのエラーを同じタブで確認できます。複数選択中もスクリプト、ボタンID、SHOW表示設定はInspectorで開いている1ボタンだけに反映します。
たとえばチーム名ボタンに `team-a` というIDを付け、別のコードボタンで
`RENAME #"team-a" + " スクラム"` を指定すると、コード画面には現在のチーム名と
「スクラム」が表示されます。チーム名そのものを参照IDにする必要はありません。

- 対応する文字列命令は同一ウィンドウ内の名前参照、代入、連結と `RENAME` です。ラベルボタンでは `RENAME GROUP "セットプレー"` で新しく記録するラベルのグループを指定できます。グループとラベル値は別で、既存の記録は書き換えません。`SHOW` の結果はツールチップで確認できます。自分で作成・編集したボタンの「スクリプト」タブで「コード画面に SHOW の出力を表示」をオンにすると、コード画面のボタン名の横にも表示できます。初期状態はオフです。表示を切り替えても、ボタン名、記録先、クリック操作は変わりません。Sportscode 由来のボタンにはこの設定はありません。Sportscode の Report モードや集計命令の再現ではありません。
- ボタンとリンクの内部ID、原文、元の表示名は別に保存し、既存のタイムラインをリネームしません。参照できないボタンや未対応のプログラムでは、新規記録を開始しません。
- コード画面の ⚠ 付きボタンにポインタを置くと、問題の行番号と参照先IDが表示されます。IDがなければ参照先のIDまたはスクリプトを修正し、重複なら別々のIDにします。別スクリプトで名前が変わる参照先は対象外です。表示名を同じにしてもIDの代わりにはなりません。
- ボタンをコピーして貼り付けても、元のボタンIDは引き継ぎません。スクリプト原文は変えず、参照先は元のボタンのままです。コピー側を参照させたい場合は、新しいIDを付けてスクリプトを編集してください。
- チーム名ボタンが `SHOW "準備完了"` などで別の文字を表示していても、`BUTTON NAME` は「準備完了」ではなく、編集したチーム名を参照します。名前を変更する `RENAME`、未対応の命令、または実行対象外の原本スクリプトを持つボタンへの名前参照はブロックします。参照に相手のスクリプト実行は不要です。
- スクリプト付きボタンの条件分岐、ボタン状態、集計、別ウィンドウ参照、複数のスクリプトを連鎖させる実行順は未対応です。
- IDや原文があるテンプレートは `.stcw` v3 になります。未対応の旧アプリに渡す場合は、要素を省いた別名のテンプレートを作ってください。

## アーキテクチャ

### コンポーネント構成

```
src/
├── features/
│   ├── videoPlayer/app/
│   │   ├── CodingPanelWindowScreen.tsx     # 独立ウィンドウ
│   │   └── CodingPanelWindowEditPane.tsx   # 編集ペイン
│   └── settings/components/CodeWindowSettings/
│       ├── FreeCanvasEditor.tsx               # 自由配置プリミティブ
│       └── ButtonPropertiesEditorNew.tsx      # Inspector用プリミティブ
├── types/
│   └── settings/coreTypes.ts                  # layout型定義
└── electron/src/ipc/codeWindowHandlers.ts             # .stcw 入出力
```

### データ構造

```typescript
// コードウィンドウレイアウト
interface CodeWindowLayout {
  id: string;
  name: string;
  canvasWidth: number; // 400-2000px
  canvasHeight: number; // 300-1500px
  buttons: CodeWindowButton[];
  buttonLinks?: ButtonLink[];
  splitByTeam?: boolean;
  team1Area?: TeamArea;
  team2Area?: TeamArea;
}

// ボタン定義
interface CodeWindowButton {
  id: string;
  type: 'action' | 'label';
  name: string;
  labelValue?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  textColor?: string;
  fontSize?: number;
  borderRadius?: number;
  hotkey?: string;
  showHotkey?: boolean;
  team?: 'team1' | 'team2' | 'shared';
}

// ボタンリンク
interface ButtonLink {
  id: string;
  fromButtonId: string;
  toButtonId: string;
  linkType: 'exclusive' | 'activate' | 'deactivate' | 'sequence';
}
```

## 主要機能

### 2026-06-17 更新メモ

- `.stcw` の `canvasWidth` / `canvasHeight` は、独立ウィンドウのボタン配置編集ペインに実寸で適用する。
- ボタン単位で `showHotkey` を保持する。`hotkey` が設定されているボタンでは、基本タブからショートカットキーの表示/非表示を切り替えられる。
- コードパネル実表示と自由配置エディタの両方で、`showHotkey: true` のボタンにショートカットキーを小さく表示する。
- 複数選択済みのボタンをドラッグする場合、クリックしたボタンだけに選択を戻さず、選択中のボタン群をまとめて移動する。
- コードパネルはメイン動画ウィンドウ内のペインとしては表示せず、Sportscode と同様に独立したコードウィンドウとして開く。コードウィンドウ側は表示状態とクリック command のみを扱い、タグ付け時刻・押下状態・タイムライン更新はメイン動画ウィンドウ側で確定する。
- コードウィンドウにフォーカスがある状態でも再生/停止、早送り、巻き戻し、コードボタン hotkey などを受け取り、メイン動画ウィンドウへ command として転送する。
- `.stcw` の保存は一時ファイルへ書き付けてから置き換える。保存に失敗した場合は元の版を維持し、Sportscode の原本やシンボリックリンクは保存先にしない。
- `.stcw` を OS から開いた場合は設定画面ではなく独立コードウィンドウとして読み込み、開いている映像パッケージに対してタグ付けできる。
- 開発起動中や brew 版とのファイル関連付け競合がある場合でも、「ファイル > 開く > コードウィンドウ…」から起動中アプリへ直接 `.stcw` を読み込める。
- 独立コードウィンドウはコード / ラベル / 編集モードを同一ウィンドウ内で切り替える。編集モードでは設定画面を経由せず、開いているコードウィンドウ上でボタン配置、ボタンプロパティ、リンクを編集する。
- 編集モード中も保存済みキャンバスサイズを維持し、コードウィンドウのリサイズでは変更しない。表示領域を超えるキャンバスはスクロールして編集し、保存時は現在の runtime layout を `.stcw` へ保存してメイン動画ウィンドウ側と同期する。
- 実行表示と編集表示は同じボタンsurfaceを使い、色、輪郭、文字サイズ、位置、寸法を一致させる。編集時は選択輪郭と操作handleだけを追加する。
- 独立コードウィンドウ編集では右側の常設編集ペインを表示しない。Sportscode の Inspector 導線に合わせ、ボタンを右クリックまたはダブルクリックした時だけボタン Inspector ダイアログを開く。

### 1. 自由配置エディタ（FreeCanvasEditor）

#### キャンバス描画

```typescript
const FreeCanvasEditor: React.FC<FreeCanvasEditorProps> = ({
  layout,
  onLayoutChange,
  selectedButtonIds,
  onSelectButtons,
  availableActions,
  availableLabelGroups,
  showLinks = true,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [history, setHistory] = useState<CodeWindowLayout[]>([layout]);
  const [historyIndex, setHistoryIndex] = useState(0);

  // グリッドスナップ（10px）
  const gridSize = 10;
  const snapToGrid = (value: number) => Math.round(value / gridSize) * gridSize;

  return (
    <Box
      ref={canvasRef}
      sx={{
        position: 'relative',
        width: layout.canvasWidth,
        height: layout.canvasHeight,
        border: '2px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        backgroundImage: `
          linear-gradient(0deg, rgba(255,255,255,0.05) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)
        `,
        backgroundSize: `${gridSize}px ${gridSize}px`,
      }}
    >
      {/* ボタンとリンクのレンダリング */}
    </Box>
  );
};
```

#### ドラッグ&ドロップ

```typescript
const handleMouseDown = (e: React.MouseEvent, button: CodeWindowButton) => {
  if (e.button !== 0) return; // 左クリックのみ

  const rect = canvasRef.current?.getBoundingClientRect();
  if (!rect) return;

  const startX = e.clientX - rect.left;
  const startY = e.clientY - rect.top;

  setDragState({
    isDragging: true,
    draggedButton: button,
    dragOffset: { x: startX - button.x, y: startY - button.y },
  });
};

const handleMouseMove = (e: MouseEvent) => {
  if (!dragState.isDragging || !dragState.draggedButton) return;

  const rect = canvasRef.current?.getBoundingClientRect();
  if (!rect) return;

  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;

  const newX = snapToGrid(mouseX - dragState.dragOffset.x);
  const newY = snapToGrid(mouseY - dragState.dragOffset.y);

  // ボタン位置を更新
  updateButtonPosition(dragState.draggedButton.id, newX, newY);
};
```

#### 複数選択

```typescript
// Shift/Cmd+クリックで複数選択
const handleButtonClick = (e: React.MouseEvent, buttonId: string) => {
  if (e.shiftKey || e.metaKey || e.ctrlKey) {
    // 追加選択
    if (selectedButtonIds.includes(buttonId)) {
      onSelectButtons(selectedButtonIds.filter((id) => id !== buttonId));
    } else {
      onSelectButtons([...selectedButtonIds, buttonId]);
    }
  } else {
    // 単一選択
    onSelectButtons([buttonId]);
  }
};

// 選択したボタンをまとめて移動
const moveSelectedButtons = (dx: number, dy: number) => {
  const newButtons = layout.buttons.map((b) => {
    if (selectedButtonIds.includes(b.id)) {
      return {
        ...b,
        x: snapToGrid(b.x + dx),
        y: snapToGrid(b.y + dy),
      };
    }
    return b;
  });
  onLayoutChange({ ...layout, buttons: newButtons });
};
```

### 2. ボタンリンク

#### リンク作成

```typescript
const [linkDraftState, setLinkDraftState] = useState<{
  fromButtonId: string | null;
  mousePos: { x: number; y: number } | null;
}>({ fromButtonId: null, mousePos: null });

// 右クリック+ドラッグでリンク作成
const handleRightMouseDown = (e: React.MouseEvent, buttonId: string) => {
  if (e.button !== 2) return; // 右クリック
  e.preventDefault();

  setLinkDraftState({
    fromButtonId: buttonId,
    mousePos: { x: e.clientX, y: e.clientY },
  });
};

const handleRightMouseUp = (e: React.MouseEvent, buttonId: string) => {
  if (!linkDraftState.fromButtonId) return;

  // リンクを作成
  const newLink: ButtonLink = {
    id: ulid(),
    fromButtonId: linkDraftState.fromButtonId,
    toButtonId: buttonId,
    linkType: 'activate', // デフォルト
  };

  const newLinks = [...(layout.buttonLinks || []), newLink];
  onLayoutChange({ ...layout, buttonLinks: newLinks });

  setLinkDraftState({ fromButtonId: null, mousePos: null });
};
```

#### リンク描画

```typescript
const renderLink = (link: ButtonLink) => {
  const fromButton = layout.buttons.find(b => b.id === link.fromButtonId);
  const toButton = layout.buttons.find(b => b.id === link.toButtonId);
  if (!fromButton || !toButton) return null;

  // ボタンの端点を計算（getButtonEdge関数）
  const fromEdge = getButtonEdge(fromButton, toButton);
  const toEdge = getButtonEdge(toButton, fromButton);

  // リンク種別による色分け
  const linkColor = {
    exclusive: '#EF4444',   // 赤
    activate: '#10B981',    // 緑
    deactivate: '#F59E0B', // オレンジ
    sequence: '#3B82F6',   // 青
  }[link.linkType];

  return (
    <g key={link.id}>
      <line
        x1={fromEdge.x}
        y1={fromEdge.y}
        x2={toEdge.x}
        y2={toEdge.y}
        stroke={linkColor}
        strokeWidth={2}
        markerEnd={link.linkType !== 'exclusive' ? 'url(#arrowhead)' : undefined}
      />
      {/* 選択時のハイライト */}
      {selectedLinkId === link.id && (
        <circle cx={(fromEdge.x + toEdge.x) / 2} cy={(fromEdge.y + toEdge.y) / 2} r={6} fill={linkColor} />
      )}
    </g>
  );
};
```

#### リンク端点計算

```typescript
// ボタンの端点（上下左右の中央）を取得
const getButtonEdge = (
  fromButton: CodeWindowButton,
  toButton: CodeWindowButton,
): { x: number; y: number } => {
  const fromCenterX = fromButton.x + fromButton.width / 2;
  const fromCenterY = fromButton.y + fromButton.height / 2;
  const toCenterX = toButton.x + toButton.width / 2;
  const toCenterY = toButton.y + toButton.height / 2;

  const dx = toCenterX - fromCenterX;
  const dy = toCenterY - fromCenterY;

  // 角度に応じて上下左右の端点を選択
  if (Math.abs(dx) > Math.abs(dy)) {
    // 左右
    return dx > 0
      ? { x: fromButton.x + fromButton.width, y: fromCenterY }
      : { x: fromButton.x, y: fromCenterY };
  } else {
    // 上下
    return dy > 0
      ? { x: fromCenterX, y: fromButton.y + fromButton.height }
      : { x: fromCenterX, y: fromButton.y };
  }
};
```

### 3. Undo/Redo機能

```typescript
const [history, setHistory] = useState<CodeWindowLayout[]>([layout]);
const [historyIndex, setHistoryIndex] = useState(0);
const isUndoRedoRef = useRef(false);

// レイアウト変更時に履歴追加
const updateLayoutWithHistory = useCallback(
  (newLayout: CodeWindowLayout) => {
    if (isUndoRedoRef.current) {
      isUndoRedoRef.current = false;
      onLayoutChange(newLayout);
      return;
    }

    // 現在位置より先の履歴を削除
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(newLayout);

    // 最大50件まで
    if (newHistory.length > 50) {
      newHistory.shift();
    }

    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    onLayoutChange(newLayout);
  },
  [history, historyIndex, onLayoutChange],
);

// Undo
const handleUndo = useCallback(() => {
  if (historyIndex > 0) {
    isUndoRedoRef.current = true;
    setHistoryIndex(historyIndex - 1);
    onLayoutChange(history[historyIndex - 1]);
  }
}, [historyIndex, history, onLayoutChange]);

// Redo
const handleRedo = useCallback(() => {
  if (historyIndex < history.length - 1) {
    isUndoRedoRef.current = true;
    setHistoryIndex(historyIndex + 1);
    onLayoutChange(history[historyIndex + 1]);
  }
}, [historyIndex, history, onLayoutChange]);

// Cmd+Z / Cmd+Shift+Z のキーバインド
useEffect(() => {
  const handleKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        handleRedo();
      } else {
        handleUndo();
      }
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'y') {
      e.preventDefault();
      handleRedo();
    }
  };

  window.addEventListener('keydown', handleKeyDown);
  return () => window.removeEventListener('keydown', handleKeyDown);
}, [handleUndo, handleRedo]);
```

### 4. ボタンプロパティエディタ

```typescript
const ButtonPropertiesEditorNew: React.FC<ButtonPropertiesEditorProps> = ({
  button,
  onUpdate,
  onDelete,
  availableActions,
  availableLabelGroups,
  canvasWidth,
  canvasHeight,
}) => {
  if (!button) {
    return <Typography color="text.secondary">ボタンを選択してください</Typography>;
  }

  return (
    <Paper sx={{ p: 2, height: '100%', overflow: 'auto' }}>
      <Stack spacing={2}>
        {/* ボタン名 */}
        <TextField
          label="ボタン名"
          value={button.name}
          onChange={(e) => onUpdate({ name: e.target.value })}
          fullWidth
        />

        {/* プレースホルダー挿入ボタン */}
        <Stack direction="row" spacing={1}>
          <Button size="small" onClick={() => onUpdate({ name: button.name + '${Team1}' })}>
            ${Team1}
          </Button>
          <Button size="small" onClick={() => onUpdate({ name: button.name + '${Team2}' })}>
            ${Team2}
          </Button>
          <Button size="small" onClick={() => onUpdate({ name: button.name + ' ' })}>
            スペース
          </Button>
        </Stack>

        {/* 色設定 */}
        <TextField
          label="ボタン色"
          type="color"
          value={button.color || '#1976d2'}
          onChange={(e) => onUpdate({ color: e.target.value })}
        />

        {/* フォントサイズ */}
        <TextField
          label="フォントサイズ (px)"
          type="number"
          value={button.fontSize || 14}
          onChange={(e) => onUpdate({ fontSize: parseInt(e.target.value, 10) })}
          inputProps={{ min: 8, max: 32 }}
        />

        {/* ホットキー */}
        <TextField
          label="ホットキー"
          value={button.hotkey || ''}
          onChange={(e) => onUpdate({ hotkey: e.target.value })}
          placeholder="例: a, 1, Shift+B"
        />

        {/* 削除ボタン */}
        <Button variant="outlined" color="error" onClick={onDelete} startIcon={<DeleteIcon />}>
          削除
        </Button>
      </Stack>
    </Paper>
  );
};
```

### 5. レイアウト管理

#### エクスポート/インポート

```typescript
// エクスポート
const handleExportLayout = useCallback(() => {
  if (!currentLayout) return;

  const safeName = currentLayout.name.replace(/\s+/g, '_');
  const fileName = `${safeName}.codewindow`;
  const data = {
    version: 1,
    layout: currentLayout,
    exportedAt: new Date().toISOString(),
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}, [currentLayout]);

// インポート
const handleImportLayout = useCallback(() => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.codewindow,.json';
  input.onchange = async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (data.layout && data.version === 1) {
        const importedLayout = {
          ...data.layout,
          id: createLayout('').id, // 新しいIDを生成
          name: `${data.layout.name} (インポート)`,
        };
        setCodeWindows((prev) => [...prev, importedLayout]);
        setActiveCodeWindowId(importedLayout.id);
        setHasChanges(true);
      }
    } catch {
      console.error('Failed to import layout');
    }
  };
  input.click();
}, []);
```

#### 複製

```typescript
const handleDuplicateLayout = useCallback((layout: CodeWindowLayout) => {
  const duplicated = createLayout(
    `${layout.name} (コピー)`,
    layout.canvasWidth,
    layout.canvasHeight,
  );
  duplicated.buttons = layout.buttons.map((b) => ({
    ...b,
    id: createButton('action', b.name, 0, 0).id, // 新しいIDを生成
  }));
  duplicated.buttonLinks = layout.buttonLinks?.map((l) => ({ ...l })) || [];
  setCodeWindows((prev) => [...prev, duplicated]);
  setActiveCodeWindowId(duplicated.id);
  setHasChanges(true);
}, []);
```

## 使用例

### レイアウト作成

1. 「ファイル > 新規 > コードウィンドウ…」を選択
2. 保存先と `.stcw` ファイル名を指定
3. 開いた独立コードウィンドウで編集モードへ切り替え
4. ボタンとリンクを追加して保存

設定画面は `.stcw` の作成・選択・インポート・エクスポートに使用しない。

### 標準プリセット

- `デフォルト`: チーム別の基本アクション記録レイアウト
- `Rugby Labels`: `ActionList` 由来のラベル専用レイアウト。各アクション内で `Type`、`Result` の順にラベルボタンを配置する

### ボタン配置

1. キャンバス上をクリックしてボタンを追加
2. ドラッグ&ドロップで位置調整
3. 右パネルでプロパティ（色/サイズ/ホットキー）を設定

### ID で複数のボタン名を試合ごとに切り替える

[Hudl の Batch Rename](https://support.hudl.com/s/article/batch-rename-sportscode) はボタン ID と名前のセットを使います。作業文書の変更と記録名のプレビューは Sportaglytics の操作です。

1. 純正 .CWcode2SC または .stcw を開き、編集モードで各ボタンの Inspector → スクリプトにある ID を確認します。表示名や内部番号では照合しません。
2. 以下のように UTF-8 CSV の1列目に ID、2列目以降に名前、先頭行にセット名を入れます。空欄は元の名前のままです。
3. 「ボタン名を一括変更」から CSV とセットを選びます。純正の固定名を持つコードとラベルが対象です。ラベルの変更は値に適用し、元のグループを保持します。未解明のリンクの端点や式が名前を決めるボタンは直接指定できません。
4. 保存する名前と、記録開始前に式から決まるコード名・ラベルを確認します。設定した ID を参照する式は新しい名前を使います。名前を直接参照する STATE が別のボタンを指すおそれがある場合、ID 不明や重複、記録の可否が変わる場合は一部だけ適用せずに止めます。
5. 「名前を変更」でまとめて適用し、必要なら一度の Undo で取り消します。「保存」で作業文書に保存すると、同じ場所の同じ純正原本から再開できます。原本、式、録画済みの行、以前のラベルは変わりません。別端末に持ち出すときは「別名保存」を使います。

```csv
,Match 1,Match 2
visitor,North,South
phase,Set Piece,Outcome
```

CSV の読み込みは都度選択します。固定フォルダやキャッシュの再現、純正形式への書き戻しは対象外です。

### キーを編集して記録前に確認する

[Hudl の割当手順](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US)に沿い、編集モードでボタンをダブルクリックし、Inspector の「基本」でホットキー欄を選びます。修飾キーは他のキーと組み合わせます。複数選択時も割当は開いたボタンだけが対象です。割当済みの欄で Delete を2回押すと解除します。Backspace でも操作できます。同じキーの長押しでは解除されません。Delete 自体を使う場合は1回押して「Delete を割り当てる」を選びます。Esc、欄を離れる操作、タブ移動で入力待ちを取り消せます。

Sportaglytics では編集画面の「記録前に確認するキー割当」から、重複、再生など既存操作との競合、未対応設定で使えない割当を確認し、該当ボタンを開けます。記録を開始していない状態での判定です。入力時の配列差、OS に届かないキーや動的な条件は実際の記録時にも確認してください。確認だけでは割当を変更しません。純正の割当は引き続き原本の定義を保持します。

### 取り込んだコードとラベルのキーを変更する

1. 「編集」でボタンを開き、「基本」のホットキー欄を押して新しいキーを入力します。未割当のボタンにも設定できます。元の割当は「原本のキー割当」で確認できます。
2. 解除は欄を選んで Delete を2回押します。解除すると以前のキーも使わなくなります。「原本のキー設定に戻す」で元の設定に戻せます。変更後のキーは「作業用キーをボタンに表示」で表示を切り替えます。
3. 保存後は同じ原本か管理中の作業文書を開きます。変更はそのボタンだけに適用され、キーの重複や未対応の記録条件は引き続き検査されます。キーを変更しても未確認の動作は有効になりません。

**互換性**　変更・解除を保存した文書には STCW v11 対応版が必要です。旧版でも使う場合は作業文書の旧版を残してください。原本は変更しません。原本と照合できない単独の別名コピーには推定リンクの実行許可を引き継ぎません。

### 記録用コピーにキーを割り当てる

録画ボタンまたはラベルボタンとして追加したコピーをダブルクリックし、Inspector の「基本」でホットキーを選び、実際に使うキーを押します。例えば録画ボタンに C、ラベルボタンに Shift+C を設定し、別名保存した `.stcw` を開き直して使用できます。コードモードでは記録中の場面にラベルを付けます。ラベルモードではタイムラインで先に場面を選び、同じキーでその場面にラベルを付けます。チーム名は任意です。

純正ファイルから直接使えるリンクなしのラベルでは、コードモードでコードを終了した直後にも、そのキーまたはボタンで直前の場面にラベルを追加できます。同じコードウィンドウとタイムラインで今回記録した場面が対象です。再起動後や別のタイムラインで既存の場面に追加するには、場面を選択してラベルモードを使ってください。純正リンクを必要とするボタンは従来どおり参照情報を保持します。[Hudl のボタン仕様](https://support.hudl.com/s/article/button-types-sportscode?language=en_US)


純正ファイルの割当を使う場合の条件と検証範囲は[記録用ショートカットの対応表](native-recording-shortcuts.md)を参照してください。

### 独立コードウィンドウ

1. 「ファイル > 新規 > コードウィンドウ…」で作成するか、「ファイル > 開く > コードウィンドウ…」で対象の `.stcw` を選択
2. コードウィンドウ側でボタンを押下
3. メイン動画ウィンドウが現在の映像時刻を読み取り、既存のコードパネル処理と同じ経路でタグ付けする

コードウィンドウはパッケージ選択前でも開ける。開いている映像がある場合は、そのメイン動画ウィンドウの現在時刻に対してタグ付けする。コードウィンドウ側は `activeRecordings` / `activeLabelButtons` / `primaryAction` などの押下状態を IPC sync で受け取って描画する。押下状態の正本はメイン動画ウィンドウ側に置く。

`.stcw` ファイルをダブルクリックして開いた場合は、現在の runtime code window layout として反映する。ダブルクリックが brew 版など別のインストールへ紐付いている場合は、「ファイル > 開く > コードウィンドウ…」から `.stcw` を選ぶ。ユーザーはアクション用コードウィンドウ、ラベル用コードウィンドウなどを用途ごとに切り替えながら、同じ映像パッケージへタグ付けできる。

### 独立コードウィンドウ編集

1. コードウィンドウ上部の編集アイコンを押して編集モードへ切り替える
2. キャンバス上でボタン配置、サイズ、リンクを編集する
3. ボタンを右クリックまたはダブルクリックして Inspector ダイアログを開き、アクション / ラベル、色、表示名、hotkey、hotkey 表示有無を編集する
4. コードウィンドウをリサイズしてもキャンバス寸法は維持され、収まらない範囲はスクロールして編集する
5. 保存または別名保存で `.stcw` に書き出す

編集モードの変更は `coding panel window` command としてメイン動画ウィンドウ側 controller へ返し、runtime layout として即時同期する。タグ付け時刻、押下状態、timeline 更新は引き続きメイン動画ウィンドウ側で確定し、編集 UI は Electron API に直接依存しない。

### リンク作成

1. Control / Option / Shift + 右クリックドラッグでボタン間を接続
2. リンクをクリックして選択
3. プロパティパネルでリンク種別を変更
4. Delete/Backspace で削除

### エクスポート/インポート

1. レイアウトを選択
2. エクスポートアイコンをクリック → .codewindow ファイルをダウンロード
3. インポートアイコンをクリック → ファイルを選択 → インポート

## 制限事項

1. **キャンバスサイズ**: 幅400-2000px、高さ300-1500px
2. **履歴件数**: Undo/Redo履歴は最大50件
3. **ホットキー重複**: 重複を警告しますが、保存を禁止しません。同一の手動キーが複数ある場合は各割当を実行しません。
4. **リンク数**: 大量のリンクがあるとパフォーマンスが低下する可能性

## 今後の拡張案

- **全画面コードモード**: 動画を全画面表示したままコードウィンドウを重ねて操作する。Sportscode 公式機能比較では Full Screen Code Mode として示されている。
- **Alternate Names**: ボタン表示名と記録名、または相手チーム別の別名セットを切り替える。Sportscode 公式機能比較では Alternate Names が Coding 機能として示されている。
- **リンク機能の拡張**: 既存の exclusive / activate / deactivate に加え、ラベルとコードのリンク条件、リンクの inspector、リンク一覧管理を追加候補にする。Sportscode 公式機能比較では Exclusive Link がラベルとコードの紐づけにも触れている。
- **ボタンレイヤー操作**: 重なったボタンの前面/背面移動、1段階ずつのレイヤー上下移動を追加候補にする。公開されている旧 SportsCode マニュアル系資料では Button Layers 操作が説明されている。
- **Option ドラッグ複製**: 選択ボタンまたは選択グループをドラッグ複製する。公開されている旧 SportsCode マニュアル系資料では Option ドラッグによるボタン複製、Option+Command ドラッグによる選択グループ複製が説明されている。
- **透明度/操作履歴表示**: コードウィンドウ透明度の調整、直近のボタン押下履歴ラインを追加候補にする。旧 SportsCode マニュアル系資料では Code Window Transparency と Code Button History が説明されている。
- **Code Window Scripting / Action Buttons**: コードウィンドウ内に再生制御や集計出力などのスクリプト実行ボタンを配置する。Sportscode 公式機能比較では Code Window Scripting と Code Window Action Buttons が Reporting 機能として示されている。
- **コードウィンドウ内チャート/レポート表示**: コードウィンドウ上に棒/積み上げ/円グラフなどを配置し、クリックで対象動画へ遷移する。Sportscode 公式機能比較では Charts と Report Mode on Timeline/Database が示されている。
- **グループ化**: 複数ボタンをグループ化して一括移動/編集
- **レイヤー**: ボタンの重なり順序を管理
- **テンプレート**: よく使うボタン配置をテンプレートとして保存
- **AI配置提案**: アクションリストからボタン配置を自動提案
- **コラボレーション**: 複数ユーザーでレイアウトを共同編集

### 調査元

- Hudl Sportscode Comparison: https://www.hudl.com/products/sportscode/tiers
- Hudl Support - Code Window Modes: https://support.hudl.com/s/article/code-window-modes-sportscode
- Hudl Support - Create a Code or Label Button in a Code Window: https://support.hudl.com/s/article/create-code-and-label-buttons-in-a-code-window-sportscode
- Hudl Support - Label Instances While in Code Mode: https://support.hudl.com/s/article/labeling-instances-in-code-mode-sportscode
- Hudl Support - Keyboard Shortcuts: https://support.hudl.com/s/article/keyboard-shortcuts-sportscode
- Hudl SportsCodeManual-2.pdf: https://static.hudl.com/craft/SportsCodeManual-2.pdf

## 関連ドキュメント

- [system-overview.md](./system-overview.md): 全体アーキテクチャ
- [requirement.md](./requirement.md): 機能要件
- [coreTypes.ts](../src/types/settings/coreTypes.ts): 設定型定義
- [CodingPanelWindowScreen.tsx](../src/features/videoPlayer/app/CodingPanelWindowScreen.tsx): 独立ウィンドウ実装
- [FreeCanvasEditor.tsx](../src/features/settings/components/CodeWindowSettings/FreeCanvasEditor.tsx): エディタ実装

編集キャンバスで選択したボタン／リンクの Delete・Backspace は、プロパティのダイアログ、メニュー、入力や変換中には適用しません。

### 純正ショートカットの保存フィールドをローカルで比較する

Hudl 上で架空のボタンに一意な ID `A` を付け、新規テンプレートを未割当・同じ状態で再保存・キーを割当・修飾キーを追加・割当を解除の順で別名保存します。Hudl のバージョンと各状態で表示されたキーを記録します。次のコマンドを Mac 上で、対照として未変更の再保存にも実行します。

```sh
python3 scripts/inspect-sportscode-window.py unset.CWcode2SC --compare-with assigned.CWcode2SC --button-id A
```

比較結果は指定ボタンの追加・削除・変更・比較できなかったフィールド名です。値、ボタン名、スクリプト、ハッシュは出力しません。保存ごとのオブジェクト番号の変化は同じ値として扱います。対照でも変わるフィールドを除き、解除と複数のキーで変化が再現するか照合します。ウィンドウ側の共有マッピング、循環参照、未確認のキーコードはこの比較だけでは特定できません。実行は読み取り専用です。

### 明示設定した排他リンクで記録を切り替える

編集画面でリンクをまだ持たないラベルとコードを排他リンクで結ぶと、「リンク済みのコードだけに付ける」がオンになります。記録中の他のコードには付きません。対象がないときに全体へ付けることはありません。既存のリンク構成を読み込んだ場合や別のリンクを追加した場合は設定を維持します。以前の文書で対象を限定したい場合は、ラベルの「基本」で設定を確認してください。

Sportaglytics の同じコードウィンドウで、2つのコードボタン A・B に排他リンクを設定します。A を開始した後に B を押すと、A の停止と B の開始に同じ操作時刻を使います。逆向きも同じです。開始前・終了後の時間設定がある場合は各ボタンの設定が区間に反映されます。記録中のボタンを改名しても、開始時の行とボタン ID の対応を維持します。別のウィンドウで始めた同名の記録を名前だけで止めません。

この例ではチーム名を入力する必要はありません。純正 .CWcode2SC のリンクは保存値と正規アプリでの動作を照合するまで参照専用です。ここでの排他切替はローカルのコード同士に明示した設定が対象です。

### コードから別のコードを一方向に停止する

同じコードウィンドウで B から A への停止リンクを設定すると、B の記録を開始した時点で A を終了します。A を開始しても B は終了しません。B を終了するときにも A を停止しません。記録中に A の表示名を変更しても開始時の行に保存され、別の文書にある同名の記録には作用しません。対象は Sportaglytics でボタン間に設定したリンクです。

### 収録中に過去の映像を見ながら記録する

[Hudl のモード区分](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US)を参考に、純正由来のウィンドウの「コード」では通常は再生位置を使います。収録中の同じ試合で保存済みの映像区間がある入力が1つ以上あり、それらがすべて録画中のときだけ「Capture（収録時刻で記録）」を選べます。選択すると、映像を一時停止していても収録セッション開始からの経過時間で記録します。保存済み映像の末尾より先にタグが付くことがあります。

収録時計は約 200 ミリ秒ごとに取得します。取得中や古い値では新規入力を止めます。場面記録中は時計を切り替えられません。収録停止や入力切断では最後に確認した収録時刻で記録を閉じます。Capture を解除するまで再生位置でのタグ付けを停止します。映像末尾の欠落や機器の遅延は自動補正しないため区間を確認してください。選択はファイルに保存しません。

### 記録中のコードを保存した色で見分ける

純正ファイルを開き、コード画面で対象をクリックするか割当キーを押します。次の例では記録中は ID が on7 のボタンの背景色、終了後は off2 の背景色を使います。先頭の行がなければ終了後は元の背景色に戻ります。

```text
BUTTON COLOR #"off2"
$current = ($THIS_BUTTON)
IF (BUTTON $current STATE = 1, BUTTON COLOR #"on7")
```

保存名が一意で、対応する時間設定を持つリンクなしのコードが対象です。色は同じ文書の英数字 ID で特定できる、画像・スクリプト・リンクのない不透明な固定ラベルから読みます。停止中でも両方の参照を確認します。判別できないときは対象の記録とその状態に依存する操作を止めます。別名保存では原文と元の色を保持します。

### コードの件数を表示する

記録に使えるリンクなしのコードボタンで次のいずれかを使えます。純正から開いた対応ボタンでは自動表示します。自作ボタンでは「コード画面に SHOW の出力を表示」をオンにします。

- `SHOW COUNT INSTANCES` は表示中のタイムライン全体を数えます。
- `SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)` は記録する行だけを数えます。
- `$n = COUNT INSTANCES WHERE ROW = "Scrum"` の次の行に `SHOW $n` と書くと、その行名に完全一致する場面だけを数えます。直接 SHOW する形と変数を経由する形は上記のどの条件でも使えます。

記録を確定すると1場面につき1件増えます。ラベルの数は影響しません。未接続と0件は区別されます。保存するのは設定と場面で、数字は開き直した試合から計算します。
Report では対象タイムラインを選び、該当場面の再生とプレイリスト追加ができます。これらは手動操作です。次の範囲外の複合命令、未確認のリンクは動かしません。

### 2行の確定件数から割合と表示色を更新する

[Hudl の色分け例](https://support.hudl.com/s/article/dynamically-change-button-color-using-scripted-variables-sportscode?language=en_US&topic=Common_Workflows_Scripting) に沿ったウィンドウを開くと、コード画面で確定済みの2行を数え、指定された色と割合を読み取り専用で表示します。集計ボタンには記録の割当を追加しません。

1. 自分の行を数えるコードをクリックまたは割当キーで開始し、終了してください。未確定の区間は含みません。同じ場面にラベルが複数あっても1件です。
2. Report の「計算に使った場面」で分母と分子の行・件数を確認し、それぞれの場面を再生できます。タイムラインの削除・取り消しにも追従します。
3. 「式を編集」で境界値を変更し、試算で色を確認して適用します。別名保存した .stcw を開き直すと、その試合の値で再計算します。

対象は自分の行だけを数える2個のコード、ID 指定の静的な色4個、割合と整数丸め、上・中・下・両方0の条件を順に記載した式です。数値は整数に丸め、色は丸める前の割合で決めます。例の中間色は60%以上79%未満、上位色は80%以上なので、79%以上80%未満は初期色です。分母が0なら「分母なし」、分母ありで分子が0なら「0%」、件数が届かない間は「未接続」です。記録と割当は参照先のコードだけが担当します。出力表示は Sportaglytics の操作上の補助です。純正のボタン種別や表示フラグの全解釈は確認していません。

### ラベルと時間帯で絞って映像を確認する

ボタンのスクリプトが次の形なら、表示中のタイムラインで確定した場面を数えます。

```text
$n = COUNT "パス" AND NOT "反則" WHERE ROW = "攻撃" AND START TIME >= 60 AND END TIME < 120
SHOW $n
```

ラベル名は完全一致です。同名のラベルが複数グループにあるときも、条件を満たした場面を1件と数えます。2つのラベルを AND、OR、AND NOT で結べます。行の除外は `ROW != "攻撃"` です。開始・終了の値はタイムラインの秒で比較します。グループ指定やラベルの出現回数を集計する命令は対象外です。

同じコードウィンドウ内の重複しないボタン ID を使うと、ボタン名で対象を指定できます。例えば次の定義は、行を示すコードの ID が `attack`、ラベルの ID が `pass` の場合です。参照先は固定名でリンクやスクリプトのないボタンに限ります。

```text
$r = #"attack"
$clips = #"pass" WHERE ROW = $r AND START TIME >= 61 AND START TIME <= 120
SHOW COUNT $clips
SHOW $clips
```

純正ファイルを開き、Report で件数と条件を確認して「場面を再生」「プレイリストに追加」を押します。上のように集計と場面の指定が同じ組は Report 専用です。ボタン種別が不明な場合も、安全に読める一組の条件だけを独立して表示します。元ボタンのクリックやキー、Make movie の自動実行、Toggle やリンクは有効になりません。条件の不一致や未対応命令があれば集計しません。

### 保持率や平均時間を計算して元の場面を調べる

直接開いたコードウィンドウの Report でタイムラインを選びます。次の式では「攻撃」と「守備」の確定した各場面の長さを足し、そのうち攻撃の占める割合を表示します。時間が重なる場面も個別に加算します。分母がゼロなら「分母なし」、攻撃だけがゼロなら「0%」です。

```text
$a = LENGTH INSTANCES WHERE ROW = "攻撃"
$b = LENGTH INSTANCES WHERE ROW = "守備"
$total = $a + $b
$ratio = $a / $total
SHOW ROUND ($ratio * 100, 0)
```

「計算に使った場面」を開くと、条件ごとの件数と時間を確認して再生・プレイリスト追加ができます。場面の編集や取り消しでも数値が更新されます。別名保存した .stcw を開くと、保存された式で接続先のデータを集計し直します。

行は固定名か重複しない固定ボタンの ID で指定できます。時間同士・件数同士の加算と比率、時間を件数で割る平均に対応します。例えば、同じ行の合計秒数と場面数をそれぞれ $duration と $count に代入した次の行から平均を表示できます。

```text
$mean = ROUND (($duration / $count), 1)
SHOW TIMER2 ($mean, 1)
```

[TIMER](https://support.hudl.com/s/article/timer?topic=Glossary) は時・分・秒、[TIMER2](https://support.hudl.com/s/article/timer-2-sportscode?topic=Glossary) は通算分・秒を表示します。小数は0〜3桁です。式全体を読める場合だけ Report に表示します。変数は先に定義し、空行を除いて32行以内に収めます。棒グラフ描画や未対応の命令を含むスクリプトの一部分だけを実行することはありません。

### 最初の数件や指定した順番の場面に戻る

Report では、次のような保存済みの式を表示できます。最初の例は全体の5・6件目、2番目の例は末尾から3件目の長さを扱います。各ブロックは別々のボタンに設定します。

```text
$clips = INSTANCES LIMIT 4, 2
SHOW COUNT $clips
SHOW $clips
```

```text
$t = LENGTH INSTANCE[-3]
SHOW $t
```

「元の場面を確認」で該当する行・時刻・メモを確認し、「前へ」「次へ」で対象を選びます。表示中のタイムラインを停止した状態で「タイムラインで選択」を押すと、その場面だけを選択して開始位置に戻ります。ラベルモードに切り替え、クリックまたは設定済みキーでラベルを付け、Report に戻ると結果が更新されます。Report 自体は場面を書き換えません。参照中の別タイムライン、再生中、収録中、アングル調整中は移動できません。

- LENGTH INSTANCE[n] は開始時刻順です。1から順に、負数なら末尾から数えます。0は使えません。
- LIMIT n は先頭 n 件、LIMIT m, n は m 件を除いた次の n 件です。単一行・単一ラベルの条件は絞り込んだ後に件数を制限します。並び順は開始時刻順で、同時刻が選択の境界をまたぐときは場面を推定しません。
- 負の LIMIT は、行に対する INSTANCES WHERE ROW = "行名" LIMIT -1,-1 の最終1件だけが対象です。開始時刻と記録した順番が異なる場合の純正同等性は未確認です。

### Report で式を試し、映像を確認してから保存する

[Hudl の Calculate Time & Length](https://support.hudl.com/s/article/calculate-time-length?topic=Common_Workflows_Scripting) の最初の例を使います。Building は例の行名で、製品が特別扱いする名前ではありません。

```text
$b = length instances where row = "Building"
SHOW TIMER ($b,0)
```

1. 試合を開き、コードウィンドウを開きます。新規に作る場合は「編集」でリンクのないコードボタンの Script に式を入力します。この式のボタンは記録やキー操作を行いません。
2. Report で対象タイムラインを確認し、既存の時間・平均・割合などのカードから「式を編集」を開きます。対応する式全体を入力し「試算する」を押します。行名、件数、時間を確認し「場面を再生」で映像を確認します。合成例で Building が 6〜7 秒の1件なら 0:00:01 です。
3. 原稿を変えると試算を破棄します。未対応命令、解決できない参照、記録を起動する式は試算から適用できません。「キャンセル」で元の式に戻ります。
4. 「式を適用」で現在のコードウィンドウに反映し、「別名保存」で .stcw に保存します。再オープン時は開いている試合で再計算します。結果や映像は式に埋め込みません。

[Hudl のモード説明](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US) に沿い、Report はタイムラインを変更しません。試算、適用と映像確認の画面は Sportaglytics の補助機能です。純正形式への書き戻しや未知のリンクの実行は含みません。

### グラフの形式と再生する場面を確認する

1. Report で対象の試合とタイムラインを確認し、CHART を含むカードの「式を編集」から「試算する」を押します。例えば下の式は、攻撃の行で「パス」と「成功」の両方が付いた場面と、開始から60秒未満に始まったシュートを数えます。ラベルが重複していても、1系列内では1場面を1件として扱います。

   ```text
   $passes = "パス" AND "成功" WHERE ROW = "攻撃"
   $shots = "シュート" WHERE ROW = "攻撃" AND START TIME < 60
   CHART(COUNT $passes, "パス成功", COLOR(0,50,70), $passes)
   CHART(COUNT $shots, "最初の1分のシュート", COLOR(95,55,10), $shots)
   ```

2. 「グラフ形式」で横棒・縦棒・積み上げ横棒・積み上げ縦棒・円・ドーナツを選びます。件数の式ではヒートマップも使えます。件数の場合は「表示内容」で値・割合・両方を選べます。割合の分母は全系列の合計です。複数系列に該当した場面はそれぞれに入ります。合計0件のときは割合を表示しません。式ですでに計算した保持率はそのまま表示します。
3. 「式を適用」後、グラフまたは系列名を押すと、第4引数で明示した場面を再生します。件数と同じ場面変数を指定してください。第4引数のない系列は「計算に使った場面」から内訳を確認できます。表示の変更だけでも適用できます。
4. 別名保存し、再度開くと同じ形式で現在の試合から再集計します。「自動（横棒）」に戻すと表示指定を外せます。この表示設定は Sportaglytics の作業文書用です。元の純正グラフの種類や配置は復元していません。

### ラベルグループでグラフを分ける

「試算する」を押してから、ヒートマップでは X と Y に異なるグループを選びます。積み上げ横棒・縦棒では軸名を入力でき、件数を表示するときは棒を分けるグループも選べます。グループの候補は対象タイムラインにあるラベルです。

- 軸の値がない場面と、同じ軸に異なる値が二つ以上ある場面は図から除き、除外数を表示します。同一の値の重複は一つにまとめます。「計算に使った場面」から図に入らなかった場面も確認できます。
- ヒートマップの割合は系列内、区分別の積み上げの割合は各棒内で計算します。各軸32値まで、全系列合計で1024セルまでです。第4引数で再生する集合を指定した系列では、数値の入ったセルや棒の区分を押すと、その場面だけが再生されます。
- 新しい軸設定や次のボタンを含み、自動メモ入力を使わない文書は STCW v8 で保存します。以前のバージョンでも使う文書は「別名保存」でコピーを作成してください。

### 見出しと再生ボタン

編集でキーとリンクを持たない作業用ボタンを選び、「基本」のタイプを変更します。未判定の純正ボタンの種類は変更しません。

- **Inactive** は見出しや背景に使います。記録操作には反応しません。たとえば「Script」で ID を `ink` にして背景に6桁の色を指定し、Action Toggle の「Script」に次の2行を書くと、オンの間だけその色になります。参照先には別のスクリプトや重複した ID を使えません。

  ```text
  $s = ($this_button)
  IF (BUTTON $s STATE = 1, BUTTON COLOR #"ink")
  ```

- **Action Make Movie** は次のように同じ集合の件数と場面を指定します。記録と収録を終えてからコード画面でボタンをクリックすると、対象の場面が順に再生されます。Report でも件数や映像を確認できます。新しい動画ファイルや記録行は作成しません。

  ```text
  $p = INSTANCES WHERE ROW = "Shot"
  SHOW COUNT $p
  SHOW $p
  ```

### 記録中のメモ

[Live Instance Notes While Coding](https://support.hudl.com/s/article/live-notes-while-coding-sportscode) と [Hudl のショートカット一覧](https://support.hudl.com/s/article/keyboard-shortcuts-sportscode) を参照。

1. 映像とコードウィンドウを開き、コードモードでコードを開始します。収録中は開始前に再生位置と Capture のどちらを基準にするか選びます。
2. コードウィンドウの操作面で Control と = を押すか、ツールバーの「記録中のメモ」をクリックします。割当が競合する場合や、配列の都合で Control と = が届かない場合はボタンから開いてください。
3. 同時に複数のコードが開いている場合は対象を一つ選びます。メモを入力し、変換確定後の Enter または「メモを反映」で記録中のコードに付けます。入力欄では再生やタグ付けを行いません。
4. 同じコードの再操作などで場面を確定すると、メモ・時間・ラベルが一緒にタイムラインへ保存されます。記録の全取消ではメモも破棄します。入力中に自動終了した場面のメモはタイムラインで編集してください。

対象の明示選択、同じ記録に再度開いた場合の編集、単一行4096文字枠はこのアプリの扱いです。入力途中や記録途中でアプリを終了した場合の復元は対象外です。純正形式の設定・スクリプトの実行権限や数値リンクの解釈は変えません。

### コードの開始・終了に合わせてメモを入力する

[Hudl の操作説明](https://support.hudl.com/s/article/add-notes-on-activation-or-deactivation-sportscode) に沿って、メモを入力するタイミングをコードごとに選択できます。

1. 「編集」でコードボタンをダブルクリックし、Inspector の「自動メモ入力」で「記録開始時」か「記録終了時」を選びます。「なし（手動のみ）」に戻すと自動では開きません。
2. 「別名保存」で設定を残します。自動メモを含む設定は STCW v9 以上になります。旧版でも使うファイルは別に残してください。
3. 「コード」でボタンをクリックするか割当キーを押します。対象のコードウィンドウに出た場面名を確認し、メモを入力します。ほかの窓で操作した場合は対象の入力欄を選んでください。
4. 日本語変換を確定してから Enter でメモを追加します。空欄、Esc または「スキップ」で入力だけを取り消せます。記録はそのまま続けられます。

入力中も記録時計は進みます。固定長で終了したときや、起動リンクで独立に始まった記録が停止したときも、対象の場面にだけ反映します。区間を複製するだけのリンクは入力を増やしません。複数の要求は記録窓ごとに順番に表示します。取り消した記録のメモは残りません。終了後に重複区間が結合された場合は残った場面に追記します。終了から入力確定までに同じタイムラインで元に戻す・やり直す操作をした場合は誤記入を避けるため追記を中止します。タイムラインで対象を確認してください。

設定は Sportaglytics のコードに明示できます。純正の自動メモ設定を識別できる保存値は未確認です。記録中の手動入力は引き続き Control + = で使えます。未確定の入力や入力待ちリストは再起動で復元されません。

### 件数を表示しながら別ボタンの記録条件に使う

たとえば、ID が phase7 のコードに `SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)` があり、ラベルに `IF (BUTTON #"phase7" STATE = 1, RENAME GROUP "Phase")` があるファイルを開きます。

1. コード画面で phase7 を開始します。初回の確定件数がまだ 0 でも、ラベルが使える状態になります。
2. ラベルをクリックするか割当キーを押し、コードを終了します。タイムラインでグループと時刻を確認します。件数が増えた後も、次の開始までラベルは条件待ちです。
3. 保存して開き直すと、試合から件数を読み直します。記録中だった状態や一時的な表示名は定義に書き込みません。

対応するコード名の式では、一つの名前参照に接頭辞だけ、接尾辞だけ、または両方を付けられます。記録条件による改名と色指定は同じコード ID の組に限ります。リンク先の動作が未確認のときは、その状態を前提にした記録も保留します。警告に表示される直接参照の行を確認してください。

### 純正コードボタンの記録設定

- 「コード」または Capture に入ると、行の自動作成が有効で記録できるコードを記録先に追加します。同じ名前の行やクリップがある場合はそのまま使います。空行を作るだけで映像区間は作りません。元に戻した行は同じモードにいる間は再作成されません。
- 「全確定」またはその Tab 操作では、全終了から除外したコードは動き続けます。対象のコードをもう一度押すと個別に停止できます。固定長の期限や全取消は別の操作です。
- ラベル禁止のコードには記録中の追加ラベルが入りません。「最後に押したときのみ」のコードは同じ記録窓で次のコードを開始するまでラベルを受け取ります。すでに付いたラベルは保持します。ラベルモードで選んだ場面の編集とは独立です。
- 位置を固定したボタンは編集時の X と Y を維持します。サイズとタイトルは変更できます。
- 古い編集用コピーに設定が残っていない場合は、元のコードウィンドウから開き直してください。原本の同じボタンと照合できるときに設定を復元します。

### 集計した場面を確認する

「Report」を開き、行名とラベルの条件を確認して「場面を再生」を押します。同じ場面に複数の対象ラベルが含まれても、再生は一度です。種類未確定の純正ボタンは、対応している集計式の結果だけを Report に表示します。編集画面の種別・動作の保存値は照合用です。明示的に作った Action Make Movie は「コード」のボタンにも件数を表示し、クリックで再生できます。

### 数値座標で映像を探す

Report の件数グラフで「式を編集」→「試算する」からヒートマップを選び、X・Y に異なるラベルグループを指定します。「座標の原点」で四隅から一つを選び、X・Y 上限と列数・行数を入力し、式を適用して作業文書を保存します。各軸は 0 から上限まで。内部境界上の値は大きい側、上限は最後の区画に入ります。空白、数値以外、範囲外、同じ軸に複数の異なる値がある場面は除外します。件数の元映像に結び付いた系列はセルから対象区間を再生できます。

「カテゴリ別」を選ぶと従来の文字列集計に戻ります。座標は Sportaglytics の明示設定であり、純正ファイルの不明な番号には割り当てません。旧版向けには座標を適用する前のファイルを残してください。

### 別のコードウィンドウの配色を使う

編集モードで作成したコードまたはラベルをダブルクリックし、Inspector の「Sportscode の配色を選ぶ…」から .CWcode2SC を開きます。番号と基本色で見本を選び、必要なら「幅と高さも合わせる」にチェックして適用します。選択した全ボタンがキャンバスに収まる場合に寸法を適用できます。小さいボタンの削除には Inspector を使います。

取り込むのは原本の不透明な基本色と、読み取れた不透明な文字色、任意の寸法です。画像、透明度、形状、条件による色の変化は再現しません。名前、キー、スクリプト、リンク、記録設定は編集先のままです。元に戻す・やり直しで確認し、編集先を別名保存してください。見本のファイルには書き込みません。

### 切替時に前後の区間へラベルを付ける

1. 編集でコード A、B とラベルを作成します。A と B に排他を設定するか、B から A を停止するリンクを設定します。
2. B をダブルクリックし、Inspector の「リンク設定」で「リンク先コード / ラベル」からラベルを選びます。「終了する区間にラベルを付ける」を追加すると A の記録に付きます。別のラベルを「開始する区間にラベルを付ける」で追加すると B の記録に付きます。
3. 別名保存し、コードモードで A、B の順にボタンか割当キーで開始します。A を記録していなければ以前の確定行は変更しません。前の対象が複数ある場合は警告を表示して止まります。

切替設定を含む作業ファイルは STCW v10 です。旧版と共用する場合は元のファイルを残してください。文書内の明示したリンクだけを使います。起点自身に設定した ID が一意なら、起点の名前をラベルに使う単独の `RENAME #"id"` も利用できます。純正の未確認リンク、他のコードを同時に独立起動する起点、対象を限定済みのラベルはこの設定に使えません。

### 編集したボタンと時間の集計

[ボタンの複製](https://support.hudl.com/s/article/copy-buttons-in-code-window-sportscode?language=en_US)は同じ編集画面で選択したボタンを右クリックしてコピーし、余白を右クリックして貼り付ける。割当と識別子は複製しない。別文書や OS のクリップボードとの交換は対象外。

[ポゼッション表示](https://support.hudl.com/s/article/percentage-ball-possession-bar-sportscode?language=en_US)では、自作の Inactive に固定の行名と一意の ID を与え、2行の確定時間から比率を求める。棒を構成する各ボタンは名前を NUMBER で数値にし、整数を加えたしきい値と別ボタンの丸めた出力を比較する。色には同じ文書の静的な色見本2つを使う。分母が0なら色を算出しない。記録用のキー、動的なチーム名、純正役割の推定、任意式の評価は扱わない。

### 純正由来のボタンを配置し直す

編集モードでボタンをダブルクリックして Inspector を開きます。「配置」で位置の固定を切り替えます。固定したままでも幅と高さは変更できます。元の固定設定を読めないボタンは移動できません。

「スタイル」で背景色、枠線の色や幅、文字サイズを変更できます。純正由来のボタンではタイトルの表示・折り返し、判別できたコードとラベルの種類マークも選べます。原本の画像や実行中のスクリプトが背景色の上に表示される場合があります。「外観を原本に戻す」は位置・サイズ・固定・割当キーを残します。

変更は Sportaglytics の作業文書に保存されます。原本の ID や式を変更するとリンクの照合が外れます。連動が必要な場合は Inspector の Script タブで変更を戻し、コードモードの連動表示を確認してください。
