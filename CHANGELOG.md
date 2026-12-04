# Changelog

## [Unreleased]

### Docs
- **総合仕様書（`docs/BUILD_SPEC.md`）を 2.2 に改訂し、v1.14.0 に追いつかせた。** 表紙の対象版が v1.12.4 のままで v1.14.0 の追補も改訂履歴もなかったため。v1.13.0・v1.14.0 の変更（本番ビルド・秘密情報のスクリプトプロパティ化・完成品配信と `keepWarm`・役割別12ファイル・公開関数の権限確認・Sheets Advanced Service）を本文へ反映し、スクリプトプロパティ一覧と改訂履歴を追加。
- **仕様書の Google ドキュメント（配布用の写し）の運用を AI_RULES に追加。** 正本は `docs/`。タブは総合仕様書・詳細設計書・設計判断記録・要件定義・更新履歴。共有範囲は組織内で閲覧者。

### Added
- **仕様書の Google ドキュメント同期 `tools/spec-doc-sync.gs`（ADR-017）。** 単独の GAS で `syncSpecDoc` を実行すると、GitHub の `docs/` と `CHANGELOG.md` から5タブ（総合仕様書・詳細設計書・設計判断記録・要件定義・更新履歴）を置き換える（URL 不変・罫線つきの表・5タブ分の準備が揃ってから書き換え）。更新履歴タブは各仕様書の改訂履歴と CHANGELOG 全文から毎回組み立てる。リポジトリの URL とドキュメント ID はスクリプトプロパティ（`SOURCE_BASE_URL`・`TARGET_DOC_ID`）。手順は `tools/README-spec-doc-sync.md`（準備に Drive API の有効化が要る。初回の実行で判明し追記）。
- 単体テスト `tests/unit/spec-doc-sync.test.js`（20件。Markdown→HTML・更新履歴の組み立て・タブの対応・実値を書かないこと）。`npm run check` が同期スクリプトの実在を検査。

### Removed
- `tools/build-spec-doc-sync.gs`・`tools/README-doc-sync.md`（2026-06-07 の、総合仕様書だけを先頭タブへ文字の表で同期する版。AI_RULES に載っておらず未使用だった）。上の同期に置き換え。

---

## [1.14.0] - 2026-11-27（本番未反映）

起動の待ち時間の根本対策。画面を開くたびに全シートを読み直して結合・集計していたのをやめ、組み立て済みの「完成品（スナップショット）」を配る（ADR-015）。v1.13.0 の DB の温め（keepWarm）では効果が薄かったため。

### Performance
- **初期データの完成品配信**: `getInitialData` は、案件一覧・マスタ・自動CC・認証用のタダメンマスタ行・設定値（秘密情報を除く）を gzip した JSON として ScriptCache から返し、**DB を開かない**。完成品が無い・古い（`SNAPSHOT_MAX_AGE_MIN`・既定10分）・世代違いのときだけその場で作り直す。
- **書込の検知**: 書込を行う公開関数（39個）を `runWrite_` で包み、終了時に `SpreadsheetApp.flush()` → スクリプトプロパティ `SNAPSHOT_GEN` を更新して完成品を無効にする。作り直しの途中で書込があれば保存しない（世代番号で判定・ロック不要）。
- **定期作り直し**: `keepWarm`（5分ごと・業務時間のみ）が DB の温めに代えて完成品を作り直す。フォーム申込（IMPORTRANGE）・シートの直接編集は通常5分以内に反映。
- **「最新に更新」ボタン**（画面右上・「HH:MM 時点」表示）: 押すとその場で作り直して受け取る（`getInitialData(true)`）。
- **下書きバッジの遅延取得**: 利用者ごとに違うため完成品から外し、画面表示後に `getMyDraftCaseIds()` で取る。
- **Sheets API 一括読込（段階導入・既定オフ）**: スクリプトプロパティ `SNAPSHOT_READ_MODE=sheetsApi` で、作り直し時の読込を `values:batchGet`（日時判定用に2回並列）にする。失敗時は SpreadsheetApp に戻す。切替前に管理者が `diagnoseSheetsApiRead()` で全セル一致を確認する（計測用 `perfProbeSheetsApi` を置き換え）。
- `getMasters_().spreadsheetUrl` を ID から組み立てる（DB を開かない）。

### Changed
- **バックエンドを役割別のファイルに分割（ADR-016）**: `コード.js`（約6,000行）を `gas/` の12ファイル（`00_管理者メニュー`〜`11_廃止機能`）に分けた。GAS エディタで `00_管理者メニュー` を開くと、手で実行する関数（トリガー設定・診断・初期構築・移行・廃止機能の後始末）だけが実行プルダウンに並ぶ。処理の中身は変えていない（分割前後で全宣言274個がコメント以外完全一致することを機械的に確認）。本番ビルドが `gas/*.js` を `dist/` 直下へコピーする。初回の push で GAS 上の旧ファイル「コード」は役割別ファイルに置き換わる。

### Removed
- 予約送信（v1.12.1 で廃止）の空のスタブ `scheduleEmail`・`cancelScheduledEmail`・`listScheduledForCase`（画面から呼ばれていなかった）。既存キューの無効化 `disablePendingScheduledEmails` と旧トリガーの削除は残す。

### Security
- **公開関数のサーバー側権限確認（SDD SEC-01b）**: 画面の `google.script.run` から組織内の誰でも呼べる公開関数のうち、約25個が権限を確認していなかったのを是正。内部専用の `getStaffByEmail`・`getMasters`・`getFiscalYear`・`createZoomMeeting`・`createGoogleMeetEvent` は名前を `_` で終えて非公開化。画面から呼ぶ `getAllCasesJoined`・`getScheduleAvailability`・`checkScheduleConflict` にタダメン確認を追加。GAS エディタで実行する保守用関数（`add…Setting`・`fixSettingsSheet`・`setupAttachmentFeatureSchema`・`disablePendingScheduledEmails`・旧予約送信トリガー系・`verifyCcDryRun`）は管理者のみ実行可能（`runAdminWrite_`）。通常操作中の自動移行（`ensureAttachmentSchema_`）は本体（`…Impl_`）を直接呼ぶため、一般のタダメンの操作は止まらない。

### Fixed
- 日程連絡メールの既定文面（`MAIL_SCHEDULE_BODY`）・設定シートの説明文（対応ツール一覧）・画面のコメントにあった文字化けを修正。

### Tests
- 単体 +33（147→180）: `snapshot.test.js`（完成品の判定・分割・シリアル値→日時・一括読込の整形・全セル比較。コード.js から関数を直接取り出して検査）、`snapshot-flow.test.js`（GAS の各サービスを模した環境で コード.js ごと動かし、作り直し→DB を開かない配信→書込後の作り直し→「最新に更新」→一括読込で同じ案件→診断→非スタッフ拒否を検査。開発中に未定義関数の呼び出しを1件検出）、`snapshot-write-guard.test.js`（公開関数がすべて「書込＝runWrite_ で包む」か「読むだけ」に分類されているか）。`buildBatchGetUrl` の写しのテスト1件は直接検査へ統合。
- 単体 +4（180→184）: `public-auth-guard.test.js`（公開関数がすべて権限確認を行うか理由つきの例外か・内部専用関数の非公開・保守用関数の包み方）。
- 単体 +6（184→190）: `backend-layout.test.js`（旧 コード.js が無い・ファイル名・宣言の重複なし・トップレベル定数はリテラルだけ・管理者メニューの中身と漏れ）、`build-deploy.test.js` に dist への全ファイルコピー。`snapshot-flow.test.js` は GAS と同じくファイルごとに名前順で評価するよう変更。
- E2E +3（72→75）: `14-snapshot-refresh.spec.ts`（時点表示・「最新に更新」・更新後も下書きバッジが残る）。

---

## [1.13.0] - 2026-11-25（本番未反映）

読込速度とセキュリティの改善。ADR-013（本番ビルド方式・起動の並列化）・ADR-014（秘密情報のスクリプトプロパティ化）。下の G2・G3 の文書・ツール変更も本版に含む。

