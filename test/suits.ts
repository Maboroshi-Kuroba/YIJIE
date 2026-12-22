/**
 * 「玩花色」玩法专项回归：
 *  - 斗地主：同点数同牌型按 ♦<♣<♥<♠ 比大小；关闭时只看点数；真实花色不重复；开关保留当前牌局
 *  - 掼蛋：compareG / 提示 / AI 在同点数时按花色分胜负
 */
import assert from 'node:assert/strict';
import {
  parseCombo, beats, shuffledSuitedDeck, sortSuited, suitPower, SUIT_SLOT,
} from '../src/doudizhu-rules';
import {
  ddInit, ddSetSuitMode, ddHint, ddBid, ddPlay, ddMagicShuffle, type DdData, doudizhu,
} from '../src/games/doudizhu';
import { ddAiChoose } from '../src/doudizhu-ai';
import { candidateCombos } from '../src/doudizhu-rules';
import {
  parseGCombo, compareG, candidateCombos as gdCandidateCombos, suitPower as gsuitPower,
} from '../src/guandan-rules';
import { gdInit, gdSetSuitMode, gdMagicShuffle, gdCanMagic, type GdData, guandan } from '../src/games/guandan';
import { gdAiStep } from '../src/guandan-ai';
import { getTheme, setTheme, backImage, BACK_OPTIONS } from '../src/theme';

const SUIT = { SPADE: 0, HEART: 1, CLUB: 2, DIAMOND: 3 };

/* 1. 花色战力序 ♦ < ♣ < ♥ < ♠ */
{
  assert.equal(suitPower(SUIT.DIAMOND), 0);
  assert.equal(suitPower(SUIT.CLUB), 1);
  assert.equal(suitPower(SUIT.HEART), 2);
  assert.equal(suitPower(SUIT.SPADE), 3);
  assert.ok(suitPower(SUIT.SPADE) > suitPower(SUIT.HEART));
  assert.ok(suitPower(SUIT.HEART) > suitPower(SUIT.CLUB));
  assert.ok(suitPower(SUIT.CLUB) > suitPower(SUIT.DIAMOND));
  assert.equal(gsuitPower(3), 0, '掼蛋♦最弱');
  assert.equal(gsuitPower(0), 3, '掼蛋♠最强');
  console.log('suits: ♦<♣<♥<♠ power order ok');
}

/* 2. 斗地主：parseCombo 携带每张花色与主花色 */
{
  const combo = parseCombo([9, 9], [SUIT.HEART, SUIT.SPADE]);
  assert.equal(combo?.type, 'pair');
  assert.equal(combo?.main, 9);
  assert.equal(combo?.mainSuit, suitPower(SUIT.SPADE), '对子主花色取最大花色♠');
  assert.deepEqual(combo?.cardSuits, [SUIT.HEART, SUIT.SPADE]);
  const joker = parseCombo([17], [-1]);
  assert.equal(joker?.mainSuit, undefined, '王无花色');
  console.log('suits: dd parseCombo carries suits ok');
}

/* 3. 斗地主：beats 在 suitMode 下同点数按花色，关闭时同点数压不过 */
{
  const nineSpade = parseCombo([9], [SUIT.SPADE])!;
  const nineHeart = parseCombo([9], [SUIT.HEART])!;
  const nineDiamond = parseCombo([9], [SUIT.DIAMOND])!;
  const tenDiamond = parseCombo([10], [SUIT.DIAMOND])!;

  // 关闭花色：同点数一律压不过（经典规则）
  assert.equal(beats(nineSpade, nineHeart, false), false, '关闭花色时同点数不能压');
  // 开启花色：♠ 压 ♥，♥ 压 ♦，♦ 不能压 ♠
  assert.equal(beats(nineSpade, nineHeart, true), true, '♠9 压 ♥9');
  assert.equal(beats(nineHeart, nineDiamond, true), true, '♥9 压 ♦9');
  assert.equal(beats(nineDiamond, nineSpade, true), false, '♦9 不能压 ♠9');
  // 点数优先于花色：10♦ 压 9♠
  assert.equal(beats(tenDiamond, nineSpade, true), true, '点数优先：10♦ 压 9♠');

  // 对子：比较主花色
  const pairHeart = parseCombo([9, 9], [SUIT.HEART, SUIT.DIAMOND])!;
  const pairSpade = parseCombo([9, 9], [SUIT.SPADE, SUIT.CLUB])!;
  assert.equal(beats(pairSpade, pairHeart, true), true, '对子按最大花色分胜负');
  assert.equal(beats(pairHeart, pairSpade, true), false);
  console.log('suits: dd beats suit tie-break ok');
}

