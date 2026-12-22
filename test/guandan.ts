import assert from 'node:assert/strict';
import { games } from '../src/games/index';
import {
  type GCard, parseGCombo, compareG, candidateCombos, shuffledDeck,
  levelRank, levelLabel, isWild, isLevel, sortHand, TYPE_NAME, LEVEL_A, power,
} from '../src/guandan-rules';
import {
  gdInit, gdPlay, gdPass, gdHint, gdToggleSelect, gdReturn, teamOf, partnerOf,
  gdSettleRound, gdRunTributes, passesToClose as gdPassesToClose,
  activeCount as gdActiveCount, gdTidy, type GdData, guandan,
} from '../src/games/guandan';
import type { GameState } from '../src/types';
import { gdAiStep } from '../src/guandan-ai';

let seq = 0;
const c = (rank: number, suit = 0): GCard => ({ id: `t${seq++}`, rank, suit });
const L2 = 0;   // 打2, 级牌 rank=15
const L3 = 1;   // 打3, 级牌 rank=3

// 1. 级别映射
assert.equal(levelRank(0), 15, '打2时级牌是 2');
assert.equal(levelRank(1), 3, '打3时级牌是 3');
assert.equal(levelLabel(12), 'A', '12 级打到 A');
console.log('guandan: level mapping ok');

// 2. 基础牌型识别
assert.equal(TYPE_NAME[parseGCombo([c(15)], L2)!.type], '单张');
assert.equal(TYPE_NAME[parseGCombo([c(9), c(9)], L2)!.type], '对子');
assert.equal(TYPE_NAME[parseGCombo([c(9), c(9), c(9)], L2)!.type], '三张');
assert.equal(TYPE_NAME[parseGCombo([c(9), c(9), c(9), c(5), c(5)], L2)!.type], '三带二');
assert.equal(TYPE_NAME[parseGCombo([c(4, 0), c(5, 1), c(6, 2), c(7, 0), c(8, 1)], L2)!.type], '顺子');
assert.equal(TYPE_NAME[parseGCombo([c(4, 0), c(5, 0), c(6, 0), c(7, 0), c(8, 0)], L2)!.type], '同花顺');
assert.equal(TYPE_NAME[parseGCombo([c(3), c(3, 2), c(3, 3), c(4), c(4, 2), c(4, 3)], L2)!.type], '钢板');
assert.equal(TYPE_NAME[parseGCombo([c(3), c(3), c(4), c(4), c(5), c(5)], L2)!.type], '连对');
assert.equal(TYPE_NAME[parseGCombo([c(9), c(9), c(9), c(9)], L2)!.type], '炸弹');
assert.equal(TYPE_NAME[parseGCombo([c(16), c(16), c(17), c(17)], L2)!.type], '王炸');
console.log('guandan: basic combos ok');

// 3. 红桃级牌百搭
assert.equal(isWild(c(3, 1), L3), true, '红桃3在打3时是百搭');
assert.equal(isWild(c(3, 0), L3), false, '黑桃3不是百搭');
assert.equal(TYPE_NAME[parseGCombo([c(9), c(9), c(9), c(3, 1)], L3)!.type], '炸弹', '百搭补成炸弹');
assert.equal(TYPE_NAME[parseGCombo([c(4, 0), c(5, 1), c(6, 2), c(7, 0), c(3, 1)], L3)!.type], '顺子', '百搭补顺子（杂色）');
console.log('guandan: wild card ok');

// 3b. 手牌排序：点数左大右小不变；同点数按 ♠ ♥ ♣ ♦ 从左到右
{
  const hand = sortHand([c(9, 3), c(11, 0), c(9, 0), c(9, 2), c(9, 1)], L2);
  assert.deepEqual(hand.map(x => x.rank), [11, 9, 9, 9, 9], '点数方向：J 在 9 左边（左大右小）');
  assert.deepEqual(hand.slice(1).map(x => x.suit), [0, 1, 2, 3], '同点数 9 的花色从左到右 ♠ ♥ ♣ ♦');
}
console.log('guandan: sortHand suit order ♠♥♣♦ ok');

// 4. 比较大小：炸弹压普通、王炸最大、同级比点数
const pair9 = parseGCombo([c(9), c(9)], L2)!;
const pair10 = parseGCombo([c(10), c(10)], L2)!;
const bomb = parseGCombo([c(5), c(5), c(5), c(5)], L2)!;
const rocket = parseGCombo([c(16), c(16), c(17), c(17)], L2)!;
assert.ok(compareG(pair10, pair9) > 0);
assert.ok(compareG(bomb, pair10) > 0, '炸弹压对子');
assert.ok(compareG(rocket, bomb) > 0, '王炸压炸弹');
assert.equal(compareG(pair9, parseGCombo([c(9, 1), c(9, 2)], L2)!), 0, '同级对子同强');
console.log('guandan: comparison ok');

