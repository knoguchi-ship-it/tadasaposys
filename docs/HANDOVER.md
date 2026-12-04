# 開発者向け引継ぎ資料 (HANDOVER.md)

**Project:** タダサポ管理システム
**Version:** 1.14.0（本番未反映。本番は v1.12.13 @159）
**Date:** 2026/11/28
**Author:** Development Team

---

## 📌 次の担当者へ（最初にこの節だけ読めば現状が掴めます）

> **現在地:** v1.14.0 / 本番 @159（v1.12.13） / 単体 210件 / E2E 75件
>
> 版・本番デプロイ番号・テスト件数は**この1行だけ**に書く（本文に書き写さない。AI_RULES.md グランドルール6）。`npm run check` がこの行を package.json・実テスト・§1・§8 と照合する。最終確認 2026/12/04（単体・E2E 全合格、`npm run check` エラー0）。
> ⚠️ デプロイ直後の運用確認として、GAS デプロイ管理画面で Webapp 設定（実行＝アクセスしているユーザー／アクセス＝NPO法人タダカヨ内の全員）をブラウザで目視確認すること（CLIでは確認不可）。

> **2026/10/10 追記: v1.12.13（申込通知チャットへのリンク）を本番 @159 にデプロイ済み（固定 deploymentId / URL 不変）。** bot 側も反映済み（2026/10/10: CHAT_WEBHOOK_URL 設定・コード push・bot 担当メンバーのアカウントでトリガー新規作成）。タダサポのスプシの「チャット連携」シートと IMPORTRANGE も設定済み。**実申込で、通知が1回だけ届くこと・リンクが表示されスレッドが開くことを確認済み**（2026/10/10）。旧トリガーにも権限があり、切替時に通知が二重化したため、bot に重複防止を追加済み。**残り: 旧トリガー（別メンバー作成）の削除のみ**（重複防止があるため急ぎではない）。

> **2026/11/25 追記: グランドルールを改訂（G2・文書のみ・コード変更なし）。** ルールの正本を `AI_RULES.md` に一本化し、`CLAUDE.md`/`AGENTS.md` は入口だけ、RUNBOOK は参照だけにした（それまで三重記載で内容がずれていた）。追加: 作業前レビュー・変更手順・コマンド実行ポリシー（`clasp push`/`clasp deploy`/`git push` はユーザー確認必須、`git add`/`commit` は可、force push・`--no-verify`・`-i` なし deploy は禁止）・本番識別子/個人名を公開リポジトリに書かない方針・各ルールの「仕組み（導入済み／導入予定）」欄・`executionApi=MYSELF`。ステージング環境は設けない。deploymentId の実値はローカルの `.clasp.deploy.json`（Git 対象外）へ。**続く作業（導入予定）:** 共有設定の確認（ユーザー）→ PreToolUse フック・ブランチ保護・CI に Jest → 同期チェックの自動実行 → デプロイ用スクリプト → 既存文書・コード・テストからの本番識別子/個人名の除去。

> **2026/11/25 追記（G3・ルール補強＋同期チェック導入・アプリの挙動変更なし）:** キャッチアップで照合が浅くなった反省から、AI_RULES.md「作業前レビュー」に**照合項目9つ**を明記し、うち機械化できるものを **`npm run check`（`tools/check-sync.js`）** に実装。版数（8ファイル）・この「現在地」行と §1/§8・`const IDX` と AI_RULES/SDD・ADR 件数・仕組みの実在・本番識別子/個人名の残存・origin との差を検査する（識別子は移行中のため警告、`npm run check:strict` でエラー）。個人名は Git 対象外の `.private-terms.local.txt`（1行1語）に登録して照合。`index.html` に版数 `<meta name="app-version">` を追加（同期対象なのに版数表記がなかったため）。AI_RULES の IDX 節に欠けていた `CASES_OVERRIDE`/`EMAIL`/`CHAT_LINK` を追加。同日、**フックを必要最小限で導入**: PreToolUse（禁止コマンドを拒否・push/deploy は確認）、SessionStart（`npm run check` の結果を文脈へ）、git pre-commit（`npm run check` エラーでコミット停止）、CI に Jest と `npm run check` を追加。Stop フックは重くなるため採用しない。あわせて文書の本番識別子を除去（残りは `コード.js` の `SPREADSHEET_ID` のみ）、SECURITY.md の共有設定の記述を AI_RULES の基準表に合わせて訂正、自動生成物（`playwright-report/`・`test-results/`）を Git 追跡から外し、古い `docs/RESTART_CHECKLIST.md`（v1.8.1）を削除。

### ▶ 進行中（2026/11/27〜）: v1.14.0「初期データの完成品配信」— **ここから再開する**

keepWarm（DB の温め）では効果が薄かったため、画面を開くたびに全シートを読み直して結合・集計する方式をやめ、組み立て済みの「完成品（スナップショット）」を ScriptCache から配る方式にした（ADR-015・SDD F-02）。利用者合意: 反映遅れは5分以内＋「最新に更新」、保存先は CacheService のみ、定期作り直しは業務時間のみ。

| 項目 | 状態 |
|---|---|
| ブランチ | `feat/v1.14.0-snapshot`（`feat/v1.13.0-perf-security` の上。ローカルのみ・未 push） |
| 実装 | 完成品の保存・読出し・世代番号による無効化（書込を行う公開関数 39個を `runWrite_` で包む）・`keepWarm` を完成品の作り直しに変更・「最新に更新」ボタン・下書きバッジの遅延取得（`getMyDraftCaseIds`）・Sheets API 一括読込（`SNAPSHOT_READ_MODE=sheetsApi`、既定オフ）・診断 `diagnoseSheetsApiRead`（`perfProbeSheetsApi` を置き換え） |
| 仕様書の Google ドキュメント（2026/12/04） | 5タブ（総合仕様書・詳細設計書・設計判断記録・要件定義・更新履歴）の配布用の写しを作成（初版はブラウザで貼り付け）。総合仕様書を 2.2（v1.14.0 対応）に改訂。以後の更新は単独の GAS `tools/spec-doc-sync.gs` の `syncSpecDoc`（GitHub の docs/ から全タブを置き換え・URL 不変。ADR-017）。単独 GAS プロジェクトを組織アカウントで準備し、初回の `syncSpecDoc` で5タブを置き換え済み（2026/12/04。参照先は v1.14.0 が master に入るまで feat/v1.14.0-snapshot。入ったら `SOURCE_BASE_URL` を master に直す）。正本は docs/ のまま（AI_RULES グランドルール6） |
| 権限確認の是正（2026/11/28） | 権限確認の無い公開関数が約25個あったのを是正（SDD SEC-01b）。内部専用5関数を非公開化（`getStaffByEmail_` 等）、画面から呼ぶ `getAllCasesJoined`・`getScheduleAvailability`・`checkScheduleConflict` にタダメン確認、GAS エディタで実行する保守用関数に管理者確認（`runAdminWrite_`）。検査は `tests/unit/public-auth-guard.test.js` |
| バックエンドの分割（2026/11/28） | `コード.js` を `gas/` の役割別12ファイルに分割（ADR-016）。手で実行する関数は `gas/00_管理者メニュー.js`。処理の中身は不変（全宣言がコメント以外一致を機械確認）。**テスト用デプロイ @165 は分割前**。次に push すると GAS 上の旧「コード」は12ファイルに置き換わる（`clasp push --force` がファイル一式を置き換えるため。GAS エディタを開き直す） |
| テスト | ローカルの単体・E2E は合格（冒頭の現在地）。**GAS 実機では未検証** |
| 完成品の作り直しトリガー（`keepWarm`） | **使う（2026/11/28 利用者判断：冷えた状態からの起動が重いため）**。2026/11/27 に一度停止したため、管理者アカウントで `setupKeepWarmTrigger()` を実行して再設定する（未実施） |

**次にやること（順番）**
0. **（2026/11/28 済）分割版をテスト用デプロイ @166（v1.14.0 1bd73b1）に反映。GAS の HEAD も分割版。** 残り: 管理者アカウントで GAS エディタの `00_管理者メニュー` を開き `setupKeepWarmTrigger()` を実行し、`keepWarm` トリガー（5分ごと）を再設定する
1. **（2026/11/27 済）テスト用デプロイを @165（v1.14.0 8a16b18）に更新。** 実機確認（`clasp push` / `clasp deploy -i <テスト用ID>` はユーザー確認のうえ）。見ること: ①2回目以降の起動で `[perf] initial data` の `server.ms` が `snapshotRead` と `auth` だけ（`rebuild` が無い）こと、②担当などの書込後に別タブで開くと反映されていること、③「最新に更新」、④実行ログの `keepWarm` の `detail`（`saved.chunks`・`discarded`）
2. 管理者アカウントで `diagnoseSheetsApiRead()` を数回実行し、`ok: true` なら `SNAPSHOT_READ_MODE=sheetsApi` に切り替えて `keepWarm` の `detail.read` を比べる（RUNBOOK §1-4-3）
3. 検証が済んだら v1.13.0 と合わせて PR → テスト用デプロイを `clasp undeploy` → デプロイ担当へ依頼

---

### 前回（2026/11/26〜27）: v1.13.0 をテスト用デプロイで実機検証

本番 @159 は一切変えずに、**別 URL のテスト用デプロイ**で v1.13.0 を GAS 上で動かし、実測しながら直している。

**今の状態（引き継ぎ時点）**

| 項目 | 状態 |
|---|---|
| ブランチ | `feat/v1.13.0-perf-security`。GitHub に push 済み（2026/11/28 確認・origin との差なし）。PR #5（マージ先は PR #4 の `chore/g3-rules-hooks`）。PR の説明は v1.13.0 の最終内容に合わせて更新する |
| GAS の HEAD | `f22c8fd` のビルド（`dist/`）を push 済み。手元の `.clasp.json` は `rootDir: "dist"` |
| テスト用デプロイ | **@164**（説明欄「【テスト・本番ではない】v1.13.0 1b20c70 / 本番は @159（v1.12.13）」）。`clasp list-deployments` で確認できる。ID は作業者の手元の `.clasp.deploy.json` の `test`。**検証が終わったら `clasp undeploy <テスト用ID>` で削除する**。PR マージまで GAS エディタから「新しいバージョン」でデプロイしない（HEAD が未マージの v1.13.0 のため） |
| スクリプトプロパティ | `SPREADSHEET_ID` 設定済み（v1.13.0 は URL を貼っても動く）。`SCHEMA_VERSION_APPLIED` はアプリが自動で書く |
| 高度なサービス | **Sheets API v4 を GAS エディタから追加済み**（手元の `appsscript.json` にも反映済み） |
| DB の温めトリガー | 2026/11/27 に利用者が一度停止 → **2026/11/28 に使うと決定**（v1.14.0 の進行中の表を参照。再設定は未実施）。v1.14.0 では `keepWarm` は完成品の5分ごとの作り直しを担う。止めている間は、完成品の期限切れ（既定10分）後に最初に開いた人が作り直しを待ち、フォーム申込の反映は期限切れ・書込・「最新に更新」のいずれかまで遅れる。再開は管理者アカウントで `setupKeepWarmTrigger()` |
| タダメンマスタの空行 | **削除済み（2026/11/27）**。本番反映時の手順 7-3 は確認だけでよい |
| 本番 | **@159（v1.12.13）のまま**。毎回 `clasp list-deployments` で確認済み |

