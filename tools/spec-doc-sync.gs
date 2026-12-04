/**
 * 仕様書の Google ドキュメント同期（単独の GAS プロジェクト用・ADR-017）
 * ---------------------------------------------------------------------------
 * 公開リポジトリの docs/ と CHANGELOG.md を GitHub から読み、1つの Google ドキュメントの
 * 5つのタブ（総合仕様書・詳細設計書・設計判断記録・要件定義・更新履歴）を最新に置き換える。
 * ドキュメントの ID（URL）は変えない。正本はリポジトリ（AI_RULES.md グランドルール6）。
 *
 * しくみ:
 *   1. 元ファイルを raw.githubusercontent.com から取得（スクリプトプロパティ SOURCE_BASE_URL）
 *   2. タブごとに Markdown → HTML へ変換し、Drive に一時ドキュメントとして取り込む
 *      （Google の変換で見出し・罫線つきの表・箇条書きになる）
 *   3. 5タブ分がすべて用意できてから、対象タブの本文を一時ドキュメントの内容で置き換え、
 *      一時ドキュメントを削除する（途中で失敗したら、どのタブも書き換えない）
 *
 * 本番の業務 GAS（gas/）とは別の、単独の GAS プロジェクトに貼り付けて使う。
 * 本番 GAS への push 対象外（.claspignore の tools/**）。
 * リポジトリ・ドキュメントの実値はコードに書かない（スクリプトプロパティ。グランドルール3）。
 *   SOURCE_BASE_URL = https://raw.githubusercontent.com/<OWNER>/<REPO>/<ブランチ>/   （末尾の / まで）
 *   TARGET_DOC_ID   = 対象 Google ドキュメントの ID（URL の /d/ と /edit の間）
 * 準備と運用の手順: tools/README-spec-doc-sync.md
 * 純粋な関数は単体テスト tests/unit/spec-doc-sync.test.js が検査する（Node で評価できるよう、
 * GAS の API はトップレベルで呼ばない）。
 */

// タブのタイトル → 元ファイル。更新履歴は複数の文書から組み立てる（composeHistory_）
var SPEC_TABS = [
  { title: '総合仕様書', source: 'docs/BUILD_SPEC.md' },
  { title: '詳細設計書', source: 'docs/SDD.md' },
  { title: '設計判断記録', source: 'docs/ADR.md' },
  { title: '要件定義', source: 'docs/RD.md' },
  { title: '更新履歴', source: null }
];
// 取得する元ファイル（package.json は版の表示に使う）
var SPEC_SOURCE_FILES = ['docs/BUILD_SPEC.md', 'docs/SDD.md', 'docs/ADR.md', 'docs/RD.md', 'CHANGELOG.md', 'package.json'];
var SPEC_TEMP_PREFIX = '[一時] 仕様書同期 ';

// ======================================================================
// GAS エディタから実行する関数
// ======================================================================

/** 本処理: 5つのタブを GitHub の最新内容で置き換える。版を出したら実行する。 */
function syncSpecDoc() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('別の同期が実行中です。終わってから実行してください。');
  var tempIds = [];
  try {
    var cfg = readSpecSyncConfig_();
    var files = fetchSpecSources_(cfg.baseUrl);
    var meta = {
      version: JSON.parse(files['package.json']).version,
      ref: refFromBaseUrl_(cfg.baseUrl),
      date: Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm')
    };
    var contents = buildTabContents_(files, meta);

    var doc = DocumentApp.openById(cfg.docId);
    var tabsByTitle = indexTabsByTitle_(flattenTabs_(doc.getTabs()));
    var missing = missingTabs_(Object.keys(tabsByTitle), SPEC_TABS);
    if (missing.length) {
      throw new Error('対象ドキュメントに次のタブがありません（何も書き換えていません）: ' + missing.join('・'));
    }

    // 1) 先に全タブ分の一時ドキュメントを作る（失敗したらここで止まり、対象は無傷）
    var prepared = contents.map(function (c) {
      var id = importHtmlAsDoc_(htmlDocument_(mdToHtml_(c.markdown)), SPEC_TEMP_PREFIX + c.title);
      tempIds.push(id);
      return { title: c.title, tempId: id };
    });

    // 2) 対象タブを置き換える
    prepared.forEach(function (p) {
      var srcBody = DocumentApp.openById(p.tempId).getBody();
      replaceBody_(tabsByTitle[p.title].asDocumentTab().getBody(), srcBody);
    });
    doc.saveAndClose();
    Logger.log('✅ 5タブを更新しました（v%s・参照先 %s・%s）: https://docs.google.com/document/d/%s/edit',
      meta.version, meta.ref, meta.date, cfg.docId);
  } finally {
    tempIds.forEach(deleteDriveFile_);
    lock.releaseLock();
  }
}