### Performance
- **本番ビルド方式**（`npm run build` / `tools/build.js`）: 原本 `index.html` から `dist/index.html` を生成。JSX を esbuild で事前変換し React 18.2.0・lucide-react 0.330.0 を同梱、Tailwind v3 で使用クラスのみの CSS を埋め込む。本番は Babel（約3MB）・esm.sh・unpkg・Tailwind CDN を読まない。ローカル実測（初回表示の中央値）2,341ms → 629ms（-73%）、転送 約5.1MB → 約0.76MB（-85%）。E2E 全体 3.3分 → 2.2分。
- **起動の並列化**: `doGet` はシートを読まずに HTML を即返し（`createHtmlOutputFromFile`）、ページ先頭の script が `getInitialData()` を先行発行。シート読込と画面資源の読込・初期化が並行する。
- **読込量の削減**: `getAllCasesJoined` のメール履歴（本文つき）全件読込と、未使用だった案件の `emails` を廃止。タダメンマスタを1実行1回の読込に（`getStaffRows_`。起動時3〜4回 → 1回）。FullCalendar を SRI 付き遅延読込（アイドル時に先読み）にし、head での同期読込（描画ブロック）を解消。Babel の二重ダウンロード（版指定なし URL の preload）を解消。
- **コールドスタートの約10秒を解消**（2026-11-26 テストデプロイの実測で発見。`_perf.schema` = 10,366ms / 初期表示 18.1秒）: スキーマ自動移行の「確認済み」をスクリプトプロパティ `SCHEMA_VERSION_APPLIED` に永続記録し、一致すれば確認を省く。v1.12.x までは CacheService の6時間の印だけで、6時間ごとに最初の利用者が全移行確認を待っていた。あわせてタダメンマスタの ROLE / IS_ACTIVE 補完を**メールがある行だけ**にし（従来はメールの無い空行にも D=staff / E=true を書き、最終行が 1,506 行まで伸びたまま毎回全行を読み書きしていた）、補完と管理者ロールの付与は変更があるときだけ書き込むようにした。既存の空行は手作業で行削除（RUNBOOK）。
- **DB の温め（keep-warm）**: 冷えた DB を起こすのに約11秒かかり（テストデプロイ実測）、Sheets API の一括読込でも避けられなかったため、時間主導トリガー（5分ごと）が業務時間内だけ DB の先頭セルを読んで冷えさせない（`keepWarm`・`setupKeepWarmTrigger`・`removeKeepWarmTrigger`）。時間帯はスクリプトプロパティ `KEEP_WARM_HOURS`（既定 8-20）・`KEEP_WARM_DAYS`（既定 毎日）。
- **計測用 `perfProbeSheetsApi()`（読むだけ・管理者が GAS エディタから実行）: Sheets API の一括読込と現行の読み方の所要時間、全シートの大きさを実行ログに出す。
- **案件読込の内訳計測**: `_perf.casesDetail`（open / caseList / records / manual / settings / override / annualAdjust / chatLink / join）。v1.14.0 で検討する Sheets API 一括読込の判断材料。
- **Zoom トークンのキャッシュ**: アクセストークンを ScriptCache に最長50分保持。401 時は1回だけ取り直す。
- **計測**: `getInitialData` が区間ごとの処理時間 `_perf` を返し、実行ログと画面コンソール（`[perf] initial data`）に出す。

### Security
- **`SPREADSHEET_ID` をスクリプトプロパティへ**（コードの直書きを廃止。未設定時は明示エラー）。スプレッドシートの URL を貼っても ID を取り出して使い、ID の形でない値は「ID だけを入力」と案内する（テストデプロイで URL を貼って起動しなかったため）。
- **Zoom の秘密情報を書込専用に**（`ZOOM_ACCOUNT_ID`・`ZOOM_CLIENT_ID`・`ZOOM_CLIENT_SECRET`・`ZOOM_FIXED_URL`・`ZOOM_FIXED_PASS`）: スクリプトプロパティに保存し、管理画面に値を返さない（状態のみ）。監査ログに値を残さない（以前は変更前後の値が平文で記録されていた）。設定管理「連携」に password 入力・削除・「秘密情報をプロパティへ移行」（`migrateSecretsToProperties`: シートのセルを空にし、過去の監査ログの平文を `[REDACTED]` に置換。冪等。プロパティとシートで値が食い違うキーは消さずに残し管理者に知らせる＝先にダミー値が入っていても本物を失わない）。移行後に Zoom の Client Secret を再発行すること。
- **埋め込み禁止**: `XFrameOptionsMode.ALLOWALL` をやめ既定に（クリックジャッキング対策）。
- **`executionApi.access` を `MYSELF` に**。
- 設定シートのひな形にあった実在風の固定 Zoom 会議ID・パスコードの例をダミーに置換。
- 本番実行時の外部 CDN 依存を FullCalendar（SRI 付き）と Google Fonts のみに縮小。

### Tooling
- **`npm run deploy`（`tools/deploy.js`）**: 作業ツリーのクリーン・Webapp 設定・`executionApi`・`.clasp.json` の `rootDir=dist`・`.clasp.deploy.json` を検査し、単体・`npm run check`・E2E → ビルド → 確認入力（「deploy」）→ `clasp push --force` → `clasp deploy -i` を実行。確認省略オプションなし。PreToolUse フックも確認を求める。
- E2E は既定で `dist/` を検証（`E2E_TARGET=src` で原本）。
- HANDOVER の「現在地」行で本番未反映を表せるようにした（`本番 @nn（vA.B.C）`）。
- `.gitignore` に `dist/`、`.claspignore` に `dist/**`。
- **GAS 配信で壊れない出力（2026-11-26 テストデプロイ @160〜@162 で発見）**: GAS は配信時に、実行される種類のインライン script の中身を加工する（行が詰まる）。同梱したアプリ本体の JS が壊れ、`Uncaught SyntaxError: Invalid or unexpected token` で起動しなかった。アプリ本体を `<script type="text/plain" id="tadasapo-app">` に入れ、小さな起動用 script が `(0, eval)` で実行する（v1.12 までの `text/babel` と同じく GAS に中身を加工させない）。調査の途中で疑った次の2点は単独では直らなかったが、予防策として残す: ① JS の `<script` を `\x3Cscript`（大文字小文字は維持）にし、`<script`・`</script` の形が残ればビルドを止める。② インライン JS を ASCII だけで出力し（esbuild `charset: 'ascii'`）、ASCII 以外が JS・CSS に残るか HTML 全体に BMP 外の文字があればビルドを止める。日本語を含む正規表現リテラル2か所（初回メールの相談内容ブロック除去）を `new RegExp('…')` に書き換え（挙動同一）。

### Tests
- 単体: `build-deploy.test.js`（12件）・監査ログ伏せ字化 `redactAuditCell`（4件）・移行計画 `planSecretMigration`（3件）・check-sync 1件・guard 1行追加・`normalizeSpreadsheetId`（2件）・`schemaMigrationNeeded`（3件）・`buildBatchGetUrl`（1件）・`planStaffDefaults`（2件）・`isWithinKeepWarmWindow`（3件）（116 → 147件）。ASCII 出力の検査は旧設定（`charset: 'utf8'`）で、`<script` 無害化の検査は無害化を外したコードで、text/plain 埋め込みの検査は旧来の直接埋め込みで、それぞれ失敗・正しいコードで合格を確認。伏せ字化を壊すと失敗・戻すと合格を確認。
- E2E: `13-secret-settings.spec.ts`（4件。68 → 72件）。password 表示を text にした壊れたコードで失敗・正しいコードで合格を確認。全72件を `dist/` で合格。

### Docs
- ADR-013・ADR-014 を追加（ADR-002 は置き換え済み）。SDD（F-01/F-02/F-03/F-16/F-19/F-19b・S-00・SEC-07/08・TC-01/03）、AI_RULES（ファイル構成・React 固定・デプロイ・コーディング規約）、RUNBOOK（§1-2・§1-3・§2-3-1 秘密情報の移行・§3 デプロイ・§4-2・§5-1・§6）、HANDOVER、Manual、SECURITY、BUILD_SPEC・build-from-scratch（v1.13.0 追補）。

