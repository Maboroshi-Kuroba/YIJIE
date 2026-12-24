/**
 * 自动更新纯逻辑回归：版本比较、清单解析、更新源 / 文件地址解析、按运行形态选包。
 */
import assert from 'node:assert/strict';
import {
  compareVersions, parseManifest, pickUpdateFile, resolveAsset, resolveFeed, safeFileName, DEFAULT_FEED,
  assertTrustedUrl, isCosHost, isGiteeHost, normalizeCosFeed, normalizeCnFeed, updateSources,
} from '../src/update-core';

// 1. 版本比较
{
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('1.0.1', '1.0.0'), 1);
  assert.equal(compareVersions('1.0.0', '1.0.1'), -1);
  assert.equal(compareVersions('v1.2.0', '1.2'), 0);
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(compareVersions('2.0', '10.0'), -1);
  assert.equal(compareVersions('1.1.0-beta.1', '1.1.0'), 0, '只看数字段');
  assert.equal(compareVersions('1.2.3', '1.2.3.1'), -1);
  assert.equal(compareVersions('1.2.3.0', '1.2.3'), 0);
}

// 2. 更新源解析
{
  const httpDir = resolveFeed('https://example.com/chess');
  assert.equal(httpDir?.kind, 'http');
  assert.equal(httpDir?.manifestUrl, 'https://example.com/chess/latest.json');
  assert.equal(httpDir?.base, 'https://example.com/chess/');

  const httpSlash = resolveFeed('https://example.com/chess/');
  assert.equal(httpSlash?.manifestUrl, 'https://example.com/chess/latest.json');

  const httpJson = resolveFeed('https://example.com/u/latest.json?t=1');
  assert.equal(httpJson?.kind, 'http');
  assert.equal(httpJson?.manifestUrl, 'https://example.com/u/latest.json?t=1');
  assert.equal(httpJson?.base, 'https://example.com/u/');

  const localDir = resolveFeed('F:\\chess\\installers\\');
  assert.equal(localDir?.kind, 'local');
  assert.equal(localDir?.manifestUrl, 'F:/chess/installers/latest.json');
  assert.equal(localDir?.base, 'F:/chess/installers/');

  const localJson = resolveFeed('D:/upd/latest.json');
  assert.equal(localJson?.kind, 'local');
  assert.equal(localJson?.manifestUrl, 'D:/upd/latest.json');
  assert.equal(localJson?.base, 'D:/upd/');

  const fileUrl = resolveFeed('file:///D:/upd/latest.json');
  assert.equal(fileUrl?.kind, 'local');
  assert.equal(fileUrl?.manifestUrl.replace(/\\/g, '/'), 'D:/upd/latest.json');

  assert.equal(resolveFeed(''), null);
  assert.equal(resolveFeed('   '), null);
  assert.equal(DEFAULT_FEED, 'https://raw.githubusercontent.com/Maboroshi-Kuroba/YIJIE/main/latest.json');
}

// 2b. 更新源锁定 GitHub 官方域
{
  assertTrustedUrl(DEFAULT_FEED);
  assertTrustedUrl('https://github.com/Maboroshi-Kuroba/YIJIE/releases/download/v1.2.3/YIJIE-1.2.3-Setup.exe');
  assertTrustedUrl('https://release-assets.githubusercontent.com/github-production-release-asset/123');
  for (const bad of [
    'http://raw.githubusercontent.com/Maboroshi-Kuroba/YIJIE/main/latest.json',
    'https://evil.example.com/latest.json',
    'https://github.com.evil.example.com/x.exe',
    'file:///D:/upd/latest.json',
    'F:/chess/installers/latest.json',
  ]) {
    assert.throws(() => assertTrustedUrl(bad), `必须拒绝非官方更新地址：${bad}`);
  }
}