/** 確認用: 対象ドキュメントのタブ一覧と、同期に必要なタブが揃っているかをログに出す。書き換えない。 */
function setUp_checkTarget() {
  var cfg = readSpecSyncConfig_();
  var tabs = flattenTabs_(DocumentApp.openById(cfg.docId).getTabs());
  tabs.forEach(function (t, i) { Logger.log('[%s] %s', i, t.getTitle()); });
  var missing = missingTabs_(tabs.map(function (t) { return t.getTitle(); }), SPEC_TABS);
  Logger.log(missing.length ? '不足しているタブ: ' + missing.join('・') : '必要な5タブが揃っています。');
}

/** 確認用: 元ファイルを取得できるか、版と組み立て結果の大きさをログに出す。書き換えない。 */
function setUp_checkSource() {
  var cfg = readSpecSyncConfig_();
  var files = fetchSpecSources_(cfg.baseUrl);
  var contents = buildTabContents_(files, { version: JSON.parse(files['package.json']).version, ref: refFromBaseUrl_(cfg.baseUrl), date: '-' });
  Logger.log('参照先: %s / 版: v%s', refFromBaseUrl_(cfg.baseUrl), JSON.parse(files['package.json']).version);
  contents.forEach(function (c) { Logger.log('%s: %s 文字', c.title, c.markdown.length); });
}

// ======================================================================
// GAS の API を使う処理
// ======================================================================

/** スクリプトプロパティから設定を読む。未設定・形式違いは止める */
function readSpecSyncConfig_() {
  var props = PropertiesService.getScriptProperties();
  var baseUrl = String(props.getProperty('SOURCE_BASE_URL') || '').trim();
  var docId = String(props.getProperty('TARGET_DOC_ID') || '').trim();
  if (!docId) throw new Error('スクリプトプロパティ TARGET_DOC_ID が未設定です。');
  refFromBaseUrl_(baseUrl); // 形式の検査（違えば例外）
  return { baseUrl: baseUrl, docId: docId };
}

/** 元ファイルをすべて取得して { パス: 本文 } を返す。1つでも失敗したら止める */
function fetchSpecSources_(baseUrl) {
  var reqs = SPEC_SOURCE_FILES.map(function (p) { return { url: baseUrl + p, muteHttpExceptions: true }; });
  var res = UrlFetchApp.fetchAll(reqs);
  var files = {};
  res.forEach(function (r, i) {
    if (r.getResponseCode() !== 200) {
      throw new Error(SPEC_SOURCE_FILES[i] + ' を取得できません（HTTP ' + r.getResponseCode() + '）。SOURCE_BASE_URL とブランチを確認してください。');
    }
    files[SPEC_SOURCE_FILES[i]] = r.getContentText('UTF-8');
  });
  return files;
}

/** HTML を Google ドキュメントとして Drive に取り込み、ファイル ID を返す */
function importHtmlAsDoc_(html, name) {
  var boundary = 'specdocsync' + Date.now();
  var body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'
    + JSON.stringify({ name: name, mimeType: 'application/vnd.google-apps.document' })
    + '\r\n--' + boundary + '\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n'
    + html + '\r\n--' + boundary + '--';
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'post',
    contentType: 'multipart/related; boundary=' + boundary,
    payload: Utilities.newBlob('').setDataFromString(body, 'UTF-8').getBytes(),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error('一時ドキュメントの作成に失敗（HTTP ' + res.getResponseCode() + '）: ' + res.getContentText());
  return JSON.parse(res.getContentText()).id;
}