// 4b. 级牌规则：2 只在「打2」时是级牌，平时是全场最小牌
{
  const pairA2 = parseGCombo([c(14, 0), c(14, 2)], L2)!;     // 打2：对 A
  const pairTwo2 = parseGCombo([c(15, 0), c(15, 2)], L2)!;   // 打2：对 2（级牌）
  assert.equal(power(c(15), L2), 15.5, '打2时 2 是级牌');
  assert.ok(compareG(pairTwo2, pairA2) > 0, '打2时对2压对A是级牌规则，不是 bug');

  const pairA3 = parseGCombo([c(14, 0), c(14, 2)], L3)!;
  const pairTwo3 = parseGCombo([c(15, 0), c(15, 2)], L3)!;
  assert.equal(power(c(15), L3), 2, '打3时 2 是最小牌');
  assert.ok(compareG(pairTwo3, pairA3) < 0, '打3时对2压不过对A');
  assert.ok(compareG(pairA3, pairTwo3) > 0, '打3时对A能压对2');

  const L4 = 2;   // 打4，级牌是 4
  assert.equal(levelLabel(L4), '4');
  assert.ok(power(c(15), L4) < power(c(3), L4), '打4时 2 比 3 还小');
  assert.ok(power(c(3), L4) < power(c(4), L4), '打4时 4 是级牌比 3 大');
  console.log('guandan: 2 is weak unless it is the level card ok');
}

// 4c. 实战：打2时对2压对A会解释级牌；打3时同一步应被拒绝
{
  const base = gdInit(7);
  const mk = (level: number) => {
    const d = structuredClone(base.data as GdData);
    d.level = level;
    d.phase = 'play'; d.current = 0;
    d.last = parseGCombo([c(14, 0), c(14, 2)], level)!;   // 上家出对 A
    d.lastSeat = 3; d.passCount = 0; d.selected = [];
    d.hands[0] = [c(15, 0), c(15, 2), ...d.hands[0]];     // 手里两张 2
    return { ...base, data: d };
  };
  const win2 = gdPlay(mk(L2), 0, [0, 1]);
  assert.match(win2.message, /对子/);
  assert.match(win2.message, /2是级牌，比 A 大/, '打2压A时要点明是级牌规则');
  const lose3 = gdPlay(mk(L3), 0, [0, 1]);
  assert.match(lose3.message, /压不过上一手/, '打3时2不是级牌，对2压不过对A');
  console.log('guandan: level-card explanation & rejection ok');
}

// 5. 发牌：108 张四家各 27
let s = gdInit(42);
const d = s.data as GdData;
assert.equal(d.hands.reduce((n, h) => n + h.length, 0), 108);
assert.deepEqual(d.hands.map(h => h.length), [27, 27, 27, 27]);
assert.equal(new Set(d.hands.flat().map(x => x.id)).size, 108, '无重复牌');
console.log('guandan: deal 108/4x27 ok');

// 6. 搭档与座位
assert.equal(partnerOf(0), 2, '0的对家是2');
assert.equal(partnerOf(1), 3);
assert.equal(teamOf(0), teamOf(2), '对家同队');
assert.notEqual(teamOf(0), teamOf(1));
console.log('guandan: team/partner ok');

// 7. 出牌与压牌流程
{
  const d2 = structuredClone(d);
  d2.phase = 'play'; d2.current = 0; d2.last = null;
  let st: typeof s = { ...s, data: d2 };
  // 找一个单张出
  const before = d2.hands[0].length;
  st = gdPlay(st, 0, [0]);
  assert.equal((st.data as GdData).hands[0].length, before - 1, '出牌后少一张');
  assert.equal((st.data as GdData).current, 3, '轮到东家(逆时针)');
  // 东家不出 → 到对家
  st = gdPass(st, 3);
  assert.equal((st.data as GdData).current, 2);
  console.log('guandan: play/pass rotation ok');
}