/* 4. 斗地主：真实牌堆每点数四花色齐全，手牌无同点数同花色 */
{
  const deck = shuffledSuitedDeck(() => 0.42);
  assert.equal(deck.length, 54);
  for (let rank = 3; rank <= 15; rank++) {
    const suits = deck.filter(c => c.rank === rank).map(c => c.suit).sort();
    assert.deepEqual(suits, [0, 1, 2, 3], `点数 ${rank} 应四花色齐全`);
  }
  assert.equal(deck.filter(c => c.rank >= 16).length, 2, '两张王');
  assert.ok(deck.filter(c => c.rank >= 16).every(c => c.suit === -1), '王无花色');

  const sorted = sortSuited([5, 5, 9], [SUIT.DIAMOND, SUIT.SPADE, SUIT.HEART]);
  assert.deepEqual(sorted.ranks, [9, 5, 5]);
  assert.deepEqual(sorted.suits, [SUIT.HEART, SUIT.SPADE, SUIT.DIAMOND], '同点数♠排在♦前');
  console.log('suits: dd real deck & sort ok');
}

/* 5. 斗地主：状态带真实花色，开关保留当前牌局 */
{
  const s = ddInit(1234, true);
  const d = s.data as DdData;
  assert.equal(d.suitMode, true, '初始开启玩花色');
  assert.equal(d.handSuits.length, 3);
  assert.equal(d.bottomSuits.length, 3);
  for (let seat = 0; seat < 3; seat++) {
    assert.equal(d.handSuits[seat].length, d.hands[seat].length, '花色与手牌数对齐');
    const seen = new Set<string>();
    for (let i = 0; i < d.hands[seat].length; i++) {
      const key = `${d.hands[seat][i]}-${d.handSuits[seat][i]}`;
      assert.ok(!seen.has(key), `同点数同花色重复: ${key}`);
      seen.add(key);
    }
  }
  const off = ddSetSuitMode(s, false);
  assert.equal((off.data as DdData).suitMode, false, '关闭玩花色');
  assert.deepEqual((off.data as DdData).hands, d.hands, '切换玩花色应保留当前手牌');
  assert.deepEqual((off.data as DdData).bottom, d.bottom, '切换玩花色应保留底牌');
  assert.equal(off.moves, s.moves, '切换玩花色不计手');
  console.log('suits: dd state & toggle ok');
}

/* 5b. 斗地主：出牌播报必须带真实花色，桌面记录牌与花色不能错位 */
{
  let s = ddInit(1234, true);
  s = ddBid(s, (s.data as DdData).current, 3);
  const d = s.data as DdData;
  const seat = d.current;
  const idx = d.handSuits[seat].findIndex(x => x >= 0);
  assert.ok(idx >= 0, '应能找到一张非王牌');
  const suit = d.handSuits[seat][idx];
  const suitName = ['黑桃', '红桃', '梅花', '方块'][suit];
  const next = ddPlay(s, seat, [idx]);
  assert.ok(next.message.includes(suitName), `出牌播报应带花色「${suitName}」，实际：${next.message}`);
  const rec = (next.data as DdData).plays.at(-1)!;
  assert.equal(rec.suits[0], suit, '桌面记录的花色应与打出的牌一致');
  assert.ok(rec.suitText?.includes(suitName), '桌面标签也应带花色');
  console.log('suits: dd play message includes suit ok');
}