**テスト用デプロイで見つけて直したこと（いずれもローカルの E2E では再現しない＝GAS 実機でしか出ない）**

1. **起動しない（`Uncaught SyntaxError: Invalid or unexpected token`）** → GAS は配信時に「実行される種類」のインライン script の中身を加工する（行が詰まる）。同梱した現代の JS が壊れた。**アプリ本体を `<script type="text/plain">` に入れ、起動用 script が `(0, eval)` で実行**する方式に変更（v1.12 の text/babel と同じく GAS に加工させない）。途中で疑った絵文字（ASCII 化）と `<script` 文字列（`\x3Cscript`）の対策は単独では直らなかったが予防として残した（ADR-013 に経緯）。
2. **`SPREADSHEET_ID` に URL を貼って起動しない** → URL から ID を取り出すようにした（形が違えば案内つきエラー）。
3. **コールドスタート 約10秒（`_perf.schema`）** → スキーマ移行の「確認済み」が CacheService の6時間だけだった。スクリプトプロパティ `SCHEMA_VERSION_APPLIED` に永続記録して解消（10,366ms → 157ms）。
4. **タダメンマスタが 1,506 行**（実データは約305行） → 補完処理がメールの無い空行にも D=staff / E=true を書いていた。メールがある行だけに修正。既存の空行は 2026/11/27 に手作業で行削除済み。

**実測（テスト用デプロイ・案件203件）**

| | 冷えた状態 | 温まった状態 |
|---|---|---|
| 画面がデータを受け取るまで（`htmlToDataMs`） | 18.1秒 | 9.1秒 |
| 内訳: DB を最初に開く（`auth`） | 約11.8秒 | 約1.2秒 |
| 内訳: 案件の読込（`cases`。シート8枚） | 約3.9秒 | 約4.9秒 |

- `perfProbeSheetsApi`（計測用・読むだけ）で、**冷えた DB を起こす約11秒は Sheets API の一括読込でも避けられない**（読み方ではなく DB を起こすコスト）と判明。DB は合計約40万セルで小さい。IMPORTRANGE（`案件リスト`・`チャット連携`）の再取得が主因と推定。
- 温まった状態でも、シート1枚の読込に 0.35〜0.7秒かかり、8〜9枚分が積み上がっている。
- 対策として **DB の温め（`keepWarm`・5分ごと・既定 毎日8〜20時）** を入れた。効果は未確認。

**次にやること（順番）**

1. `keepWarm` の効果確認: GAS「実行数」で `{"keepWarm": ms}` が数百 ms 程度か（数秒以上が続くなら間隔が長い）。朝一番などにテスト用 URL を開き、`[perf] initial data` の `auth` が約1秒に下がっているか
2. もう一度 `perfProbeSheetsApi` を**温まった状態で**実行し、Sheets API 一括読込（`api.batchGetMs`）と現行（`spreadsheetApp.totalMs` 約4〜6秒）を比べる。十分に速ければ **v1.14.0 で初期データの読込を Sheets API に切替**（日付の値を新旧で完全一致させる比較を必ず入れる。日付型の PK が案件キーになっているため。以前の重複バグの原因）
3. 業務時間（`KEEP_WARM_HOURS`・`KEEP_WARM_DAYS`）を決めてスクリプトプロパティに設定（未設定なら毎日8〜20時）
4. 検証が済んだら: GitHub へ push → PR の説明更新 → テスト用デプロイを `clasp undeploy` → デプロイ担当メンバーへデプロイ依頼（下の手順）
5. 長期の選択肢: IMPORTRANGE をやめてフォーム送信トリガーで DB へ書き写す（DB を起こすコストと読込の遅さの根本対策。データの流れが変わるため ADR が必要）

**検証中に見つけた別件（未対応）**

- **古いデプロイが残っている**: @9「api-exec for schema setup」・@12「v1.9.3 attachment prod rollout」・@13「v1.9.4 force cc setting」・@27（説明なし）。URL を知っていれば古いコードで DB を操作できる可能性。内容を確認のうえ削除（undeploy）を推奨
- **ガードの誤判定**: `.claude/hooks/guard.js` が、読み取り専用の `clasp deployments` や、ファイル名 `.clasp.deploy.json` を含むコマンドを「`-i` なしの `clasp deploy`」と判定して止める（安全側の誤り）。`clasp list-deployments` は通る。語の境界で照合するよう直すとよい
- **npm audit**: jest@29.7.0 経由の開発用依存に既知の脆弱性5件（本番には載らない）。別 PR で `npm audit fix`
- **画面コンソールの赤いエラー**（`jquery.min.js` の CSP・`allow-scripts and allow-same-origin` 等）は GAS の外枠ページ（Google 側）が出すもので、アプリ由来ではない（本番でも出る）

### 直近セッションで完了したこと（v1.13.0・本番未反映）

> **読込速度とセキュリティの改善（ADR-013・ADR-014）。PR で `feat/v1.13.0-perf-security`（PR #4 の上）。デプロイは担当メンバーが `npm run deploy` で行う。**

- **本番ビルド方式**: 原本 `index.html` は単一ファイルのまま、`npm run build`（`tools/build.js`）で `dist/` を生成。JSX 事前変換・React 18.2.0 同梱・Tailwind を CSS 化。clasp は `dist/` を push（`.clasp.json` の `rootDir: "dist"`）。ローカル実測で初回表示 2,341ms → 629ms（-73%）、転送 約5.1MB → 約0.76MB（-85%）。
- **起動の並列化**: `doGet` は HTML を即返し、ページ先頭で `getInitialData` を先行発行。`[perf] initial data` を画面コンソールと実行ログに出す（本番で区間ごとの ms を確認できる）。
- **読込量の削減**: 未使用だったメール履歴（本文つき）の全件読込・送信を廃止。タダメンマスタは1実行1回。FullCalendar は SRI 付き遅延読込。Babel の二重ダウンロードも解消。
- **秘密情報**: `SPREADSHEET_ID` と Zoom の秘密5項目をスクリプトプロパティへ（秘密は書込専用・監査ログに値を残さない）。移行ボタンで既存の平文をシートと監査ログから消去。Zoom トークンを50分キャッシュ。
- **その他**: 埋め込み許可（ALLOWALL）廃止、`executionApi=MYSELF`、ひな形にあった実在風の固定 Zoom 会議ID・パスコード例をダミー化。
- **デプロイ**: `npm run deploy`（`tools/deploy.js`）に一本化。検査（Webapp 設定・rootDir・クリーン）→ テスト → ビルド → 手入力確認 → `clasp push --force` → `clasp deploy -i`。

**v1.13.0 のデプロイ手順（担当メンバー向け・順番厳守）:**
1. PR #4 → v1.13.0 の PR の順にマージ（CI 緑を確認）
2. 手元で `git switch master && git pull && npm ci`
3. `.clasp.json` の `rootDir` を `"dist"` に、`.clasp.deploy.json` に `{"production": "<DEPLOYMENT_ID>"}`
4. GAS「プロジェクトの設定 → スクリプト プロパティ」に `SPREADSHEET_ID` を追加（**これを忘れると起動しない**）
5. `npm run deploy`
6. GAS デプロイ管理画面で Webapp 設定を目視確認 → 本番で起動・案件表示・日程確定（Zoom）を確認
7. 管理者で「設定管理 → 連携 → 秘密情報をプロパティへ移行」→ Zoom の Client Secret を再発行して入力（RUNBOOK §2-3-1）
7-1. GAS エディタの「サービス」に Sheets API があることを確認（無ければ「＋」から追加。v1.14.0 の `diagnoseSheetsApiRead`・一括読込が使う）
7-2. 管理者アカウントで GAS エディタから `setupKeepWarmTrigger()` を1回実行（v1.14.0〜 完成品の作り直し。RUNBOOK §1-4-1）
7-3. タダメンマスタの、最後のメンバーより下で D・E 列だけが入った空行を行ごと削除（RUNBOOK §6）
8. 付いた @nn を報告 → 本節の「現在地」と §1 を更新

### 前々回完了したこと（v1.12.13）
- **案件詳細に「チャットを開く」リンク**: フォーム申込時に「タダサポ来たよ」が Google Chat に投稿したスレッド（挙手・担当調整）へ飛べる。
  - 申込通知 bot（回答スプシに付いた**別 GAS**・SDD 付録A）が Webhook 応答のスレッド名を回答スプシ「チャット連携」シートへ記録 → タダサポのスプシへ IMPORTRANGE（参照のみ・SDD S-10）→ `getAllCasesJoined()` が「申込日時の壁時計表記 + 正規化メール」で突合して `chatThreadUrl` を付与。
  - bot の Webhook URL はスクリプトプロパティ `CHAT_WEBHOOK_URL` へ移行（コード直書きを解消）。
  - **デプロイには bot 側の作業が必要**（RUNBOOK §3-4：プロパティ設定 → コード反映 → トリガー作成者による再承認 → タダサポ側 IMPORTRANGE 設定）。
  - 単体 98件・E2E +3（`12-chat-link.spec.ts`）。

### 前回完了したこと（v1.12.12）
- **サポート終了メールを「送信前に編集」する方式へ変更**: v1.12.11 はテンプレ自動送信だったが、**完了報告のあとメール作成モーダルを開き、ログイン中メンバーが件名・本文をその場で書き換えて送信**する方式にした（既存スレッドへ返信／無ければ新規・×で閉じれば送信なし・下書き保存可）。案件ごと・メンバーごとに自由に文面調整できる。
  - メールモーダルに新モード `closing` を追加（見出し「サポート終了メール送信」）。送信は既存 `sendCaseEmail`/`sendNewCaseEmail` を再利用し `handleSendEmail` の reply-or-new 分岐に合流（DRY）。テンプレ初期値 `MAIL_CLOSING_SUBJECT`/`MAIL_CLOSING_BODY` は管理設定で編集可（v1.12.11 で追加済み）。**バックエンド変更なし**（`コード.js` はヘッダ版数のみ）。
  - **E2E 更新**: `tests/e2e/11-closing-email.spec.ts` を新フローへ（ON で終了メール作成モーダルが開き編集→送信／OFF で開かない）。「モーダル非表示の壊れたコードで失敗・正しいコードで合格」を確認。E2E 65件・単体92件 全PASS・回帰なし。