### Tooling / Docs（ルール補強 G3・2026-11-25。アプリの挙動変更なし）
- **ドキュメント同期チェック `npm run check`（`tools/check-sync.js`）を追加。** 版数（同期対象8ファイル）・HANDOVER 冒頭「現在地」行と §1/§8・`const IDX` と AI_RULES/SDD・ADR 件数・仕組みの実在（`.claspignore`/`.gitignore`/CI/`appsscript.json`）・本番識別子/個人名の残存・origin との差を検査。不一致は終了コード1、識別子の残存は警告（`npm run check:strict` でエラー）。本番の実値はスクリプトに書かず、Git 対象外の `.clasp.json`/`.clasp.deploy.json`/`.private-terms.local.txt` から読んで照合。
- AI_RULES.md「作業前レビュー」に**照合項目9つ**（うち7つは `npm run check`、テスト実行、差分の目視）を明記。コマンド実行ポリシーに読み取り専用の git（fetch 等）と `npm run check` を追加し、リストにないコマンドの扱いを明記。
- AI_RULES.md データモデル節に欠けていた `CASES_OVERRIDE`/`EMAIL`/`CHAT_LINK` を追加し、「約30行目」を定義名 `const IDX` 参照に変更。
- `index.html` に版数 `<meta name="app-version">` を追加（同期対象なのに版数表記がなかったため。表示・動作への影響なし）。
- HANDOVER: 版・@nn・テスト件数を冒頭「現在地」の1行に集約（DRY）。@158→@159・テスト件数・§8 スペック一覧（02/06 の件数、10〜12 の欠落）を実物に合わせて訂正。本番 URL・deploymentId・各種 ID・個人名をプレースホルダ/役割名に置換。
- 単体テスト `tests/unit/check-sync.test.js`（12件）を追加（98→110件）。
- **フックを必要最小限で導入。** Claude Code の PreToolUse（`.claude/hooks/guard.js`：禁止コマンドを拒否、`clasp push`/`clasp deploy -i`/`git push` は確認を要求）、SessionStart（`npm run check --session` の結果を文脈へ渡す）、git pre-commit（`.githooks/pre-commit`：`npm run check` エラーでコミット停止。`npm install` の `prepare` で `core.hooksPath` を設定）。Stop フックは毎応答で重くなるため不採用。CI に Jest と `npm run check` を追加。単体テスト `guard.test.js`（5件）を追加（110→116件。同期チェックの test.each 検出テスト1件を含む）。
- 本番識別子の除去: RUNBOOK・SDD・SECURITY・`index.html` モックの実値をプレースホルダ／ダミーへ（残りは `コード.js` の `SPREADSHEET_ID` のみ）。SECURITY.md のタダサポDB共有設定の記述（「制限付き」）が AI_RULES の基準表（組織内で編集者）と矛盾していたため基準表参照に訂正。
- 整理: 自動生成物 `playwright-report/`・`test-results/` を Git 追跡から外し `.gitignore` へ。古い `docs/RESTART_CHECKLIST.md`（v1.8.1・参照なし・本番IDを含む）を削除。`.githooks/*` を LF 固定（`.gitattributes`）。

### Docs（グランドルール改訂 G2・2026-11-25。コード変更なし）
- ルールの正本を `AI_RULES.md` に一本化。`CLAUDE.md`（`@AI_RULES.md` 取り込み）/ `AGENTS.md` は入口のみ、`docs/RUNBOOK.md` は参照のみに変更（三重記載による内容のずれを解消）。
- 追加: 作業前レビュー、変更手順（合意→SDD→文書→実装→テスト→同期→検査→報告）、コマンド実行ポリシー（`clasp push`/`clasp deploy`/`git push` はユーザー確認必須、force push・`--no-verify`・`-i` なし deploy 等は禁止）、各グランドルールの「仕組み（導入済み／導入予定）」欄。
- セキュリティ: 公開リポジトリに本番の識別子・認証情報・個人名を書かない方針を明記（既存箇所は順次除去）。`executionApi.access` は `MYSELF` とする方針（是正予定）。deploymentId の実値は Git 対象外の `.clasp.deploy.json` に置き、`.gitignore` に `.clasp.*.json` を追加。
- ステージング環境は設けない方針を明記。
- Google リソースの共有範囲の基準表をグランドルール3に追加（2026-11-25 の確認結果を基準化。タダサポDBの組織内編集権限は受容リスクとして明記、一般公開のタダスクカレンダーは読み取り専用で書込先にしない）。

---

## [1.12.13] - 2026-10-10

### Added (申込通知チャットへのリンク)
- 案件詳細の「相談内容」見出し横に **「チャットを開く」リンク**を追加。フォーム申込時に「タダサポ来たよ」が投稿した Google Chat のスレッド（挙手・担当調整のやりとり）を新しいタブで開ける。
- 申込通知 bot（回答スプシに付いた別 GAS）が、Webhook 投稿時に返るスレッド名を回答スプシの「チャット連携」シートへ記録するよう変更。タダサポのスプシは同名シートへ IMPORTRANGE で取り込み、参照のみ（SDD S-10）。
- `getAllCasesJoined()` がフォーム案件に `chatThreadUrl` を付与。突合は「申込日時の壁時計表記 + 正規化メール」。手動追加案件・実装前の申込はリンクなし。

### Security
- スレッド名は `spaces/<id>/threads/<id>` 形式のみURL化（`buildChatThreadUrl_`）、フロントも `https://chat.google.com/` 始まりのみ表示。
- bot の Webhook URL（鍵・トークン付き）をコード直書きからスクリプトプロパティ `CHAT_WEBHOOK_URL` へ移行。`@OnlyCurrentDoc` でスプレッドシート権限を回答スプシのみに限定。

### Tests
- 単体: `normalizeSubmittedAtLabel` / `chatLinkKey` / `buildChatThreadUrl` を追加（92→98件）。
- E2E: `tests/e2e/12-chat-link.spec.ts`（3件）。リンクを描画しない壊れたコードで失敗・正しいコードで合格を確認。

---

## [1.12.12] - 2026-06-16

### Changed (サポート終了メールを「送信前に編集」する方式へ)
- サポート終了メールを、**ログイン中のメンバーが送信前に文面を書き換えられる**ようにした。従来（v1.12.11）は完了報告時に管理者テンプレートのまま自動送信していたが、**完了報告のあとテンプレートを入れたメール作成モーダルを開き、件名・本文をその場で編集して送信**する方式に変更（既存スレッドへ返信／無ければ新規・送信しない場合は×で閉じる・下書き保存も可）。案件ごと・メンバーごとに自由に文面を調整できる。
- メールモーダルに新モード `closing` を追加（見出し「サポート終了メール送信」・緑系・送信ボタン「サポート終了メールを送信」）。送信は既存 `sendCaseEmail`（返信）/ `sendNewCaseEmail`（新規）を再利用。`handleSendEmail` の reply-or-new 分岐に `closing` を合流（DRY）。
- 完了報告モーダルの「サポート終了メールを送信する」チェック説明を、自動送信→「送信前に編集できる」旨へ更新。
- テンプレート初期値（`MAIL_CLOSING_SUBJECT` / `MAIL_CLOSING_BODY`）は引き続き管理設定で編集可能（v1.12.11 で追加済み）。**バックエンドのロジック変更なし**（`コード.js` はヘッダ版数のみ）。

### Tests
- `tests/e2e/11-closing-email.spec.ts` を新フローへ更新 — 完了報告ONで終了メール作成モーダルが開き編集→送信できる／OFFでは開かない、を検証。「モーダルを開かない壊れたコードでは失敗・正しいコードでは合格」を確認。E2E 65件・単体92件、全PASS・回帰なし。

---

## [1.12.11] - 2026-06-16

### Added (サポート終了メール)
- **完了報告時にサポート終了メールを送信する機能**を追加。完了報告モーダルに「サポート終了メールを送信する」チェック（**既定ON**）を新設し、完了と同時に相談者へ終了連絡メールを**既存スレッドへ返信**送信する（スレッドが無い場合は新規送信）。送信形式は日程確定メールと同様で、サブ担当を自動CC。完了報告そのもの以外に**案件ステータスの追加変更はしない**。
- **本文・件名は管理設定画面から編集可能**。設定キー `MAIL_CLOSING_SUBJECT` / `MAIL_CLOSING_BODY` を新設し、設定管理ダイアログ「メール」タブに「サポート終了メール」グループ（件名／本文）として表示。タグ `{{名前}} {{事業所名}} {{担当者名}}` を置換。
- 送信は既存の `sendCaseEmail`（返信）/ `sendNewCaseEmail`（新規）を再利用（DRY）。終了メール送信が失敗しても完了報告自体は保存済みのまま（非致死・エラートースト表示）。
- 設定スキーマ migration（`addMissingEmailSettings_`）と設定シート全体ビルダーに `MAIL_CLOSING_*` を追加。`getEditableSettingsKeys_` / `SETTINGS_LABEL_MAP_` / `getMasters().emailTemplates`（closingSubject/closingBody）/ フロント `MOCK_MASTERS`・`MOCK_SETTINGS`・`settingsMeta` を同期。

### Tests
- `tests/e2e/11-closing-email.spec.ts`（2件）を追加 — 既定ONで完了報告→終了メール送信トースト、チェックOFFで送信されないことを検証。「送信処理を無効化した壊れたコードでは失敗・正しいコードでは合格」を確認。E2E 63→65件・単体92件、全PASS・回帰なし。

---

## [1.12.10] - 2026-06-16