/* 6. 斗地主：AI 在玩花色模式下能合法选牌 */
{
  for (const on of [false, true]) {
    const d0 = (ddInit(77, on)).data as DdData;
    // 推进到出牌阶段：直接叫3分
    let s = ddInit(77, on);
    s = ddBid(s, (s.data as DdData).current, 3);
    const d = s.data as DdData;
    assert.equal(d.phase, 'play');
    const idxs = ddAiChoose(s, d.current, 'master');
    assert.ok(idxs && idxs.length > 0, `suitMode=${on} 时 AI 应能选牌`);
    for (const i of idxs!) assert.ok(i >= 0 && i < d.hands[d.current].length);
  }
  console.log('suits: dd AI legal under both modes ok');
}

/* 6b. 斗地主：玩法色时 AI 会枚举同点数不同花色，并用最小能压的花色压牌 */
{
  const SPADE = SUIT.SPADE, CLUB = SUIT.CLUB, DIAMOND = SUIT.DIAMOND;
  // 候选枚举：手里有两张 9（♣♠），应生成两个不同花色的单张候选，各自带正确 mainSuit
  const combos = candidateCombos([9, 9, 3], [CLUB, SPADE, DIAMOND], true);
  const nineSingles = combos.filter(c => c.type === 'single' && c.main === 9);
  assert.equal(nineSingles.length, 2, '同点数两花色应生成两个单张候选（不能被去重误删）');
  const ninePowers = nineSingles.map(c => c.mainSuit).sort((a, b) => a! - b!);
  assert.deepEqual(ninePowers, [suitPower(SPADE), suitPower(CLUB)].sort((a, b) => a - b), '两候选主花色战力正确');
  // 关闭花色时同点数单张只保留一个候选（花色无意义）
  const plain = candidateCombos([9, 9, 3], [CLUB, SPADE, DIAMOND], false).filter(c => c.type === 'single' && c.main === 9);
  assert.equal(plain.length, 1, '关闭花色时同点数单张只留一个候选');

  // AI 选牌：手里 ♣9/♠9，敌人出 ♦9（战力0），应优先用最小的 ♣9（战力1）压，而不是 ♠9
  const d: DdData = {
    phase: 'play', suitMode: true,
    hands: [[9, 9, 3, 4, 5], [9, 6, 7, 8, 10], [11, 12, 13, 14, 15]],
    handSuits: [[CLUB, SPADE, DIAMOND, SUIT.HEART, CLUB], [DIAMOND, 0, 1, 2, 3], [0, 1, 2, 3, -1]],
    bottom: [], bottomSuits: [], current: 0, landlord: 0,
    bids: [3, 0, 0], bidStart: 0, bidTurns: 3, highest: 3, highestSeat: 0,
    selected: [], lastCombo: parseCombo([9], [DIAMOND])!, lastSeat: 1, passCount: 0,
    plays: [], winner: -1, rnd: 1, dealSeq: 1, magicUsed: false,
  };
  const s: any = { turn: 0, status: 'playing', message: '', data: d, moves: 0 };
  const idxs = ddAiChoose(s, 0, 'master');
  assert.ok(idxs && idxs.length === 1, '应出一张 9 压牌');
  assert.equal(d.hands[0][idxs![0]], 9, '出的应是 9');
  assert.equal(d.handSuits[0][idxs![0]], CLUB, '应优先用最小能压花色 ♣9，保留 ♠9');
  console.log('suits: dd AI picks correct same-rank different-suit card ok');
}