### 🔴 まずやること（運用・確認系。コードは触らず数分で完了）
0. **v1.13.0 のデプロイ**（上の手順。スクリプトプロパティ `SPREADSHEET_ID` を先に設定）
1. **GASデプロイ管理画面で @159 の Webapp 設定を目視確認**（実行＝アクセスしているユーザー／アクセス＝NPO法人タダカヨ内の全員）。
2. **本番URLで v1.12.12 を確認**：完了報告で「サポート終了メールを送信する」ON→完了後にメール作成画面が開き、本文を編集して送信できればOK（OFF なら開かない）。
3. **（前リリース残）本番URLで R3 を確認**：日程確定→方法「対面」等＋「カレンダーに登録」ON で「**この方法ではカレンダーへの予定登録は行われません（対応記録のみ保存されます）**」と出ればOK。
4. **R4（任意・無害）**：GASエディタで `temp/index`・`temp/コード` を手動削除（手順 RUNBOOK §2-4）。

### 🟡 あなたが判断・着手する開発タスク（詳細は §11）
| 優先 | ID | 内容 |
|---|---|---|
| **要判断** | **R3** | 非Meet/Zoom方法のカレンダー登録を **A:実装する／B:登録UIを出さない／C:現状維持で仕様確定** から決める。判断材料はバックエンド `updateSupportRecord`（現状 Zoom/GoogleMeet のみイベント作成） |
| 中 | 7-1 | CSV/スプレッドシートエクスポート |
| 低 | 7-3 | 検索のスマート化（条件保存） |
| 任意 | R2残 | サーバ権限ガードの自動テスト整備（現harnessはGAS Session依存で未対応＝モック設計が必要） |

### 読む順番
1. 本節（現状把握）→ 2. §11（残タスク詳細）→ 3. §9（既知の制約）→ 4. §12（版数履歴）→ 5. `AI_RULES.md`（開発ルールの正本）

---

## 1. 現行システムの状態

### 本番稼働中

- **URL**: `<WEBAPP_URL>`（実値は GAS デプロイ管理画面、または Git 対象外の `.clasp.deploy.json`。公開リポジトリに書かない）
- **本番デプロイバージョン**: @159（v1.12.13、2026/10/10 デプロイ。固定 deploymentId / URL 不変。申込通知チャットへのリンク）。前版 @158（v1.12.12）はサポート終了メールを送信前に編集する方式へ（フロントのみ）、@157（v1.12.11）はサポート終了メール機能の追加、@156（v1.12.10）はメール下書き一覧の追加、@155（v1.12.9）は R3 虚偽UI文言の修正、@154（v1.12.8）で S1 Stage4＝Read切替トグル `CASE_KEY_READ_VIA_MAP` 公開・Backfill 実行済（既存136案件に case_id 付与・診断クリア）
- **Webapp 設定**: `executeAs: USER_ACCESSING` / `access: DOMAIN`（tadakayo.jp ドメインのみ）
- **認証**: タダメンマスタ（B列=氏名, C列=メール, D列=ROLE）で認証

### 実装済み機能

| 機能 | 状態 | 追加バージョン |
|------|------|--------------|
| 案件一覧（6タブ: 未対応/対応中/完了/キャンセル/対応不可/全て） | ✅ | v1.8.1〜 |
| 担当アサイン（メール付き / メールなし） | ✅ | v1.8.1 |
| 日程確定（カレンダー連携 + Meet/Zoom URL 発行） | ✅ | v1.8.1 |
| 完了報告・記録修正（添付ファイル D&D、最大5件） | ✅ | v1.8.1 |
| 完了報告時にサービス種別・都道府県を入力可能 | ✅ | v1.10.0 |
| 案件再開（最大N回、HISTORY JSON 保存） | ✅ | v1.8.1 |
| 2回目以降のロールバック（前回完了状態に戻す） | ✅ | v1.9.94 |
| キャンセル機能（理由記録モーダル） | ✅ | v1.9.96 |
| 年間利用制限・案件回数制限（設定値で変更可） | ✅ | v1.8.2 |
| 案件・年度ごとの上限特例設定（管理者） | ✅ | v1.8.2 |
| 回数超過メール送信 → 対応不可 | ✅ | v1.8.1 |
| メール機能（5モード、CC/BCC、スレッド対応） | ✅ | v1.8.1〜 |
| メール下書き保存（自動復元プロンプト付き） | ✅ | v1.11.0 |
| メール予約送信（5分間隔トリガ、取消可能） | 廃止 | v1.12.1（本人送信保証不可のため） |
| 「下書きあり」バッジ表示 | ✅ | v1.11.0 |
| 表示モード切替（通常/閲覧/管理） | ✅ | v1.8.3 |
| 検索UI（常時表示・チップ型フィルタ・期間プリセット・並び順） | ✅ | v1.9.0 |
| 対応ツール選択・月間上限・設定管理 | ✅ | v1.9.29〜 |
| サブ担当（OJT）機能（最大1名） | ✅ | v1.9.58 |
| 管理モード インライン編集（ステータス・担当者・上限） | ✅ | v1.9.0 |
| 管理者データ抽出・案件追加・案件削除 | ✅ | v1.9.x |
| Meet/Zoom URL コピー・編集・カレンダー同期 | ✅ | v1.9.62〜 |
| カレンダーイベント作成時にアプリURL追記 | ✅ | v1.10.1 |
| Zoom API失敗時もカレンダー作成を継続 | ✅ | v1.10.2 |
| アプリ内ヘルプ | ✅ | v1.9.83 |
| 楽観的更新・初期データHTML埋め込みによる高速化 | ✅ | v1.9.67 |
| **管理機能ステータス遷移の完全修正** | ✅ | **v1.11.6** |
| **メール下書き一覧（案件詳細から再編集・送信・削除）** | ✅ | **v1.12.10** |
| **サポート終了メール（完了報告時に送信・送信前にメンバーが文面編集可・本文初期値は設定で編集可）** | ✅ | **v1.12.11〜v1.12.12** |
| **Playwright E2E テストスイート（件数は冒頭の現在地・内訳は §8）** | ✅ | **v1.11.5〜** |
| **Jest 単体テスト（件数は冒頭の現在地）** | ✅ | **v1.12.0〜** |
| **ドキュメント同期チェック `npm run check`** | ✅ | **2026/11/25（G3）** |
| **S1 案件キーのサロゲート化（Stage1-4＋Backfill・根治）** | ✅ | **v1.12.6〜v1.12.8** |
| **WCAG 2.1 AA color-contrast 全違反修正** | ✅ | **v1.11.5** |
| **日程の重複検知（バッファ込み・Zoom時のみ）** | ✅ | **v1.12.0** |
| **Zoom時のチームカレンダー強制登録（重複防止）** | ✅ | **v1.11.8** |
| **FullCalendar 埋込み（週/月ビュー・ドラッグ選択）** | ✅ | **v1.11.9** |
| **「いつものタダスクID」（固定Zoom）モード** | ✅ | **v1.12.0** |
| **送信メール差出人(From)の文字化け修正** | ✅ | **v1.12.2** |
| **選択中スロットの「✓ 選択中」緑バー永続表示** | ✅ | **v1.12.2** |
| **日程カレンダーのバッファ/既存予定への枠重ね防止** | ✅ | **v1.12.2** |
| **手動追加案件の年間カウント合流（同一メール+年度）** | ✅ | **v1.12.3** |
| **年度利用回数の管理者手動修正（実数の補正）** | ✅ | **v1.12.4** |

---

## 2. ファイル構成

```
tadasaposys/
├── index.html              ← フロントエンドの原本（React SPA、5700行超。開発時はブラウザ内 Babel）
├── gas/                    ← バックエンド（GAS。役割別の12ファイル。00_管理者メニュー.js が手で実行する関数。ADR-016）
├── dist/                   ← 本番ビルド成果物（npm run build。Git 対象外。clasp はここを push）
├── appsscript.json         ← GASマニフェスト
├── AI_RULES.md             ← AI エージェント共通の開発指示（グランドルールの正本）
├── CLAUDE.md               ← Claude Code の入口（@AI_RULES.md を読込むだけ）
├── AGENTS.md               ← OpenAI Codex の入口（AI_RULES.md を読ませるだけ）
├── .claude/settings.json   ← Claude Code 起動方針（GitHub共有用）
├── claude-tadasaposys.ps1  ← Claude プロジェクト起動ランチャー
├── CHANGELOG.md            ← バージョン変更履歴（keepachangelog形式）
├── SECURITY.md             ← セキュリティ情報・脆弱性報告
├── package.json            ← テスト依存（Playwright/Jest）
├── playwright.config.ts    ← E2Eテスト設定
├── jest.config.js          ← 単体テスト設定
├── .claspignore            ← GASプッシュ除外設定（node_modules等を除外）
├── .clasp.json             ← clasp設定（.gitignore対象）
├── .clasp.deploy.json      ← 固定 deploymentId（.gitignore対象）
├── .private-terms.local.txt ← 同期チェックが照合する個人名など（.gitignore対象・1行1語）
├── tools/check-sync.js     ← ドキュメント同期チェック（npm run check）
├── tools/build.js          ← 本番ビルド（npm run build。ADR-013）
├── tools/deploy.js         ← 検査付きデプロイ（npm run deploy。人が端末で実行）
├── .claude/hooks/guard.js  ← Claude Code PreToolUse フック（禁止コマンドの拒否）
├── .githooks/pre-commit    ← git pre-commit（npm run check。npm install で core.hooksPath を自動設定）
├── .codex/config.toml      ← Codex 起動方針（GitHub共有用）
├── codex-tadasaposys.ps1   ← Codex プロジェクト起動ランチャー
├── tests/
│   ├── e2e/                ← Playwright E2E テスト（スペック一覧は §8）
│   ├── pages/app.page.ts   ← Page Object Model
│   ├── fixtures/           ← カスタム Fixture
│   ├── unit/               ← Jest 単体テスト（業務ロジック・同期チェック）
│   └── manual/             ← 検証ハーネス（case-key-migration-harness.html・Playwright MCP用）
└── docs/
    ├── SDD.md              ← 設計書
    ├── HANDOVER.md         ← 本ドキュメント
    ├── ADR.md              ← アーキテクチャ判断記録（ADR-001〜017）
    ├── RUNBOOK.md          ← 運用手順書
    ├── Manual.md           ← 操作マニュアル
    ├── RD.md               ← 要件定義
    ├── playwright-guide.html ← テスト導入・実行ガイド（HTML）
    └── test-criteria.html  ← テスト品質基準チェックリスト（HTML）
```

