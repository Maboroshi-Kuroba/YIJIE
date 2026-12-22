/** 实时 3D 角色配置回归：19 个角色都要有独立人设参数，双人设不能撞色。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CHAR_LOOKS, syncPersona3d } from '../src/character-3d';

const root = path.resolve(import.meta.dirname, '..');
assert.equal(typeof syncPersona3d, 'function', '角色资料卡必须走实时 3D 渲染');
assert.equal(fs.existsSync(path.join(root, 'assets/ai-3d')), false, '不应打包预渲染 3D 图片目录');
for (const dir of ['src', '.']) {
  const names = fs.readdirSync(path.join(root, dir));
  for (const name of names) {
    const full = path.join(root, dir, name);
    if (!fs.statSync(full).isFile()) continue;
    if (!/\.(ts|html|css)$/.test(name)) continue;
    assert.equal(fs.readFileSync(full, 'utf8').includes('.webp'), false, `${path.join(dir, name)} 不应引用 3D 图片`);
  }
}
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.ok(/<div[^>]+id="persona-avatar"/.test(html), '角色头像占位必须是 3D 画布容器而非 img');

const ids = Object.keys(CHAR_LOOKS);
assert.equal(ids.length, 19, '19 个角色都要有 3D 建模参数');

for (const id of ids) {
  const l = CHAR_LOOKS[id];
  assert.ok(l.skin && l.hair && l.coat && l.trousers && l.shirt, `${id}: 基础配色齐全`);
  assert.ok(l.hairStyle, `${id}: 发型已定义`);
}

const combos = ids.map(id => {
  const l = CHAR_LOOKS[id];
  return [l.skin, l.hair, l.coat, l.trousers, l.shirt, l.accent, l.hairStyle].join('|');
});
assert.equal(new Set(combos).size, 19, '19 个角色的配色/发型组合不能重复');

assert.equal(CHAR_LOOKS.tavern.mechHalf, true, '双面人保留半机械义体');
assert.equal(CHAR_LOOKS.tavern.hat, 'police', '双面人戴执法帽');
assert.equal(CHAR_LOOKS.uno.rainbow, true, '彩彩保留彩虹挑染');
assert.equal(CHAR_LOOKS.doudizhu.prop, 'cards', '王发财持牌');

console.log('character-3d: ALL OK');
