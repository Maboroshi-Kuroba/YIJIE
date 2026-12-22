import assert from 'node:assert/strict';
import { games } from '../src/games/index';
import { uno } from '../src/games/uno';
import {
  makeDeck, shuffle, canPlay, isWild, type UnoCard, type UnoColor,
} from '../src/uno-rules';
import {
  unoInit, unoPlay, unoChooseColor, unoDraw, unoCallUno, unoPlayableIdx,
  unoCanMagic, unoMagicShuffle, type UnoData,
} from '../src/games/uno';
import { unoAiStep } from '../src/uno-ai';
import { AI_LEVELS } from '../src/ai';
import type { GameState } from '../src/types';

/* 1. 牌堆 108 张组成正确 */
{
  const deck = makeDeck();
  assert.equal(deck.length, 108, '标准 UNO 应 108 张');
  for (const c of ['r', 'y', 'b', 'g']) {
    assert.equal(deck.filter(x => x.c === c).length, 25, `${c} 色应 25 张`);
  }
  assert.equal(deck.filter(x => isWild(x)).length, 8, '万能牌应 8 张');
  assert.equal(deck.filter(x => x.v === '0').length, 4, '数字 0 应 4 张');
  console.log('uno: deck 108 cards composition ok');
}

/* 2. 匹配判定 */
{
  const top: UnoCard = { c: 'r', v: '5' };
  assert.ok(canPlay({ c: 'r', v: '9' }, top, 'r'), '同色可出');
  assert.ok(canPlay({ c: 'b', v: '5' }, top, 'r'), '同数字可出');
  assert.ok(canPlay({ c: 'w', v: 'wild' }, top, 'r'), '万能牌可出');
  assert.ok(!canPlay({ c: 'b', v: '9' }, top, 'r'), '异色异数不可出');
  console.log('uno: canPlay matching ok');
}

/* 3. 开局：三家各 7 张，顶牌为数字牌 */
{
  const s = unoInit(12345);
  const d = s.data as UnoData;
  assert.deepEqual(d.hands.map(h => h.length), [7, 7, 7]);
  const top = d.discard[d.discard.length - 1];
  assert.ok(!isWild(top) && /^[0-9]$/.test(top.v), '顶牌应为数字牌');
  assert.ok(d.drawPile.length > 0);
  console.log('uno: deal 7x3 + numeric top ok');
}

/* 4. 出牌：非法牌被拒；合法牌手牌减少、轮转 */
{
  const s = unoInit(999);
  const d = s.data as UnoData;
  d.current = 0;   // 起手随机，这里强制切回玩家验证出牌流程
  const top = d.discard[d.discard.length - 1];
  // 找一张能出的牌
  const idx = d.hands[0].findIndex(c => canPlay(c, top, d.currentColor));
  assert.ok(idx >= 0, '开局玩家应有可出的牌（同色或同数字或万能）');
  const before = d.hands[0].length;
  const next = unoPlay(s, 0, idx);
  const nd = next.data as UnoData;
  if (nd.phase === 'color') {
    // 万能牌：变色后手牌减少、行动权转移
    const colored = unoChooseColor(next, 'b' as UnoColor);
    assert.equal((colored.data as UnoData).hands[0].length, before - 1);
    assert.notEqual((colored.data as UnoData).current, 0);
  } else {
    assert.equal(nd.hands[0].length, before - 1);
  }
  console.log('uno: legal play reduces hand & rotates ok');
}

/* 5. 万能牌变色：锁定颜色正确 */
{
  let s = unoInit(2024);
  const d = s.data as UnoData;
  d.current = 0;   // 起手随机，这里强制切回玩家验证出牌流程
  // 强制把一张万能牌放到玩家手牌首位
  d.hands[0][0] = { c: 'w', v: 'wild' };
  s = { ...s, data: d };
  const played = unoPlay(s, 0, 0);
  assert.equal((played.data as UnoData).phase, 'color', '打万能牌应进入变色阶段');
  const colored = unoChooseColor(played, 'g');
  assert.equal((colored.data as UnoData).currentColor, 'g', '应锁定为绿色');
  assert.equal((colored.data as UnoData).phase, 'play');
  console.log('uno: wild color lock ok');
}

/* 6. 功能牌：+2 让下家多抽 2 张并跳过 */
{
  let s = unoInit(777);
  const d = s.data as UnoData;
  d.current = 0;   // 起手随机，这里强制切回玩家验证出牌流程
  d.hands[0][0] = { c: 'r', v: 'draw2' };
  d.currentColor = 'r';   // 与强制牌同色，保证可出
  s = { ...s, data: d };
  const beforeNext = d.hands[1].length;
  const after = unoPlay(s, 0, 0);
  const nd = after.data as UnoData;
  assert.equal(nd.hands[1].length, beforeNext + 2, '下家应抽 2 张');
  assert.equal(nd.current, 2, '应跳过下家到座位 2');
  console.log('uno: +2 draws & skips ok');
}

/* 7. 抽牌：无牌可出时抽一张 */
{
  const s = unoInit(555);
  const d = s.data as UnoData;
  d.current = 0;   // 起手随机，这里强制切回玩家验证抽牌流程
  // 把玩家手牌全部换成与顶牌不同色不同数
  const top = d.discard[d.discard.length - 1];
  const badColor = ['r', 'y', 'b', 'g'].find(c => c !== top.c) as UnoColor;
  const badNum = top.v === '9' ? '1' : '9';
  d.hands[0] = [0, 1, 2, 3, 4, 5, 6].map(() => ({ c: badColor, v: badNum as UnoCard['v'] }));
  const drawn = unoDraw({ ...s, data: d }, 0);
  assert.equal((drawn.data as UnoData).hands[0].length, 8, '抽牌后手牌应 +1');
  console.log('uno: draw when unplayable ok');
}

