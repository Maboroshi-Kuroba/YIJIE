/**
 * 发牌演出专项回归：发牌顺序必须接真实牌局状态
 *  - 按「家」批量发：先给第一家连续发满 x 张，再给下一家
 *  - 已出局座位（手牌 0 张）不发牌
 *  - 起手座位用真实行动者，不再固定/随机从玩家开始
 *  - 方向按座位真实轮转：斗地主/UNO 递增，掼蛋/酒馆递减
 */
import assert from 'node:assert/strict';
import { dealSequence, dealDeckPlan } from '../src/table-scene';

// 1. 斗地主三人：起手=1，顺时针递增，每家 2 张 → 1、1、2、2、0、0
{
  const seq = dealSequence([2, 2, 2], 1, true);
  assert.deepEqual(seq, [1, 1, 2, 2, 0, 0], '顺时针从座位 1 起，按家连续发 2 张');
}

// 2. UNO 三人：起手=2（非玩家），顺时针递增
{
  const seq = dealSequence([1, 1, 1], 2, true);
  assert.deepEqual(seq, [2, 0, 1], '从座位 2 起，顺序 2→0→1');
}

// 3. 掼蛋四人：起手=0，逆时针递减 0→3→2→1
{
  const seq = dealSequence([1, 1, 1, 1], 0, false);
  assert.deepEqual(seq, [0, 3, 2, 1], '掼蛋逆时针 0→3→2→1');
}

// 3b. 掼蛋真实手牌 27 张但画面每家发 12 张：按家连续 12 张
{
  const seq = dealSequence([27, 27, 27, 27], 0, false);
  assert.deepEqual(seq.slice(0, 12), Array(12).fill(0), '先给第一家连续发满前 12 张');
  assert.deepEqual(seq.slice(12, 24), Array(12).fill(3), '再给第二家连续发满 12 张');
}

// 4. 双面酒馆四人：起手=2，逆时针递减 2→1→0→3
{
  const seq = dealSequence([1, 1, 1, 1], 2, false);
  assert.deepEqual(seq, [2, 1, 0, 3], '酒馆逆时针从座位 2 起');
}

// 5. 双面酒馆有人出局：座位 1、3 手牌为 0，一律不发牌
{
  const seq = dealSequence([5, 0, 5, 0], 0, false);
  assert.equal(seq.length, 10, '只按存活两家的 10 张发牌');
  assert.ok(!seq.includes(1) && !seq.includes(3), '出局座位 1、3 绝不发牌');
  // 逆时针 0→(3跳过)→2：先给座位 0 连续 5 张，再给座位 2 连续 5 张
  assert.deepEqual(seq.slice(0, 5), Array(5).fill(0), '座位 0 连续 5 张');
  assert.deepEqual(seq.slice(5), Array(5).fill(2), '座位 2 连续 5 张');
}

// 6. 全部座位都有牌时张数守恒；超过 12 张的画面压缩上限
{
  assert.equal(dealSequence([7, 7, 7], 0, true).length, 21, '每人 7 张共 21');
  assert.equal(dealSequence([27, 27, 27, 27], 0, false).length, 48, '画面每家最多演 12 张');
  assert.deepEqual(dealSequence([0, 0, 0, 0], 0, true), [], '全员出局不发牌');
}

// 7. 起手座位为负或超界时归一到合法座位
{
  assert.deepEqual(dealSequence([1, 1, 1], -1, true), [2, 0, 1], '-1 归一到座位 2');
  assert.deepEqual(dealSequence([1, 1, 1], 4, true), [1, 2, 0], '4 归一到座位 1');
}

// 8. 牌堆递减守恒：画面发牌张数受 12 张上限压缩时，牌堆数字仍按真实张数扣减
{
  // 斗地主：54 = 51 手牌（画面 36 张）+ 3 张底牌落位
  const dd = dealDeckPlan({ dealt: dealSequence([17, 17, 17], 0, true).length, deckTotal: 54, deckLeft: 3 });
  assert.equal(dd.deckTotal, 54);
  assert.equal(dd.counts[0], 54 - Math.round(51 / 36), '第一张飞出后按真实比例扣减');
  assert.equal(dd.counts[dd.counts.length - 1], 3, '发完手牌时牌堆只剩 3 张底牌');
  assert.equal(dd.deckLeft, 3);
  assert.ok(dd.counts.every((v, i) => i === 0 || v <= dd.counts[i - 1]), '牌堆张数只能递减');

  // 掼蛋：108 张全部发完，最终归零
  const gd = dealDeckPlan({ dealt: dealSequence([27, 27, 27, 27], 0, false).length, deckTotal: 108, deckLeft: 0 });
  assert.equal(gd.counts[gd.counts.length - 1], 0, '掼蛋发完牌堆清零');
  assert.equal(gd.deckLeft, 0);

  // UNO：108 = 21 手牌 + 1 顶牌 + 86 抽牌堆
  const uno = dealDeckPlan({ dealt: 21, deckTotal: 108, deckLeft: 86, flip: 1 });
  assert.equal(uno.counts[0], 107, '第一张飞出后 107');
  assert.equal(uno.counts[20], 87, '21 张手牌发完剩 87（含顶牌）');
  assert.equal(uno.flip, 1);
  assert.equal(uno.deckLeft, 86, '翻开顶牌后抽牌堆 86');
  assert.ok(uno.flipAt > 1680 + 21 * 105, '翻牌在全部手牌发完之后（慢速发牌）');
  assert.ok(uno.duration > 4500, `发牌总时长应足够看清：${uno.duration}`);
  assert.ok(uno.settleAt > uno.flipAt, '剩余牌堆在翻牌之后落位');

  // 双面酒馆：46 = 20 手牌 + 1 主题牌 + 25 牌堆
  const tv = dealDeckPlan({ dealt: 20, deckTotal: 46, deckLeft: 25, flip: 1 });
  assert.equal(tv.counts[19], 26, '20 张发完剩 26（含主题牌）');
  assert.equal(tv.deckLeft, 25, '翻主题牌后牌堆 25');
}

console.log('deal: ALL OK');
