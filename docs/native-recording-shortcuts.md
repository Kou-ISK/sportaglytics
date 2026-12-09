# 純正コードウィンドウの記録用ショートカット

純正コードボタンを「録画ボタンとしてコピー」、ラベルボタンを「ラベルボタンとしてコピー」すると、元のキーを入力し直さずに使える。独立コードウィンドウのコードモードでは記録の開始・終了と記録中のラベル付け、ラベルモードでは選択した場面への追加に使う。コピーを別名保存した `.stcw` を新しいプロセスで開いても割当が残る。Inspector で手動設定に変更したり、割当を解除したりできる。

Hudl は修飾キー単独を除き、キーに Shift、Control、Option、Command を組み合わせる手順を案内している。C と Shift+C はその例。配列を切り替えたときの優先規則や全キーボードの有効キー一覧は未確認。[Hudl のボタン割当](https://support.hudl.com/s/article/create-a-button-hotkey-sportscode?language=en_US)・[Label Mode](https://support.hudl.com/s/article/label-mode-sportscode?language=en_US)

Mac 上の許可済み19原本で観測した割当項目は `m_hotkey → m_keyEvent` 内の文字・修飾なし文字・キーコード・修飾フラグ。割当ありの表示88件、非表示35件。キーの表示と実行を分ける。下表のキーは公開用の合成例で、原本に含まれるキーの内訳は示していない。

| 区分 | 引き継ぎの条件・結果 | 検証方法 |
| --- | --- | --- |
| 英字・数字・記号・空白 | 保存文字と現在の入力文字、物理位置、修飾がすべて一致すると実行 | 英字26・数字10・句読点・Shift付き記号・空白を合成照合 |
| 国際配列・Unicode | US配列を仮定せず、同じ文字の別位置と同じ位置の別文字を拒否。位置が同じで文字が異なる場合は理由を表示 | 合成 AZERTY の KeyQ＋a、JIS・ISOの位置、NFC正規化。実機の入力ソース切替は未確認 |
| テンキー | 通常段と別の位置として区別。テンキーの数字・演算・区切り・Enter は保存情報と実入力が一致すると実行 | 数字10と各演算・Enterの合成照合 |
| 特殊キー | F1〜F20、矢印、Home・End・PageUp・PageDown、Insert・Delete・Backspace・Enter・Escape・Tab は AppKit 文字と位置を照合 | 全対応位置を合成照合。アプリ通し試験は F8 と Shift＋ピリオド |
| 修飾 | Shift・Control・Option・Command の有無を個別に一致させる。Windows でも Command は Meta として保持し、Windows キーはシステムに譲る | 全16組と追加・不足、Option 生成文字、Control 制御文字を合成照合 |
| フォーカス・競合 | 入力欄、ダイアログ、IME変換、AltGraph、Caps Lock、リピートでは実行しない。Tab移動、既存メニュー・手動割当を優先。コピー同士の同一割当は双方無効で理由を表示 | Hookの負例、OS別予約表、既存手動キーとの衝突と保存再開 |
| 判定不能・OS専用 | 未知の位置やフラグ、入力ソース切替、音量、修飾単独は元の割当を保持し理由を表示。OSがアプリに届けないキーは取得できない | 未知値・矛盾・名前付きキー・システム優先の負例。個別のOS設定・物理Fn段、実IMEは未確認 |

Mac の位置は搭載 Electron の Chromium 表と照合し、DOM の `code` と配列依存の `key` を両方使う。これは配列間の誤発火を防ぐ Sportaglytics の規則。[Chromium の変換表](https://github.com/chromium/chromium/blob/150.0.7871.250/ui/events/keycodes/dom/dom_code_data.inc)・[AppKit の修飾なし文字](https://developer.apple.com/documentation/appkit/nsevent/charactersignoringmodifiers)・[修飾マスク](https://developer.apple.com/documentation/appkit/nsevent/modifierflags-swift.struct/deviceindependentflagsmask)・[AppKit 特殊キー](https://developer.apple.com/documentation/appkit/function-key-unicode-values)・[W3C の文字](https://www.w3.org/TR/uievents-key/)・[物理位置](https://www.w3.org/TR/uievents-code/)

OS の既定とパッケージ内メニューの既知の予約を優先する。OSの個別カスタマイズ、一部キーボードのメディア段、OSが消費したイベントの結果は利用環境に依存する。[macOS のショートカット](https://support.apple.com/en-us/102650)・[Windows のショートカット](https://support.microsoft.com/en-us/accessibility/windows/keyboard-shortcuts-in-windows)