### Fixed (メール下書きの再編集・送信導線が無かった不具合 / フロントのみ)
- 保存済みのメール下書き（特に**既存スレッドへの返信**下書き）が、案件詳細に一覧表示されず、再編集・送信する明確な導線が無かった問題を修正。従来は「下書きあり」バッジが出るだけで、まったく同じ操作経路（同一スレッドの「返信する」）でメールモーダルを開き直さない限り復元できず、事実上開けないケースがあった。
- **案件詳細に「下書き一覧」セクションを新設**（`index.html`）。選択中案件の保存済み下書きを種別（初回メール／回数超過の連絡／日程確定メール／スレッド返信／新規メール）・件名・本文プレビュー・更新日時付きで一覧表示し、**「開く」で該当メールモーダルを復元（mode/threadId/CC/BCC/件名/本文/ツールを再現）して再編集・送信**、**「削除」で破棄**できるようにした。
- 下書き一覧は未対応案件でも読み込む（初回メール下書き等も再開可能）。保存・送信・削除と「下書きあり」バッジ（`draftCaseIds`）を相互に同期。「開く」時は同キーの自動読込プロンプトを抑止し、二重確認を回避。
- メールモーダルの閉じるボタンに `aria-label="閉じる"` を付与（アクセシビリティ改善・テスト安定化）。
- バックエンド（`コード.js`）は既存の `listDraftsForCase` / `loadDraft` / `deleteDraft` を利用し**ロジック変更なし**（追加 API なし）。

### Tests (新規操作経路の E2E 回帰ガード)
- `tests/e2e/10-draft-list.spec.ts`（2件）を追加 — ①返信下書きが案件詳細に「下書き (N件)」として表示され、「開く」で復元→送信でき、送信後に一覧から消える ②「削除」で一覧から消える、を検証。`tests/pages/app.page.ts`（POM）にスレッド展開・返信モーダル・下書き一覧の操作ヘルパーを追加。
- 「描画を無効化した壊れたコードでは失敗・正しいコードでは合格」を確認済み。E2E 計 **61→63 件**・単体 92 件、全 PASS・回帰なし。

---

## [1.12.9] - 2026-06-11

### Tests (T1/T2 — E2E 回帰スイート拡充 / 本番挙動ゼロ変化)
- **T1**: 日程確定刷新（v1.11.7-v1.12.0）の E2E を追加 — `tests/e2e/08-scheduling.spec.ts`（5件）。FullCalendar 埋込描画・method=Zoom 時のチームカレンダー強制登録警告・Zoom URL 発行モード（新規発行/いつものタダスクID）・重複検知バナーと送信ブロック（Zoom 時のみ）・GoogleMeet では重複チェック無効、を検証。
- **T2**: 管理機能ステータス遷移（v1.11.6 `adminTransitionStatus_()`）の回帰ガードを追加 — `tests/e2e/09-admin-status-transition.spec.ts`（3件）。完了→対応中（再開で supportCount+1・実施情報クリア）・完了→未対応（リセットで回数バッジ消失）・対応中→キャンセル（単純遷移で回数維持）を UI で検証。
- E2E 計 **51→61 件**（T1+5 / T2+3 / R3ガード+2、全 PASS）。単体 92 件・回帰なし。`tests/pages/app.page.ts`（POM）に日程モーダル／ステータスインライン編集の操作ヘルパーを追加。

### Changed (モック整備・リファクタ / 本番挙動ゼロ変化)
- **モック整備（T1 前提）**: `index.html` の `MOCK_MASTERS.methods` に `Zoom` を追加（`['GoogleMeet','Zoom','メール等','電話等','対面']`）。本番 `getMasters` の `zoomEnabled` 時と同形状（index1 へ挿入）。ローカル/E2E で日程確定の Zoom 機能を再現するためで、`MOCK_MASTERS` は `IS_LOCAL` 専用のため**本番挙動に影響なし**。
- **T3（限定範囲）**: `コード.js` 最上位の不変定数7件（`SPREADSHEET_ID` / `SHEET_NAMES` / `CASE_KEY_MAP_COL` / `IDX` / `SCHEMA_VERSION_` / `SETTINGS_LABEL_MAP_` / `SCHEDULED_DISABLED_NOTE`）を `const`、可変キャッシュ3件（`_settingsCache` / `_spreadsheetCache` / `_scriptLockHeld`）を `let` に変換。無挙動変更（`node --check` 済）。`index.html` の関数ローカル `var`（175件）は Babel in-browser コンパイル＋同一スコープ `var` 再宣言の存在＋CI lint 不在によりリスク>便益と判断し見送り。

### Fixed (R3 — 虚偽UI文言の修正 / ⚠️本番フロント文言の変更)
- 日程確定モーダルで、**Zoom/GoogleMeet 以外**の方法（対面/電話等/メール等）に対し `useCalendar=ON` 時に「カレンダーに予定を登録します。」と表示していたが、バックエンド（`updateSupportRecord`）は Zoom/GoogleMeet のみイベントを作成するため**虚偽の案内**だった。表示を「この方法ではカレンダーへの予定登録は行われません（対応記録のみ保存されます）。」の注記（警告色）へ修正。**カレンダー作成ロジックは未実装のまま据え置き**（実装可否は次の引継ぎ者が判断＝HANDOVER §11 R3）。
- ⚠️ 本変更は**本番フロントに表示される文言の変更**を含む（本リリース v1.12.9 で採番・デプロイ）。本番コードの実差分は本 R3 文言のみ（`コード.js` の const/let 化は無挙動、`MOCK_MASTERS` は `IS_LOCAL` 専用）。

### Docs (R1/R2/R4 — 実態への整合)
- **R2（誤記訂正）**: HANDOVER §9/§11 の「`updateSupportHistory` 担当者チェックなし（中リスク残存）」は事実誤認。当該関数は **v1.9.72 から** `ensureCaseEditableByActor_` で担当者本人・サブ担当・管理者以外を `throw` で拒否済み（`コード.js:3314`）。実装済みである旨へ訂正。
- **R1（縮退/クローズ候補）**: R1 が主眼とした不整合（完了→未対応に戻る）は S1 で根治済み（本番 `duplicateRecordFk=0`）。残存点検は読み取り専用 `diagnoseCaseKeyMigration_()` で可能。汎用の一括修復スクリプトは未作成で現状必要性は低い旨を明記（具体的報告が出た時点で要否再判断）。
- **R4（手順明記）**: GAS リモートの `temp/` スタブ（無害）は `clasp push` では削除されないため、GAS エディタでの手動削除手順を RUNBOOK §2-4 に追記。ローカルは `.gitignore`/`​.claspignore` で非追跡・push 除外済み（衛生は完了）。

---

## [1.12.8] - 2026-06-11

### Changed (S1 Stage4 — 本番有効化手段)
- 設定 `CASE_KEY_READ_VIA_MAP` を**設定管理ダイアログの boolean トグル**として公開（「その他」タブ／`getEditableSettingsKeys_` ＋ `settingsMeta` に追加）。管理者がアプリ上で ON/OFF でき、ON で読取結合が case_id 経由・OFF（既定）で従来挙動・**OFFで即ロールバック（無デプロイ）**。手動シート/GAS編集は不要。
- 本番 Backfill 実行済み（既存 **136案件** に case_id 付与）・診断クリア（`duplicateRecordFk=0` / `unmappedCount=0` / `unparseable=0`）。バグの直接原因は本番から消失し**根治は実質完了**。
- **Stage5（Contract＝識別子の case_id 置換・破壊的データ移行）は見送り**（便益<リスク）。Stage4 コードと case_id 基盤は将来の選択肢として温存。

### Added (S1 Stage4 — Read 切替 / フラグ既定OFF・挙動ゼロ変化)
- `getAllCasesJoined` の内部結合キーを、設定フラグ `CASE_KEY_READ_VIA_MAP`（既定 `false`）で `String(PK)` → 正準 `case_id` へ切替可能にした。
  - 純粋ヘルパー `joinKeyForRead_(raw, viaMap)`: ON 時は `canonicalNaturalKey_`→`case_<epoch>`、パース不能は `String(raw)` フォールバック。記録FK／メールCASE_ID／補正PK／案件PK を同一規則で正準化し、**日付PKの表記ブレに起因する「同一案件が別行扱いになる」結合ズレを解消**。
  - 表示用 `id`/`timestamp` は従来どおり `String(PK)` を維持（書込経路の FK 一致を壊さない）。フラグ OFF では完全に従来挙動（デプロイしても無変化、ロールバックは `false` に戻すだけ）。