---

## 3. 技術スタック

| 項目 | 技術 |
|------|------|
| フロントエンド | React 18.2.0（本番はビルドで同梱。原本は Babel standalone＋importmap。ADR-013） |
| アイコン | lucide-react 0.330.0（同上。原本の importmap は `?deps=react@18.2.0` 必須） |
| CSS | Tailwind CSS v3（本番はビルド時に CSS 生成。原本は CDN） |
| ビルド | esbuild（`npm run build` → `dist/`） |
| バックエンド | Google Apps Script (V8) |
| データストア | Google スプレッドシート |
| メール | Gmail Advanced Service (API v1) |
| カレンダー | Calendar Advanced Service + CalendarApp |
| 会議URL | Google Meet（Calendar API）/ Zoom API |
| デプロイ | `npm run deploy`（検査付き。内部で `clasp push --force` → `clasp deploy -i`） |
| E2E テスト | Playwright 1.52.0 + TypeScript |
| 単体テスト | Jest 29 |
| アクセシビリティ | axe-core（WCAG 2.1 AA 準拠確認済み） |

### ⚠️ 絶対厳守

詳細な判断基準・作業チェック・仕組みは `AI_RULES.md`（正本）の「グランドルール実行チェック」を参照する。以下は要約。

- **React 18.2.0 固定**: React 19系混在で `Minified React error #31` クラッシュ
- **デプロイは `npm run deploy` のみ**: `.clasp.json` の `rootDir` は `dist`。`clasp push` を手で打たない（原本を push する事故・`-i` 付け忘れを防ぐ）
- **clasp pull 前に git commit**: ローカルファイルが上書きされる
- **案件リストシートへの書き込み禁止**: IMPORTRANGE 数式を破壊する
- **.claspignore の確認**: `node_modules/` 等が除外されていることを確認してから push
- **temp/ 配下は追跡禁止**: ローカルバックアップ・GAS上の残存スタブ確認用。Git/GAS配布対象から除外し、今後追わない
- **DRY原則**: 既存ヘルパー・既存パターンを確認し、共通化できる処理を重複実装しない。新設処理も同様
- **曖昧な依頼の明確化**: 不明瞭・抽象的・掘り下げが必要な依頼は、想像で作業せず、必ずユーザーへ質問して前提を明らかにしてから進める
- **影響範囲確認**: 既存機能を破壊しないことを、関連コード確認・テスト・差分確認で保証する
- **コード/ドキュメント整合**: コード更新時は毎回、SDD/HANDOVER/Manual/CHANGELOG/AI指示/モック/テスト等の必要箇所を同期する
- **セキュアコーディング**: 認証認可、入力検証/出力無害化、機密情報管理、データ保護/最小権限、監査性/エラー処理の5視点で実装・レビューする
- **ハードコーディング原則禁止**: 固定値は事前確認。機密情報は許可があってもコード・ドキュメント・GitHubに置かず、設定シート・PropertiesService・環境変数等で安全に管理する
- **ドライラン後の状態復元**: ドライランテストで作成・更新したテストデータは必ず削除または復元し、テスト前状態に戻す。戻せないドライランは実施しない
- **ER図/テーブル設計書はHTML**: 新規作成・更新時は人間が読みやすいHTMLで `docs/` 配下に保存する
- **人間向けドキュメント維持**: AI向け指示だけでなく、運用者・開発者・利用者が読める Markdown/HTML も更新する
- **文字化け修正**: 文字化けを見つけたら放置せず UTF-8 として読める状態へ修正する

---

## 4. データモデル

### シート構成

| シート名 | 用途 |
|----------|------|
| 設定 | Key-Value形式の全設定値 |
| 案件リスト | Googleフォーム回答からIMPORTRANGEで取り込み（**書き込み禁止**） |
| 案件補正 | 管理者による案件情報手動補正 |
| 案件手動追加 | アプリから手動追加した案件 |
| サポート記録 | 各案件の対応記録（**19列**） |
| タダメンマスタ | スタッフ一覧（認証・権限管理） |
| メール履歴 | 送信メールの履歴 |
| 監査ログ | 管理者操作の監査ログ（全管理者操作を記録） |
| メール下書き | 送信前メール一時保存（v1.11.0、11列） |
| 予約送信キュー | v1.12.1で予約送信廃止。既存キュー履歴・無効化確認用（16列） |
| 年間利用補正 | 管理者による年度利用回数の手動補正（メール+年度→補正量。5列）（v1.12.4） |

### IDX定数（`gas/01_定数と設定.js` の `const IDX`）

一覧は `AI_RULES.md` データモデル節、列の詳細は `docs/SDD.md` §1（本書には書き写さない。`npm run check` がコードと両文書を照合する）。

### ステータス遷移

```
unhandled → inProgress → completed → (reopen → inProgress、最大N回)
unhandled → rejected（回数超過時）
inProgress/completed → cancelled
```

### 上限値の優先順位

```
案件回数上限:  caseLimitOverride > masters.limits.caseSupport > 3
年間利用上限: annualLimitOverride > masters.limits.annual > 10
```

---

## 5. バックエンド関数一覧（gas/。v1.14.0〜 役割別ファイル。各ファイル先頭のコメントに担当範囲）

### 公開関数（google.script.run 経由）

| 関数 | 説明 |
|------|------|
| `doGet()` | Web App エントリポイント（初期データHTML埋め込み） |
| `getInitialData(forceRefresh)` | 起動時データ取得（v1.14.0〜 完成品を ScriptCache から返す。`true` で作り直し） |
| `getMyDraftCaseIds()` | 下書きを持つ案件IDの一覧（v1.14.0〜 画面表示後に取得） |
| `getAllCasesJoined()` | 全案件結合データ取得 |
| `assignCase(caseId, user, tools)` | 案件アサイン（メール送信なし） |
| `assignAndSendEmail(...)` | アサイン＋初回メール送信 |
| `updateSupportRecord(recordData)` | 記録更新＋カレンダー連携＋添付更新 |
| `reopenCase(caseId, user)` | 案件再開（正規フロー） |
| `rollbackCurrentRound(caseId)` | 2回目以降の取り消し |
| `cancelCase(caseId)` | 案件キャンセル |
| `declineCase(...)` | 回数超過メール→rejected |
| `sendNewCaseEmail(...)` | 新規スレッドメール送信 |
| `sendCaseEmail(...)` | スレッド返信 |
| `getThreadMessages(caseId)` | スレッドグループ取得 |
| `getMasters_()` | マスタデータ取得（内部専用・v1.14.0 で非公開化） |
| `getStaffByEmail_(email)` | スタッフ情報取得（内部専用・v1.14.0 で非公開化） |
| `getAdminPanelData()` | 管理パネル初期データ |
| `upsertStaffMember(payload)` | 既存スタッフの権限更新 |
| `deactivateStaffMember(email)` | スタッフ無効化 |
| `updateSettingsAdmin(patch)` | 設定更新（許可キーのみ） |
| `reassignCaseAdmin(caseId, staffEmail)` | **管理者再アサイン（v1.11.6修正済み）** |
| `setCaseStatusAdmin(caseId, status)` | **管理者ステータス変更（v1.11.6修正済み）** |
| `updateCaseDataAdmin(caseId, payload)` | **管理者案件データ編集（v1.11.6修正済み）** |
| `addManualCase(payload)` | 管理者による新規案件手動追加 |
| `updateSubStaff(caseId, subStaffArray)` | サブ担当の追加・変更 |
| `updateMeetUrl(caseId, newUrl)` | Meet/Zoom URL変更＋カレンダー同期 |
| `updateSupportHistory(caseId, roundIndex, patch)` | 過去対応記録の編集 |
| `deleteCaseAdmin(caseId)` | 管理者による案件削除 |
| `createGoogleMeetEvent_(...)` | Google Meetイベント作成（内部専用・v1.14.0 で非公開化） |
| `createZoomMeeting_(...)` | Zoomミーティング作成（内部専用・v1.14.0 で非公開化） |
| `verifyCcDryRun()` | CC設定のドライラン検証（管理者のみ） |
| `saveDraft / loadDraft / deleteDraft / listDraftsForCase` | メール下書き管理（v1.11.0） |
| `scheduleEmail / cancelScheduledEmail / listScheduledForCase` | v1.12.1で廃止。新規予約登録・一覧表示は行わない |
| `processScheduledEmails_()` | 旧トリガー互換。送信せず未送信予約を `disabled` 化 |
| `setupScheduledEmailTrigger()` | v1.12.1以降は新規作成せず既存トリガーを削除 |
| `disablePendingScheduledEmails()` | 既存の `pending` / `sending` 予約を `disabled` 化 |

### 重要な内部関数（v1.11.6追加）

| 関数 | 説明 |
|------|------|
| `adminTransitionStatus_()` | **管理者ステータス遷移ゲートキーパー** — 全ての管理者経由STATUS変更の統一処理。fromStatus×toStatusの組み合わせに応じた正しいDB操作を実行 |
| `buildHistoryEntry_()` | 現在回のフィールドをHISTORYエントリ形式に変換 |
| `applyWriteUpdates_()` | updatesオブジェクトを一括でDBに書き込む |
| `buildTransitionResult_()` | API戻り値（楽観的更新用サマリ）を構築 |
| `sanitizeForSheet_()` | スプレッドシート書き込み前の数式インジェクション防止（v1.11.4） |
| `getSenderInfo_()` | **差出人情報取得（v1.12.2追加）** — `Session.getActiveUser()` をタダメンマスタで引き、`{email, name}` を返す。`sendInThread_` の From ヘッダ RFC 2047 エンコードに使用 |
| `caseFiscalYear_()` | **案件PKの年度解決（v1.12.3追加）** — 手動追加案件のPK `manual_<エポックミリ秒>` も申込日年度へ正しく解決する。`getFiscalYear` への委譲ラッパ |
| `annualUsageKey_()` | **年間集計キー生成（v1.12.3追加）** — `normalizeEmail_(email) + '_' + caseFiscalYear_(pk)`。フォーム申込と手動追加案件を同一メール+年度で合算するための統一キー |
| `setAnnualUsageCountAdmin()` | **年度利用回数の手動修正（v1.12.4追加）** — 目的の絶対値を受け、`補正量 = 目的値 − base` を `年間利用補正` シートへ保存。メール+年度単位 |
| `getAnnualAdjustmentMap_()` / `upsertAnnualAdjustment_()` / `ensureAnnualUsageAdjustmentSheet_()` | **年間利用補正シートのI/O（v1.12.4追加）** — 補正量の読込・upsert・シート初期化 |