/* 7. 掼蛋：compareG 同点数按花色分胜负 */
{
  const c = (rank: number, suit: number) => ({ id: `${rank}-${suit}-${Math.random()}`, rank, suit });
  const nineSpade = parseGCombo([c(9, 0)], 0)!;
  const nineHeart = parseGCombo([c(9, 1)], 0)!;
  const nineDiamond = parseGCombo([c(9, 3)], 0)!;
  const tenDiamond = parseGCombo([c(10, 3)], 0)!;

  assert.equal(compareG(nineSpade, nineHeart, false), 0, '关闭花色时同点数同强');
  assert.ok(compareG(nineSpade, nineHeart, true) > 0, '♠9 压 ♥9');
  assert.ok(compareG(nineHeart, nineDiamond, true) > 0, '♥9 压 ♦9');
  assert.ok(compareG(nineDiamond, nineSpade, true) < 0, '♦9 不能压 ♠9');
  assert.ok(compareG(tenDiamond, nineSpade, true) > 0, '点数优先');

  // 对子按最大花色
  const pairSpade = parseGCombo([c(9, 0), c(9, 2)], 0)!;
  const pairHeart = parseGCombo([c(9, 1), c(9, 3)], 0)!;
  assert.ok(compareG(pairSpade, pairHeart, true) > 0, '掼蛋对子按最大花色');
  console.log('suits: guandan compareG tie-break ok');
}

/* 7b. 掼蛋：≥6 张同点也是炸弹（两副牌最多 8 张，张数多者大） */
{
  const c = (rank: number, suit: number) => ({ id: `${rank}-${suit}-${Math.random()}`, rank, suit });
  const mk = (n: number, rank = 13) => Array.from({ length: n }, (_, i) => c(rank, i % 4));
  const bomb4 = parseGCombo(mk(4), 0)!;
  const bomb6 = parseGCombo(mk(6), 0)!;
  const bomb7 = parseGCombo(mk(7), 0)!;
  const bomb8 = parseGCombo(mk(8), 0)!;
  assert.equal(bomb4.type, 'bomb');
  assert.equal(bomb6.type, 'bomb', '6 张同点应是炸弹');
  assert.equal(bomb7.type, 'bomb', '7 张同点应是炸弹');
  assert.equal(bomb8.type, 'bomb', '8 张同点应是炸弹');
  assert.ok(compareG(bomb7, bomb4) > 0, '7 炸压 4 炸');
  assert.ok(compareG(bomb7, bomb6) > 0, '7 炸压 6 炸');
  assert.ok(compareG(bomb8, bomb7) > 0, '8 炸压 7 炸');
  assert.ok(compareG(bomb6, bomb4) > 0, '6 炸压 4 炸');
  // 王炸仍压一切炸弹（8 炸也压不过）
  const rocket = parseGCombo([c(16, -1), c(16, -1), c(17, -1), c(17, -1)], 0)!;
  assert.equal(rocket.type, 'rocket');
  assert.ok(compareG(rocket, bomb8) > 0, '天王炸压 8 炸');
  // AI 候选生成：手里 6 个 K 时应能打出 6 炸
  const hand = [...mk(6, 13), c(3, 0), c(4, 1)];
  const cands = gdCandidateCombos(hand, 0, null);
  assert.ok(cands.some(x => x.type === 'bomb' && x.count === 6), '候选应含 6 张炸弹');
  // 混点不算炸弹：6 张里掺别的点数不是牌型
  assert.equal(parseGCombo([...mk(5, 13), c(12, 0)], 0), null, '5K+1Q 不是炸弹');
  console.log('suits: guandan 6/7/8-card bombs ok');
}

/* 8. 掼蛋：状态带 suitMode，开关保留当前牌局，AI 两模式都能走 */
{
  const s = gdInit(2024, true);
  const d = s.data as GdData;
  assert.equal(d.suitMode, true);
  const off = gdSetSuitMode(s, false);
  assert.equal((off.data as GdData).suitMode, false);
  assert.deepEqual((off.data as GdData).hands, d.hands, '切换玩花色应保留当前手牌');
  assert.equal(off.moves, s.moves, '切换玩花色不计手');
  for (const on of [false, true]) {
    const st = gdInit(99, on);
    const dd = st.data as GdData;
    const next = gdAiStep(st, dd.current, 'master');
    assert.ok(next && next.status, `suitMode=${on} 时掼蛋 AI 应能走子`);
  }
  console.log('suits: guandan state & AI ok');
}