/** 一時ドキュメントを削除する（このスクリプトが作ったものだけ。失敗はログのみ） */
function deleteDriveFile_(id) {
  try {
    var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id), {
      method: 'delete',
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 204) Logger.log('一時ドキュメントを削除できませんでした（%s）: %s', id, res.getResponseCode());
  } catch (e) {
    Logger.log('一時ドキュメントを削除できませんでした（%s）: %s', id, e.message);
  }
}

/** タブを子タブも含めて平らにする */
function flattenTabs_(tabs) {
  var out = [];
  (tabs || []).forEach(function (t) {
    out.push(t);
    out = out.concat(flattenTabs_(t.getChildTabs()));
  });
  return out;
}

/** タイトル → タブ。同じタイトルが2つあれば、どちらを書き換えるか決められないため止める */
function indexTabsByTitle_(tabs) {
  var map = {};
  tabs.forEach(function (t) {
    var title = t.getTitle();
    if (map[title]) throw new Error('同じタイトルのタブが2つあります: ' + title);
    map[title] = t;
  });
  return map;
}

/** 対象タブの本文を、一時ドキュメントの本文の要素で置き換える */
function replaceBody_(dst, src) {
  var T = DocumentApp.ElementType;
  dst.clear(); // 空の段落が1つ残る
  var n = src.getNumChildren();
  for (var i = 0; i < n; i++) {
    var el = src.getChild(i);
    var type = el.getType();
    if (type === T.PARAGRAPH) dst.appendParagraph(el.asParagraph().copy());
    else if (type === T.LIST_ITEM) dst.appendListItem(el.asListItem().copy());
    else if (type === T.TABLE) dst.appendTable(el.asTable().copy());
    else Logger.log('写せない要素を飛ばしました: %s', type);
  }
  var first = dst.getChild(0);
  if (dst.getNumChildren() > 1 && first.getType() === T.PARAGRAPH && first.asParagraph().getText() === '') {
    first.removeFromParent();
  }
}

// ======================================================================
// 純粋な関数（Node の単体テストで検査する）
// ======================================================================

/** SOURCE_BASE_URL からブランチ名などの参照先だけを取り出す（所有者名・リポジトリ名は表示しない） */
function refFromBaseUrl_(baseUrl) {
  var m = /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/(.+)\/$/.exec(String(baseUrl || ''));
  if (!m) throw new Error('スクリプトプロパティ SOURCE_BASE_URL の形式が違います（https://raw.githubusercontent.com/<OWNER>/<REPO>/<ブランチ>/ の形・末尾の / まで）。');
  return m[1];
}

/** 必要なタブのうち、ドキュメントに無いもののタイトル */
function missingTabs_(titles, specTabs) {
  return specTabs.map(function (t) { return t.title; }).filter(function (t) { return titles.indexOf(t) === -1; });
}

/** タブごとの Markdown を作る。各タブの冒頭に「配布用の写し」の注記を付ける */
function buildTabContents_(files, meta) {
  var note = '> 配布用の写し（元にした版: v' + meta.version + '・参照先: ' + meta.ref + '・' + meta.date
    + ' 同期）。正本はリポジトリの docs/ と CHANGELOG.md。このドキュメントは直接編集しない（次の同期で置き換わる）。\n\n';
  return SPEC_TABS.map(function (t) {
    var md = t.source ? normalizeNewlines_(files[t.source]) : composeHistory_(files);
    if (!md) throw new Error(t.source + ' が空です。');
    return { title: t.title, markdown: note + md };
  });
}

function normalizeNewlines_(s) { return String(s || '').replace(/\r\n?/g, '\n'); }

/** 見出し startHeading の次の行から、次の水平線（---）までを返す。見つからなければ止める */
function sectionAfter_(text, startHeading, label) {
  var i = text.indexOf(startHeading);
  if (i === -1) throw new Error(label + ' に「' + startHeading + '」がありません（更新履歴を組み立てられません）。');
  var rest = text.slice(i + startHeading.length);
  var end = rest.search(/\n---\s*(\n|$)/);
  return (end === -1 ? rest : rest.slice(0, end)).trim();
}

