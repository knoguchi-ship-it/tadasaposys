/**
 * 仕様書の Google ドキュメント同期（tools/spec-doc-sync.gs・ADR-017）— 純粋な関数の単体テスト
 * 本物の .gs をそのまま評価する（GAS の API はトップレベルで呼ばないため Node で読める）。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const GS_PATH = path.join(ROOT, 'tools', 'spec-doc-sync.gs');
const GS = fs.readFileSync(GS_PATH, 'utf8');
const NAMES = ['SPEC_TABS', 'SPEC_SOURCE_FILES', 'refFromBaseUrl_', 'missingTabs_', 'buildTabContents_',
  'composeHistory_', 'mdToHtml_', 'tableCells_', 'htmlDocument_'];
// eslint-disable-next-line no-new-func
const S = new Function(GS + '\nreturn {' + NAMES.map((n) => n + ': ' + n).join(', ') + '};')();

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const repoFiles = () => Object.fromEntries(S.SPEC_SOURCE_FILES.map((p) => [p, read(p)]));
const META = { version: '9.9.9', ref: 'feat/example', date: '2026/12/04 10:00' };

describe('タブの構成', () => {
  test('5タブの順と元ファイル', () => {
    expect(S.SPEC_TABS.map((t) => t.title)).toEqual(['総合仕様書', '詳細設計書', '設計判断記録', '要件定義', '更新履歴']);
    expect(S.SPEC_TABS.map((t) => t.source)).toEqual(['docs/BUILD_SPEC.md', 'docs/SDD.md', 'docs/ADR.md', 'docs/RD.md', null]);
  });

  test('元ファイルがリポジトリに実在する', () => {
    S.SPEC_SOURCE_FILES.forEach((p) => expect(fs.existsSync(path.join(ROOT, p))).toBe(true));
  });

  test('ドキュメントに無いタブを挙げる（揃っていれば空）', () => {
    expect(S.missingTabs_(['総合仕様書', '詳細設計書', 'メモ'], S.SPEC_TABS)).toEqual(['設計判断記録', '要件定義', '更新履歴']);
    expect(S.missingTabs_(S.SPEC_TABS.map((t) => t.title), S.SPEC_TABS)).toEqual([]);
  });
});

describe('refFromBaseUrl_（参照先だけを表示し、形式違いは止める）', () => {
  test('ブランチ名（スラッシュ入りも）を取り出す', () => {
    expect(S.refFromBaseUrl_('https://raw.githubusercontent.com/owner/repo/master/')).toBe('master');
    expect(S.refFromBaseUrl_('https://raw.githubusercontent.com/owner/repo/feat/v1.14.0-snapshot/')).toBe('feat/v1.14.0-snapshot');
  });

  // 件数の静的照合（npm run check）のため、1件の test() にまとめる
  test('形式違い（空・末尾の / なし・github.com・http）は例外', () => {
    [
      '',
      'https://raw.githubusercontent.com/owner/repo/master',
      'https://github.com/owner/repo/blob/master/',
      'http://raw.githubusercontent.com/owner/repo/master/',
    ].forEach((url) => expect(() => S.refFromBaseUrl_(url)).toThrow('SOURCE_BASE_URL'));
  });
});

describe('buildTabContents_（実際のリポジトリの文書で組み立てる）', () => {
  const contents = S.buildTabContents_(repoFiles(), META);

  test('5タブ分ができ、冒頭に版・参照先・同期日の注記が付く', () => {
    expect(contents.map((c) => c.title)).toEqual(S.SPEC_TABS.map((t) => t.title));
    contents.forEach((c) => {
      expect(c.markdown.startsWith('> 配布用の写し（元にした版: v9.9.9・参照先: feat/example・2026/12/04 10:00 同期）')).toBe(true);
    });
  });

  test('各仕様書タブは元ファイルの全文を含む', () => {
    expect(contents[0].markdown).toContain(read('docs/BUILD_SPEC.md').replace(/\r\n/g, '\n').trim());
    expect(contents[1].markdown).toContain(read('docs/SDD.md').replace(/\r\n/g, '\n').trim());
  });

  test('元ファイルが空なら止める', () => {
    const files = repoFiles();
    files['docs/RD.md'] = '';
    expect(() => S.buildTabContents_(files, META)).toThrow('docs/RD.md');
  });
});

describe('composeHistory_（更新履歴タブ）', () => {
  const history = S.composeHistory_(repoFiles());
  const adr = read('docs/ADR.md');

  test('総合仕様書の改訂履歴（最新版の行まで）と SDD の版表を含む', () => {
    const bs = read('docs/BUILD_SPEC.md');
    const latest = [...bs.matchAll(/^\| (\d+\.\d+) \| \d{4}\/\d{2}\/\d{2} \|/gm)].pop()[1];
    expect(history).toMatch(new RegExp('^\\| ' + latest.replace('.', '\\.') + ' \\|', 'm'));
    expect(history).toContain('| **v1.14.0** |');
  });

  test('ADR をすべて1行ずつ載せる', () => {
    const ids = [...adr.matchAll(/^## (ADR-\d+):/gm)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(17);
    ids.forEach((id) => expect(history).toMatch(new RegExp('^\\| ' + id + ' \\|', 'm')));
  });

  test('CHANGELOG は全文を1段下げて載せ、最上位の題は除く', () => {
    expect(history).not.toMatch(/^# Changelog/m);
    expect(history).toMatch(/^### \[1\.14\.0\]/m);
    expect(history).toMatch(/^### \[1\.8\.1\]/m);
    expect(history).not.toMatch(/^## \[1\.14\.0\]/m);
  });

  test('改訂履歴の節が無ければ止める（空のタブで上書きしない）', () => {
    const files = repoFiles();
    files['docs/BUILD_SPEC.md'] = '# 見出しだけ\n';
    expect(() => S.composeHistory_(files)).toThrow('13.3 改訂履歴');
  });
});

describe('mdToHtml_（Markdown → 取り込み用 HTML）', () => {
  test('見出し・段落・太字・コード', () => {
    const html = S.mdToHtml_('## 見出し\n\n本文の **太字** と `code`。');
    expect(html).toContain('<h2>見出し</h2>');
    expect(html).toContain('<b>太字</b>');
    expect(html).toMatch(/<code style="[^"]*">code<\/code>/);
  });

  test('表は罫線つきの table になり、コード内の | では列を分けない', () => {
    const html = S.mdToHtml_('| 列A | 列B |\n|---|---|\n| `a|b` | 2 |');
    expect(html).toMatch(/^<table/);
    expect((html.match(/<td /g) || []).length).toBe(2);
    expect(html).toContain('a|b');
    expect(S.tableCells_('| x | y | z |')).toEqual(['x', 'y', 'z']);
  });

  test('入れ子の箇条書きは入れ子のリストになる', () => {
    const html = S.mdToHtml_('- 親\n  - 子\n- 次\n\n1. 一\n2. 二');
    expect(html).toBe('<ul><li>親<ul><li>子</li></ul></li><li>次</li></ul>\n<ol><li>一</li><li>二</li></ol>');
  });

  test('HTML として解釈される文字は無害化する（コードブロック・本文とも）', () => {
    const html = S.mdToHtml_('<script>x</script>\n\n```\nif (a < b) { "q" }\n```');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('if (a &lt; b) { &quot;q&quot; }');
  });

  test('引用・水平線・リンク', () => {
    const html = S.mdToHtml_('> 注意 **重要**\n\n---\n\n[説明](https://example.com/a)');
    expect(html).toMatch(/<blockquote[^>]*><p>注意 <b>重要<\/b><\/p><\/blockquote>/);
    expect(html).toContain('<hr>');
    expect(html).toContain('<a href="https://example.com/a">説明</a>');
  });

  test('取り込み用の文書は UTF-8 を宣言する', () => {
    expect(S.htmlDocument_('<p>あ</p>')).toBe('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><p>あ</p></body></html>');
  });

  test('実際の5タブ分を変換でき、Markdown の表の数だけ table ができる', () => {
    S.buildTabContents_(repoFiles(), META).forEach((c) => {
      const html = S.mdToHtml_(c.markdown);
      const mdTables = (c.markdown.match(/^[ \t]*\|.*\n[ \t]*\|?[ \t]*:?-{2,}/gm) || []).length;
      expect(html).toContain('<h1>');
      expect((html.match(/<table/g) || []).length).toBe(mdTables);
    });
  });
});

describe('公開リポジトリに実値を書かない（グランドルール3）', () => {
  test('リポジトリの URL とドキュメント ID をコードに持たない（スクリプトプロパティから読む）', () => {
    expect(GS).not.toMatch(/raw\.githubusercontent\.com\/(?!<OWNER>)[A-Za-z0-9-]+\//);
    expect(GS).not.toMatch(/docs\.google\.com\/document\/d\/[A-Za-z0-9_-]{20,}/);
    expect(GS).toMatch(/getProperty\('SOURCE_BASE_URL'\)/);
    expect(GS).toMatch(/getProperty\('TARGET_DOC_ID'\)/);
  });
});