---

## 6. 管理機能ステータス遷移（v1.11.6）

### ⚠️ 重要: 管理機能の STATUS 変更は必ず `adminTransitionStatus_()` を経由する

v1.11.6 以前は STATUS 列のみを書き換えていたため、データ不整合が発生していた。
v1.11.6 以降は全ての管理者 STATUS 変更が `adminTransitionStatus_()` を経由し、
各遷移で必要な DB 操作セットを確実に実行する。

### 遷移で実行されるDB操作（主要なもの）

| 遷移 | 実行される操作 |
|------|-------------|
| `completed → inProgress` | HISTORY保存 + supportCount+1 + DATE/CONTENT等クリア + 上限超過時 caseLimitOverride 自動+1 |
| `→ unhandled` | STAFF/DATE/METHOD/CONTENT/REMARKS/MEET_URL/ATTACHMENTS/TOOLS/SUB_STAFF クリア + supportCount=1 |
| `unhandled → inProgress` | STATUS変更 + optionsのSTAFF情報を設定 |
| `unhandled → inProgress`（再アサイン） | STAFF情報のみ変更、STATUS変更なし（unhandled以外） |

### caseLimitOverride 自動調整ルール

`completed → inProgress` 時に supportCount の新値が現在の上限を超える場合:
```
新 caseLimitOverride = 新 supportCount（新しい回を許容する最小値に自動調整）
```

---

## 7. 設定管理

管理者が設定画面から編集可能なキー: `docs/SDD.md` §S-00 参照

主要な設定:
- `MAIL_FORCE_CC`: 全メールの自動CC
- `ANNUAL_USAGE_LIMIT`: 年間利用上限（デフォルト10）
- `CASE_USAGE_LIMIT`: 案件ごと対応上限（デフォルト3）
- `MAIL_*`: 各種メールテンプレート
- `ZOOM_*`: Zoom API 認証情報
- `ATTACHMENT_FOLDER_ID`: 添付ファイル保存先DriveフォルダID

---

## 8. テスト

### E2E テスト（Playwright）

```bash
# 全テスト実行（件数は冒頭の現在地 / 約3分）
npm test

# UIモード（デバッグ用）
npm run test:ui

# レポート表示
npm run test:report
```

スペック一覧:
- `01-app-load`: アプリ初期化（7件）
- `02-case-list`: ケースリスト表示（10件）
- `03-mode-switching`: 表示モード切替（5件）
- `04-search-filter`: 検索・フィルタ（6件）
- `05-case-detail`: ケース詳細パネル（7件）
- `06-admin-features`: 管理者機能（8件）
- `07-a11y`: WCAG 2.1 AA アクセシビリティ（8件）
- `08-scheduling`: 日程確定モーダル（重複検知・Zoom強制登録警告・URL発行モード・FullCalendar・非Meet/Zoom時のカレンダー文言）（7件 / **T1** + **R3ガード**）
- `09-admin-status-transition`: 管理者ステータス遷移（再開で回数+1・リセット・単純遷移）（3件 / **T2**、v1.11.6 回帰ガード）
- `10-draft-list`: メール下書き一覧（開いて送信・削除）（2件）
- `11-closing-email`: サポート終了メール（送信前に編集・OFF で開かない）（2件）
- `12-chat-link`: 申込通知チャットへのリンク（3件）
- `13-secret-settings`: 秘密情報の書込専用設定（password 表示・移行・食い違いを消さない・保存後に値を返さない）（4件）
- `14-snapshot-refresh`: 初期データの完成品と「最新に更新」（時点表示・更新・更新後も下書きバッジが残る）（3件）

E2E は既定で `dist/`（本番ビルド）を検証する。原本を検証するときは `E2E_TARGET=src npm test`。

> **モック整備（T1）**: ローカル/E2E で Zoom 機能を再現するため、`index.html` の `MOCK_MASTERS.methods` に `Zoom` を追加（本番 `getMasters_` の `zoomEnabled` 時と同形状＝index1 に挿入）。モックは `IS_LOCAL` 専用で本番挙動に影響なし。

詳細: `docs/playwright-guide.html`

### 単体テスト（Jest）

```bash
npm run test:unit  # 件数は冒頭の現在地 / 約1秒
```

対象: `getFiscalYear_` / `sanitizeForSheet_` / `parseNullablePositiveInteger_` / `normalizeEmail_` / `parseBoolean_` 等の純粋関数（`business-logic.test.js`）と、同期チェックの検査ロジック（`check-sync.test.js`）、PreToolUse フックの判定（`guard.test.js`）、本番ビルドとデプロイ事前検査（`build-deploy.test.js`）、仕様書の Google ドキュメント同期の変換と更新履歴の組み立て（`spec-doc-sync.test.js`・ADR-017）。件数照合のため `test.each` は使わず1件ずつ `test()` で書く

### ドキュメント同期チェック

```bash
npm run check         # 不一致があれば終了コード 1（本番識別子・個人名の残存は警告）
npm run check:strict  # 識別子・個人名の残存もエラーにする（残存ゼロ達成後の運用）
```

検査項目と運用は `AI_RULES.md`「作業前レビュー」の照合項目を参照。

---

## 9. 既知の課題・制約

| 項目 | 状態 | 備考 |
|------|------|------|
| Gmail Advanced Service | 手動有効化必要 | GASエディタで設定済み |
| Calendar Advanced Service | 手動有効化必要 | Meet URL作成に必要 |
| `ATTACHMENT_FOLDER_ID` | 未設定時は添付保存不可 | 設定シートにDriveフォルダIDを設定 |
| 新着バッジ | localStorage依存 | ブラウザをまたいだ既読状態は同期されない |
| 予約送信トリガ | 廃止 | `setupScheduledEmailTrigger()` は既存トリガー削除のみ。未送信予約は `disablePendingScheduledEmails()` で無効化。`clasp run` は権限エラーのため、GAS エディタから手動実行が必要 |
| color-contrast（旧バージョンデータ） | 修正済み | v1.11.5 で全違反を解消。既存 DB 内のデータは未修正 |
| `updateSupportHistory` 担当者チェック | ✅ 実装済み（誤記訂正） | **v1.9.72 から** `ensureCaseEditableByActor_(caseId, actor, false)` で担当者本人・サブ担当・管理者以外を `throw` で拒否済み（`コード.js:3314`）。旧版 HANDOVER の「チェックなし・中リスク残存」は事実誤認のため R2 で訂正。※サーバ権限を保証する自動テストは未整備（harness が GAS Session 依存のため）|
| 管理機能で作成された不整合データ（v1.11.5 以前） | 主動機は解消／汎用修復スクリプトは未作成 | R1 が主眼とした「完了→未対応に戻る」不整合は **S1（Stage0-4）で根治済み**（本番 `duplicateRecordFk=0`）。残存の有無は読み取り専用 `diagnoseCaseKeyMigration_()` で点検可能。汎用の一括修復スクリプトは未作成で、現時点で必要性は低い（R1 参照） |
| SDD.md / Manual.md ドキュメント | v1.12.12 対応済み | 2026/06/16 更新 |
| GitHub Actions CI | ワークフローファイル設定済み | `.github/workflows/playwright.yml` |
| **GAS 上の `temp/index.html` `temp/コード.js`** | 残存（無害化済み）・要手動削除 | clasp push 事故で残存したスタブファイル。doGet 等の関数定義は除去済みで動作影響なし。**ローカルは `.gitignore`(`temp/`) で非追跡＋`.claspignore`(`temp/**`) で push 除外済み**だが、`clasp push` は**既存リモートファイルを削除しない**ため GAS 側スタブは消えない。削除は GAS エディタで手動（手順は RUNBOOK §2-4 参照）。R4 で手順を明記 |
| **`appsscript.json` の `exceptionLogging`** | 監視継続 | 過去に GAS 側で `STACKDRIVER`→`NONE` に変更された痕跡あり。v1.11.8 デプロイ時に復元済み。デプロイ前は git diff で要確認 |
| **GoogleMeet 以外（電話/対面/メール等）でのカレンダー登録** | 既存仕様の歪み | UI は「カレンダーに登録します」と表示するが、バックエンドで実装されていない（pre-existing）。Phase 5 候補 |
| **chiTeam カレンダーへの個人スタッフの書込権限** | 運用前提 | 全タダメンが TEAM_CALENDAR_ID にイベント作成権限を持つ前提。新メンバー追加時は要確認 |

---

## 10. 開発の進め方

### ローカル開発

```bash
npx serve -s . -l 3000
# 代替: python -m http.server 3000 --directory .
```

モックデータ（14パターン）で全機能の UI を確認できる。

### デプロイ手順

詳細: `docs/RUNBOOK.md` §3（正本は `AI_RULES.md`「デプロイ」）

```bash
git switch master && git pull && npm ci
npm run deploy   # 検査 → テスト → ビルド → 確認入力 → clasp push --force → clasp deploy -i
```

### 設計変更時の更新対象

1. `gas/` — バックエンドロジック（役割別。手で実行する関数は `00_管理者メニュー.js`）
2. `index.html` — フロントエンドUI + モックデータ
3. `docs/SDD.md` — 設計書（データモデル・関数仕様）
4. `docs/HANDOVER.md` — 本ドキュメント
5. `AI_RULES.md` — AI 共通開発指示（IDX定数等の変更時。CLAUDE.md / AGENTS.md は入口のため編集不要）
6. `CHANGELOG.md` — 変更履歴
7. `docs/*.html` — ER図・テーブル設計書・人間向け補助資料（該当する設計変更時）

### バージョン管理ルール

- `gas/01_定数と設定.js` 先頭コメント・`index.html`・SDD・HANDOVER・Manual・CHANGELOG・AI_RULES.md・package.json のバージョンは常に一致させること
- 現行: 冒頭の「現在地」を参照（`npm run check` が全対象の一致を検査）

### 🔒 デプロイ時の絶対グランドルール（正本は AI_RULES.md）

1. **Webapp 設定固定**: `executeAs: USER_ACCESSING` / `access: DOMAIN`（NPO法人タダカヨ内）
   - ❌ 禁止: 実行=自分（`USER_DEPLOYING`） / アクセス=Googleアカウント全員（`ANYONE_WITH_GOOGLE_ACCOUNT`）
   - 過去にこの誤設定でセキュリティホールが発生。介護事業所の個人情報を扱うため再発禁止
