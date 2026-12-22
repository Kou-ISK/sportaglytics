# 純正コードウィンドウの記録用ショートカット

「コードウィンドウを開く」で純正 `.CWcode2SC` を選び、原本を保護したまま直接開く。作業状態はアプリ内で管理する。コードモードで対応する割当を押すと、元のボタンIDで記録の開始・終了と記録中のラベル付けができる。ラベルモードでは選択中の場面に付与する。ボタンごとのコピー・キー再登録は不要。未割当ボタンにはキーを追加しない。作業用 `.stcw` は後日直接開ける。

キー未割当のコード・ラベルは、種類と動作を確認できる場合にクリックで使える。入力されていないキーを自動で割り当てることはない。コードモードではクリックで記録を開始・終了し、その記録にラベルを付ける。ラベルモードでは選択中の場面に付ける。未対応リンク、解釈できない時間設定、未解釈のスクリプト、キーを読み取れなかったボタンには理由を表示する。旧作業コピーの診断にボタン単位の区別がなく、未割当を判断できない場合は、元の文書から新しいコピーを作れる。元のラグ設定が有効なら、値が0秒の場合も通常の2クリックで代用せず、割当を保持して理由を表示する。これは以前の版で0秒を通常の記録として扱う場合があった点の修正である。[Hudl の Code Mode](https://support.hudl.com/s/article/code-window-modes-sportscode?language=en_US)・[Label Mode](https://support.hudl.com/s/article/label-mode-sportscode?language=en_US)

自作の Code Window はボタンの Inspector → 基本 → ホットキーで入力し、ファイルに保存する。複数修飾、記号と特殊キーも同じ手順で割り当てる。重複は設定を保ったまま理由を表示し、どちらにも送らない。v0.32 で明示的に作成したローカルコピーや手動割当が同じ純正割当と競合する場合は、以前のユーザーの選択を優先する。

既知のコード／ラベルと、対応する名前・グループ・時間・表示・集計の設定だけを解釈する。解釈できないスクリプト、直接リンクが必要なボタン、未対応の記録時間指定には理由を表示する。保存されている装飾やキーの表示有無は実行条件から独立する。

Hudl は修飾キー単独を除き、キーに Shift、Control、Option、Command を組み合わせる手順を案内している。C と Shift+C はその例。配列を切り替えたときの優先規則や全キーボードの有効キー一覧は未確認。[Hudl のボタン割当](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US)・[Label Mode](https://support.hudl.com/s/article/label-mode-sportscode?language=en_US)

Mac 上の許可済み19原本で観測した割当項目は `m_hotkey → m_keyEvent` 内の文字・修飾なし文字・キーコード・修飾フラグ。割当ありの表示88件、非表示35件。キーの表示と実行を分ける。下表のキーは公開用の合成例で、原本に含まれるキーの内訳は示していない。

| 区分 | 引き継ぎの条件・結果 | 検証方法 |
| --- | --- | --- |
| 英字・数字・記号・空白 | 保存文字と現在の入力文字、物理位置、修飾がすべて一致すると実行 | 英字26・数字10・句読点・Shift付き記号・空白を合成照合 |
| 国際配列・Unicode | US配列を仮定せず、同じ文字の別位置と同じ位置の別文字を拒否。位置が同じで文字が異なる場合は理由を表示 | 合成 AZERTY の KeyQ＋a、JIS・ISOの位置、NFC正規化。隔離 Linux XKB の fr/us で同じ物理 Shift＋Period を確認。Mac・Windows の物理配列切替は未確認 |
| テンキー | 通常段と別の位置として区別。テンキーの数字・演算・区切り・Enter は保存情報と実入力が一致すると実行 | 数字10と各演算・Enterの合成照合 |
| 特殊キー | F1〜F20、矢印、Home・End・PageUp・PageDown、Insert・Delete・Backspace・Enter・Escape・Tab は AppKit 文字と位置を照合 | 全対応位置を合成照合。アプリ通し試験は Control＋Shift＋F8 と Shift＋ピリオド |
| 修飾 | Shift・Control・Option・Command の有無を個別に一致させる。Windows でも Command は Meta として保持し、Windows キーはシステムに譲る | 全16組と追加・不足、Option 生成文字、Control 制御文字を合成照合 |
| フォーカス・競合 | 入力欄、ダイアログ、IME変換、AltGraph、Caps Lock、リピートでは実行しない。Tab移動、既存メニュー・手動割当を優先。元ボタン同士・コピー同士の同一割当は双方無効で理由を表示 | Hookの負例、OS別予約表、既存手動キーとの衝突と保存再開 |
| 判定不能・OS専用 | 未知の位置やフラグ、入力ソース切替、音量、修飾単独は元の割当を保持し理由を表示。OSがアプリに届けないキーは取得できない | 未知値・矛盾・名前付きキー・システム優先の負例。個別のOS設定・物理Fn段、実IMEは未確認 |

Mac の位置は搭載 Electron の Chromium 表と照合し、DOM の `code` と配列依存の `key` を両方使う。これは配列間の誤発火を防ぐ Sportaglytics の規則。[Chromium の変換表](https://github.com/chromium/chromium/blob/150.0.7871.250/ui/events/keycodes/dom/dom_code_data.inc)・[AppKit の修飾なし文字](https://developer.apple.com/documentation/appkit/nsevent/charactersignoringmodifiers)・[修飾マスク](https://developer.apple.com/documentation/appkit/nsevent/modifierflags-swift.struct/deviceindependentflagsmask)・[AppKit 特殊キー](https://developer.apple.com/documentation/appkit/function-key-unicode-values)・[W3C の文字](https://www.w3.org/TR/uievents-key/)・[物理位置](https://www.w3.org/TR/uievents-code/)

[Hudl のキー表](https://support.hudl.com/s/article/keyboard-shortcuts-sportscode) に従い、浮動 Code Window 本体では記録中の Code に限り Tab で全確定、Esc で全取消を行います。キーを割り当てたボタンが一時的に使えない場合も、同じキーを一括操作へ転用しません。Shift+Tab と入力欄の Tab 移動、タイムラインの場面移動は従来どおりです。操作の対象は同一文書の未確定コードで、ライブ録画自体は継続します。

OS の既定とパッケージ内メニューの既知の予約を優先する。OSの個別カスタマイズ、一部キーボードのメディア段、OSが消費したイベントの結果は利用環境に依存する。[macOS のショートカット](https://support.apple.com/en-us/102650)・[Windows のショートカット](https://support.microsoft.com/en-us/accessibility/windows/keyboard-shortcuts-in-windows)

## フォーカスと重複の判定

[Hudl のキー表](https://support.hudl.com/s/article/keyboard-shortcuts-sportscode) と[ボタン割当](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US)を参照。下表は Sportaglytics の窓間の優先規則。Hudl の上下矢印やすべての速度別名、OS が消費する入力の再現は含まない。

| 入力先 | 動作 |
| --- | --- |
| 浮動窓でモードをマウスで選ぶ | 再クリックを含めてキャンバスへ戻す。編集・Report では Space と左右矢印のうち再生・速度変更として設定したものだけを通す |
| 編集・Report で「保存」「別名保存」をクリック | 保存要求の前にキャンバスへフォーカスを戻す。ダイアログを閉じた後の Space で再保存しない。キーボードでボタンを操作した場合はフォーカスを維持する |
| Tab で選択したボタン、入力欄、変換中 | Space は再生させず操作先に渡す。変換開始から終了までは各キーに変換フラグがなくても記録せず、メモの Enter は変換と反映を分ける |
| 映像・Timeline・浮動窓 | 長押し中に Shift を先に離しても左右矢印の速度を維持する。別の窓に移ると終了する。移動先の解放だけで停止を重ねない |
| 読み込んだボタンとアングル切替 | [Hudl のアングル切替手順](https://support.hudl.com/s/article/enable-hotkeys-for-multi-angle-playback-sportscode)に従い、現在実行できる元のボタンが一つだけあり、保存文字・位置・修飾がすべて一致した場合はそのボタンを優先する。Label モードではラベルだけが対象。アングル以外にも本体の割当がある場合は本体側の従来の優先順を守る |
| 手動割当と配列 | 例として Shift＋数字と Shift＋記号が同じ入力に一致すれば記録しない。浮動窓で理由を表示する。ラベルモードでもコードの割当を競合判定に残す。既存の本体割当が一致するときはそちらを優先する |