/* 8. 喊 UNO 与胜负 */
{
  const s = unoInit(31337);
  const d = s.data as UnoData;
  d.current = 0;   // 起手随机，这里强制切回玩家验证出牌流程
  const top = d.discard[d.discard.length - 1];
  d.hands[0] = [{ c: top.c as UnoColor, v: top.v }];   // 与顶牌完全匹配，保证可出
  const called = unoCallUno({ ...s, data: d }, 0);
  assert.equal((called.data as UnoData).calledUno[0], true);
  const playable = unoPlayableIdx({ ...s, data: d }, 0);
  if (playable.length) {
    const win = unoPlay({ ...s, data: d }, 0, playable[0]);
    assert.equal(win.status, 'win0', '出完最后一张应获胜');
  }
  console.log('uno: call UNO & win ok');
}

/* 9. 六档 AI 都能走子，且状态保持合法 */
{
  for (const lv of AI_LEVELS) {
    const s = unoInit(8888);
    const next = unoAiStep(s, s.data.current, lv.id);
    assert.ok(next, `${lv.id} 应能走子`);
    const nd = next.data as UnoData;
    assert.ok(nd.hands.every(h => h.length >= 0 && h.length <= 30), `${lv.id} 手牌数异常`);
  }
  console.log('uno: all 6 AI levels produce legal moves ok');
}

/* 10. 已注册到游戏合集，具备牌类标记 */
{
  const g = games.find(x => x.id === 'uno');
  assert.ok(g, 'uno 未注册');
  assert.equal(g!.cardGame, true);
  console.log('uno: registered as card game ok');
}

/* 11. 我要洗牌（魔术假洗牌）：牌守恒、指定牌进手牌、CD、非法 perm 拒绝 */
{
  const allCards = (d: UnoData): UnoCard[] => [...d.hands.flat(), ...d.drawPile, ...d.discard];
  const key = (c: UnoCard) => `${c.c}:${c.v}`;
  const multiset = (cards: UnoCard[]) => {
    const m = new Map<string, number>();
    for (const c of cards) m.set(key(c), (m.get(key(c)) ?? 0) + 1);
    return [...m].sort().map(([k, n]) => `${k}=${n}`).join('|');
  };

  const s = unoInit(4242);
  const d0 = s.data as UnoData;
  assert.ok(unoCanMagic(d0), '开局应可用假洗牌');
  // 与 renderUnoTable / unoMagicShuffle 约定的 base 牌序一致
  const base = [...d0.hands[0], ...d0.hands[1], ...d0.hands[2], ...d0.drawPile, ...d0.discard];
  assert.equal(base.length, 108, 'base 应是整副 108 张');
  const beforeSet = multiset(allCards(d0));

  assert.equal(unoMagicShuffle(s, []), s, '空 perm 应拒绝');
  assert.equal(unoMagicShuffle(s, [0, 0, 1]), s, '长度错/重复应拒绝');
  const bad = [...Array(108).keys()]; bad[5] = 999;
  assert.equal(unoMagicShuffle(s, bad), s, '越界下标应拒绝');

  // 把 base 第 60~66 张排到最前 → 这 7 张应真的发到玩家手里
  const wanted = [60, 61, 62, 63, 64, 65, 66];
  const perm = [...wanted, ...[...Array(108).keys()].filter(i => !wanted.includes(i))];
  const next = unoMagicShuffle(s, perm);
  assert.notEqual(next, s, '合法 perm 应生效');
  const d = next.data as UnoData;
  assert.deepEqual(d.hands.map(h => h.length), [7, 7, 7], '三家仍各 7 张');
  assert.equal(
    d.hands[0].map(key).sort().join('|'),
    wanted.map(i => key(base[i])).sort().join('|'),
    '排在最前的 7 张应发给玩家',
  );
  const top = d.discard[d.discard.length - 1];
  assert.ok(!isWild(top) && /^[0-9]$/.test(top.v), '顶牌应是数字牌');
  assert.equal(d.currentColor, top.c, '有效色应跟随顶牌');
  assert.equal(d.current, 0);
  assert.equal(d.phase, 'play');
  assert.equal(allCards(d).length, 108, '整副牌守恒');
  assert.equal(multiset(allCards(d)), beforeSet, '不丢牌、不重复、不凭空造牌');
  assert.equal(d.dealSeq, 1, '应递增发牌序号以触发发牌动画');
  assert.equal(d.magicUsed, true);
  assert.equal(unoCanMagic(d), false, 'CD 应生效');
  assert.equal(unoMagicShuffle(next, perm), next, '本局第二次使用应被拒绝');

  const afterMove = { ...s, data: { ...d0, discard: [...d0.discard, d0.hands[0][0]] } };
  assert.equal(unoCanMagic(afterMove.data as UnoData), false, '出过牌后不能再假洗牌');

  const viaAction = uno.action!(s, `magic-deck:${perm.join(',')}`);
  assert.equal((viaAction.data as UnoData).magicUsed, true, 'Game.action 通道应生效');
  console.log('uno: magic shuffle ok');
}

console.log('all uno tests passed');