2. **既存 deploymentId へのバージョンアップのみ**: `clasp deploy -i <DEPLOYMENT_ID> -d "vX.X.X"`
   - ❌ 禁止: `-i` 省略コマンド / GAS の「新しいデプロイ」ボタン
   - 新規デプロイは URL が変わり、案内済みのブックマーク・QR・メールリンクが全失効する
3. デプロイ前に `appsscript.json` の `webapp` 設定を git diff で確認、デプロイ後は GAS デプロイ管理画面で目視確認

---

## 11. 次フェーズ候補

| ID | 内容 | 優先度 | メモ |
|----|------|--------|------|
| **S1** | **案件キーのサロゲート化（根治・expand-contract移行）** | **✅ 完了（Stage1-4＋Backfill）** | v1.12.6 は止血(Stage0)のみ。根因＝不安定な日付PKを `String()` 突合し Sheets が UNIQUE を強制できないこと。エポックms基盤の決定的 `case_id`（`case_<epoch>`）を導入し `案件キーマップ` シートで一元解決。**Expand→Dual-write→Backfill→Read切替→Contract** で段階移行。設計: `docs/er-after.dbml` / `docs/SDD.md` §S-09。各段E2E回帰＋ロールバック、Backfill以降（本番データ変更）の前で必ず停止。詳細・根因はメモリ `project_case_key_duplicate_bug.md`。<br>**✅ Stage1（Expand 基盤）完了**: `案件キーマップ` シート（`getOrCreateCaseKeyMapSheet_`）＋採番ヘルパー `getOrCreateCaseId_`（`withScriptLock_` で排他・冪等）＋正準化 `canonicalNaturalKey_`/`buildCaseId_`＋読み取り専用診断 `diagnoseCaseKeyMigration_`。<br>**✅ Stage2（Dual-write）完了**: 7チョークポイント（`assignCase`/`reassignCaseAdmin`/`ensureRecordRowForCase_`/`recordEmail_`/`saveDraft`/`getOrCreateOverrideRowIndex_`/`addManualCase`）から `ensureCaseKeyMapping_`（非致死・生PKを権威解決しBackfillと同一 case_id に収束）を呼び案件キーマップへ登録。`withScriptLock_` に再入ガード追加（GAS ScriptLock 非再入のデッドロック防止）。単体テスト計83件・E2E 51件パス。**本番挙動ゼロ変化（マップ追記のみ）。v1.12.7 で本番反映済**。<br>**✅ Stage3（Backfill）本番実行済**: `backfillCaseKeyMap_(options)`（既定 `dryRun:true`／`dryRun:false`で一括追記）＋`planBackfill_`（既登録スキップ・重複自然キー dedup・衝突連番）。冪等（再実行で重複ゼロ）。**本番で既存136案件すべてに case_id 付与済み**（診断: unmappedCount=0 / unparseable=0 / duplicateRecordFk=0）。単体5件追加（計88）＋ハーネス Playwright MCP 16/16。<br>**✅ Stage3 アプリ実行手段**: 管理者がアプリ上で実行できる公開エントリ `runCaseKeyMigrationDiagnosis()` / `runCaseKeyBackfill(dryRun)`（`requireAdmin_`・監査ログ記録）と、設定管理ダイアログの「メンテナンス：案件キーマップ Backfill」UI（①診断 ②ドライラン ③本実行）を追加。手動GASエディタ操作は不要。<br>**✅ Stage4（Read切替）実装完了・フラグ既定OFF**: `getAllCasesJoined` の内部結合キーを `joinKeyForRead_(raw, viaMap)` 経由にし、設定 `CASE_KEY_READ_VIA_MAP`（既定false）で `String(PK)`→正準 `case_id` へ切替可能に。表示id は `String(PK)` 維持（書込互換）。表記ブレFKの結合ズレを解消。単体4件追加（計92）＋ハーネスに Stage4 追加し Playwright MCP 19/19（OFF=unhandled／ON=completed／一致FK回帰なし）。**デプロイ済みコードだが既定OFFで挙動ゼロ変化**。<br>**✅ Stage4 有効化手段（v1.12.8 @154 デプロイ済）**: 設定 `CASE_KEY_READ_VIA_MAP` を**設定管理ダイアログの boolean トグル**として公開（「その他」タブ）。ON で読取結合が case_id 経由、OFF（既定）で従来挙動。Backfill 済み・診断クリアのため ON/OFF とも表示同一（堅牢化）。**ロールバックはトグルOFFのみ（無デプロイ）**。<br>**🟡 Stage5（Contract）は見送り**: バグ直接原因は消失済（duplicateRecordFk=0）で根治は実質完了。識別子の case_id 置換（フロント~15＋バック~30箇所改修＋破壊的データ移行）は便益<リスクのため未実施。Stage4 コードと case_id 基盤は将来の選択肢として温存（master 保持）。 |
| ~~R1~~ | ~~管理機能不整合データの修復スクリプト~~ | — | **🟢 縮退/クローズ候補**: 主動機（完了→未対応に戻る不整合）は **S1 で根治済み**（本番 `duplicateRecordFk=0`）。残存点検は読み取り専用 `diagnoseCaseKeyMigration_()` で可能。汎用の一括修復スクリプトは未作成だが、現状必要性は低い。**新たな不整合の具体的報告が出た時点で要否を再判断**（想像で先回り実装しない方針） |
| ~~R2~~ | ~~`updateSupportHistory` 担当者チェック追加~~ | — | **✅ 実装済み（誤記訂正）**: v1.9.72 から `ensureCaseEditableByActor_` で担当者本人・サブ担当・管理者以外を拒否（`コード.js:3314`）。HANDOVER §9 の誤記を訂正。残課題はサーバ権限の自動テスト（harness が GAS Session 依存で未整備）→ 別途 T 系で検討余地 |
| **R3** | **GoogleMeet 以外でのカレンダー登録未実装の判断** | **要引継ぎ判断** | **本体実装は次の引継ぎ者が方針決定**（A:全方法で登録実装／B:非Meet/Zoomは登録UIを出さない／C:現状維持で仕様明文化）。**今回は虚偽UI文言のみ修正**: 非Meet/Zoom方法で useCalendar=ON 時に「カレンダーに予定を登録します」と表示していた偽の案内を、「カレンダー登録は行われません（記録のみ）」の注記へ変更（`index.html` 日程モーダル）。バックエンドのカレンダー作成は未実装据え置き（`updateSupportRecord` は Zoom/GoogleMeet のみ作成） |
| ~~**R4**~~ | ~~GAS 上の temp/index.html・temp/コード.js を削除~~ | 低（運用） | ローカル衛生は完了（`temp/` は git 非追跡・clasp push 除外）。**GAS リモートのスタブ削除手順を RUNBOOK §2-4 に明記**。`clasp push` では削除されないため GAS エディタで手動削除（運用作業のため当方からの削除は不可） |
| 7-1 | CSV/スプレッドシートエクスポート機能 | 中 | 案件・サポート記録のCSV出力 |
| 7-3 | 検索のスマート化（条件保存等） | 低 | 検索条件のお気に入り機能 |
| ~~**T1**~~ | ~~日程確定刷新（v1.11.7-v1.12.0）の E2E テスト追加~~ | — | **✅ 完了**: `tests/e2e/08-scheduling.spec.ts`（5件）。重複検知・Zoom強制登録警告・URL発行モード(新規/固定ID)・FullCalendar埋込を検証。モック整備として `MOCK_MASTERS.methods` に Zoom 追加（本番 zoomEnabled 同形状・IS_LOCAL専用） |
| ~~T2~~ | ~~管理機能ステータス遷移の E2E テスト追加~~ | — | **✅ 完了**: `tests/e2e/09-admin-status-transition.spec.ts`（3件）。完了→対応中(再開で回数+1)・→未対応(リセット)・→キャンセル(単純遷移)で v1.11.6 `adminTransitionStatus_()` を保護 |
| ~~T3~~ | ~~`var→let/const` の残り最適化~~ | — | **✅ 完了（限定範囲）**: `コード.js` 最上位の不変定数7件を `const`、可変キャッシュ3件を `let` に変換（無挙動変更・`node --check` 済）。`index.html` の関数ローカル175件は Babel in-browser コンパイル＋同一スコープ `var` 再宣言が存在し、CI lint 不在のためリスク>便益と判断し見送り |

---

## 12. バージョン履歴