// 7b. 收轮人次数 = 剩余未获胜人数 − 1（不是固定两家不出）
{
  const base = gdInit(2026);
  const nxt = (n: number) => (n + 3) % 4;   // 0→3→2→1→0
  const runPasses = (finished: number[]) => {
    const d = structuredClone(base.data as GdData);
    d.phase = 'play';
    d.finishOrder = [...finished];
    d.last = parseGCombo([c(9)], d.level)!;      // 上一手：出牌者(0)出的单张
    d.lastSeat = 0;
    d.passCount = 0;
    d.selected = [];
    d.plays = [];
    let cur = nxt(0);
    while (finished.includes(cur)) cur = nxt(cur);
    d.current = cur;
    const need = gdPassesToClose(d);
    assert.equal(gdActiveCount(d), 4 - finished.length);
    assert.equal(need, 4 - finished.length - 1, '应为剩余未获胜人数 − 1');
    let st: GameState = { ...base, data: d, status: 'playing' };
    for (let k = 0; k < need; k++) {
      const seat = (st.data as GdData).current;
      st = gdPass(st, seat);
      const dd = st.data as GdData;
      assert.ok(!finished.includes(seat), '已出完牌的人不该再行动');
      if (k < need - 1) {
        assert.ok(dd.last, `只 ${k + 1} 家不出时不能收轮（还剩 ${4 - finished.length} 人）`);
        assert.notEqual(dd.current, 0, '不该提前把出牌权还给上一出牌者');
      }
    }
    const dd = st.data as GdData;
    assert.equal(dd.last, null, `${need} 家接不上后应收轮`);
    assert.equal(dd.passCount, 0);
    assert.equal(dd.current, 0, '出牌权还给上一出牌者');
    assert.match(st.message, /家接不上/);
    console.log(`guandan: ${4 - finished.length} 人在场 → ${need} 家不出才收轮 ok`);
    return st;
  };
  runPasses([]);       // 四人都在场：A 出天王炸，B/C/D 都不出，A 继续出
  runPasses([3]);      // 东家头游，剩 3 人：只需 2 家不出
  runPasses([3, 2]);   // 头游二游已定，剩 2 人：1 家不出即可

  // 出牌者自己出完牌（已头游）时，其余人接不上应由下一位在场者接风，不能卡死
  {
    const d = structuredClone(base.data as GdData);
    d.phase = 'play';
    d.finishOrder = [0];
    d.last = parseGCombo([c(9)], d.level)!;
    d.lastSeat = 0;
    d.passCount = 0;
    d.current = 3;
    let st: GameState = { ...base, data: d, status: 'playing' };
    for (let k = 0; k < gdPassesToClose(d); k++) st = gdPass(st, (st.data as GdData).current);
    const dd = st.data as GdData;
    assert.equal(dd.last, null);
    assert.ok([1, 2, 3].includes(dd.current), '接风者应是仍在场的人');
    assert.ok(!dd.finishOrder.includes(dd.current));
    console.log('guandan: 出牌者已头游时接风不卡死 ok');
  }
}

// 7c. 理牌：整手牌拆成牌型区（首区最佳牌型），不自动选牌
{
  const base = gdInit(11);
  const d = structuredClone(base.data as GdData);
  d.phase = 'play'; d.current = 0; d.last = null; d.lastSeat = -1;
  d.hands[0] = [c(9, 0), c(9, 1), c(9, 2), c(9, 3), c(4, 0), c(5, 1)];
  d.selected = [];
  d.groups = [];
  const tidy = gdTidy({ ...base, data: d });
  const td = tidy.data as GdData;
  assert.equal(td.selected.length, 0, '理牌不应自动选牌');
  assert.ok(td.groups.length >= 2, '整手牌应分成多个区');
  assert.match(td.groups[0].label, /炸弹/, '首区应是四张同点的炸弹');
  const all = td.groups.flatMap(g => g.indices).sort((a, b) => a - b);
  assert.deepEqual(all, [0, 1, 2, 3, 4, 5], '各区不重叠且覆盖整手牌');
  const picked = guandan.action!(tidy, 'group:0');
  assert.equal((picked.data as GdData).selected.length, 4, '点区名选中首区炸弹');
  console.log('guandan: tidy partitions hand without auto-select ok');
}

// 7b. 理牌是开关：点一下分区，再点恢复初始排序
{
  const base = gdInit(11);
  const d = structuredClone(base.data as GdData);
  d.phase = 'play'; d.current = 0; d.last = null; d.lastSeat = -1;
  d.hands[0] = [c(9, 0), c(9, 1), c(9, 2), c(9, 3), c(4, 0), c(5, 1)];
  d.selected = []; d.groups = []; d.tidyOn = false;
  const on = gdTidy({ ...base, data: d });
  const onD = on.data as GdData;
  assert.equal(onD.tidyOn, true, '第一次点理牌：打开分区视图');
  assert.ok(onD.groups.length >= 2, '打开时已分区');
  const off = gdTidy(on);
  const offD = off.data as GdData;
  assert.equal(offD.tidyOn, false, '再点理牌：关闭分区视图');
  assert.equal(offD.groups.length, 0, '关闭时恢复初始排序（无分区）');
  console.log('guandan: tidy toggles on/off ok');
}