// 2c. 国内 COS 直连源与多源回退
{
  const host = 'yijie-1250000000.cos.ap-guangzhou.myqcloud.com';
  const cosFeed = `https://${host}/updates/latest.json`;
  assert.equal(isCosHost(host), true);
  assert.equal(isCosHost('myqcloud.com.evil.example.com'), false);
  assert.equal(isCosHost('https://raw.githubusercontent.com'), false);
  assert.equal(normalizeCosFeed(`${host}/updates`), cosFeed);
  assert.equal(normalizeCosFeed(`https://${host}/updates/latest.json?t=1`), cosFeed);
  assert.equal(normalizeCosFeed(host), `https://${host}/latest.json`);
  assert.equal(normalizeCosFeed('https://evil.example.com/latest.json'), null);
  assert.equal(normalizeCosFeed('http://evil.example.com'), null);

  assert.throws(() => assertTrustedUrl(cosFeed), '默认只放行 GitHub 官方域');
  assert.doesNotThrow(() => assertTrustedUrl(cosFeed, new Set([host])));
  assert.doesNotThrow(() => assertTrustedUrl(`${cosFeed.replace('/updates/latest.json', '')}/YIJIE-1.2.7-Setup.exe`, host));
  assert.throws(() => assertTrustedUrl('https://evil.example.com/a.exe', new Set([host])));
  assert.throws(() => assertTrustedUrl(cosFeed, new Set(['evil.example.com'])));

  const sources = updateSources(`${host}/updates`, '');
  assert.equal(sources.length, 2);
  assert.equal(sources[0].manifestUrl, cosFeed);
  assert.equal(sources[1].manifestUrl, DEFAULT_FEED);
  assert.equal(updateSources('', '').length, 1, '没有配置 COS 时仍可回退 GitHub');
  assert.equal(updateSources(`${host}/updates`, cosFeed).length, 2, '相同 COS 源去重');
  assert.equal(updateSources('https://evil.example.com/u', '')[0].manifestUrl, DEFAULT_FEED, '非法配置被忽略');
}

// 2d. Gitee 发行版国内直连源（免费、匿名、无流量费）与分卷 CDN 白名单
{
  const giteeFeed = 'https://gitee.com/Maboroshi-Kuroba/yijie/releases/download/latest/latest.json';
  assert.equal(isGiteeHost('gitee.com'), true);
  assert.equal(isGiteeHost('foruda.gitee.com'), true);
  assert.equal(isGiteeHost('gitee.com.evil.example.com'), false);
  assert.equal(normalizeCnFeed('gitee.com/Maboroshi-Kuroba/yijie'), giteeFeed);
  assert.equal(normalizeCnFeed('https://gitee.com/Maboroshi-Kuroba/yijie/releases/download/v1.2.6/latest.json?t=1'),
    'https://gitee.com/Maboroshi-Kuroba/yijie/releases/download/v1.2.6/latest.json');
  assert.equal(normalizeCnFeed('https://gitee.com/onlyowner'), null);
  assert.equal(normalizeCnFeed('https://evil.example.com/a/b'), null);

  assert.throws(() => assertTrustedUrl(giteeFeed), '默认只放行 GitHub 官方域');
  assert.doesNotThrow(() => assertTrustedUrl(giteeFeed, new Set(['gitee.com'])));
  // Gitee 附件会 302 到 foruda.gitee.com 等自家 CDN
  assert.doesNotThrow(() => assertTrustedUrl('https://foruda.gitee.com/attach_file/123/YIJIE-1.2.6-Setup.exe.001', 'gitee.com'));
  assert.throws(() => assertTrustedUrl('https://foruda.gitee.com.evil.com/a.exe', 'gitee.com'));
  assert.throws(() => assertTrustedUrl('https://evil.example.com/a.exe', 'gitee.com'));
  assert.throws(() => assertTrustedUrl(giteeFeed, 'raw.githubusercontent.com'), '不能拿 GitHub 主机放宽第三方地址');

  const sources = updateSources('gitee.com/Maboroshi-Kuroba/yijie', '');
  assert.equal(sources.length, 2);
  assert.equal(sources[0].manifestUrl, giteeFeed);
  assert.equal(sources[0].base, 'https://gitee.com/Maboroshi-Kuroba/yijie/releases/download/latest/');
  assert.equal(sources[1].manifestUrl, DEFAULT_FEED);
  assert.equal(updateSources('gitee.com/Maboroshi-Kuroba/yijie', giteeFeed).length, 2, '相同 Gitee 源去重');
  assert.equal(resolveAsset(sources[0].base, 'http', 'YIJIE-1.2.6-Setup.exe.001').url,
    'https://gitee.com/Maboroshi-Kuroba/yijie/releases/download/latest/YIJIE-1.2.6-Setup.exe.001');
}