| バージョン | リリース日 | 主な変更内容 |
|:---|:---|:---|
| v1.8.1 | 2026/02/19 | 初版リリース |
| v1.8.2 | 2026/02/20 | 利用制限設定化、管理者機能拡張 |
| v1.8.3 | 2026/02/20 | 通常/閲覧/管理 3モードボタン化 |
| v1.9.0 | 2026/02/23 | 検索UI刷新、管理インライン編集、新着バッジ |
| v1.9.x | — | 多数の機能追加（対応ツール、サブ担当、高速化、データ抽出等） |
| v1.10.0〜v1.10.3 | 2026/04/18 | 完了報告拡張、カレンダー連動強化、Zoom分離 |
| v1.11.0 | 2026/04/20 | メール下書き保存 + 予約送信機能 |
| v1.11.1〜v1.11.3 | 2026/04/20 | スマホ対応修正、UIフィードバック改善、自動CC説明追加 |
| **v1.11.4** | 2026/05/10 | セキュリティ修正（数式インジェクション対策・Babel SRI）|
| **v1.11.5** | 2026/05/10 | 残課題全対応（GitHub Actions CI・単体テスト34件・WCAG 2.1 AA修正・var→let・複雑度ロードマップ） |
| **v1.11.6** | 2026/05/10 | **管理機能ステータス遷移バグ完全修正**（adminTransitionStatus_() 新設、全11件の致命的・重大バグ修正）|
| **v1.11.7** | 2026/05/10 | 日程確定刷新 Phase 1: バックエンド土台 + 設定キー6個追加 + 自動マイグレーション |
| **v1.11.8** | 2026/05/10 | Phase 2: 重複検知 + Zoom時チームカレンダー強制登録 |
| **v1.11.9** | 2026/05/11 | Phase 3: FullCalendar 埋込み（ドラッグ選択 + バッファ可視化） |
| **v1.12.0** | 2026/05/11 | Phase 4: 「いつものタダスクID」モード追加・ドキュメント完全更新（@142-143） |
| **v1.12.1** | 2026/05/28 | 予約送信機能を廃止（@147）。旧トリガー互換は未送信キューを `disabled` 化し、即時送信・下書き保存は継続 |
| **v1.12.2** | 2026/06/03 | backup ブランチ統合: 送信メール From 文字化け修正（実害バグ）+ 選択中スロット緑バー永続表示 + 日程カレンダーのバッファ/既存予定への枠重ね防止。版数衝突を解消し再採番（@148 デプロイ済み） |
| **v1.12.3** | 2026/06/03 | 手動追加案件の年間カウント合流: フォーム申込と同一メール（正規化）+ 同一年度で利用回数を合算（`caseFiscalYear_`/`annualUsageKey_` 新設）。手動追加直後の受付日「manual_…」表示も修正（@149 デプロイ済み） |
| **v1.12.4** | 2026/06/03 | 年度利用回数の管理者手動修正: 案件詳細「今年度利用数」から実数を直接入力で補正（`年間利用補正` シート + `setAnnualUsageCountAdmin` 新設）。メール+年度単位で反映（@150 デプロイ済み） |
| **v1.12.5** | 2026/06/09 | 管理担当者インライン変更のバグ修正: `handleAdminReassignInline` が API 戻り値を捕捉せず `result is not defined`（ReferenceError）で失敗していた問題を、共通ヘルパー `applyCaseTransitionResult` への集約（DRY）で修正。デッドコード削除＋回帰E2E追加（@151 デプロイ済み） |
| **v1.12.6** | 2026/06/11 | 重複サポート記録による「完了しても未対応に戻る」事象の止血（Stage 0）: 表示の `recordMap` を「最初の一致」採用に統一し書込経路と一致＋`withRecordWriteLock_`（LockService）で検索→追記を排他化し重複行生成を防止。単体テスト4件追加（計72件）。根治（案件キーのサロゲート化）は後続 expand-contract 予定（@152 デプロイ済み） |
| **v1.12.7** | 2026/06/11 | S1 案件キーのサロゲート化 Stage1-3（根治の段階移行）: 決定的サロゲート `case_id`（`case_<epoch>`）＋`案件キーマップ`シート（Expand）／7チョークポイントの Dual-write（additive・読取/FK列不変）／冪等 Backfill `backfillCaseKeyMap_`（既定dryRun・管理画面から実行可能）。`withScriptLock_` 再入ガード追加。単体72→88件・E2E51件パス＋Playwright MCP harness 16/16（@153 デプロイ済み） |
| **v1.12.8** | 2026/06/11 | S1 Stage4（Read切替）有効化: 設定 `CASE_KEY_READ_VIA_MAP` を設定管理のトグルとして公開（ONで結合を case_id 経由・既定OFF・OFFで即ロールバック）。本番Backfill完了（136案件・診断クリア duplicateRecordFk=0）で根治完了。単体92件・E2E51件・harness19/19。Stage5(Contract)は便益<リスクで見送り（@154 デプロイ済み） |
| **v1.12.9** | 2026/06/11 | R/T タスク対応: **R3** 日程確定モーダルの虚偽UI文言を修正（非Meet/Zoom方法で useCalendar=ON 時「カレンダーに登録します」→「登録は行われません(記録のみ)」。バックエンドのカレンダー作成は未実装据え置き＝引継ぎ判断）。**R2** `updateSupportHistory` 担当者チェックは実装済みのため誤記訂正。**R1** S1 根治で動機消失につき縮退。**R4** GAS残存スタブの手動削除手順を RUNBOOK §2-4 に明記。**T1/T2** 日程確定・管理ステータス遷移の E2E 追加＋**R3ガード**（E2E 51→61件）。**T3** `コード.js` 最上位定数の const/let 化（無挙動）。本番差分は R3 文言のみ |
| **v1.12.10** | 2026/06/16 | メール下書きの再編集・送信導線を追加（不具合修正）: 保存済み下書き（特に既存スレッドへの返信）が案件詳細から一覧・再編集・送信できなかった問題を、案件詳細の「下書き一覧」新設で解消（`index.html`）。種別/件名/本文プレビュー/更新日時を表示し「開く」でメールモーダル復元→再編集・送信、「削除」で破棄。未対応案件でも読込。保存/送信/削除と「下書きあり」バッジを同期。メールモーダル閉じるボタンに `aria-label` 付与。バックエンド変更なし（既存 `listDraftsForCase` 等を利用）。E2E `10-draft-list.spec.ts`（2件）追加・E2E 61→63件・単体92件 全PASS。**@156 デプロイ済み（固定 deploymentId / URL 不変）** |
| **v1.12.11** | 2026/06/16 | サポート終了メールの送信機能を追加: 完了報告モーダルに「サポート終了メールを送信する」チェック（既定ON）を新設し、完了と同時に相談者へ終了連絡メールを既存スレッドへ返信送信（無ければ新規・サブ担当を自動CC・ステータス追加変更なし・送信失敗は非致死）。件名/本文は設定キー `MAIL_CLOSING_SUBJECT`/`MAIL_CLOSING_BODY` で編集可能（設定管理「メール」タブ）。送信は既存 `sendCaseEmail`/`sendNewCaseEmail` を再利用（DRY）。E2E `11-closing-email.spec.ts`（2件）追加・E2E 63→65件・単体92件 全PASS。**@157 デプロイ済み（固定 deploymentId / URL 不変）** |
| **v1.12.12** | 2026/06/16 | サポート終了メールを「送信前に編集」する方式へ変更: v1.12.11 のテンプレ自動送信を、完了報告後にメール作成モーダルを開きログイン中メンバーが件名・本文をその場で書き換えて送信する方式に（既存スレッドへ返信／無ければ新規・×で閉じれば送信なし・下書き保存可）。メールモーダルに新モード `closing` を追加し送信は既存 `sendCaseEmail`/`sendNewCaseEmail` を再利用（`handleSendEmail` reply-or-new 分岐に合流・DRY）。テンプレ初期値は管理設定で編集可（v1.12.11）。バックエンド変更なし（フロントのみ）。E2E `11-closing-email.spec.ts` を新フローへ更新・E2E 65件・単体92件 全PASS。**@158 デプロイ済み（固定 deploymentId / URL 不変）** |
| **v1.14.0** | 2026/11/27 | 初期データの完成品配信（ADR-015）: 組み立て済みの案件一覧等を ScriptCache から返し DB を開かない。書込を行う公開関数を `runWrite_` で包み世代番号で無効化、`keepWarm` が5分ごとに作り直し、「最新に更新」ボタン、下書きバッジの遅延取得、Sheets API 一括読込（既定オフ・診断後に切替）。文字化け修正。単体180件・E2E75件。**本番未反映** |
| **v1.12.13** | 2026/10/10 | 申込通知チャットへのリンク: 案件詳細「相談内容」横に「チャットを開く」。申込通知 bot（回答スプシの別GAS）が Webhook 応答のスレッド名を「チャット連携」シートへ記録 → タダサポへ IMPORTRANGE（参照のみ・SDD S-10）→ `getAllCasesJoined` が申込日時（壁時計）+正規化メールで突合し `chatThreadUrl` を付与。bot の Webhook URL をスクリプトプロパティへ移行。単体98件・E2E +3。**@159 デプロイ済み（固定 deploymentId / URL 不変）。bot 側反映済み** |

---

## 13. 直近セッション作業ログ（2026/05/10〜2026/05/28）

このセッションで実施した日程確定刷新プロジェクトと整合性監査の記録。次の担当者がコンテキストを引き継ぐためのリファレンス。

### 13-1. 確立したグランドルール（CLAUDE.md / AGENTS.md / RUNBOOK.md に明文化）

- **Webapp 設定固定**: `USER_ACCESSING` / `DOMAIN` から逸脱禁止（過去事故あり）
- **既存 deploymentId へのバージョンアップのみ**: 新規デプロイ作成は URL 失効を招くため禁止

### 13-2. 日程確定刷新プロジェクト（v1.11.7〜v1.12.0）

**動機:** Zoom がタダスク業務とアカウント共有しており、ダブルブッキング事故が発生。日程確定モーダルに視覚的な空き状況確認と重複検知を導入。

| Phase | バージョン | デプロイ | 主な追加 |
|-------|----------|--------|--------|
| 1 | v1.11.7 | @137-138 | バックエンド土台（`getScheduleAvailability` / `checkScheduleConflict` / 純粋関数群）、設定キー6個、自動マイグレーション |
| 2 | v1.11.8 | @139 | 重複検知UI（赤帯ブロック）、method=Zoom 時のチームカレンダー強制登録 |
| 3 | v1.11.9 | @140-141 | FullCalendar 6.1.18 グローバルバンドル埋込み、ドラッグ選択、バッファ斜線表示 |
| 4 | v1.12.0 | @142 | 「いつものタダスクID」（固定Zoom）ラジオモード、全ドキュメント更新 |
| 整合性 | v1.12.0-r2 | @143 | 整合性監査結果の修正（バージョン文字列・SETTINGS_LABEL_MAP_補完・ADR-011/012追加） |

### 13-3. 仕様変更（要周知）

| 項目 | 旧（〜v1.11.6） | 新（v1.12.0〜） |
|------|--------------|--------------|
| 方法=Zoom + カレンダー登録チェックOFF | 何もしない | チームカレンダーには登録（重複防止のため必須） |
| 重複する日程の送信 | そのまま登録 | 赤帯エラーで送信ブロック |
| 重複チェック対象 | （なし） | **方法=Zoom 時のみ**（他の方法はチェックなし） |
| カレンダー視覚化 | datetime-local のみ | FullCalendar の週/月ビュー埋込み |

### 13-4. 設定シート新キー（自動マイグレーションで追加済み）

`ensureAttachmentSchema_()` から `addScheduleZoomSettings()` を自動呼出し（SCHEMA_VERSION_=6）。次回ユーザー初回アクセス時に設定シートへ追加される。

| キー | 既定値 | 用途 |
|-----|------|-----|
| `TEAM_CALENDAR_ID` | チームタダカヨカレンダーID | Zoom予約・日程確定の書込み先（強制） |
| `DISPLAY_CALENDARS_JSON` | `[{"name":"タダスク","id":"..."}]` | 重複監視する読取専用カレンダー |
| `SCHEDULE_BUFFER_MIN` | `30` | 重複判定で前後に確保するバッファ（分） |
| `ZOOM_FIXED_URL` | （空） | 「いつものタダスクID」の参加URL |
| `ZOOM_FIXED_ID` | （空） | 同 ミーティングID |
| `ZOOM_FIXED_PASS` | （空） | 同 パスコード |