- 切替前提: Stage3 Backfill 完了・監視後に `CASE_KEY_READ_VIA_MAP=true`（設定シート）で有効化する。

### Tests (Stage4)
- `joinKeyForRead`（OFF=String後方互換／ON=Dateと別表記文字列が同一キーに収束／manual解決／パース不能フォールバック）の単体テストを4件追加。計 88→92 件。
- 検証ハーネスに Stage4 を追加し Playwright MCP で確認: 表記ブレFK が **OFF=unhandled（現行）／ON=completed（結合）**、一致FKは ON でも回帰なし。実 `getAllCasesJoined` で **19/19 ALL PASS**。

---

## [1.12.7] - 2026-06-11

### Added (S1 Stage1 — 案件キーのサロゲート化 / Expand 基盤)
- 「管理アサイン後に完了しても未対応に戻る」バグの**根治**に向けた expand-contract 移行の第1段。不安定な日付PK（`String(Date)` のTZ/型ブレ）を、エポックms基盤の決定的サロゲート `case_id`（`case_<epoch>`）へ収束させる土台を導入。
  - 新シート `案件キーマップ`（`getOrCreateCaseKeyMapSheet_`）: 案件ID ↔ 自然キーの対応表。`(種別, 自然キー_正準化)` を一意キーとしコードで強制。
  - 採番ヘルパー `getOrCreateCaseId_(pkRaw, emailRaw)`: `withScriptLock_`（LockService 単一グローバルロック）で find-or-create を不可分化。同一自然キーに冪等、クロス種別epoch衝突は連番サフィックスで回避し監査ログに記録。
  - 正準化ヘルパー `canonicalNaturalKey_(pkRaw)`（パース不能は `null` で安全停止）/ `buildCaseId_(epoch)`。`withRecordWriteLock_` を `withScriptLock_` に委譲（DRY）。
  - 読み取り専用診断 `diagnoseCaseKeyMigration_()`: 案件総数/マップ登録済/未登録/重複自然キー/epoch衝突/FK重複/対応プレビューを報告（Stage3 Backfill 前のリコンサイル基準）。
- **本番挙動ゼロ変化・未デプロイ**: `getOrCreateCaseId_` はどの既存経路からも未接続（Stage2 Dual-write で接続）。`案件リスト`（IMPORTRANGE）へは一切書き込まない。
- 設計根拠（2026 調査）: expand-contract / 決定的キーによる冪等バックフィル / Sheets は制約を強制できないため UNIQUE はコード強制（単一get-or-create＋Lock＋重複監査）。

### Tests
- 単体テストに正準自然キーの収束（Date と同時刻の日時文字列が同一 case_id）・`manual_` 解決・NaN安全停止・冪等・決定性を6件追加。計 72→78 件。既存 E2E 51件・単体全件パス（回帰なし）。

### Docs
- `docs/er-after.dbml` を `case_<uuid>` → `case_<epoch>`（決定的）に訂正。`docs/SDD.md` に §S-09 案件キーマップ追加。`docs/HANDOVER.md` §11 S1 を「Stage1 完了・次=Stage2」に更新。

### Added (S1 Stage2 — Dual-write 接続)
- 書込チョークポイントから案件キーマップへ ID を登録する **dual-write** を接続（**additive・非致死・読み取り/FK列は不変**）。
  - `withScriptLock_` に**再入ガード**（`_scriptLockHeld` 実行内フラグ）を追加。GAS の ScriptLock は再入不可（保持中の再 `waitLock` はデッドロック）のため、ロック内チョークポイントから採番を安全にネスト呼び出しできるようにした。既存コードの偶発ネストも堅牢化。
  - `ensureCaseKeyMapping_(caseId, opt)`（非致死ラッパー）＋ `resolveCaseNaturalSource_`: caseId から案件本体の**生PK（フォーム=Date オブジェクト / 手動=`manual_<epoch>` 文字列）と依頼者メール**を権威解決し採番。Stage3 Backfill と同一の正準化源を使うため **cross-stage で同じ case_id に収束**（重複マップ行を作らない）。
  - 接続点（7箇所）: `assignCase` / `reassignCaseAdmin` / `ensureRecordRowForCase_` / `recordEmail_` / `saveDraft` / `getOrCreateOverrideRowIndex_` / `addManualCase`（新規作成は生PKを直接渡しスキャン省略）。
- **本番挙動ゼロ変化（案件キーマップへの追記のみ）・未デプロイ**。登録漏れは Stage3 Backfill が権威的に補完。

### Tests (Stage2)
- 再入ロックガード（非ネスト/ネスト1回取得/例外時解放）と cross-stage 一致（Date/manual が両ステージで同一 case_id）の単体テストを5件追加。計 78→83 件。E2E 51件パス（回帰なし）。

### Added (S1 Stage3 — Backfill 実装 ※本番未実行)
- 既存全案件を案件キーマップへ投入する**冪等バッチ Backfill** `backfillCaseKeyMap_(options)` を実装。
  - **既定 `dryRun:true`（安全側）**: 何も書き込まず「作成予定件数・既登録件数・衝突件数・サンプル」を返す。`dryRun:false` で初めて一括 `setValues` 追記。
  - **冪等**: 既存 `(種別, 自然キー)` はスキップ。再実行しても重複行を作らない（テスト・ハーネスで検証済み）。Stage2 Dual-write と同一の生PK正準化を使い case_id が一致。
  - 計画ロジック `planBackfill_`（既登録スキップ・バッチ内重複自然キー dedup・case_id 衝突の連番回避）を分離。
- **本番未実行・未デプロイ**。実行は破壊的（本番データ追記）のため、本番GASからの明示操作＋実行前停止・ドライラン・復元手順確認が必須（CLAUDE.md グランドルール）。

### Tests (Stage3)
- `planCaseKeyBackfill`（空マップ全採番／**全登録済みで toCreate=空＝再実行冪等**／一部登録／重複自然キー dedup／衝突連番）の単体テストを5件追加。計 83→88 件。
- **検証ハーネス**（`tests/manual/case-key-migration-harness.html`）に Backfill 検証を追加し Playwright MCP で確認: dryRun（書込ゼロ）→ live（未登録分のみ作成）→ **再live（created=0・行数不変＝冪等）**→ 再診断（unmapped=0）。実 `コード.js` ロジックで **16/16 アサーション ALL PASS**。

### Added (S1 Stage3 — 管理画面からの実行手段)
- 手動GASエディタ操作を避け、**管理者がアプリ上で Backfill を実行**できる公開エントリと UI を追加。
  - バックエンド: `runCaseKeyMigrationDiagnosis()`（診断・読取専用）/ `runCaseKeyBackfill(dryRun)`（既定 dryRun=true）。いずれも `requireAdmin_` で権限強制・監査ログ記録。
  - フロント: 設定管理ダイアログに「メンテナンス：案件キーマップ Backfill」セクション（①診断 ②ドライラン ③本実行）。本実行は確認ダイアログ付き。結果 JSON を画面表示。ローカルはモック動作。
- Playwright MCP でローカル（モック）動作確認: 管理→設定管理→ドライランで `created:0`（書込なし）レポート表示・console error 0。

---

## [1.12.6] - 2026-06-11

### Fixed
- **管理アサイン後に完了しても画面が「未対応・担当者未設定」に戻る不具合を修正（止血）**: サポート記録に同一案件PKの重複行が生じると、書き込み（`assignCase`/`reassignCaseAdmin`/`updateSupportRecord` の `for…break`＝最初の一致行）と表示（`getAllCasesJoined` の `recordMap`＝最後の一致行で上書き）が別行を指し、完了済みでも空の残骸行が表示されていた。
  - 表示側 `recordMap` を「最初の一致」採用に統一し、書き込み経路と一致させた（重複FK検出時に整合性警告ログを出力）。
  - サポート記録への「検索→追記/更新」を `withRecordWriteLock_`（`LockService` スクリプトロック）で排他化し、競合・二重送信による重複行生成を防止（`assignCase` / `reassignCaseAdmin` / `ensureRecordRowForCase_`）。

### Tests
- 単体テストに first-wins 不変条件（重複FK時に書き込みと表示が同一行を指す）を4件追加。計 68→72 件。

### Notes
- 本リリースは**止血（Stage 0）**。不安定な日付PK（`String(Date)` のTZ/型ブレ）の根治＝サロゲート `case_id`（エポックms基盤）化は、後続の expand-contract 移行（Stage 1 以降）で対応予定。設計案は `docs/er-before.dbml` / `docs/er-after.dbml`。

---

## [1.12.5] - 2026-06-09

