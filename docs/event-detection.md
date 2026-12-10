# 自動イベント検出

## 検出後の区間修正

追加された候補は通常Timelineの操作で確認します。同じ行の次候補は`Option/Alt+↓`、前候補は`Option/Alt+↑`で選択して再生位置へ移動できます。1つのプレーが複数区間になった場合は同じ行で複数選択して結合し、長い区間に複数プレーが含まれる場合は再生位置で分割します。いずれも1回のUndoで戻せます。詳細は[区間編集の操作](user-guide.md#ビジュアルタイムライン)を参照してください。

新しく追加する候補は、元モデルID・版、実行ID、候補ID・種別・元スコア・元代表時刻を任意の `provenance` としてパッケージ内の `timeline.json` に保存します。専用 Find の選択詳細で「自動検出由来 · 人確認の記録なし」を展開すると元情報を確認できます。スコアは元候補の値であり、編集後の区間の正確さ、検出精度、人による確認を示しません。

現在の保存値は `reviewStatus: unreviewed` に限定します。追加・再生・ノート変更・範囲変更・複製だけでは人確認済みになりません。人確認を記録する操作、確認者・日時、未確認候補の専用フィルタは未提供です。実際に確認していても、この版はその記録を認定しません。この修正を学習データとして外部送信する機能もありません。

既存データ、手動追加、交換形式からの入力には由来を推測して付けません。フィールドなしは「出所・人確認の記録なし」であり、手動で作成した証明や人確認済みという意味ではありません。

## 目的

自動イベント検出は、ラグビー映像からイベント候補をローカルで検出し、通常のTimelineを初期作成するCoding assistanceです。分析判断そのものを自動化する機能ではありません。

初期対象:

1. `restart`
2. `scrum`
3. `lineout`

`restart` は50mキックオフ、22mドロップアウト、トライライン/ゴールラインドロップアウトなど、キックによる試合再開をまとめた上位クラスです。

## UX原則: 見逃しを減らし、余分を消す

この機能ではPrecisionを優先して一部だけ自動Codingするより、**実際のイベントをほぼすべて候補として出し、人間が不要候補を削除する**workflowを優先します。

したがってmodel qualificationでは、F1やPrecision単独ではなく次を重視します。

- Recall 95% / 98% / 99%近傍でのPrecision
- false positives per match
- missed events per match
- wall-clock inference time / video minute
- AI候補の削除と見逃し追加を含むmanual edit operations
- 通常の手Codingと比較した作業時間削減

処理時間と修正時間を合わせても作業効率化にならないmodelは、精度指標が改善していても`verified`へ昇格させません。

秒単位の厳密なevent onsetは主目的ではありません。分析者が「大体の区間」として扱える位置にイベント候補が作られることを優先します。

## 解析ウィンドウ

`分析 > 自動イベント検出…` は、操作中のパッケージに属する独立ウィンドウを開きます。設定・進捗・結果をここへまとめ、映像ウィンドウのサイズや縦横比は変更しません。モデルの詳細評価は「モデルの評価・注意点」から展開します。狭い画面では設定部分だけがスクロールし、進捗と実行・取消操作は下部に残ります。

解析中も映像とTimelineを操作できます。「バックグラウンドで続行」またはOSの閉じる操作では解析画面を隠し、実行を継続します。同じメニューから再表示すると設定・進捗・結果を復元します。「キャンセル」は処理を取消します。映像ウィンドウを閉じる、または対象の映像構成を変更すると実行を取消し、古い結果を追加しません。

結果を追加する直前の最新Timelineで重複判定するため、解析中の手動追加を考慮します。解析画面を複数パッケージで開いた場合も、操作と結果を各所有元に限定します。所有関係とIPCの判断は[ADR 0038](adr/0038-detached-event-detection-window.md)を参照してください。

保存・終了処理でTimelineが編集を受け付けない間に結果が返った場合は、追加成功とは表示せず再試行を案内します。終了を取り消すか処理が終わってから明示的に再実行してください。同じ入力なら既存の結果キャッシュが適用されますが、キャッシュ失効時は再解析します。拒否を契機に自動で再解析しません。

## Model status

製品runtimeは次の2状態を明示的に扱います。

### `verified`

production qualification済みのモデルです。event classごとにProduct runtime quality gateを満たしたclassだけが利用可能になります。

### `experimental`

検出するイベントはチームを区別しない共通イベントです。チーム情報はモデル選択・評価の前提条件にしません。

schema 2の比較用packは `evaluationBasis: reference-coding` を宣言します。UIは一般的なRecall/Precisionの代わりに「既存Codingとの比較」と表示し、「記録済みプレーの再検出」「Codingと一致した候補」の割合と比較試合数を示します。Codingと対応しない候補を、そのまま誤検出とはみなしません。このpackは `experimental` 専用で、数値が高くても `verified` にはできません。

schema 1は既存の報告値の表示を維持し、ロード時に `reported-metrics` として正規化します。schema 2は古いアプリで受理されないため、比較値が精度として誤表示されることを防ぎます。checkpoint/threshold/前処理/走査間隔の整合、試合・クラスごとの既存Codingの取りこぼし非増加、確認済み実プレーの保持はR&D側の出力条件です。全試合を確認済みへ書き換えて出力することは禁止します。

背景と互換性は [ADR 0034](adr/0034-reference-coding-model-evaluation.md) を参照してください。

品質評価中のモデルです。`verified`のquality gateを通過したことを意味しません。manifestの構造・metrics・platform runner・runner hashなどが正しく、verifiedと同じ実行セキュリティ境界を満たす場合のみ利用候補へ表示します。

experimental modelを選択した場合、UIは常に次を表示します。

- `試験` badge
- 誤検出・見逃しがあり、人間の確認が必要であること
- class別Recall
- class別Precision
- evaluated match数
- baseline confidence threshold

experimental候補は unattended な分析結果として扱わず、追加後にTimeline上で確認・修正します。

## ユーザーフロー

1. 映像パッケージを開く。
2. `分析 > 自動イベント検出…` を開く。
3. 利用可能なローカルモデルと解析対象アングルを選ぶ。
4. experimental modelの場合は警告と評価値を確認する。
5. 検出event、追加先Timeline名、confidence threshold、開始前/終了後の秒数を確認する。
6. 必要であればconfidence thresholdを0.00〜1.00で調整する。manifest値が初期値になる。
7. `検出してタイムラインへ追加` を実行する。
8. confidence filterと既存Timelineとの重複除去を適用する。
9. 候補を通常Timelineへ1回のhistory更新で追加する。
10. 不要候補を削除し、必要に応じて範囲修正、見逃し追加、ラベル付け、Dashboard / Matrix / Playlistを行う。

モデル一覧と初期設定は解析画面を最初に開く時に読み込みます。開いている間の映像メタデータ・コードウィンドウ更新では再読み込みせず、編集中のしきい値や追加先を保持します。解析対象アングルがなくなった場合だけ、利用可能なアングルへ選択を更新します。

自動検出専用Timelineは持たず、通常Timelineの任意メタデータとして由来を保持します。confidence thresholdのUI変更もmodel manifestや評価metricsを書き換えません。

出所・重みの許諾・学習概要の公開記録と未確認事項は[モデルカード・配布台帳](model-distribution.md)を参照してください。`verified`はライセンス確認済みという意味ではありません。

## R&D境界

SporTagLytics public repositoryは**完成したevent model packを利用する側**です。

次の責務はこのrepositoryには置きません。

- dataset discovery / preparation
- training / fine-tuning
- hard-negative mining
- model family比較
- threshold / NMS / stride探索
- validation / held-out qualification
- private source diagnostics
- model export

これらは別のprivate R&D repositoryで管理します。元動画、`.stpkg`、Timeline Coding、frames、checkpoints、runsはGitへcommitしません。

一般ユーザーのPCで自動fine-tuningする仕組みも初期製品には入れません。SporTagLyticsは共通の配布model packを利用します。ユーザーデータをモデル改善へ利用する場合は、将来の明示的opt-in設計とします。

設計判断の正本は [ADR 0023](adr/0023-external-rugby-event-model-rd-boundary.md) と [ADR 0024](adr/0024-experimental-event-detection-production-lane.md) です。

## Product runtime quality gate

`verified`へ昇格するevent classは最低限次を満たします。この基準はexperimental対応によって緩和しません。

| 指標                      |        Runtime minimum |
| ------------------------- | ---------------------: |
| Recall                    |                   0.95 |
| unseen evaluation matches |                      5 |
| Precision                 | 0〜1の有限値として記録 |
| confidence threshold      |           0〜1の有限値 |

Precisionの固定最低値はruntime gateにしません。高Recallでのfalse positives per matchや処理時間、実作業削減はprivate qualification側で確認し、実用的でないmodelを`verified`へ昇格させない前提です。

`experimental`はこのquality gateを通過扱いにしません。宣言eventごとのmetricsが構造的に有効であることと、runnerの安全性・完全性が確認できることを別条件として利用可能にします。

## Code Windowの記録範囲

Action buttonには次を保存できます。

- `leadTimeSeconds`: ボタン押下時刻より前に含める秒数
- `lagTimeSeconds`: ボタン終了時刻より後に含める秒数

UIでは「開始前に含める秒数」「終了後に含める秒数」と表示します。未設定の既存 `.stcw` / settings は0秒として従来挙動を維持します。

共通range計算の正本は `src/features/videoPlayer/components/Controls/domain/recordingRange.ts` です。手動Codingと自動検出からのTimeline変換で同じrange resolverを利用します。

## Model pack

探索先:

- packaged: `Resources/event-detection-models/<model>/`
- development: `resources/event-detection-models/<model>/`
- user local: Electron `userData/event-detection-models/<model>/`

Manifestは少なくともschema/version/id/display name、`status: verified | experimental`、supported event classes、class別quality metrics、confidence thresholds、platform/architecture別runner path、runner SHA-256を持ちます。

共通のruntime検証:

- manifest schema / status / event type / metric range
- current platform/architecture runnerの存在
- model directory外へ出ないrelative runner path
- runner SHA-256一致
- request/result payload validation

`verified`は上記に加えてclass別quality gateを再検証します。`experimental`はquality gateを回避して`verified`扱いになるのではなく、別statusのままUIへ伝播します。

### 配布model packのstaging

deployable model packはsource artifactではありません。

- local/release CI staging: `resources/event-detection-models/<model>/`
- `.gitignore`でmodel pack本体を除外する
- `electron-builder`がstaged model packを`event-detection-models`として`extraResources`へ含める
- stagingが空でも通常build・model discovery・他機能は成立する

raw videos、`.stpkg`、frames、research runs、checkpoints、private source metadataはここへ置かず、Gitにもcommitしません。

## Runner protocol

### 映像パスと実行前検証

新規作成直後のパッケージルートは、mainが返した`metaDataConfigFilePath`の保存先を正とします。入力名から組み立て直しません。mainが補う`.stpkg`、日本語・空白・`#`・`%`を含むパスを保ったまま、各クリップの`relativePath`を解決します。履歴にも同じパッケージルートを保存します。

mainはランナー起動前に、要求された全クリップが読み取り可能な通常ファイルであることを確認します。欠落したクリップを黙って除外して部分的な検出結果を返しません。見つからないファイルやアクセスできないファイルは、対象パスと復旧方法を表示します。この検査はモデルの精度評価とは独立しています。

### 実行契約

Electron main processはrunnerを次の形で起動します。

```text
runner --request <request.json> --output <result.json> --model-dir <model-directory>
```

Production境界:

- network API不要のlocal execution
- `shell: false`
- finite timeout
- cancel可能
- stderr/result size制限
- request/result一時ファイルを完了後削除
- executable SHA-256必須
- RendererはPyTorch / ONNX Runtime等へ直接依存しない

verified/experimentalのどちらもこの境界を共有します。Runner内部のML runtimeはmodel packの実装詳細です。

## Timeline変換

`src/features/videoPlayer/eventDetection/domain/candidatesToTimeline.ts` はenabled event、現在のconfidence threshold、lead/lag、既存Timeline重複を処理した上で `NewTimelineData[]` へ変換し、`addTimelineDatas` で1回のstate updateとして追加します。

同一runの候補が重複する場合は、confidenceが最も高い候補を残します。同点なら早い時刻を採用し、採用後の一覧は時刻順にします。Runnerが返した配列順や早い低confidence候補によって、より強い候補の位置が失われないようにします。既存Timelineの手動編集済みイベントは新しい候補で置き換えません。

Runnerが検出区間 (`detectedStartTime` / `detectedEndTime`) を返せる場合はそのrangeを基準にし、返さないpoint detectorではanchorを基準にAction mappingのlead/lagを適用します。

区間判定に対応するmodel packは、同じプレーで信頼度の高い地点が繰り返される場合、それらを1候補へまとめます。信頼度が落ちた時間の長さ・候補間隔・全体の長さをクラスごとに評価して使い、別clipにはまたがりません。区間はモデルが反応した映像窓の範囲であり、厳密なプレー開始・終了時刻ではありません。区間判定はmodel pack内に保持し、Timelineの手動イベントを時間の近さだけで結合することはありません（[ADR 0036](adr/0036-event-episode-consolidation.md)）。

しきい値を区間判定の継続条件より低くした場合は、低信頼度の単独候補も表示され、重複が増えることがあります。旧モデルで追加済みのイベントは、再検出しても自動削除・結合されません。比較する場合は追加先の行名を変え、旧候補と区別して確認してください。

Timelineへ追加された後は通常のeventとして編集できます。元候補の情報は保存・再読込・Undo/Redo・内部コピー・複製・分割で保持します。結合はすべての元候補を保持し、由来不明の場面も含めた場合はその事実を記録します。範囲や名前を変えても元候補の情報を書き換えず、確認済みにはしません。

由来の保存はTimeline v2の任意拡張です。旧配列/v2文書は従来どおり開けますが、由来を持たない既存候補を事後推定しません。不正な由来や未対応の確認状態がある文書は、黙って情報を落として保存せず読込エラーにします。対応前のアプリで開いて再保存すると由来が失われ得るため、引継ぎには対応版とパッケージ全体を使用してください。通常のTimeline配列JSONでは由来を保持しますが、SCTimeline交換JSON、CSV、Playlistへの追加は由来を引き継ぎません。モデル版の文字列は結果が申告した識別子であり、重みのhashや独立評価の証明ではありません。設計の範囲は[ADR 0069](adr/0069-timeline-detection-provenance.md)を参照してください。

## 検出精度の改善と評価

精度はモデルの重みだけで決まりません。映像の前処理、走査間隔、時間方向の重複抑制、クラス別confidence thresholdまで含めた同じ処理を評価・実行する必要があります。Model packの製作者は、評価したモデル定義と走査設定を評価レポートへ固定し、export時の別設定への変更を拒否します。設定記録のない古い評価は再評価が必要です。

既存manifestに網羅性の記録がないことは、Codingの不足を意味しません。利用者が意図した完成版のTimeline、イベント名の対応、映像の時間軸を確認し、既存Codingの対象範囲が確認できればその根拠を記録します。完成済みの試合を一律に再Codingする運用にはしません。Validationの一例をTrain全体の不足へ一般化することもしません。

改善は次の順序で行います。

1. Codingが両チーム・全対象イベントを網羅している区間を確認する。未記録の実イベントを「誤検出」や学習用の「背景」と扱わない。元映像とCodingのアングル・時間の対応も確認する。
2. 同じValidation試合・同じcheckpointで、改善前後の候補を比較する。
3. 同じ場面の重複を抑え、クラス別thresholdを再調整する。クラス別・試合別の見逃しが増える設定は採用しない。
4. なお残る誤検出の場面をTrainデータの背景例として追加し、イベントの記録範囲・ラベルの揺れを確認して再学習する。
5. 学習に使わない試合で、Recall、Precision、1試合当たりの誤検出・見逃し、実際の修正操作・処理時間を測定する。

Validationで調整した後の改善率は未知試合への精度保証ではありません。5試合以上のheld-out評価と作業時間削減を確認するまでは`experimental`を維持します。Train/Validation/Testの分割を変更して評価値を良く見せることもしません。

正解データの網羅性が未確認の場合、Precision/Recallは既存Codingとの一致度にすぎません。その数値だけでモデル更新を判断せず、R&D側で確認済み区間を記録してから負例学習・モデル配布へ進みます。

R&D側の再学習比較では、短い映像クリップが可能な限りCoding区間の内側へ収まるようにし、時間の対応を確認した引き映像をTrainの追加例として使用します。寄り映像だけの学習と、同じ寄り映像の学習例へ引き映像を追加した学習を比較し、重複抑制だけの効果と区別します。追加カメラは独立した試合数には数えません。

評価Codingの外でも映像確認で実イベントと判断できた地点は、元のCodingとは別の見逃しチェックとして保持できます。再学習後にその地点を検出できなくなる設定は採用せず、少数地点の確認を試合全体の網羅性確認とは扱いません。比較用checkpointの作成、本体へのmodel packの反映、配布は別々に記録します。

長いイベントの分割に対しては、Train映像の連続した場面を確認し、同一イベントの区間・別イベントへの切れ目・明示的な背景を記録します。AIによる確認も確認者と根拠を残した弱い教師データとして扱い、未確認区間を背景にしません。ニューラル重みの再学習と区間判定の調整は別に比較・報告します。区間判定でもCodingとの一致判定は代表時刻による既存方式を維持し、追加の確認済みフレームは実際に返す区間内に含まれるかを一対一で検証します。

確認済み映像による補正学習では、過去のTrain試合・同期した追加アングル・以前の確認済み例を引き継ぎます。既存の特徴抽出とイベント判定を保持し、過去の映像窓では判定の変化を抑え、確認済みの誤りには新しい補正重みを学習する方式も使用します。同じ特徴を再利用するため映像解析を二重に実行しません。補正後の区間判定も再評価し、過去に拾えた同一Codingイベント、追加の確認済み地点、別イベントの分離を保持します。学習した試合内の改善は未知試合の精度とは区別します（[ADR 0037](adr/0037-reviewed-model-refinement.md)）。

製品は完成したmodel packを使う構成を維持し、映像・Codingを暗黙にアップロードしません。学習とモデル比較の実装はprivate R&D側で管理します。

### 前後の映像と公開画像を使う補正

`reviewed-temporal`に対応する試験packは、2秒間隔の9地点（中心の前後8秒）の特徴を使い、リスタートとラインアウトを補正します。スクラムのスコア・しきい値・区間判定は基準packから保持します。文脈は同じ映像clip内に限定し、clipの端では端の特徴を繰り返します。既存の特徴を再利用するため、映像のデコードや特徴抽出を二重に実行しません。ランナーも新しい形式に対応したものをpackへ同梱します。

公開画像は、隊形の識別を補う学習例として比較できますが、キックやスローインの発生時刻を学習する動画ラベルとは区別します。調査した[CodeProcessorのデータセット](https://github.com/CodeProcessor/rugby-events-dataset)はスクラム・ラインアウト・ラックの画像を提供し、リスタートのクラスはありません。配布元のTrain画像375枚を使う候補と使わない候補を同条件で比較した結果、今回の`0.6.0-experimental.1`では画像を使わない候補を採用しました。公開データの追加自体を精度改善とみなしません。出典・ライセンス・固定revision・画像と特徴のhashはR&D側で確認・記録します。

このpackの開発比較では、別の2試合で基準packが検出していた同一の57/59 Codingイベントを維持し、一致しない候補はリスタート31→19、ラインアウト111→90、スクラム18→18となりました。一致しない候補には未記録の実イベントも含まれ得るため、誤検出数とは断定しません。別途目視確認したValidationの負例9地点では8地点に誤検出が残っています。改善が完了したモデルとは扱わず、試験表示・独立評価が必要な状態を維持します。

## 対象外

現時点でproduction roadmapから外すもの:

- ユーザー端末ごとの自動fine-tuning
- 暗黙のtraining data upload
- player tracking前提のheatmap / width / depth
- ball tracking
- jersey/player identity
- contact内pose推定
- tackle quality / dangerous tackle自動判定
- LLM/VLMによる映像イベント判定

将来追加する場合も、独立したdataset、評価、license確認、product quality gateを必要とします。

## 同じ入力での再実行

同じ映像・モデル・イベントで再実行すると、アプリ起動中は検証済みの解析結果を最大30分再利用します。しきい値、前後秒数、追加先の変更は通常どおり最新の設定で候補へ適用します。映像やモデルの変更・削除、clipの配置変更では再解析します。詳細は[ADR 0035](adr/0035-event-detection-result-reuse.md)を参照してください。