// 7c. 理牌开着时出牌不取消分区，分区下标跟随剩余手牌重算
{
  const base = gdInit(11);
  const d = structuredClone(base.data as GdData);
  d.phase = 'play'; d.current = 0; d.last = null; d.lastSeat = -1;
  d.hands[0] = [c(9, 0), c(9, 1), c(9, 2), c(9, 3), c(4, 0), c(5, 1)];
  d.selected = [0, 1]; d.groups = []; d.tidyOn = true;
  const st = { ...base, data: d };
  const played = gdPlay(st, 0);
  const pd = played.data as GdData;
  assert.equal(pd.tidyOn, true, '出牌后理牌开关仍开着');
  assert.ok(pd.groups.length >= 1, '出牌后仍有分区（不取消理牌视图）');
  const covered = pd.groups.flatMap(g => g.indices).sort((a, b) => a - b);
  assert.deepEqual(covered, pd.hands[0].map((_, i) => i), '分区下标覆盖剩余手牌、无越界');
  console.log('guandan: tidy stays on across play ok');
}

// 8. 六档 AI 都能合法出牌
for (const lv of ['novice', 'rookie', 'beginner', 'master', 'expert', 'king'] as const) {
  let st = gdInit(123);
  const dd = st.data as GdData;
  const next = gdAiStep(st, dd.current, lv);
  assert.notEqual(next, st, `${lv} 应能走一步`);
}
console.log('guandan: all 6 AI levels produce a move ok');

// 9. 完整自动对局：从打2打到过A，中间无卡死
{
  let st = gdInit(42);
  let stuck = 0, lastMoves = -1, ended = false;
  for (let step = 0; step < 5000; step++) {
    const dd = st.data as GdData;
    if (st.status !== 'playing') { ended = true; break; }
    if (dd.pendingBack) { st = gdAiStep(st, 0, 'master'); }
    else st = gdAiStep(st, dd.current, 'master');
    if (st.moves === lastMoves) { stuck++; if (stuck > 8) break; } else stuck = 0;
    lastMoves = st.moves;
  }
  assert.ok(ended, '自动对局应能打完（过A结束）');
  assert.ok((st.data as GdData).level > LEVEL_A, '应已过A');
  assert.ok(st.status === 'win0' || st.status === 'win1');
  console.log('guandan: full self-play reaches 过A ok');
}

// 11. 还贡交互：玩家受贡时 current=0，点手牌（gdToggleSelect）应能还牌推进
// 直接构造受贡局面（对手包揽末二名 → 向玩家进贡），不依赖自动对局轨迹
{
  const d = gdInit(2024).data as GdData;
  d.finishOrder = [0, 2, 1, 3];   // 玩家队头二名 → 对手进贡给玩家
  assert.equal(gdSettleRound(d).over, false);
  gdRunTributes(d);
  assert.ok(d.pendingBack, '玩家受贡应进入还贡阶段');
  const handBefore = d.hands[0].length;
  // 刚进贡来的牌在 UI 上不可点，点一张普通手牌
  const idx = d.hands[0].findIndex(c => c.id !== d.pendingBack!.id);
  const next = gdToggleSelect({ turn: 0, status: 'playing', message: '', moves: 0, data: d }, idx);
  const nd = next.data as GdData;
  assert.equal(nd.hands[0].length, handBefore - 1, '还贡后玩家手牌应减少一张');
  assert.equal(nd.pendingBack, null, '还贡后 pendingBack 应清空');
  console.log('guandan: tribute-return via hand click advances ok');
}

// 12. 进贡牌必须真正进入受贡方手牌（旧 bug：只扣贡方、不进受方 → 玩家「没收到」且全桌少牌）
const totalCards = (d: GdData) => d.hands.flat().length;
const uniqueCards = (d: GdData) => new Set(d.hands.flat().map(c => c.id)).size;
const asState = (d: GdData): GameState => ({ turn: 0, status: 'playing', message: '', data: d, moves: 0 });