// 3. 清单解析
{
  const m = parseManifest(JSON.stringify({
    version: 'v1.2.0',
    notes: '修了点小问题',
    pubDate: '2026-12-21',
    files: {
      setup: { url: 'ChessCollection-1.2.0-Setup.exe', size: 123, sha256: 'A'.repeat(64) },
      portable: 'ChessCollection-1.2.0-Portable.exe',
    },
  }));
  assert.equal(m.version, '1.2.0');
  assert.equal(m.notes, '修了点小问题');
  assert.equal(m.pubDate, '2026-12-21');
  assert.equal(m.files.setup?.url, 'ChessCollection-1.2.0-Setup.exe');
  assert.equal(m.files.setup?.size, 123);
  assert.equal(m.files.setup?.sha256, 'a'.repeat(64));
  assert.equal(m.files.portable?.url, 'ChessCollection-1.2.0-Portable.exe');
  assert.equal(m.files.portable?.size, undefined);

  // 非法 sha 直接丢弃，不参与校验
  const badSha = parseManifest(JSON.stringify({ version: '1.0.1', files: { setup: { url: 'a.exe', sha256: 'xyz' } } }));
  assert.equal(badSha.files.setup?.sha256, undefined);

  // Gitee 分卷清单：url 为首卷，parts 按序合并后校验完整 exe 的 size 与 sha256
  const multi = parseManifest(JSON.stringify({
    version: '1.2.6',
    files: {
      setup: {
        url: 'YIJIE-1.2.6-Setup.exe.001',
        parts: ['YIJIE-1.2.6-Setup.exe.001', 'YIJIE-1.2.6-Setup.exe.002'],
        size: 135011339, sha256: 'b'.repeat(64),
      },
    },
  }));
  assert.deepEqual(multi.files.setup?.parts, ['YIJIE-1.2.6-Setup.exe.001', 'YIJIE-1.2.6-Setup.exe.002']);
  assert.equal(multi.files.setup?.size, 135011339);
  assert.equal(multi.files.setup?.sha256, 'b'.repeat(64));
  assert.equal(parseManifest(JSON.stringify({ version: '1.0.0', files: { setup: { url: 'a.exe', parts: ['a.001'] } } })).files.setup?.parts,
    undefined, '只有一卷时按单文件下载');

  assert.equal(parseManifest('{"version":"1.0.0"}').notes, '');
  assert.throws(() => parseManifest('not json'));
  assert.throws(() => parseManifest('[]'));
  assert.throws(() => parseManifest('{"version":"abc"}'));
  assert.throws(() => parseManifest('{}'));
}

// 4. 相对 / 绝对文件地址解析
{
  const locDir = resolveFeed('F:/chess/installers')!;
  const a1 = resolveAsset(locDir.base, locDir.kind, 'ChessCollection-1.2.0-Setup.exe');
  assert.deepEqual(a1, { kind: 'local', url: 'F:/chess/installers/ChessCollection-1.2.0-Setup.exe' });

  const a2 = resolveAsset(locDir.base, locDir.kind, 'D:/other/x.exe');
  assert.equal(a2.url, 'D:/other/x.exe');

  const a3 = resolveAsset(locDir.base, locDir.kind, 'sub/y.exe');
  assert.equal(a3.url, 'F:/chess/installers/sub/y.exe');

  const locHttp = resolveFeed('https://cdn.example.com/upd/')!;
  const b1 = resolveAsset(locHttp.base, locHttp.kind, 'ChessCollection-1.2.0-Setup.exe');
  assert.deepEqual(b1, { kind: 'http', url: 'https://cdn.example.com/upd/ChessCollection-1.2.0-Setup.exe' });
  const b2 = resolveAsset(locHttp.base, locHttp.kind, 'https://other.example.com/x.exe');
  assert.equal(b2.kind, 'http');
  assert.equal(b2.url, 'https://other.example.com/x.exe');
  const b3 = resolveAsset(locHttp.base, locHttp.kind, '../alt/x.exe');
  assert.equal(b3.url, 'https://cdn.example.com/alt/x.exe');
}

// 5. 按运行形态选包与文件名清洗
{
  const m = parseManifest(JSON.stringify({
    version: '1.2.0',
    files: { setup: 'S.exe', portable: 'P.exe' },
  }));
  assert.equal(pickUpdateFile(m, 'installed')?.url, 'S.exe');
  assert.equal(pickUpdateFile(m, 'portable')?.url, 'P.exe');
  assert.equal(pickUpdateFile(m, 'dev')?.url, 'S.exe');

  const onlySetup = parseManifest(JSON.stringify({ version: '1.2.0', files: { setup: 'S.exe' } }));
  assert.equal(pickUpdateFile(onlySetup, 'portable'), undefined);

  assert.equal(safeFileName('F:/chess/installers/ChessCollection-1.2.0-Setup.exe', 'x.exe'), 'ChessCollection-1.2.0-Setup.exe');
  assert.equal(safeFileName('https://a.com/d/f.exe?token=1#x', 'x.exe'), 'f.exe');
  assert.equal(safeFileName('', 'fallback.exe'), 'fallback.exe');
  assert.equal(safeFileName('https://a.com/', 'fallback.exe'), 'fallback.exe');
  assert.equal(safeFileName('https://a.com', 'fallback.exe'), 'fallback.exe');
  assert.equal(safeFileName('a/b/c:bad*.exe', 'fallback.exe'), 'c_bad_.exe');
}

console.log('update: ALL OK');
