import {
  primitiveShape,
  primitiveSpacing,
} from '../../src/design-system/tokens/primitive';
import { createSemanticTokens } from '../../src/design-system/tokens/semantic';
import {
  fontFamilies,
  typographyScale,
} from '../../src/design-system/tokens/typography';
import { zIndexTokens } from '../../src/design-system/tokens/zIndex';

type HelpSection = {
  id: string;
  title: string;
  summary: string;
  steps: string[];
};

const sections: HelpSection[] = [
  {
    id: 'packages',
    title: 'パッケージ管理',
    summary: '最近の作業を再開・既存パッケージを開く・新規作成',
    steps: [
      '起動画面の「最近開いたパッケージ」から作業を再開できます。「履歴を検索」で名前・チーム・保存場所を絞り込み、行をクリックまたはTabで選んでEnterを押してください。行末の×は履歴だけを除き、ファイルを削除しません。',
      '更新前のバックアップの確認中は「読み込みをキャンセル」で起動画面へ戻れます。更新・復旧中は完了を待ってください。失敗した場合は画面に残るエラーの詳細を確認できます。保存場所や外付けドライブを確認して「もう一度開く」で再試行するか、別の保存先を選び直してください。',
      '別の既存パッケージは「パッケージを開く」または ファイル > 開く > パッケージ… から選択できます。プロジェクトのファイルまたはフォルダをホーム画面へドラッグ&ドロップして開くこともできます。',
      'ファイルやフォルダは同じ「パッケージを開く」で選び、形式は内容から自動判定します。既知の旧構造だけを別の.stpkgへコピーし、原本は更新しません。容量・権限・参照不在のエラーを確認し、保存先の取消では移行を完成させません。未知versionとSportscodeネイティブ形式は未対応です。',
      'Timeline読み込み失敗では編集・自動保存を抑止します。映像と独立Timelineの「再読み込み」で復旧してください。保存失敗では変更を保持して「保存を再試行」を表示します。エラーが消える前に終了しないでください。',
      '新しい分析を始める場合は「新しいパッケージを作成」または ファイル > 新規 > パッケージ… から、映像・アングル・チーム名を登録します。映像ファイルを起動画面へ直接ドロップする操作には対応しません。',
    ],
  },
  {
    id: 'playback',
    title: '映像再生と同期',
    summary: '複数アングルの再生と同期位置の調整',
    steps: [
      'パッケージ読込後は共通タイムライン上で各アングルを再生します。Spaceで再生/停止、左右の矢印キーと修飾キーで低速・高速・逆再生を操作できます。',
      'パッケージを開くと再生画面を操作したまま独立タイムラインも表示されます。別の窓から映像へ戻るには、ウィンドウ > 再生画面を表示 を選びます。窓のタイトルは「再生画面」「タイムライン」で区別できます。',
      '手動同期モード（Cmd/Ctrl+Shift+T）で数字キーでアングルを表示し、独立タイムラインの赤いつまみで同じ瞬間に合わせて「同期点を設定」して「アングルを同期」を押します。数字キーでアングルを切り替え、同じキーまたは0で全表示へ戻ります。Spaceで再生/停止、左右キーでローカル映像の実フレームをコマ送り、Shift+左右で1秒移動、Sで同期点を設定します。後半でも同じ手順を繰り返し、「保存して閉じる」でPlaylistと書き出しへ反映します。',
      '「今の位置で同期」は既定で Cmd/Ctrl+Shift+M です。同期画面では表示中のアングルに同期点を設定します。設定 > ホットキー で現在の割り当てを確認・変更できます。',
    ],
  },
  {
    id: 'tagging',
    title: 'タグ付け（コードウィンドウ）',
    summary: 'アクション記録・ラベル付け・コードウィンドウの編集',
    steps: [
      'コードウィンドウのアクションボタンを押すと記録を開始し、同じアクションをもう一度実行すると終了します。ボタンに割り当てたホットキーからも同じ処理を実行できます。',
      'ラベルモードで行名をクリックし、Cmd/Ctrl+クリックで行を追加します。Tabで再生位置から次の場面へ、Shift+Tabで前へ移動し、ラベルのクリックや割当キーで付与します。タイムラインのEscapeで解除します。',
      '対応する純正の色指定式があるコードは、クリックや割当キーで記録すると背景色が切り替わります。終了時は指定した待機色または元の背景色に戻ります。',
      '自己行の件数を表示するコードも、記録中は STATE から参照できます。純正リンクのために判定できない直接の参照は、警告の行番号を確認してください。',
      '対応する2行の割合と色の式は、記録確定後に更新します。Report の「計算に使った場面」から対象を再生し、「式を編集」で境界値を試算できます。',
      '試合を開いたままコードウィンドウだけを閉じたときは、同じ文書をもう一度開くと記録を続けられます。別の文書に切り替える前に、記録中のコードを確定または取り消してください。',
      '記録中のメモはコードウィンドウで Control + = またはメモボタンから開きます。対象を選び、入力を Enter で反映してコードを閉じるとその場面に保存されます。全取消ではメモも破棄します。',
      'コードモードで記録中は全確定（Tab）でまとめて記録できます。全取消（Esc）は未確定のコードとラベルを破棄します。確定した場面と進行中の映像収録は残ります。入力欄や他の割当がキーを使う場合はボタンをクリックしてください。',
      'コードウィンドウは映像画面とは独立したウィンドウです。コード / ラベルを切り替えながら操作し、必要な場合だけ編集モードへ切り替えます。',
      '編集モードではボタンの位置・サイズ・文字サイズ・色・ホットキー・リンクを変更できます。ディアクティベートリンクは元のボタンの記録開始時にだけ発火し、元のボタンの記録終了時には相手を停止しません。編集モード中は通常のコーディング用ホットキーを無効化します。',
    ],
  },
  {
    id: 'timeline',
    title: 'タイムライン編集',
    summary: '行・インスタンス・表示倍率を編集する',
    steps: [
      'Report の時間や割合のカードで「式を編集」から「試算する」を押すと、集計対象の映像を確認できます。「式を適用」の後にコードウィンドウを保存してください。',
      'Report の「元の場面を確認」から、停止中のタイムラインで対象を1件選択できます。修正するときはラベルモードに切り替えます。',
      'LENGTH で行の合計時間や、行内で指定ラベルが付いた場面の時間を確認できます。対象のラベル名が同じ場面に複数あるときは「算出不可」と表示します。',
      'Report では保存された対応式から行の合計時間、平均時間、割合を計算します。「計算に使った場面」を開くと条件ごとに再生・プレイリスト追加ができます。対象がなく割れない場合は「分母なし」と表示します。',
      'COUNT の GROUP は同じ場面に指定グループがあるかを判定します。指定のラベルとグループが別のタグにあっても対象です。ラベル名を指定した GROUP != は、そのグループがない場面を数えます。',
      'COUNT ではラベル名、対象行、開始・終了秒を組み合わせて場面を絞れます。Report 専用の集計は、条件を確認して「場面を再生」か「プレイリストに追加」を選びます。純正ボタンの操作やキーは無効のままです。',
      'コードボタンの SHOW COUNT INSTANCES は表示中のタイムラインの確定した場面数を表示します。WHERE ROW = ($THIS_BUTTON) は自分の行に絞ります。Report から対象場面を再生したりプレイリストへ送れます。',
      'コードウィンドウのコード／ラベルモードでもCmd/Ctrl+Fで同じFindを開けます。「ラベルで絞り込み」ではグループと値を選び、AND・ORや条件のクリックで除外を指定します。ラベルモードで結果の場面を修正すると一覧が更新されます。同じ文書で開き直すと条件が戻ります。',
      '「Find → Find を開く」またはCmd/Ctrl+Fで専用のFindを開き、表示中のタイムラインの行名・ラベル・ノートを検索し、Enterで先頭へ移動します。結果から全文確認・再生・元の場面への移動・編集・Playlist追加へ進めます。検索欄のEscは語とラベル条件をクリアし、条件がなければ閉じます。アクション選択中にTimeline本体またはタグへフォーカスすると、Tabで同じアクションの次、Shift+Tabで前へ巡回します。Escapeで選択を解除すると通常のTab移動へ戻ります。入力欄・ボタン・検索欄では通常のfocus移動です。Option/Alt+上下も使えます。検索は保存データや書き出し対象を変えません。',
      'ウィンドウ > タイムラインを開く で独立タイムラインを表示します。下部フッター左の「＋」で行を追加し、右側の「− 100% ＋」で表示倍率を変更できます。ピンチ、またはCmd/Ctrlを押しながらホイール操作でも、ポインター位置を中心に最大100倍まで拡大できます。',
      'インスタンスをクリックすると選択し、ドラッグすると別の行へ移動できます。Option/Altを押しながらドラッグするとコピーします。複数選択した状態では選択中のインスタンスをまとめて移動・コピーできます。',
      'アクションのない場所をクリックすると選択と枠を解除します。空いている範囲をドラッグすると範囲選択できます。インスタンスを右クリックすると、編集・削除・複製・ジャンプ・プレイリスト追加などの操作を開けます。Delete/Backspaceでは選択中のインスタンスをまとめて削除し、Cmd/Ctrl+Zで戻せます。Enterまたはダブルクリックで編集できます。',
      'Cmd/Ctrl+Aで全インスタンス、行が選択中ならその行内だけを選択します。行の右クリック「行内のインスタンスを選択」でも、行を残して一括削除・コピーできます。Escapeで選択を解除します。入力欄やダイアログでは文字編集とTab移動を優先します。',
      '1件を選び区間内に再生位置を合わせ、右クリック「再生位置で分割」またはCmd/Ctrl+Shift+Kで2分割します。同じ行の2件以上は「選択を1区間に結合」またはCmd/Ctrl+Shift+Jでまとめます。結合は間の空白を含み、ラベル・メモを保持します。いずれもCmd/Ctrl+Zを1回で取り消せます。',
      '行ヘッダーをCmd/Ctrlクリックすると複数の行を選択できます。行のDelete/Backspaceは確認後に所属インスタンスごと削除します。行の削除は取り消せません。',
      'インスタンスの左右端を Command+Option（WindowsではCtrl+Alt）を押しながらドラッグすると、未選択でも開始・終了位置を調整できます。既存の選択は変更しません。マウスを離すと確定します。途中でキーを先に離しても操作は継続し、Escまたはウィンドウからフォーカスを外すと取り消します。同じ修飾キーで行内の赤い線からドラッグすると新しい区間を作成できます。端の調整中は再生位置が追従し、新しい区間の作成中は再生位置を維持します。',
      '赤い再生位置バーは最上段の目盛りクリック・ドラッグ、またはつまみのドラッグで動かします。行内の通常クリックではシークしません。Cmd/Ctrl + Option/Altでアクションの端を調整すると映像もその位置へ追従します。つまみの左右キー・Home/End、右クリックメニューのジャンプ、再生ツールバーでも位置を操作できます。',
      '行はドラッグまたは右クリックで並べ替え・編集できます。上部の並べ替えメニューでは、色・名前・インスタンス数で行をまとめて並べ替えられます。Undo/Redo は Cmd/Ctrl+Z / Cmd/Ctrl+Shift+Z です。',
    ],
  },
  {
    id: 'stats',
    title: '分析',
    summary: 'ダッシュボード・モメンタム・クロス集計を確認する',
    steps: [
      'ウィンドウ > 分析を開く、または既定の Cmd/Ctrl+Shift+A で分析を開きます。',
      'ダッシュボード・モメンタム・クロス集計を切り替え、チーム / アクション / ラベルで対象を絞り込めます。',
      'クロス集計では軸を切り替えられ、セルから該当インスタンスへ移動できます。',
    ],
  },
  {
    id: 'export',
    title: 'エクスポート / インポート',
    summary: 'タイムラインと映像クリップを入出力する',
    steps: [
      'ファイル > エクスポート から、タイムラインを JSON / YouTube用CSV / 分析用CSV / SCTimeline（JSON）で出力できます。',
      '映像クリップは ファイル > エクスポート > 映像クリップ（オーバーレイ付き）から書き出します。対象パッケージのタイムラインに設定を開き、閉じている場合は再表示します。プレイリストを操作中なら、そのプレイリストの設定を開きます。書き出し中は専用進捗ウィンドウで進行状況を確認できます。',
      'PlaylistのPaintも映像に合成されます。各アングルの描画、追尾、フリーズと芝色処理を保持し、フリーズ中は音声を無音にします。2画面は縦横比を保って高さを揃えます。',
      'エンコード前に必要なローカル映像・元クリップと保存先を確認します。欠落があれば接続やファイルの場所を直して再試行してください。既存と同名の動画は連番で保存します。空き容量や開始後のドライブ切断は別途確認が必要です。',
      '書き出しに失敗した場合は、まず元映像の場所、保存先の書き込み権限、空き容量を確認してください。進捗ウィンドウの「エラー詳細を表示」から技術情報も確認できます。',
      '「ファイルを開く」や起動画面へのドロップで、書き出した Edit List XML 1件と連続映像1本だけの .scpkg を開けます。XML の時刻を補正せず、原本を変更せずに端末内に作業用コピーを保存します。開始日時や補正がある場合は「Sportscodeデータから作成」を使います。',
      'ミュート指定のある .SCVideo は「対象を無音にして開く」で対象の音声を除いた作業コピーを作れます。作業コピーでは対象の音声を再生・書き出しできません。原本と他のアングルの音声は残ります。',
      '「パッケージを開く」で .SCVideo を選びます。タイムライン1件で各アングルの連続映像が1本ずつ、開始位置0秒・ミュートなしなら、端末内に映像を含む作業用コピーを作ります。同じ原本を開くと編集を再開できます。副映像だけを変更しても別の作業になります。',
      '各アングルが開始位置0秒の映像1本で、連続する主映像と対応する無音の副映像がある場合、副映像の編集リストに明記された開始の遅れや途中の空白を自動で維持します。以前に保存した作業コピーは作り直しません。',
      '分割された .SCVideo は全映像に時差付きの QuickTime コンテンツ作成日時がある場合に、配置を確認できます。各カメラの時計が一致し、表示された先頭日時がタイムラインの0秒に対応する場合だけ「日時で配置して開く」を選びます。途中の空白を保ち、場面の時刻を変えません。',
      '起動画面の「Sportscodeデータから作成」で、Edit List XMLまたは対応する旧.TLCodesと元映像1本を選び、別プロジェクトを作ります。開始日時や前後半は自動推測せず、映像尺超過は拒否します。対応範囲はパッケージ互換の説明をご覧ください。',
      'JSON/CSV/SCTimelineの既存出力は場面中心で、空行や行固有IDを完全保存しません。完全な分析の保管には.stpkgを使用してください。SCTimelineはJSONで、XML出力ではありません。',
      'ファイル > インポート から JSON / SCTimeline（JSON）を読み込み、通常のタイムラインとして編集できます。',
    ],
  },
  {
    id: 'playlist',
    title: 'プレイリスト',
    summary: '選択した映像区間をまとめて再生・提示する',
    steps: [
      'タイムラインでインスタンスを選択し、右クリックまたは既定の Cmd/Ctrl+Shift+P からプレイリストへ追加します。',
      'ウィンドウ > プレイリストを開く で専用ウィンドウを表示し、再生順の並べ替え、フリーズフレーム、描画、ノート編集、ループ設定を行えます。',
      'Organizer の「行を追加」「行操作」でテーマを整理します。クリップは行へドラッグするか、移動先の行操作から移せます。行の並べ替えと所属変更は、Sorter の全体再生順を保ちます。',
      '行操作から、その行だけを再生・MP4出力できます。「Organizer の行ごと」は同名の行も別ファイルにし、「アクションごと」は従来どおりアクション名で分けます。',
      '行の先頭や選択項目の後にタイトル・本文・画像付きのスライドを追加し、表示秒数を指定できます。Sorterで移動し、前・次で手送りできます。',
      'Organizer の「元 #」は追加時のタイムライン行内の場面番号です。映像上の「場面テキストを表示」で現在の行名・番号、ラベルとノートを確認できます。MP4 に含めるかは書き出し時に指定します。',
      'プレイリストからメインプレイヤーへ再生位置を連携できます。',
    ],
  },
  {
    id: 'paint',
    title: 'Paintで描画・追尾・戦術盤',
    summary: '選手を示す図形と、時間ごとの位置を編集する',
    steps: [
      'プレイリストでクリップを選んでPaintへ切り替えます。左のツールで描画し、右ペインのスタイル・動き・ピッチ・素材で調整します。右ペインは折りたためます。選手リンクは選手を順にクリックし、2〜15人でEnterまたは「リンクを確定」で確定します。',
      '図形を選択すると下部タイムラインに位置キーが表示されます。点をクリックしてその時刻へ移動し、映像上で位置を直します。点の横ドラッグで時刻を変更でき、拡大して近い点を選べます。開始位置のキーは時刻変更・削除できません。',
      'Delete / Backspaceは、位置キーを選択していればその点、図形だけを選択していれば図形を削除します。Paint中はクリップ削除を抑止します。文字や数値の入力中は通常どおり文字を消します。Cmd/Ctrl+Zで取り消せます。',
      '自動追尾では「動き」から対象範囲を指定し、選手の上半身の輪郭や識別できる模様を囲んで実行します。完全に追えた結果は自動反映され、途中結果は確認して採用します。追尾は映像の模様を利用するため、遮蔽・画面外・似た選手への重なりでは手動補正が必要です。',
      'ピッチの「4点で較正」で全面・ハーフなどの範囲を選び、俯瞰図と映像の番号を合わせます。別フレームでは線の一致を再確認します。「戦術盤を開く」で選手・ボール・矢印を配置し、映像から端末内で配置候補を認識できます。候補のチームと足元位置は手動で確認してください。戦術盤はPNG画像にでき、確定後にPlaylistを保存すると再利用できます。',
      'ディスクなどを足元へ置くと芝色処理が有効になり、芝以外を手前に残します。人物認識ではないため、緑色のユニフォームや芝以外の床では調整が必要です。「プレゼン」は提示に使うツールを絞った表示です。',
    ],
  },
  {
    id: 'settings',
    title: '設定とコードウィンドウ',
    summary: 'テーマ・オーバーレイ・ホットキー・コードウィンドウを管理する',
    steps: [
      'SporTagLytics > 設定… または Cmd/Ctrl+, で設定を開きます。未保存の変更がある状態でタブを切り替える場合は確認が表示されます。',
      '一般ではテーマとクリップオーバーレイ、ホットキーでは再生・同期・分析・Undo/Redoなどの割り当てを編集できます。',
      'コードウィンドウは ファイル > 新規 > コードウィンドウ… で作成し、ファイル > 開く > コードウィンドウ… から既存の .stcw を開きます。レイアウトの編集・保存はコードウィンドウ内の編集モードで行います。',
    ],
  },
  {
    id: 'shortcuts',
    title: 'キーボードショートカット',
    summary: '高速に分析するための主要操作を確認する',
    steps: [
      'Space: 再生/停止。Right / Left: 0.5倍速の順再生 / 逆再生。Shift、Command/Ctrl、Option/Altとの組み合わせで速度を切り替えます。',
      '既定では Cmd/Ctrl+Shift+S: 自動同期、Cmd/Ctrl+Shift+R: 同期リセット、Cmd/Ctrl+Shift+M: 今の位置で同期、Cmd/Ctrl+Shift+T: 手動同期モードです。',
      'Cmd/Ctrl+Shift+A: 分析、Cmd/Ctrl+Z / Cmd/Ctrl+Shift+Z: Undo / Redo。実際の割り当ては 設定 > ホットキー が正本です。',
      '純正コードウィンドウを開いたら、編集モードの「ボタン名を一括変更」で ID と名前のセットを指定した CSV を選べます。記録に使うコード名・ラベルを確認して変更し、作業文書に保存します。純正原本や以前の場面は変わりません。',
      '編集モードの「記録前に確認するキー割当」から競合するボタンを確認できます。Inspector の「基本」でホットキー欄を選択し、キーを押して変更、Delete を2回押して解除、Esc で取消します。複数選択中も割当の変更は開いたボタンだけに適用されます。',
      'コードウィンドウのボタン用ホットキーはレイアウトごとに設定できます。チームやアクションごとの割り当てもコードウィンドウ設定に従います。',
    ],
  },
  {
    id: 'troubleshooting',
    title: 'トラブルシューティング',
    summary: '再生・同期・書き出し・保存の問題を切り分ける',
    steps: [
      '映像を再生できない場合は、元ファイルが移動・削除されていないか、アプリから参照できる場所にあるかを確認してください。',
      '同期が合わない場合は、自動同期を再実行し、必要に応じて同期オフセットをリセットしてから手動同期を行います。',
      '画面下部にエラーが表示された場合、対処方法を先に確認してください。「エラー詳細を表示」がある場合は、原因調査に必要な技術情報を展開できます。エラー表示は内容を確認して閉じるまで残ります。',
      '映像書き出しに失敗した場合は、元映像の場所、保存先の権限、空き容量を確認します。FFmpeg等の詳細は進捗ウィンドウの詳細表示から確認してください。',
    ],
  },
];

