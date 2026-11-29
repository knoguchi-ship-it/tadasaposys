/**
 * 本番ビルド（tools/build.js）とデプロイ事前検査（tools/deploy.js）の単体テスト — ADR-013
 */

'use strict';

const { stripDevOnly, extractApp, escapeInline, assertAscii, assertNoAstral, assertNoScriptTagInJs } = require('../../tools/build');
const { preflight, claspArgs, deploymentVersion, deployDescription } = require('../../tools/deploy');

describe('本番ビルド', () => {
  test('build:dev-only ブロックを除去し、それ以外は残す', () => {
    const html = [
      '<head>',
      '  <!-- build:dev-only:start（説明） -->',
      '  <script src="https://cdn.tailwindcss.com"></script>',
      '  <!-- build:dev-only:end -->',
      '  <link rel="preconnect" href="https://fonts.googleapis.com">',
      '</head>',
    ].join('\n');
    const out = stripDevOnly(html);
    expect(out).not.toContain('cdn.tailwindcss.com');
    expect(out).toContain('fonts.googleapis.com');
  });

  test('start/end の対応が崩れていたらビルドを止める', () => {
    expect(() => stripDevOnly('<!-- build:dev-only:start -->\n<script></script>')).toThrow('対応が崩れている');
  });

  test('build:app 目印直後の text/babel スクリプトの中身を取り出す', () => {
    const html = '<body>\n<!-- build:app -->\n<script type="text/babel" data-type="module">const a = <b/>;</script>\n</body>';
    const app = extractApp(html);
    expect(app.code).toBe('const a = <b/>;');
    expect(html.slice(app.start, app.end)).toMatch(/^<!-- build:app -->[\s\S]*<\/script>$/);
  });

  test('インライン埋め込みで </script> と <!-- を無害化する', () => {
    expect(escapeInline('x</script>y<!--z', 'script')).toBe('x<\\/script>y<\\!--z');
    expect(escapeInline('a</STYLE>b', 'style')).toBe('a<\\/style>b');
  });

  test('JS 内の <script（開始タグの形）を \\x3Cscript にし、評価結果は元の文字列と同じ（GAS の nonce 付与で壊れない）', () => {
    const src = 'e.innerHTML="<script><\\/script>";var r=/<SCRIPT/i;var t=`<script>`;';
    const out = escapeInline(src, 'script');
    expect(out).not.toMatch(/<\/?script/i);
    expect(() => assertNoScriptTagInJs(out)).not.toThrow();
    const run = (code) => { const e = {}; return new Function('e', code + 'return [e.innerHTML, r.source, t];')(e); };
    expect(run(out)).toEqual([ '<script></script>', '\\x3CSCRIPT', '<script>' ]);
    expect(run(out)[0]).toBe(run(src)[0]);
    expect(new RegExp(run(out)[1], 'i').test('<script')).toBe(true);
  });

  test('JS に <script / </script の形が残っていたらビルドを止める', () => {
    expect(() => assertNoScriptTagInJs('x="<script>"')).toThrow('<script');
    expect(() => assertNoScriptTagInJs('x="</SCRIPT>"')).toThrow('</SCRIPT');
  });

  test('インライン JS/CSS に ASCII 以外の文字が残っていたらビルドを止める（GAS 配信で壊れるため）', () => {
    expect(assertAscii('const a="\\u3042";', 'JS')).toBe('const a="\\u3042";');
    expect(() => assertAscii('const a="あ";', 'JS')).toThrow('ASCII 以外');
    expect(() => assertAscii('x="\u{1F512}"', 'JS')).toThrow('ASCII 以外');
  });

  test('HTML 部分に BMP 外の文字（絵文字）があればビルドを止める。日本語（BMP 内）は通す', () => {
    expect(assertNoAstral('<title>タダサポ ⚠</title>')).toBe('<title>タダサポ ⚠</title>');
    expect(() => assertNoAstral('<p>\n\u{1F512} 保存済み</p>')).toThrow('2 行目に BMP 外の文字');
  });

  test('本番ビルドのアプリ本体は ASCII だけになる（日本語・絵文字は \\u エスケープ）', () => {
    const { build } = require('../../tools/build');
    build();
    const html = require('fs').readFileSync(require('path').join(__dirname, '../../dist/index.html'), 'utf8');
    const open = '<script type="text/plain" id="tadasapo-app">';
    const a = html.indexOf(open);
    expect(a).toBeGreaterThan(0);
    const js = html.slice(a + open.length, html.indexOf('</script>', a));
    expect(/[^\x00-\x7f]/.test(js)).toBe(false);
    expect(js).toContain('\\u30BF\\u30C0\\u30B5\\u30DD'); // 「タダサポ」
    expect(js).toContain('\\u{1F512}'); // 🔒 は \u{...} エスケープになる（ASCII だけ）
    expect(() => assertNoAstral(html)).not.toThrow();
    expect(js).not.toMatch(/<\/?script/i); // React 同梱の "<script><\/script>" も無害化済み
    expect(js).toContain('\\x3Cscript');
    expect(() => new Function(js)).not.toThrow(); // text/plain の中身はそのまま JS として解析できる
  }, 120000);

  test('バックエンド（gas/*.js）は名前を変えずに dist/ 直下へすべてコピーされ、旧 コード.js は出ない（ADR-016）', () => {
    const fs = require('fs');
    const path = require('path');
    const { build, isDistFresh } = require('../../tools/build');
    build();
    const root = path.join(__dirname, '../..');
    const gas = fs.readdirSync(path.join(root, 'gas')).filter((f) => f.endsWith('.js')).sort();
    const dist = fs.readdirSync(path.join(root, 'dist')).filter((f) => f.endsWith('.js')).sort();
    expect(dist).toEqual(gas);
    gas.forEach((f) => expect(fs.readFileSync(path.join(root, 'dist', f), 'utf8'))
      .toBe(fs.readFileSync(path.join(root, 'gas', f), 'utf8')));
    expect(fs.existsSync(path.join(root, 'dist', 'コード.js'))).toBe(false);
    expect(isDistFresh()).toBe(true);
  }, 120000);

  test('GAS が加工する「実行される種類」のインライン script は小さな起動用だけ（アプリ本体は text/plain に入れる）', () => {
    const html = require('fs').readFileSync(require('path').join(__dirname, '../../dist/index.html'), 'utf8');
    const executable = [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
      .filter((m) => !/\bsrc=/.test(m[1] || '') && !/\btype="text\/plain"/.test(m[1] || ''));
    expect(executable.length).toBe(2); // 初期データの先行取得 + アプリ起動
    for (const m of executable) {
      expect(m[2].length).toBeLessThan(3000);
      expect(m[2]).not.toContain('`'); // テンプレート文字列を含めない（GAS の加工で壊れる）
    }
    expect(executable[1][2]).toContain('getElementById("tadasapo-app")');
    expect(executable[1][2]).toContain('(0, eval)(');
  });
});

describe('デプロイ事前検査', () => {
  const ok = {
    manifest: { webapp: { executeAs: 'USER_ACCESSING', access: 'DOMAIN' }, executionApi: { access: 'MYSELF' } },
    claspJson: { scriptId: 'dummy', rootDir: 'dist' },
    deployJson: { production: 'AKfycb' + 'x'.repeat(40) }, // 実在しないダミー（実行時に組み立てる）
    gitStatus: '',
  };

  test('すべて満たせば合格', () => {
    expect(preflight(ok)).toEqual([]);
  });

  test('Webapp 設定・executionApi・rootDir・deploymentId・未コミット変更をそれぞれ検出する', () => {
    const errs = preflight({
      manifest: { webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE' }, executionApi: { access: 'ANYONE' } },
      claspJson: { rootDir: '.' },
      deployJson: {},
      gitStatus: ' M index.html',
    });
    expect(errs).toEqual(expect.arrayContaining([
      expect.stringContaining('未コミット'),
      expect.stringContaining('USER_ACCESSING / DOMAIN'),
      expect.stringContaining('executionApi'),
      expect.stringContaining('rootDir'),
      expect.stringContaining('production'),
    ]));
  });

  test('user は省略可。指定時は英数字・_・- のみ許す（shell 経由の注入を防ぐ）', () => {
    expect(preflight({ ...ok, deployJson: { ...ok.deployJson, user: 'formbot' } })).toEqual([]);
    for (const bad of ['', 'a b', 'x&calc', 'x;rm', '"x"', 'x|y']) {
      expect(preflight({ ...ok, deployJson: { ...ok.deployJson, user: bad } }))
        .toEqual([expect.stringContaining('user')]);
    }
  });
});

describe('clasp の引数', () => {
  const id = 'AKfycb' + 'x'.repeat(40);
  test('user があれば push・deploy の両方で --user を先頭に付ける', () => {
    const dj = { production: id, user: 'formbot' };
    expect(claspArgs(dj, ['push', '--force'])).toEqual(['--user', 'formbot', 'push', '--force']);
    expect(claspArgs(dj, ['deploy', '-i', id, '-d', 'v1'])).toEqual(['--user', 'formbot', 'deploy', '-i', id, '-d', 'v1']);
  });
  test('user がなければ既定アカウント（引数はそのまま）', () => {
    expect(claspArgs({ production: id }, ['push', '--force'])).toEqual(['push', '--force']);
  });
  test('空白・シェル記号を含む引数は拒否する（Windows で引数が分割され clasp deploy が空振りした事故の再発防止）', () => {
    expect(() => claspArgs({ production: id }, ['deploy', '-i', id, '-d', 'v1.14.0 ee55635'])).toThrow();
    expect(() => claspArgs({ production: id }, ['deploy', '-d', 'v1&calc'])).toThrow();
    expect(claspArgs({ production: id }, ['deploy', '-i', id, '-d', 'v1.14.0-ee55635'])).toEqual(['deploy', '-i', id, '-d', 'v1.14.0-ee55635']);
  });
});

describe('デプロイの説明文', () => {
  test('実際に使う説明文が clasp 引数の検査を通る（空白を含まない）', () => {
    const id = 'AKfycb' + 'x'.repeat(40);
    const d = deployDescription('1.14.0', 'dcc25e0');
    expect(d).toBe('v1.14.0-dcc25e0');
    expect(() => claspArgs({ production: id, user: 'formbot' }, ['deploy', '-i', id, '-d', d])).not.toThrow();
  });
});

describe('デプロイ事後検査（clasp deployments の版番号）', () => {
  const id = 'AKfycb' + 'x'.repeat(40);
  const other = 'AKfycb' + 'y'.repeat(40);
  const out = ['Found 3 deployments.', `- ${other} @HEAD `, `- ${other} @166 - test`, `- ${id} @159 - v1.12.13`].join('\n');
  test('固定 deploymentId の行から @nn を読む', () => {
    expect(deploymentVersion(out, id)).toBe(159);
  });
  test('見つからなければ null（成功扱いにしない）', () => {
    expect(deploymentVersion(out, 'AKfycb' + 'z'.repeat(40))).toBeNull();
    expect(deploymentVersion('', id)).toBeNull();
  });
});
