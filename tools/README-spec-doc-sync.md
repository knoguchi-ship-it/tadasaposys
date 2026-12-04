# 仕様書の Google ドキュメント同期（手順）— ADR-017

公開リポジトリの `docs/` と `CHANGELOG.md` を GitHub から読み、Google ドキュメント「タダサポ管理システム 仕様書（vX.Y.Z）」の5つのタブを最新に置き換える仕組みです。ドキュメントの URL は変わりません。

- スクリプト本体: `tools/spec-doc-sync.gs`（単体テスト: `tests/unit/spec-doc-sync.test.js`）
- 正本はリポジトリ。Google ドキュメントは配布用の写しで、**直接編集しない**（次の同期で置き換わる。AI_RULES.md グランドルール6）
- 認証情報は不要（実行する人の Google 権限で動く）。リポジトリの URL とドキュメント ID は**スクリプトプロパティ**に置き、コードやこのリポジトリには書かない（グランドルール3）

| タブ | 元にする文書 |
|------|------------|
| 総合仕様書 | `docs/BUILD_SPEC.md` |
| 詳細設計書 | `docs/SDD.md` |
| 設計判断記録 | `docs/ADR.md` |
| 要件定義 | `docs/RD.md` |
| 更新履歴 | 各仕様書の改訂履歴（総合仕様書 §13.3・SDD §7・ADR の一覧・RD の版）＋ `CHANGELOG.md` 全文 |

> ⚠️ 本番の業務 GAS（`gas/`）とは**別の、単独の GAS プロジェクト**で動かします。`tools/` は `.claspignore` で本番 GAS への push 対象外です。

---

## しくみ

1. `SOURCE_BASE_URL`（例: `https://raw.githubusercontent.com/<OWNER>/<REPO>/master/`）から元ファイル6つ（上の5文書と `package.json`）を取得する。
2. タブごとに Markdown を HTML に変換し、Drive に一時ドキュメントとして取り込む（Google の変換で見出し・罫線つきの表・箇条書きになる）。
3. **5タブ分がすべて用意できてから**、対象タブの本文を一時ドキュメントの内容で置き換え、一時ドキュメントを削除する。取得・変換の途中で失敗したら、どのタブも書き換えない。
4. 各タブの冒頭に「配布用の写し（元にした版・参照先・同期日）」の注記が入る。

---

## 準備（初回のみ）

### 1. 単独の GAS プロジェクトを作る
1. 仕様書ドキュメントを編集できるアカウントで [script.google.com](https://script.google.com/) を開き、「新しいプロジェクト」を作る（名前の例: 「仕様書 Doc 同期」）。
2. 既定の `コード.gs` の中身を消し、`tools/spec-doc-sync.gs` の内容をそのまま貼り付けて保存する。

### 2. マニフェスト（appsscript.json）
「プロジェクトの設定（⚙）」→「`appsscript.json` マニフェスト ファイルをエディタで表示する」を ON にし、次の内容にする。

```json
{
  "timeZone": "Asia/Tokyo",
  "runtimeVersion": "V8",
  "exceptionLogging": "STACKDRIVER",
  "oauthScopes": [
    "https://www.googleapis.com/auth/documents",
    "https://www.googleapis.com/auth/drive.file",
    "https://www.googleapis.com/auth/script.external_request"
  ],
  "dependencies": {
    "enabledAdvancedServices": [
      { "userSymbol": "Drive", "version": "v3", "serviceId": "drive" }
    ]
  }
}
```

`drive.file` は「このスクリプトが作ったファイル（一時ドキュメント）だけ」を扱える最小の権限です。

**Drive API を有効にする（必須）:** エディタ左の「サービス ＋」→「Drive API」（v3・ID `Drive`）→「追加」。一時ドキュメントの取り込みは Drive の REST API を直接呼ぶため、プロジェクトで Drive API が有効でないと `syncSpecDoc` が「一時ドキュメントの作成に失敗（HTTP 403）… SERVICE_DISABLED」で止まる（どのタブも書き換えない）。標準の GCP プロジェクトでは、この「サービスの追加」で API が有効になる（上の `dependencies` はその結果で、手で書いても同じ）。

### 3. スクリプトプロパティ
「プロジェクトの設定」→「スクリプト プロパティ」に次の2つを追加する。

| プロパティ | 値 |
|-----------|-----|
| `SOURCE_BASE_URL` | `https://raw.githubusercontent.com/<OWNER>/<REPO>/<ブランチ>/`（末尾の `/` まで。通常のブランチは `master`） |
| `TARGET_DOC_ID` | 仕様書ドキュメントの ID（URL の `/d/` と `/edit` の間） |

### 4. 確認（書き換えない）
1. `setUp_checkTarget` を実行する（初回は権限の許可を求められるので許可する）。ログに「必要な5タブが揃っています。」と出ればよい。不足があればドキュメント側でタブを追加・改名する（タブ名は上の表と完全に同じにする）。
2. `setUp_checkSource` を実行する。参照先・版・各タブの文字数が出ればよい。

### 5. 初回の同期
`syncSpecDoc` を実行する（2026/12/04 の初回は約1分）。ログに「✅ 5タブを更新しました」と出たら、ドキュメントを開いて確認する。

---

## 運用（版を出したとき）

1. リポジトリの変更を GitHub に push し、同期元のブランチ（通常 `master`）に入っていることを確認する。
2. GAS で `syncSpecDoc` を実行する（GitHub の生ファイルは数分キャッシュされることがある。古い内容が入ったら数分おいて再実行）。
3. ドキュメントの題名の版（「仕様書（vX.Y.Z）」）を新しい版に直す。共有範囲が「組織内で閲覧者」のままか確認する（AI_RULES グランドルール3の基準表）。

自動の定期実行（トリガー）は設けない。版を出すときに人が実行する。

---

## 注意・既知の制約

- **未 push の変更は同期されない**（GitHub の内容を読むため）。
- 対象タブは毎回すべて置き換わる。ドキュメントへの直接の書き込み・コメントの位置は失われる。
- 同じタイトルのタブが2つあると、どちらを書き換えるか決められないため止まる。
- 見た目は Google の HTML 取り込みに依存する（見出し・表・箇条書き・コード（等幅）は保たれる）。
- 失敗したらログのメッセージを見る。主な原因は、Drive API が無効（HTTP 403・SERVICE_DISABLED。「準備 2」を参照）、スクリプトプロパティの未設定・形式違い、ブランチ名の誤り（HTTP 404）、ドキュメントへの編集権限がない、タブ名の不一致。
- 旧版の `build-spec-doc-sync.gs`（総合仕様書だけを先頭タブへ・Drive デスクトップ経由）は、この仕組みに置き換えて廃止した。