/** 更新履歴タブ: 各仕様書の改訂履歴＋システムの変更履歴（CHANGELOG 全文） */
function composeHistory_(files) {
  var bs = normalizeNewlines_(files['docs/BUILD_SPEC.md']);
  var sdd = normalizeNewlines_(files['docs/SDD.md']);
  var adr = normalizeNewlines_(files['docs/ADR.md']);
  var rd = normalizeNewlines_(files['docs/RD.md']);
  var ch = normalizeNewlines_(files['CHANGELOG.md']);

  var adrRows = [];
  var re = /^## (ADR-\d+): (.+)$/gm;
  var m;
  while ((m = re.exec(adr)) !== null) {
    var status = /\*\*ステータス:\*\*\s*(.+)/.exec(adr.slice(m.index, m.index + 600));
    adrRows.push('| ' + m[1] + ' | ' + cellText_(m[2]) + ' | ' + cellText_(status ? status[1] : '（記載なし）') + ' |');
  }
  if (!adrRows.length) throw new Error('docs/ADR.md に ADR が見つかりません（更新履歴を組み立てられません）。');

  var rdVersion = (/\*\*Version:\*\*\s*(.+)/.exec(rd) || [])[1] || '（記載なし）';
  var rdDate = (/\*\*Date:\*\*\s*(.+)/.exec(rd) || [])[1] || '（記載なし）';

  var changelog = ch.replace(/^# Changelog[^\n]*\n/, '').replace(/^(#{2,5}) /gm, '#$1 ').trim();

  return [
    '# 更新履歴',
    '',
    '## 1. 仕様書の改訂履歴',
    '',
    '### 1.1 総合仕様書（BSD-001）',
    '',
    sectionAfter_(bs, '### 13.3 改訂履歴', 'docs/BUILD_SPEC.md'),
    '',
    '### 1.2 詳細設計書（SDD）— 対応するシステムの版',
    '',
    sectionAfter_(sdd, '## 7. バージョン履歴', 'docs/SDD.md'),
    '',
    '### 1.3 設計判断記録（ADR）',
    '',
    '| ADR | 題名 | ステータス（版・決定日） |',
    '|---|---|---|',
    adrRows.join('\n'),
    '',
    '### 1.4 要件定義（RD）',
    '',
    '| 版 | 日付 | 備考 |',
    '|----|------|------|',
    '| ' + cellText_(rdVersion) + ' | ' + cellText_(rdDate) + ' | 現行の仕様は詳細設計書・総合仕様書を参照 |',
    '',
    '## 2. システムの変更履歴（CHANGELOG 全文）',
    '',
    changelog,
    ''
  ].join('\n');
}

/** 表のセルに入れる文字（| を全角にして列ずれを防ぐ） */
function cellText_(s) { return String(s).replace(/\|/g, '｜').trim(); }

/** 取り込み用の HTML 文書 */
function htmlDocument_(body) {
  return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>' + body + '</body></html>';
}

function escapeHtml_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

var SPEC_CODE_STYLE = 'font-family:Consolas,monospace;background-color:#f1f3f4';

/** 1行内の Markdown（`コード`・**太字**・*斜体*・[文字](URL)）を HTML にする */
function inlineMd_(text) {
  var codes = [];
  var t = String(text).replace(/`([^`]+)`/g, function (_, c) {
    codes.push('<code style="' + SPEC_CODE_STYLE + '">' + escapeHtml_(c) + '</code>');
    return '\u0000' + (codes.length - 1) + '\u0000';
  });
  t = escapeHtml_(t);
  t = t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  t = t.replace(/(^|[^\w*])\*(?!\s)([^*]+?)\*(?![\w*])/g, '$1<i>$2</i>');
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
  return t.replace(/\u0000(\d+)\u0000/g, function (_, i) { return codes[Number(i)]; });
}

/** 表の1行をセルに分ける（`コード` の中の | では分けない） */
function tableCells_(line) {
  var s = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  var cells = [];
  var buf = '';
  var inCode = false;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (ch === '`') inCode = !inCode;
    if (ch === '|' && !inCode && s.charAt(i - 1) !== '\\') { cells.push(buf.trim()); buf = ''; } else buf += ch;
  }
  cells.push(buf.trim());
  return cells.map(function (c) { return c.replace(/\\\|/g, '|'); });
}