### 13-5. 整合性監査結果（v1.12.0-r2 で修正完了）

監査範囲: 全 `*.md` `*.js` `*.html` `*.json` のバージョン文字列、純粋関数の同期、設定キーの網羅性、ADR の意思決定記録、グランドルール準拠。

修正内容:
- AGENTS.md / CLAUDE.md / HANDOVER.md / RUNBOOK.md のバージョン表記不整合（8箇所）
- ADR-011（FullCalendar 採用）/ ADR-012（Zoom 強制登録 + 限定重複検知）追加
- `SETTINGS_LABEL_MAP_` に欠落していた4キー（`MAIL_NEW_SUBJECT` / `MAIL_SCHEDULE_SUBJECT` / `MAIL_SCHEDULE_BODY` / `TOOL_MONTHLY_LIMITS`）を補完

検証結果:
```
Jest 単体テスト   : 92/92 PASS
JSX 構文          : OK
pure-functions.js : 10/10 関数同期
設定キー          : getEditableSettingsKeys_(25) ≡ SETTINGS_LABEL_MAP_(25) ≡ settingsMeta(25)
Webapp 設定       : USER_ACCESSING / DOMAIN ✅
deploymentId      : 固定値維持
```

### 13-6. 2026/05/28 引継ぎ最終整備

v1.12.1 デプロイ後、次担当者が安全に作業へ入れるよう、開発ルールと起動設定を整理した。

完了内容:
- `temp/` 配下を Git/GAS 配布対象から除外し、ローカルバックアップ・残存スタブ確認用として扱うルールを明文化
- グランドルールを「判断基準 + 作業チェックリスト」の2層構造へ再編
- DRY原則、曖昧な依頼の明確化、既存機能保護、セキュアコーディング5視点、ハードコーディング禁止、機密情報管理、ドキュメント整合、文字化け修正を明文化
- ドライランテスト後は、作成・更新したテストデータを必ず削除または復元し、テスト前状態へ戻すルールを追加
- Codex 用のプロジェクト共有設定 `.codex/config.toml` と起動ランチャー `codex-tadasaposys.ps1` を追加
- Claude 用のプロジェクト共有設定 `.claude/settings.json` と起動ランチャー `claude-tadasaposys.ps1` を追加
- RUNBOOK の v1.12.1 / `SCHEMA_VERSION_ = '6'` 表記を実装と整合

直近コミット:
- `387b937 docs: ドライラン後の状態復元ルールを追加`
- `e8992d2 chore: Claudeプロジェクト起動設定を追加`
- `2b33968 chore: Codexプロジェクト起動設定を追加`
- `408c549 docs: グランドルールを二層構造に整理`
- `0a0b2ee docs: temp除外ルールを明文化`

### 13-7. 2026/06/03 backup ブランチ統合（v1.12.2）

開発再開時に、`backup/local-v1.12.1-to-1.12.3` ブランチが master と分岐し、未マージのコード修正3件が取り残されていることを検出。版数も衝突していた（master=予約送信廃止の v1.12.1／backup=緑バーの v1.12.1）。

**経緯と判断:**
- 本番（master @147 v1.12.1）をベースに据え、backup の3コミットを `git cherry-pick -x` で取り込み（コード本体はクリーンに自動マージ、衝突はドキュメント版数のみ）。
- 版数衝突を解消するため、3変更を単一の **v1.12.2** に再採番して束ね、全ドキュメントの版数を統一。
- ベストプラクティス（自己完結 hotfix は cherry-pick）に準拠。分岐元の `backup/local-v1.12.1-to-1.12.3` は保全のため残置。

**取り込んだ修正:**
| 旧版（backup） | 内容 | 統合先 |
|------|------|------|
| 2e086bd (v1.12.1) | 選択中スロット「✓ 選択中」緑バー永続表示 | v1.12.2 |
| 0cb7ff3 (v1.12.2) | 送信メール From 文字化け修正（実害バグ）| v1.12.2 |
| 3e5903c (v1.12.3) | 日程カレンダーの枠重ね防止 (`selectOverlap`) | v1.12.2 |

**結果:** v1.12.2 を固定 deploymentId へ **@148** デプロイ済み（From 文字化けの実害バグは本番で解消）。`clasp deployments` で新規デプロイ未作成・URL 不変を確認。

---

## 14. 次の担当者へのクイックスタート

### 1. 最初に読むもの（30分）

1. **本ファイル `docs/HANDOVER.md`** §1〜§13（現状把握）
2. **`AI_RULES.md`**（開発ルールの正本。AI 開発支援を使う場合は CLAUDE.md / AGENTS.md から自動で読まれる）
3. **`docs/SDD.md`** §1（データモデルと IDX 定数）
4. **`docs/ADR.md`**（14件の設計判断）

AIツール起動:

```powershell
.\codex-tadasaposys.ps1
.\claude-tadasaposys.ps1
```

### 2. ローカル環境構築（10分）

```bash
git clone <repo>
cd tadasaposys
npm ci                       # 依存を入れる（git の pre-commit も自動設定）
npx serve -s . -l 3000       # → http://localhost:3000（原本）
npm run build && npx serve -s dist -l 3000   # 本番ビルドの確認
```

モックデータ14パターンで全機能の UI を確認できる（GAS API は IS_LOCAL モックでスタブ化）。

### 3. テスト走行（5分）

```bash
npm run test:unit  # Jest（件数は冒頭の現在地）
npm test           # Playwright E2E（同上）
npm run check      # ドキュメント同期チェック
```

### 4. 本番デプロイ（変更がある場合）

**絶対グランドルール（§10「バージョン管理ルール」参照）を厳守**:
1. 変更は PR で master にマージ済みであること
2. `git switch master && git pull && npm ci` → `npm run deploy`（Webapp 設定・rootDir・テストを自動検査）
3. デプロイ後、ブラウザの GAS デプロイ管理画面で設定を目視確認

### 4-1. v1.12.1 デプロイ後の残作業

2026/05/28 に固定 deploymentId へ `v1.12.1` をデプロイ済み（@147）。ユーザーによる動作確認は完了済み。

`clasp run disablePendingScheduledEmails` は権限エラーで実行できなかったため、旧予約送信キューや旧トリガーが残っている場合のみ、GAS エディタから以下を手動実行する。

```javascript
disablePendingScheduledEmails();  // pending/sending の旧予約を disabled 化
setupScheduledEmailTrigger();     // 旧 processScheduledEmails_ トリガーを削除
getScheduledEmailTriggerStatus(); // { active: false } を確認
```

### 4-2. v1.12.2 のデプロイ（2026/06/03 実施済み）

backup ブランチの3修正を本番ラインへ統合し、リポジトリを **v1.12.2** に再採番後、固定 deploymentId へ **@148** としてデプロイ済み（From 文字化けの実害バグは本番で解消）。新規デプロイは作成せず URL 不変。

実施コマンド:
```bash
clasp push --force   # dist/ の appsscript.json / index.html / バックエンド一式（gas/ からビルドでコピー）
clasp deploy -i <DEPLOYMENT_ID> -d "v1.12.2"
# → @148。clasp deployments で固定IDのみ(新規なし)を確認済み
```

> ⚠️ デプロイ直後の**目視確認**（GAS デプロイ管理画面で「実行=アクセスしているユーザー / アクセス=NPO法人タダカヨ 内の全員」）は、ブラウザの GAS 管理画面で都度実施すること。appsscript.json は正値でプッシュ済み。

### 5. 推奨される次の作業（優先度順）

1. ~~**T1/T2** — 日程確定・管理ステータス遷移の E2E テスト追加~~ ✅ 完了（08/09 spec・R3ガード含め計10件追加、E2E 61件）
2. **R3** — GoogleMeet 以外のカレンダー登録未実装を修正（pre-existing バグ）
3. **R4** — GAS 上の temp/* スタブを手動削除
4. **R1/R2** — 管理機能関連の修復スクリプトと担当者チェック追加
5. **7-1** — CSV エクスポート機能

### 5-1. グランドルール運用状況

G1（グランドルール見直し）は 2026/05/28 に完了。**2026/11/25 に G2 として `AI_RULES.md` へ一本化**（CLAUDE.md / AGENTS.md は入口のみ、RUNBOOK は参照のみ）。以後は `AI_RULES.md` の「グランドルール実行チェック」に従う。

特に次の点は毎回確認する:
- 不明瞭・抽象的・掘り下げが必要な依頼は、想像で進めずユーザーに質問して明確化する
- ドライランテストで作成・更新したテストデータは、必ず削除または復元してテスト前状態へ戻す
- コード変更時は、コード・ドキュメント・テスト・モックデータの整合性を必ず合わせる
- 機密情報は、操作者の許可があってもコード・ドキュメント・GitHubに置かない

### 6. 困ったとき

- **設計の意図を知りたい**: `docs/ADR.md`（ADR-001〜017）
- **データモデルの詳細**: `docs/SDD.md` §1
- **デプロイ事故対応**: `docs/RUNBOOK.md` §4-5
- **コードの場所を探す**: バックエンドは `gas/` の役割別ファイル（v1.14.0〜。手で実行する関数は `00_管理者メニュー.js`）/ `index.html` は約5400行・1ファイル（モックデータも含む）。`docs/HANDOVER.md` §5 にバックエンド関数一覧あり

### 7. 連絡先・関連リソース

実値は公開リポジトリに書かない（AI_RULES.md グランドルール3）。置き場所:
- **本番URL（不変）**: `<WEBAPP_URL>` — GAS デプロイ管理画面
- **固定 deploymentId**: `<DEPLOYMENT_ID>` — `.clasp.deploy.json`（Git 対象外）・`clasp deployments`
- **GAS プロジェクト**: `<SCRIPT_ID>` — `.clasp.json`（Git 対象外）
- **タダサポDB**: `<SPREADSHEET_ID>` — スクリプトプロパティ `SPREADSHEET_ID`（v1.13.0〜）
- **フォーム回答シート**: `<FORM_SHEET_ID>` — タダサポDB の案件リストの IMPORTRANGE 数式（案件リスト生成元）

---

**🎁 最後に**

このプロジェクトは介護事業所への無料 IT サポートを支える社会的意義のある仕組みです。タダメン（運営スタッフ）の運用負担を最小化し、サポート相手の事業所に最大の価値を届けることが最終目的です。技術的な意思決定はすべて「タダメンが楽に・ミスなく業務を回せること」と「相談者に迷惑をかけないこと」の二軸で判断してください。

不明点があれば `docs/ADR.md` の意思決定背景を読み、それでも分からなければ過去の Issue / PR / コミット履歴を辿ってください。よろしくお願いします。
