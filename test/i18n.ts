/** 三语 i18n 回归：词条完整、19 款游戏三语元数据齐全、HTML data-i18n 键有对应词条。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LOCALES, LOCALE_LABEL, setLocale, t, gameText, trDynamic } from '../src/i18n';
import { GAME_TEXT } from '../src/i18n-games';
import { games } from '../src/games/index';

const root = path.resolve(import.meta.dirname, '..');
assert.deepEqual(LOCALES, ['zh', 'en', 'ja']);
assert.deepEqual(LOCALE_LABEL, { zh: '中文', en: 'EN', ja: '日本語' });

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const keys = [...html.matchAll(/data-i18n(?:-title|-aria|-placeholder)?="([^"]+)"/g)].map(m => m[1]);
assert.ok(keys.length > 50, `HTML 国际化词条过少：${keys.length}`);
for (const key of new Set(keys)) {
  assert.notEqual(t(key), key, `index.html 的 ${key} 缺少中文词条`);
}

// 19 款游戏都要有中英日名称、简介与等长规则
for (const g of games) {
  const entry = GAME_TEXT[g.id];
  assert.ok(entry, `${g.id}: 缺少三语词条`);
  for (const loc of ['en', 'ja'] as const) {
    const info = entry[loc];
    assert.ok(info.name && info.desc, `${g.id}/${loc}: 名称或简介为空`);
    assert.equal(info.rules.length, g.rules.length, `${g.id}/${loc}: 规则条数不一致`);
    assert.ok(info.rules.every(r => r.length > 5), `${g.id}/${loc}: 规则过短`);
    assert.equal(entry[loc].name, info.name);
  }
}

// 可见署名统一用「コードマスター / Code Master」，不出现旧名
for (const loc of LOCALES) {
  setLocale(loc);
  assert.ok(!/marco/i.test(t('app.kicker')), `${loc}: 主页标语仍含旧署名`);
}
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
assert.equal(pkg.author.name, 'コードマスター');
assert.ok(pkg.build.copyright.includes('コードマスター') && !/marco/i.test(pkg.build.copyright));
const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
assert.ok(license.includes('コードマスター') && !/marco/i.test(license));
for (const f of ['README.md', 'README.en.md', 'README.ja.md']) {
  const text = fs.readFileSync(path.join(root, f), 'utf8');
  assert.ok(text.includes('© 2026 コードマスター'), `${f}: 版权署名未统一`);
  const creditLine = text.split('\n').find(l => l.includes('© 2026'))!;
  assert.ok(!/marco/i.test(creditLine), `${f}: 版权署名仍含旧名`);
}

setLocale('zh');
assert.equal(t('top.home'), '主页');
assert.equal(trDynamic('出牌'), '出牌');
setLocale('en');
assert.equal(t('top.home'), 'Home');
assert.equal(trDynamic('出牌'), 'Play');
setLocale('ja');
assert.equal(t('top.home'), 'ホーム');
assert.equal(trDynamic('出牌'), '出す');

console.log('i18n: ALL OK');