var LIST_RE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;

/** 箇条書き（入れ子は字下げの深さで判定）を HTML の入れ子リストにする */
function listToHtml_(items) {
  var html = '';
  var stack = []; // { indent, tag }
  items.forEach(function (it) {
    while (stack.length && it.indent < stack[stack.length - 1].indent) {
      html += '</li></' + stack.pop().tag + '>';
    }
    var top = stack[stack.length - 1];
    if (!top || it.indent > top.indent) {
      stack.push({ indent: it.indent, tag: it.tag });
      html += '<' + it.tag + '><li>';
    } else {
      html += '</li><li>';
    }
    html += inlineMd_(it.text);
  });
  while (stack.length) html += '</li></' + stack.pop().tag + '>';
  return html;
}

/** Markdown → HTML（このリポジトリの文書で使う範囲だけ） */
function mdToHtml_(md) {
  var lines = normalizeNewlines_(md).split('\n');
  var out = [];
  var i = 0;
  var n = lines.length;
  var cell = 'style="border:1px solid #999999;padding:4px;vertical-align:top"';
  while (i < n) {
    var ln = lines[i];
    var buf;
    if (/^\s*```/.test(ln)) {
      buf = [];
      i++;
      while (i < n && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push('<pre style="' + SPEC_CODE_STYLE + ';font-size:9pt">' + escapeHtml_(buf.join('\n')) + '</pre>');
      continue;
    }
    var h = /^(#{1,6})\s+(.*)$/.exec(ln);
    if (h) { out.push('<h' + h[1].length + '>' + inlineMd_(h[2]) + '</h' + h[1].length + '>'); i++; continue; }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(ln)) { out.push('<hr>'); i++; continue; }
    if (/^\s*\|/.test(ln) && i + 1 < n && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      var head = tableCells_(ln);
      i += 2;
      var t = '<table style="border-collapse:collapse"><tr>'
        + head.map(function (c) { return '<th ' + cell + '>' + inlineMd_(c) + '</th>'; }).join('') + '</tr>';
      while (i < n && /^\s*\|/.test(lines[i])) {
        t += '<tr>' + tableCells_(lines[i]).map(function (c) { return '<td ' + cell + '>' + inlineMd_(c) + '</td>'; }).join('') + '</tr>';
        i++;
      }
      out.push(t + '</table>');
      continue;
    }
    if (/^>/.test(ln)) {
      buf = [];
      while (i < n && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push('<blockquote style="border-left:3px solid #999999;margin-left:8px;padding-left:8px;color:#444444">'
        + mdToHtml_(buf.join('\n')) + '</blockquote>');
      continue;
    }
    if (LIST_RE.test(ln)) {
      var items = [];
      while (i < n) {
        var lm = LIST_RE.exec(lines[i]);
        if (lm) {
          items.push({ indent: lm[1].replace(/\t/g, '    ').length, tag: /\d/.test(lm[2]) ? 'ol' : 'ul', text: lm[3] });
          i++;
        } else if (items.length && /^\s{2,}\S/.test(lines[i])) {
          items[items.length - 1].text += ' ' + lines[i].trim();
          i++;
        } else {
          break;
        }
      }
      out.push(listToHtml_(items));
      continue;
    }
    if (!ln.trim()) { i++; continue; }
    buf = [ln];
    i++;
    while (i < n && lines[i].trim() && !/^(#{1,6}\s|\s*```|>|\s*\|)/.test(lines[i]) && !LIST_RE.test(lines[i])) buf.push(lines[i++]);
    out.push('<p>' + buf.map(inlineMd_).join('<br>') + '</p>');
  }
  return out.join('\n');
}