/* 9. 牌面：角标对角两角 + mini 中心按点数画花色 + 出牌留桌 */
{
  const { pokerFace } = require('../src/poker-face') as typeof import('../src/poker-face');
  const eight = pokerFace({ rank: 8, suit: 3, mini: true });
  const countPips = (html: string) => (html.match(/<g transform="translate\(/g) || []).length;
  // 8 点 mini 牌：中心应有 8 个花色 + 角标 2 个（对角两角）= 10 个 pip 图形
  const miniPips = countPips(eight);
  assert.ok(miniPips >= 10, `8 点 mini 牌应有 8 个中心花色 + 2 角标，实际 ${miniPips}`);
  const three = pokerFace({ rank: 3, suit: 0, mini: true });
  assert.ok(countPips(three) < miniPips, '3 点牌中心花色应少于 8 点牌');
  // 角标：左上正立 + 右下绕画板中心 (35,50) 旋转 180°，不是四角
  const rotates = (eight.match(/rotate\(180 35 50\)/g) || []).length;
  assert.equal(rotates, 1, '角标应为一组对角旋转（左上+右下）');
  assert.ok(!/rotate\(180 70 100\)/.test(eight), '旋转中心不能是牌宽高，否则右下角标跑到画板外');
  // 全尺寸牌同样是两角
  const full = pokerFace({ rank: 9, suit: 1 });
  assert.equal((full.match(/rotate\(180 35 50\)/g) || []).length, 1, '全尺寸牌角标也应只有一组对角');
  assert.ok(/font-size="15"/.test(eight), 'mini 牌角标点数应放大到 15');
  assert.ok(/font-size="14"/.test(full), '全尺寸牌角标点数应放大到 14');
  console.log('suits: poker face corner/count ok');
}

/* 10. 出牌后留桌：ddPass / gdPass 两家不出不清空出牌记录 */
{
  const { ddPlay, ddPass } = require('../src/games/doudizhu') as typeof import('../src/games/doudizhu');
  let s = ddInit(321);
  s = ddBid(s, (s.data as DdData).current, 3);
  let d = s.data as DdData;
  d.current = d.landlord;
  const first = d.landlord;
  const idx = d.hands[first].findIndex(c => c === 3);
  s = ddPlay(s, first, [idx >= 0 ? idx : 0]);
  d = s.data as DdData;
  assert.equal(d.plays.length, 1);
  s = ddPass(s, (first + 1) % 3);
  s = ddPass(s, (first + 2) % 3);
  d = s.data as DdData;
  assert.equal(d.current, first, '两家不出仍回到原出牌者');
  assert.equal(d.plays.length, 3, '两家不出后出牌记录应保留（1 出牌 + 2 不出）');
  console.log('suits: dd pass keeps plays ok');
}

/* 11. 自定义主题：默认/代码花色与八款牌背 */
{
  const { pokerFace } = require('../src/poker-face') as typeof import('../src/poker-face');
  setTheme({ suit: 'default' });
  const normal = pokerFace({ rank: 14, suit: 1 });
  assert.ok(normal.includes('<path'), '默认花色应为矢量路径');
  assert.ok(!normal.includes('&lt;3'), '默认花色不应出现代码字形');

  setTheme({ suit: 'code' });
  const code = pokerFace({ rank: 14, suit: 1 });
  assert.ok(code.includes('&lt;3'), '代码花色红桃应显示 <3');
  const codeSpade = pokerFace({ rank: 9, suit: 0 });
  assert.ok(codeSpade.includes('#'), '代码花色黑桃应显示 #');
  assert.ok(!codeSpade.includes('rotate(180)'), '代码花色不应倒置字形');

  setTheme({ suit: 'four' });
  const fourHeart = pokerFace({ rank: 14, suit: 1 });
  assert.ok(fourHeart.includes('#d32f2f'), '四色花色红桃仍为红色');
  const fourClub = pokerFace({ rank: 14, suit: 2 });
  assert.ok(fourClub.includes('#1e7a3c'), '四色花色梅花应为绿色');
  const fourDiamond = pokerFace({ rank: 14, suit: 3 });
  assert.ok(fourDiamond.includes('#1565c0'), '四色花色方块应为蓝色');
  const fourJoker = pokerFace({ rank: 17, suit: -1 });
  assert.ok(fourJoker.includes('#d32f2f') || fourJoker.includes('gradient'), '四色花色下大小王保持原配色');

  setTheme({ face: 'letter' });
  const letterQ = pokerFace({ rank: 12, suit: 1 });
  assert.ok(letterQ.includes('font-size="30"'), '字母牌面 Q 应用大字母渲染');
  setTheme({ face: 'big' });
  const bigCard = pokerFace({ rank: 8, suit: 0 });
  assert.ok(bigCard.includes('scale(0.542)'), '大字牌面中央花色应放大'); // 13/24 ≈ .542
  setTheme({ face: 'classic', suit: 'default' });

  assert.equal(BACK_OPTIONS.length, 13, '应有十三款牌背');
  assert.ok(backImage('kaito').endsWith('back-kaito.svg'), '牌背路径应按款式切换');
  assert.ok(backImage('gold').endsWith('back-gold.svg'), '新增鎏金黑牌背应可用');
  setTheme({ suit: 'default', back: 'yuci-blue' });
  assert.equal(getTheme().suit, 'default');
  assert.ok(backImage().endsWith('back.svg'));
  console.log('suits: theme suit/face/back options ok');
}

/* 12. 换一手牌：重发手牌但保留玩法设置与牌局结构 */
{
  const s = ddInit(777, true);
  const oldD = s.data as DdData;
  const oldHand = oldD.hands[0].slice();
  const next = doudizhu.action!(s, 're-deal');
  const d = next.data as DdData;
  assert.equal(d.hands[0].length, 17, '斗地主换牌后仍是 17 张');
  assert.equal(d.suitMode, true, '换牌保留玩花色设置');
  assert.ok(d.dealSeq > oldD.dealSeq, '换牌应递增发牌序号');
  assert.notDeepEqual(d.hands[0], oldHand, '换牌应给出不同的手牌');

  const g = gdInit(888, false);
  const oldG = g.data as GdData;
  const oldGHand = oldG.hands[0].map(c => c.id);
  const gnext = guandan.action!(g, 're-deal');
  const gd = gnext.data as GdData;
  assert.equal(gd.hands.length, 4, '掼蛋换牌后仍是四家');
  assert.ok(gd.hands.every(h => h.length === 27), '掼蛋每家仍是 27 张');
  assert.notDeepEqual(gd.hands[0].map(c => c.id), oldGHand, '掼蛋换牌应给出不同手牌');
  assert.ok(gd.dealSeq > oldG.dealSeq, '掼蛋换牌应递增发牌序号');
  console.log('suits: re-deal keeps mode / refreshes hand ok');
}

/* 13. 魔术假洗牌：整副牌按玩家排序重发，每把限一次，换一手牌不刷新 CD */
{
  // —— 斗地主：base = [底牌3, 你17, 左AI17, 右AI17]
  const s = ddInit(4242, true);
  const d0 = s.data as DdData;
  const baseRanks = [...d0.bottom, ...d0.hands.flat()];
  const baseSuits = [...d0.bottomSuits, ...d0.handSuits.flat()];
  assert.equal(baseRanks.length, 54);
  // 排序：把大小王（rank 16/17）放到玩家区段开头（牌堆位置 3、4）
  const jokers = baseRanks.map((r, i) => (r >= 16 ? i : -1)).filter(i => i >= 0);
  assert.equal(jokers.length, 2);
  // 用逐位交换构造排列：任何情况下都是合法排列
  const perm = Array.from({ length: 54 }, (_, i) => i);
  const swap = (a: number, b: number) => { [perm[a], perm[b]] = [perm[b], perm[a]]; };
  swap(3, jokers[0]);
  swap(4, jokers[1]);

  const m = ddMagicShuffle(s, perm);
  const d1 = m.data as DdData;
  assert.ok(m.message.includes('请叫分'), '洗牌后应提示叫分');
  assert.equal(d1.magicUsed, true, '使用后进入 CD');
  assert.equal(d1.phase, 'bid', '假洗牌后回到叫牌阶段');
  assert.equal(d1.hands[0].filter(r => r >= 16).length, 2, '两张王都应发到玩家手里');
  assert.equal(d1.bottom.filter(r => r >= 16).length, 0, '王不应留在底牌');
  // 整副牌（rank+花色多重集合）必须完全一致
  const key = (r: number, su: number) => `${r}-${su}`;
  const multiset = (arr: [number, number][]) => arr.map(([r, su]) => `${r}-${su}`).sort().join(',');
  const before: [number, number][] = [];
  for (let i = 0; i < 54; i++) before.push([baseRanks[i], baseSuits[i]]);
  const after: [number, number][] = [
    ...d1.bottom.map((r, i) => [r, d1.bottomSuits[i]] as [number, number]),
    ...d1.hands.flatMap((h, seat) => h.map((r, i) => [r, d1.handSuits[seat][i]] as [number, number])),
  ];
  assert.equal(multiset(after), multiset(before), '假洗牌不能弄丢或复制任何一张牌');
  assert.ok(d1.dealSeq > d0.dealSeq, '假洗牌应递增发牌序号（触发发牌动画）');
  // CD：本把内再次使用无效
  const again = ddMagicShuffle(m, perm);
  assert.equal(again, m, 'CD 期间再点假洗牌应无效果');
  // 非法排列被拒绝
  const bad = ddMagicShuffle(s, Array.from({ length: 54 }, () => 3));
  assert.equal(bad, s, '非法排列应被拒绝且不消耗 CD');
  // 换一手牌不刷新 CD
  const redeal = doudizhu.action!(m, 're-deal');
  assert.equal((redeal.data as DdData).magicUsed, true, '换一手牌不应刷新假洗牌 CD');
  console.log('suits: dd magic shuffle permutes deck & CD ok');

  // —— 掼蛋：base = [你27, 西家27, 对家27, 东家27]
  const g = gdInit(919, false);
  const g0 = g.data as GdData;
  assert.ok(gdCanMagic(g0), '开局应可用假洗牌');
  const gbase = g0.hands.flat();
  assert.equal(gbase.length, 108);
  const kings = gbase.map((c, i) => (c.rank >= 16 ? i : -1)).filter(i => i >= 0);
  assert.equal(kings.length, 4, '两副牌应有 4 张王（小王2 + 大王2）');
  const gperm = Array.from({ length: 108 }, (_, i) => i);
  const gswap = (a: number, b: number) => { [gperm[a], gperm[b]] = [gperm[b], gperm[a]]; };
  for (let k = 0; k < 4; k++) gswap(k, kings[k]);   // 4 张王放到玩家区段开头
  const gm = gdMagicShuffle(g, gperm);
  const g1 = gm.data as GdData;
  assert.ok(gm.message.includes('你先出牌'));
  assert.equal(g1.magicUsed, true);
  assert.equal(g1.hands[0].filter(c => c.rank >= 16).length, 4, '四张王都应发到玩家手里');
  const gkey = (c: { id: string }) => c.id;
  const gmult = (arr: { id: string }[]) => arr.map(gkey).sort().join(',');
  assert.equal(
    gmult(g1.hands.flat()),
    gmult(gbase),
    '掼蛋假洗牌必须保持 108 张牌的同一性',
  );
  assert.ok(gdCanMagic(g1) === false, '使用后 CD 生效');
  assert.equal(gdMagicShuffle(gm, gperm), gm, 'CD 期间再点应无效果');
  // 换一手牌不刷新掼蛋 CD
  const gredeal = guandan.action!(gm, 're-deal');
  assert.equal((gredeal.data as GdData).magicUsed, true, '掼蛋换一手牌不应刷新 CD');
  console.log('suits: gd magic shuffle permutes deck & CD ok');
}

console.log('all suit tests passed');