// 12a. 玩家受贡：AI 向玩家进贡，玩家手里必须多出那张牌
{
  const d = gdInit(2024).data as GdData;
  d.finishOrder = [0, 2, 1];              // 玩家队包揽头二名 → 败方两家进贡
  assert.equal(gdSettleRound(d).over, false, '第 1 局结算不该结束全场');
  assert.equal(d.tributes[0].to, 0, '第一组应是败方向玩家进贡');
  assert.equal(totalCards(d), 108, '结算重发后仍是 108 张');
  const before = [...d.hands[0]];

  gdRunTributes(d);
  const t = d.tributes[0];
  assert.ok(t.card, '应完成进贡');
  assert.equal(d.hands[0].length, 28, '贡牌应加入玩家手牌：27 → 28');
  assert.ok(d.hands[0].some(c => c.id === t.card!.id), '玩家手里能找到 AI 进贡的那张牌');
  assert.equal(d.hands[1].length, 26, '贡方被扣掉一张');
  assert.ok(d.pendingBack, '玩家受贡应进入还贡阶段');
  assert.equal(totalCards(d), 108, '进贡中途全桌仍是 108 张（不能凭空丢牌）');
  assert.equal(uniqueCards(d), 108, '进贡中途不应出现重复牌');
  assert.ok(d.tributeLog.some(l => l.includes('已加入')), '流水应写明贡牌已入手');
  assert.ok(before.every(c => d.hands[0].some(x => x.id === c.id)), '原有 27 张一张都不能少');

  // 刚收到的贡牌不能原样还回去（点它应被拒绝并给出提示）
  const giftIdx = d.hands[0].findIndex(c => c.id === t.card!.id);
  const rejected = gdReturn(asState(d), giftIdx);
  assert.equal((rejected.data as GdData).hands[0].length, 28, '还贡牌被拒时手牌不变');
  assert.match(rejected.message, /不能原样还回去/, '应提示另选一张');

  const returnIdx = d.hands[0].findIndex(c => c.id !== t.card!.id);
  const next = gdReturn(asState(d), returnIdx);
  const nd = next.data as GdData;
  assert.equal(nd.pendingBack, null, '还贡后应清空待还状态');
  assert.ok(nd.tributes[0].back, '应记录还牌');
  assert.notEqual(nd.tributes[0].back!.id, t.card!.id, '还牌不该是刚收到的贡牌');
  assert.equal(nd.hands[0].length, 27, '还贡后玩家回到 27 张');
  assert.equal(nd.hands[1].length, 27, '还牌应回到贡方手里');
  assert.equal(totalCards(nd), 108, '整轮进贡/还贡结束后仍是 108 张');
  assert.equal(uniqueCards(nd), 108, '整轮结束后不应有重复牌');
  assert.ok(nd.tributeLog.some(l => l.includes('你向')), '流水应记下玩家还了什么');
  console.log('guandan: AI tribute actually reaches player hand ok');
}

// 12b. 玩家进贡：AI 受贡并自动还牌，玩家应收回一张还牌、牌数守恒
{
  const d = gdInit(777).data as GdData;
  d.finishOrder = [1, 3, 0];              // 东西队包揽头二名 → 玩家队两家进贡
  assert.equal(gdSettleRound(d).over, false);
  assert.equal(d.tributes[0].from, 0, '第一组应是玩家进贡');
  const before = [...d.hands[0]];
  const biggest = [...before.filter(c => !isWild(c, d.level))]
    .sort((a, b) => power(b, d.level) - power(a, d.level))[0];

  gdRunTributes(d);
  const t = d.tributes[0];
  assert.ok(t.card && t.back, '进贡与还牌都应完成');
  assert.equal(t.card!.id, biggest.id, '进贡的应是手里最大的非百搭牌');
  assert.ok(!d.hands[0].some(c => c.id === t.card!.id), '贡牌已离开玩家手牌');
  assert.ok(d.hands[0].some(c => c.id === t.back!.id), 'AI 还的牌应进玩家手牌');
  assert.equal(d.hands[0].length, 27, '玩家 27 - 1 贡 + 1 还 = 27');
  assert.equal(d.pendingBack, null, 'AI 受贡不需要玩家点牌');
  assert.equal(totalCards(d), 108, '全桌 108 张');
  assert.equal(uniqueCards(d), 108, '全桌无重复牌');
  assert.ok(d.tributeLog.some(l => l.includes('已交给') || l.includes('已加入')), '流水应记下双方牌的去向');
  console.log('guandan: player tribute to AI returns a card ok');
}

// 10. 注册为牌类游戏
assert.ok(games.find(g => g.id === 'guandan')?.cardGame, '掼蛋应注册为牌类游戏');
assert.equal(guandan.rules.length >= 5, true);
console.log('guandan: registered as card game ok');

console.log('all guandan tests passed');