### Fixed
- **管理モードの担当者インライン変更が `result is not defined` で失敗する不具合を修正**: 案件詳細の担当者バッジをクリックして担当者を変更する経路（`handleAdminReassignInline`）で、`Api.reassignCaseAdmin()` の戻り値を捕捉せずに参照していたため ReferenceError が発生し、エラーtoast表示・画面未反映となっていた（サーバー側の変更自体は成功）。
  - ダイアログ版 `handleAdminReassign` と同じ共通ヘルパー `applyCaseTransitionResult()` に集約（DRY）。戻り値を正しく捕捉し、楽観更新・年度回数再計算を一元化。
  - デッドコード（未使用の `inlineStaff`・重複した `recalcFiscalYearCounts` 呼び出し）を削除。

---

## [1.12.4] - 2026-06-03

### Added
- **管理者が年度の利用回数（実数）を手動修正できる機能**: 案件詳細の「今年度利用数」をクリックし、目的の回数を直接入力して修正できる。システム外（電話・紙・対面など）の依頼の加算や、重複・誤カウントの削減に使用する。
  - 利用回数は派生値（同一メール+年度の対応回数合算）のため、`年間利用補正` シート（メール+年度→補正量）を新設し、**表示値 = 自動計算値(base) + 補正量** とした。入力は絶対値、内部保存は `補正量 = 目的値 − base`（実案件が後で増えても加算が継続）。
  - 補正は同一メール+年度の全案件に一貫反映。実効値は 0 未満にしない。
  - 新規バックエンド関数 `setAnnualUsageCountAdmin(caseId, desiredCount)`、新シート `ANNUAL_ADJUST`、ヘルパー `ensureAnnualUsageAdjustmentSheet_` / `getAnnualAdjustmentMap_` / `upsertAnnualAdjustment_`。監査ログ `set_annual_usage_count` に記録。
  - 同ポップオーバーで従来の年度上限（特例）編集も継続。

### Tests
- 単体テストに `effectiveAnnualCount`（base+補正・0クランプ・絶対値指定の整合）を追加。計 63→68 件。

---

## [1.12.3] - 2026-06-03

### Fixed
- **手動追加案件が年間利用回数に合流しない不具合を修正**: 管理者が手動追加した案件のPK `manual_<エポックミリ秒>` から年度を解決できず（`new Date()` が無効化して年度0に落ち）、Googleフォーム申込と同一メールでも年間カウントが別集計になっていた。`caseFiscalYear_()` / `annualUsageKey_()` を新設し、`getAllCasesJoined` の集計・表示の両方でキーを統一。メールアドレスは正規化（大小文字・前後空白を無視）して一致判定する。フロント（`buildMockCaseList` / `recalcFiscalYearCounts`）も同一ロジックへ統一
- 手動追加直後の楽観的表示で受付日が「manual_…」と表示される不具合を修正（申込日エポックから整形）

### Tests
- 単体テストに `caseFiscalYear` / `annualUsageKey` の検証を追加（manual_PKの年度解決・メール正規化・同一メール+年度の合流・旧バグ回帰防止）。計 55→63 件

---

## [1.12.2] - 2026-06-03

> ローカル backup ブランチ（`backup/local-v1.12.1-to-1.12.3`）に取り残されていた3修正を本番ラインへ統合したリリース。版数衝突（重複していた v1.12.1）を解消し、単一の v1.12.2 に再採番した。

### Fixed
- **送信メールの差出人(From)文字化けを修正**: Gmail API 送信時に From ヘッダが未設定だと Workspace 表示名（日本語）が非エンコードのまま From に入り、受信側で UTF-8→Latin-1 解釈の文字化け（例:「NPO法人タダカヨ」→「NPOæ³•äººã‚¿ãƒ€ã‚«ãƒ¨」）が発生していた。`getSenderInfo_()` を新設し、From ヘッダを RFC 2047（`=?UTF-8?B?...?=`）で明示するよう修正（本番で発生中だった実害バグ）
- 日程確定カレンダーで、バッファ（赤斜線）や既存予定の上に選択枠を被せられないよう `selectOverlap` を追加（自分の「✓ 選択中」枠の上のみ再ドラッグ上書きを許容）

### Added
- 日程確定モーダルで、選択中スロットを「✓ 選択中」緑バーとしてカレンダー上に永続表示（FullCalendar イベント `__selected__`）。日時・所要時間の変更に追従して再描画
- 完了報告フォームの対応方法 select の既定値を `GoogleMeet` に設定

### Documentation
- グランドルールに DRY 原則、影響範囲確認、コード/ドキュメント整合、セキュアコーディング5視点、ハードコーディング禁止、機密情報管理、HTML形式のER図/テーブル設計書、人間向けドキュメント維持、文字化け修正を追加
- バージョン同期対象に `index.html` を明記
- グランドルールを「判断基準 + 作業チェックリスト」の2層構造に再編
- プロジェクト共有の Codex 起動設定 `.codex/config.toml` とランチャー `codex-tadasaposys.ps1` を追加
- プロジェクト共有の Claude 起動設定 `.claude/settings.json` とランチャー `claude-tadasaposys.ps1` を追加
- ドライランテスト後は作成・更新したテストデータを必ず削除または復元し、テスト前状態へ戻すルールを追加
- `HANDOVER.md` を引継ぎ最終準備版に更新し、2026/05/28 の整備内容と次作業優先順位を反映
- 不明瞭・抽象的・掘り下げが必要な依頼は、想像で進めずユーザーへ質問して明確化するルールを追加

---

## [1.12.1] - 2026-05-28

### Removed
- **メール予約送信機能を廃止**
  - メール作成モーダルの「予約送信」ボタン、日時指定 UI、案件一覧の「予約あり」バッジ、案件詳細の予約送信一覧を撤去
  - `getInitialData()` の `scheduledCaseIds` 返却を廃止
  - 即時メール送信、スレッド返信、回数超過メール、下書き保存は継続

### Changed
- 旧予約送信 API は後方互換スタブ化し、新規予約登録・自動送信を行わない
- 残存する `processScheduledEmails_` トリガーが起動してもメール送信せず、未送信予約を `disabled` に更新
- `setupScheduledEmailTrigger()` は新規トリガーを作成せず、既存予約送信トリガーを削除する
- 未送信予約の明示的な無効化用に `disablePendingScheduledEmails()` を追加

### Reason
- Apps Script の時間主導トリガーは作成者アカウントで実行されるため、予約送信では Web アプリのアクセスユーザー本人からの Gmail 送信を保証できない。

---

## [1.12.0] - 2026-05-11

### Added — 日程確定刷新 Phase 4 / 仕上げ
- **「いつものタダスクID」（固定Zoom）モード追加**
  - method=Zoom 選択時に「新規発行 / いつものタダスクID」のラジオボタン表示
  - 固定モードでは Zoom API を呼ばず `ZOOM_FIXED_URL` を再利用（API節約・高速）
  - 設定未完了時はラジオが非活性化され注意書き表示
  - カレンダーイベント説明欄に「【いつものタダスクID】URL（ID/PASS）」をプレフィックス
- `getMasters()` に `zoomFixedConfigured` フラグ追加（フロントUI判定用）

### Changed
- v1.11.9-r2 修正取り込み：
  - 重複チェック発動条件を **method=Zoom 時のみ** に限定
  - カレンダー上の既存予定の文字色を白に変更（視認性向上）

### Documentation
- `Manual.md` を v1.12.0 に更新（日程確定の新フロー説明）
- `SDD.md` を v1.12.0 に更新（IDX定数・新キー・新関数）
- `HANDOVER.md` を v1.12.0 に更新（実装サマリ・運用注意点）
- `CLAUDE.md` の現行バージョンを v1.12.0 に更新

### Notes
- v1.11.7〜v1.12.0 は連続リリース（日程確定刷新の4フェーズ）
- 既存運用への影響は v1.11.8 の挙動変更のみ（Zoom時のチームカレンダー強制登録 + 重複ブロック）
- Phase 1〜4 すべてで Webapp URL は不変（同一 deploymentId へのバージョンアップ）

---

## [1.11.9] - 2026-05-11

### Added — 日程確定刷新 Phase 3（FullCalendar 埋込み）
- 日程確定モーダルに **FullCalendar 6.1.18 グローバルバンドル** を埋込み
  - importmap ではなく `<script>` タグで CDN 直リンク（React 18.2.0 制約と独立）
  - core / daygrid / timegrid / interaction が同梱