const helpTokens = {
  light: createSemanticTokens('light'),
  dark: createSemanticTokens('dark'),
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

export const buildHelpHtml = (): string => {
  const navItems = sections
    .map(
      (section) =>
        `<button class="nav-item" type="button" role="tab" aria-selected="false" aria-controls="${escapeHtml(section.id)}" data-target="${escapeHtml(section.id)}" data-search="${escapeHtml(`${section.title} ${section.summary} ${section.steps.join(' ')}`)}">
          <span class="nav-title">${escapeHtml(section.title)}</span>
          <span class="nav-summary">${escapeHtml(section.summary)}</span>
        </button>`,
    )
    .join('');

  const contentItems = sections
    .map(
      (section) => `
        <section id="${escapeHtml(section.id)}" class="content-section" role="tabpanel" tabindex="-1">
          <h2>${escapeHtml(section.title)}</h2>
          <p class="summary">${escapeHtml(section.summary)}</p>
          <ol>
            ${section.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}
          </ol>
        </section>
      `,
    )
    .join('');

  const light = helpTokens.light;
  const dark = helpTokens.dark;

  return `
  <html>
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>SporTagLytics ヘルプ</title>
      <style>
        :root {
          color-scheme: light dark;
          --bg: ${light.surface.canvas};
          --sidebar: ${light.surface.raised};
          --surface: ${light.surface.work};
          --text: ${light.content.primary};
          --secondary: ${light.content.secondary};
          --divider: ${light.border.subtle};
          --accent: ${light.interactive.primary};
          --focus: ${light.border.focus};
          --selected: ${light.surface.selected};
          --hover: ${light.surface.hover};
        }
        @media (prefers-color-scheme: dark) {
          :root {
            --bg: ${dark.surface.canvas};
            --sidebar: ${dark.surface.work};
            --surface: ${dark.surface.work};
            --text: ${dark.content.primary};
            --secondary: ${dark.content.secondary};
            --divider: ${dark.border.subtle};
            --accent: ${dark.interactive.primary};
            --focus: ${dark.border.focus};
            --selected: ${dark.surface.selected};
            --hover: ${dark.surface.hover};
          }
        }
        * { box-sizing: border-box; }
        body {
          font-family: ${fontFamilies.ui};
          margin: 0;
          background: var(--bg);
          color: var(--text);
          font-size: ${typographyScale.body.fontSize};
        }
        h1, h2 { margin: 0; letter-spacing: -.015em; }
        h1 { font-size: ${typographyScale.heading.fontSize}; }
        h2 { font-size: ${typographyScale.heading.fontSize}; }
        .layout { display: grid; grid-template-columns: minmax(250px, 310px) minmax(0, 1fr); min-height: 100vh; }
        .sidebar { border-right: 1px solid var(--divider); background: var(--sidebar); min-width: 0; }
        .sidebar-header { position: sticky; top: 0; z-index: ${zIndexTokens.stickyChrome}; padding: ${primitiveSpacing.xl}px ${primitiveSpacing.lg}px ${primitiveSpacing.md}px; background: var(--sidebar); }
        .subtitle { margin: 3px 0 14px; color: var(--secondary); font-size: 12px; }
        .search { width: 100%; min-height: 36px; padding: 7px 11px; border: 1px solid var(--divider); border-radius: ${primitiveShape.radiusLg}px; background: var(--surface); color: var(--text); font: inherit; }
        .search:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; border-color: var(--focus); }
        .nav { padding: 4px 8px 20px; }
        .nav-item { width: 100%; display: block; text-align: left; background: transparent; color: var(--text); border: 0; border-radius: ${primitiveShape.radiusLg}px; padding: 9px 10px; margin: 1px 0; cursor: pointer; }
        .nav-item:hover { background: var(--hover); }
        .nav-item:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
        .nav-item[aria-selected="true"] { background: var(--selected); color: var(--accent); }
        .nav-item[hidden] { display: none; }
        .nav-title, .nav-summary { display: block; }
        .nav-title { font-weight: 700; }
        .nav-summary { margin-top: 2px; font-size: 12px; color: var(--secondary); line-height: 1.35; }
        .content { min-width: 0; padding: clamp(24px, 5vw, 54px); }
        .content-section { display: none; max-width: 760px; }
        .content-section.active { display: block; }
        .summary { color: var(--secondary); margin: 8px 0 28px; font-size: 15px; }
        ol { margin: 0; padding-left: 24px; }
        li { margin-bottom: 16px; padding-left: 4px; line-height: 1.65; }
        .empty { display: none; padding: 18px 10px; color: var(--secondary); text-align: center; }
        .empty.active { display: block; }
        @media (max-width: 720px) {
          .layout { grid-template-columns: 1fr; }
          .sidebar { border-right: 0; border-bottom: 1px solid var(--divider); }
          .sidebar-header { padding-top: 14px; }
          .nav { max-height: 210px; overflow: auto; }
          .content { padding: 24px 20px 40px; }
        }
        @media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto !important; } }
      </style>
    </head>
    <body>
      <div class="layout">
        <aside class="sidebar">
          <div class="sidebar-header">
            <h1>ヘルプ</h1>
            <p class="subtitle">機能名・操作・ショートカットを検索できます</p>
            <input id="help-search" class="search" type="search" placeholder="機能や操作を検索" aria-label="ヘルプを検索" autocomplete="off" />
          </div>
          <nav class="nav" role="tablist" aria-label="ヘルプトピック">
            ${navItems}
            <div id="empty" class="empty">一致する項目はありません</div>
          </nav>
        </aside>
        <main class="content">
          ${contentItems}
        </main>
      </div>
      <script>
        const navButtons = Array.from(document.querySelectorAll('.nav-item'));
        const contentSections = Array.from(document.querySelectorAll('.content-section'));
        const search = document.getElementById('help-search');
        const empty = document.getElementById('empty');

        const showSection = (id) => {
          contentSections.forEach((section) => section.classList.toggle('active', section.id === id));
          navButtons.forEach((button) => button.setAttribute('aria-selected', String(button.dataset.target === id)));
          const target = document.getElementById(id);
          if (target) target.focus({ preventScroll: true });
        };

        navButtons.forEach((button) => {
          button.addEventListener('click', () => showSection(button.dataset.target));
          button.addEventListener('keydown', (event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            const visible = navButtons.filter((candidate) => !candidate.hidden);
            const index = visible.indexOf(button);
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            visible[(index + delta + visible.length) % visible.length]?.focus();
          });
        });

        search.addEventListener('input', () => {
          const query = search.value.trim().toLocaleLowerCase();
          navButtons.forEach((button) => {
            button.hidden = !button.dataset.search.toLocaleLowerCase().includes(query);
          });
          const firstVisible = navButtons.find((button) => !button.hidden);
          empty.classList.toggle('active', !firstVisible);
          if (firstVisible) showSection(firstVisible.dataset.target);
          else contentSections.forEach((section) => section.classList.remove('active'));
        });
        search.addEventListener('keydown', (event) => {
          if (event.key === 'Escape' && search.value) {
            search.value = '';
            search.dispatchEvent(new Event('input'));
          }
        });
        showSection(navButtons[0]?.dataset.target);
      </script>
    </body>
  </html>
  `;
};