- `ScheduleAvailabilityCalendar` コンポーネント新規追加
  - 週ビュー / 月ビュー切替
  - チームカレンダー（黄色） + 表示専用カレンダー（赤色）でカテゴリ色分け
  - **ドラッグで時間枠を選択** → `editFormData.scheduledDateTime` と `duration` が自動反映
  - 既存予定の前後 `SCHEDULE_BUFFER_MIN` 分は **斜線パターン** でバッファ表示
  - 自分の編集対象（excludeEventId）は表示から除外
  - `nowIndicator` で現在時刻を視覚化
- モーダル幅を schedule モード時のみ `max-w-lg` → `max-w-4xl` に拡大
- 既存の `datetime-local` 入力も併存（A11y / キーボード操作互換）
- `Api.getScheduleAvailability(rangeStart, rangeEnd)` 追加（IS_LOCAL モック付き）

### Internal
- カスタムCSS追加（`.schedule-cal`, `.buffer-bg`, `.draft-bg`）
- view 切替時に events を再フェッチ（FullCalendar 標準の events 関数経由）

### Notes
- 既存運用への影響: なし（純粋追加機能）
- バンドルサイズ: ~200KB 増（CDN キャッシュ後は問題なし）
- Phase 4 で固定Zoomラジオ + ドキュメント更新の上、v1.12.0 リリース予定

---

## [1.11.8] - 2026-05-10

### Added — 日程確定刷新 Phase 2（重複検知 + Zoom チームカレンダー強制登録）
- **日程重複検知（バッファ込み）**
  - 日程確定モーダルにライブ重複検知（500ms debounce）
  - チームカレンダー＋表示専用カレンダー（タダスク等）と前後 `SCHEDULE_BUFFER_MIN` 分のバッファ込みで判定
  - 重複時は赤帯バナーで重複先を一覧表示し、Submitボタンを `disabled` 化（送信ブロック）
  - サーバー側でも書込み直前に再チェック（楽観ロック）
  - 編集時は自分自身の `eventId` を除外して誤判定を防止
- **method=Zoom 時のチームカレンダー強制登録**
  - useCalendar チェックボックスの状態に関わらず、`TEAM_CALENDAR_ID` に必ず登録
  - 個人/共有カレンダーへの登録は useCalendar=ON 時に追加（チームと同一ID時は二重登録回避）
  - Zoom URL も S2S OAuth で自動発行（既存ロジック維持）
- **UI改修**
  - method=Zoom 時に専用の説明バナー表示（「チームカレンダーへ自動登録（必須）」）
  - チェックボックスのラベルを動的変更（Zoom時=「個人/共有カレンダーにも登録する」）
  - 検知中/OK/重複/エラーの4状態をビジュアル化

### Internal
- `createTeamCalendarEvent_()`: チームカレンダー登録ヘルパー
- `formatScheduleConflictMessage_()`: 重複エラーメッセージ整形
- `Api.checkScheduleConflict()`: フロント用ライブチェック（ローカルモック対応）
- `conflictState` 状態を `App` に追加（`idle`/`checking`/`ok`/`conflict`/`error`）

### Notes
- **既存挙動の変更点**
  - method=Zoom + useCalendar=OFF: 旧→何もしない / 新→チームカレンダーには登録（重複防止）
  - 重複検知された日程: 旧→そのまま登録 / 新→送信ブロック
- GoogleMeet/電話/対面/メール等は変更なし
- Phase 3 で FullCalendar を埋込み、視覚的な空き状況確認を追加予定

---

## [1.11.7] - 2026-05-10

### Added — 日程確定・変更の刷新（Phase 1: バックエンド土台）
- 設定シートに6キー追加（既存環境向けマイグレーション関数 `addScheduleZoomSettings()`）
  - `TEAM_CALENDAR_ID`: チームカレンダーID（書込み先）
  - `DISPLAY_CALENDARS_JSON`: 重複監視する読取専用カレンダー（JSON配列）
  - `SCHEDULE_BUFFER_MIN`: 予約前後インターバル（分、デフォ30）
  - `ZOOM_FIXED_URL` / `ZOOM_FIXED_ID` / `ZOOM_FIXED_PASS`: 「いつものタダスクID」用固定Zoom
- バックエンド関数追加（`コード.js`）
  - `getScheduleAvailability(rangeStart, rangeEnd)`: チーム+表示専用カレンダーのイベント統合取得（Phase3で利用）
  - `checkScheduleConflict(start, durationMin, excludeEventId)`: バッファ込み重複判定
  - 純粋関数 `eventsOverlap_()` / `computeBufferedWindow_()` / `parseDisplayCalendarsJson_()`
  - 設定ヘルパー `getScheduleBufferMin_()` / `getTeamCalendarId_()` / `getDisplayCalendars_()`
- 単体テスト 21件追加（合計34→55）
  - `parseDisplayCalendarsJson` / `eventsOverlap` / `computeBufferedWindow` / `parseScheduleBufferMin`
- `getEditableSettingsKeys_()` に6キーを追加し、管理者設定ダイアログから編集可能に
- `setupSettingsSheet()` に「#日程・予約管理」カテゴリを追加（新規セットアップ時）

### Notes
- Phase 1 では Zoom 発行ロジックは未変更。Phase 2 で `createZoomMeeting_()` を強化し、固定IDモードと統合予定
- 既存運用の影響なし（新キーは未参照、新関数は未呼出し）
- **自動マイグレーション**: SCHEMA_VERSION_ を 5→6 にアップ、`ensureAttachmentSchema_()` から `addScheduleZoomSettings()` を自動呼出し。次回アプリ起動時に設定シートへ自動追加される（手動実行不要）

---

## [1.11.6] - 2026-05-10

### Fixed
- **管理機能ステータス遷移バグ完全修正**（11件の致命的・重大バグ）
  - `adminTransitionStatus_()` を新設し、全管理者経由のSTATUS変更を統一処理
  - `completed → inProgress`: HISTORY保存 + supportCount+1 + フィールドクリア（reopenCase相当）
  - `→ unhandled`: STAFF/DATE/METHOD/CONTENT/REMARKS/MEET_URL/ATTACHMENTS/TOOLS/SUB_STAFF を全クリア
  - `reassignCaseAdmin`: unhandled以外では STATUS を変更しない（旧: 常にinProgressに強制）
  - `updateCaseDataAdmin` の `status`: `adminTransitionStatus_()` 経由に変更
  - `scheduledDateTime`: フロントで空欄時はpayloadから除外（日程の誤消去防止）
  - `supportCount`: フロントで空欄時はpayloadから除外（誤リセット防止）
  - `applyCaseTransitionResult()` 追加: API戻り値で全フィールドを正確に楽観的更新

### Added
- `completed → inProgress`（管理者経由）で上限超過時は `caseLimitOverride` を自動 +1
- `adminTransitionStatus_()` が戻り値で全変更フィールドのサマリを返す

### Fixed (インフラ)
- `.claspignore` に `node_modules/`・テスト関連ファイルを追加（clasp push エラー修正）

---

## [1.11.5] - 2026-05-10

### Added
- **GitHub Actions CI**: `.github/workflows/playwright.yml` を追加（ubuntu-latest / Node22 / 失敗時アーティファクト保存）
- **Jest 単体テスト（34テスト）**: `getFiscalYear` / `sanitizeForSheet_` / `parseNullablePositiveInteger_` / `normalizeEmail_` / `parseBoolean_` 等のビジネスロジック

### Fixed
- **WCAG 2.1 AA color-contrast 全違反修正**: `text-slate-400→text-slate-500`（91件）、新着バッジ `bg-rose-500→bg-rose-600`、月間件数バッジ等
- `07-a11y.spec.ts` から `disableRules(['color-contrast'])` を削除（8/8 PASS 確認）

### Changed
- `コード.js`: 関数内 `var` 795件を `let` に移行（top-level GAS グローバル 10件は `var` 維持）
- `docs/HANDOVER.md`: リファクタリングロードマップ（§8）を追記

---

## [1.11.4] - 2026-05-10

### Security
- **数式インジェクション対策** (OWASP A03:2025): `sanitizeForSheet_()` ヘルパーを追加。`=` `+` `-` `@` で始まる文字列に先頭アポストロフィを付与し、スプレッドシート数式として実行されることを防止。影響範囲: `updateSupportRecord` / `addManualCase` / `updateCaseDataAdmin` / `updateSettingsAdmin`
- **Babel CDN バージョン固定 + SRI**: `@babel/standalone` を未バージョン指定から `@7.29.4` に固定し、SRI (sha384) ハッシュと `crossorigin` 属性を追加

### Fixed
- `コード.js` ヘッダーコメントのバージョン表記を v1.11.1 → v1.11.3 に修正

---

本ドキュメントは [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/) 形式に準拠する。
バージョン番号は [Semantic Versioning](https://semver.org/) に基づく（Minor = 機能追加、Patch = バグ修正・改善）。

---

## [1.11.3] - 2026-04-20

### Changed
- メール作成画面に自動CC（`MAIL_FORCE_CC`）の説明テキストを追加

---

## [1.11.2] - 2026-04-20

### Added
- 下書き保存ボタン・予約送信ボタンに押下フィードバック（スピナー表示）を追加
- `MAIL_FORCE_CC`（自動CC）を React state に追加し、メール作成画面で参照可能に

---

## [1.11.1] - 2026-04-20

### Fixed
- 新規案件追加モーダルでスマートフォンから送信できない不具合を修正（`appsscript.json` に `script.scriptapp` スコープを追加）

---

## [1.11.0] - 2026-04-20

### Added
- **メール下書き保存機能**: メール作成モーダルで「下書き保存」ボタンを追加。`case/mode/thread` 単位でスプレッドシート（メール下書きシート・11列）に保存。モーダル再表示時に自動復元プロンプトを表示
- **メール予約送信機能**: 日時を指定してメールを予約送信できる機能を追加。スプレッドシートのキュー（予約送信キューシート・16列）に保存し、5分間隔のGASトリガ（`processScheduledEmails_`）で自動配信。`LockService` による並行実行防止を実装
- **スタック復旧**: `sending` 状態のまま10分以上経過した予約は自動再処理
- **バッジ表示**: 案件一覧に「下書きあり」「予約あり」バッジを追加
- `setupScheduledEmailTrigger()` / `removeScheduledEmailTrigger()` / `getScheduledEmailTriggerStatus()` 関数を追加

### Changed
- `getInitialData()` の戻り値に `draftCaseIds`・`scheduledCaseIds`・`forcedCc` を追加

---

## [1.10.3] - 2026-04-18

### Added
- 対応方法で「Zoom」を選択した際に、タダスク利用確認の注意メッセージを表示

---

## [1.10.2] - 2026-04-18

### Changed
- Zoom 会議作成とカレンダーイベント作成を分離。Zoom API が失敗してもカレンダーイベントは必ず作成される
- `eventId` にカレンダーイベントIDを使用するよう変更（Zoom ミーティングIDから変更）
- Zoom 選択時のUIメッセージを実態に合わせて修正

---

## [1.10.1] - 未記録

### Added
- カレンダーイベント作成時、説明欄にアプリ URL を自動追記

---

## [1.10.0] - 未記録

### Added
- 完了報告時にサービス種別・都道府県を入力・修正可能に

### Changed
- 全モーダルにスクロール対応を追加（長いコンテンツが画面内に収まるよう改善）

---

## [1.9.99] - 未記録

### Reverted
- ファビコンを元の「T」アイコン（SVGデータURI）に戻す（GAS制限でカスタムファビコンが本番反映不可のため）

---

## [1.9.98] - 未記録

### Changed
- ファビコンをヘッダーロゴの Activity アイコンに変更（後に Reverted）

---

## [1.9.97] - 未記録

### Fixed
- モーダルタイトルの文字化けを修正

---

## [1.9.96] - 未記録

### Added
- キャンセル時に理由を記録できるモーダルを追加
- 1回目のキャンセルのみキャンセルモーダルを表示するよう変更

---

## [1.9.95] - 未記録

### Changed
- 担当者・サブ担当もキャンセル操作が可能に（従来は管理者のみ）

---

## [1.9.94] - 未記録

### Added
- 2回目以降の対応回を取り消して前回完了状態に戻す「ロールバック」機能を追加（`rollbackCurrentRound`）

---

## [1.9.93] - 未記録

### Fixed
- データ抽出で改行を含むセルがレコード崩れを起こす問題を修正

---

## [1.9.92] - 未記録

### Changed
- サービス種別・都道府県が未入力の案件詳細で視覚的に強調表示

---

## [1.9.91] - 未記録

### Added
- 新規メール送信に件名テンプレート（`MAIL_NEW_SUBJECT`）を追加

---

## [1.9.85〜1.9.90] - 未記録

### Changed
- ツール月間上限のカウントを対応日ではなく申込日ベースに変更
- 管理者編集フォームに担当者サジェスト・対応時間フィールドを追加
- 設定管理メールタブの並び順をグループ化して整理

---

## [1.9.78〜1.9.84] - 未記録

### Added
- 当月の依頼件数バッジをケースリスト上部に追加
- アプリ内ヘルプ（操作マニュアル）を追加

### Fixed
- Meet URL 変更時のカレンダー同期
- ツール月間利用数カウントのバグ修正
- タブ配色を統一

---

## [1.9.70〜1.9.77] - 未記録

### Added
- 過去対応記録の編集機能
- カレンダー連動強化（日時・URL変更時の同期）

### Changed
- 完了タブの日付表示形式を変更

---

## [1.9.64〜1.9.69] - 未記録

### Added
- 案件削除機能（管理者専用、ソフトデリート）
- 操作中のグレーアウト＋スピナー表示

### Changed
- パフォーマンス全面最適化（楽観的更新・初期データHTML埋め込み・フロントメモ化）

---

## [1.9.58〜1.9.63] - 未記録

### Added
- サブ担当（OJT）機能（最大1名、検索サジェスト付き、`SUB_STAFF` 列）
- メール送信時にサブ担当⇔メイン担当を CC に自動設定
- Meet/Zoom URL のコピーボタン追加

---

## [1.9.49〜1.9.57] - 未記録

### Added
- 管理者向けデータ抽出機能（都道府県・事業所名、項目選択UI）

### Changed
- タブ並び順調整
- 完了案件の実施日ソート
- 管理者編集フォームを拡張

---

## [1.9.42〜1.9.48] - 未記録

### Added
- CC/BCC の任意追加機能
- ツール月間上限機能
- ツール月間利用数バッジ（サイドバー）

---

## [1.9.36〜1.9.41] - 未記録

### Added
- 「全て」タブを追加
- キャンセルステータス（`cancelled`）を追加
- 対応方法に「メール等」を追加

### Fixed
- 設定シート修復関数を追加

---

## [1.9.29〜1.9.35] - 未記録

### Added
- 対応ツール選択機能（`TOOLS` 列）
- 対応ツールフィルター
- 対応ツールの設定管理UI

---

## [1.9.17〜1.9.28] - 未記録

### Added
- 処理中スピナー表示
- 管理モードでの日時直接編集

### Fixed
- 完了報告で対応日時なしでも入力可能に
- 日付表示のタイムゾーンを JST 固定に修正（`toISOString()` のUTCずれを解消）

---

## [1.9.11〜1.9.16] - 未記録

### Added
- 新規案件の手動追加機能（管理モード）
- 都道府県を47都道府県に拡張
- 対応記録・備考内の URL 自動リンク化

### Fixed
- 案件リストの重複PK除去
- カード並び順の修正

---

## [1.9.0] - 2026-02-23

### Added
- 検索UI刷新（常時表示キーワード・チップ型フィルタ・期間プリセット・並び順）
- 管理モード インライン編集（ステータス・担当者・上限をクリック変更）
- 新着バッジ（タブごとの未読件数、ID差分方式、管理モードでON/OFF可能）

---

## [1.8.3] - 2026-02-20

### Added
- 表示モード切替（通常/閲覧/管理 の3ボタン式）
- 権限管理・設定管理の専用ダイアログ分離

### Changed
- 検索条件を都道府県・サービス種別・担当状況に拡張

---

## [1.8.2] - 2026-02-20

### Added
- 年間利用制限・案件回数制限を設定シートで変更可能に
- `setCaseStatusAdmin`（管理者による任意ステータス変更）
- `updateCaseDataAdmin`（管理者による案件データ直接編集）
- 案件・年度ごとの上限特例設定（`CASE_LIMIT_OVERRIDE` / `ANNUAL_LIMIT_OVERRIDE` 列）

---

## [1.8.1] - 2026-02-19

### Added
- 初版リリース
- 案件一覧（未対応/対応中/完了/対応不可 の4タブ）
- 担当アサイン（メール付き / メールなし）
- 日程確定（Google カレンダー連携 + Meet URL 発行）
- 完了報告・記録修正
- 完了報告/記録修正でのファイル添付（D&D対応、最大5件）
- 案件再開（最大N回、履歴JSON保存）
- 年間利用制限（10回/年度）・案件回数制限（3回）
- 回数超過メール送信 → 対応不可（`rejected`）
- メール機能（初回/日程確定 の2モード）
- 管理者モード基盤（スタッフ管理・設定編集・監査ログ）
