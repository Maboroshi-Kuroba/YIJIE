import assert from 'node:assert/strict';
import {
  tavern, tavernInit, tavernPlay, tavernChallenge, tavernNext, tavernRestart, tavernSelect,
  tavernAiStep, isTheme, isWild, mustChallenge, type TavernData, type TCard,
} from '../src/games/tavern';
import type { GameState } from '../src/types';
import { games } from '../src/games/index';

const card = (id: string, suit: number, rank: number): TCard => ({ id, suit, rank });

// 1. 开局：四人各 5 张、主题绝不为方片、每座三发两空一实
{
  const s = tavernInit(7);
  const d = s.data as TavernData;
  assert.deepEqual(d.hands.map(h => h.length), [5, 5, 5, 5]);
  assert.ok(d.theme >= 0 && d.theme <= 2, '主题不能是方片');
  assert.equal(new Set(d.hands.flat().map(c => c.id)).size, 20, '手牌无重复');
  assert.ok(d.hands.flat().every(c => !isWild(c) || c.suit === 3));
  for (const a of d.ammo) {
    assert.equal(a.length, 3);
    assert.equal(a.filter(x => x === 1).length, 1, '每座恰好一发实弹');
  }
  const wilds = d.hands.flat().filter(isWild).length;
  assert.ok(wilds < 6, `方片应明显更少，本局出现 ${wilds} 张`);
  console.log('tavern: initial deal & ammo ok');
}

// 2. 出牌：1~3 张，超量/空选拒绝，出完牌轮到下家
{
  const s = tavernInit(11);
  const d = structuredClone(s.data as TavernData);
  d.current = 0;
  const empty = tavernPlay({ ...s, data: d }, 0, []);
  assert.equal(empty.moves, s.moves, '空选不应算一步');
  const tooMany = tavernPlay({ ...s, data: d }, 0, [0, 1, 2, 3]);
  assert.equal(tooMany.moves, s.moves, '超过 3 张应被拒绝');
  const one = tavernPlay({ ...s, data: d }, 0, [0]);
  const nd = one.data as TavernData;
  assert.equal(nd.hands[0].length, 4);
  assert.equal(nd.current, 3, '逆时针轮到东家');
  assert.equal(nd.lastPlay?.seat, 0);
  console.log('tavern: play 1~3 cards ok');
}

// 2b. 下家无牌直接跳过；全员无牌才重发
{
  const base = tavernInit(41);
  const d = structuredClone(base.data as TavernData);
  d.current = 0;
  d.hands[3] = [];   // 东家已出完 → 跳过
  const skipped = tavernPlay({ ...base, data: structuredClone(d) }, 0, [0]);
  assert.equal((skipped.data as TavernData).current, 2, '东家无牌应跳过，轮到对家');

  const allOut = structuredClone(d);
  allOut.hands = [[], [], [], []];
  allOut.hands[0] = [card('a', 0, 3)];
  const beforeSeq = allOut.dealSeq;
  const redealt = tavernPlay({ ...base, data: allOut }, 0, [0]);
  const rd = redealt.data as TavernData;
  assert.equal(rd.dealSeq, beforeSeq + 1, '全员无牌才重发');
  assert.equal(rd.hands.filter(h => h.length === 5).length, 4, '重发后四家各 5 张');
  console.log('tavern: skip empty hand & redeal ok');
}

// 2c. 场上多人但只剩一家有牌 → 只能开牌，出牌入口也要转成开牌
{
  const base = tavernInit(53);
  const d = structuredClone(base.data as TavernData);
  d.current = 0;
  d.alive = [true, true, true, false];
  d.hands = [d.hands[0], [], [], []];
  d.lastPlay = { seat: 2, cards: [card('x', d.theme === 0 ? 1 : 0, 6)] };
  d.ammo[2] = [0];
  assert.equal(mustChallenge(d, 0), true, '仅玩家有牌且上家不是自己 → 必须开牌');
  const forced = tavernPlay({ ...base, data: structuredClone(d) }, 0, [0]);
  assert.equal((forced.data as TavernData).phase, 'reveal', '出牌入口应转为开牌结算');
  assert.equal((forced.data as TavernData).hands[0].length, 5, '强制开牌不能消耗手牌');
  const ai = tavernAiStep({ ...base, data: structuredClone(d) }, 0, 'beginner');
  assert.equal((ai.data as TavernData).phase, 'reveal', 'AI 同样必须开牌');
  console.log('tavern: forced challenge when only one hand left ok');
}

// 3. 开牌判定：含非主题非方片 → 成功罚上家；全主题（万能算主题）→ 失败罚自己
{
  const base = tavernInit(19);
  const mk = (cards: TCard[], punishedAmmo: number[]) => {
    const d = structuredClone(base.data as TavernData);
    d.current = 0;
    d.lastPlay = { seat: 3, cards };
    d.ammo[3] = [...punishedAmmo];
    d.ammo[0] = [...punishedAmmo];
    return { ...base, data: d } as GameState;
  };
  const off = card('x', (base.data as TavernData).theme === 0 ? 1 : 0, 5);
  const on = card('y', (base.data as TavernData).theme, 8);
  const wild = card('z', 3, 9);

  const ok = tavernChallenge(mk([off], [0]), 0);
  assert.equal((ok.data as TavernData).reveal?.ok, true, '非主题牌应开牌成功');
  assert.equal((ok.data as TavernData).reveal?.target, 3);

  const fail = tavernChallenge(mk([on, wild], [0]), 0);
  assert.equal((fail.data as TavernData).reveal?.ok, false, '全主题+万能应开牌失败');
  assert.equal((fail.data as TavernData).reveal?.challenger, 0);
  assert.ok(isTheme(wild, (base.data as TavernData).theme), '方片万能应算主题');

  const hit = tavernChallenge(mk([off], [1]), 0);
  const hd = hit.data as TavernData;
  assert.equal(hd.alive[3], false, '实弹应淘汰受罚者');
  assert.deepEqual(hd.outOrder, [3]);

  const after = tavernNext({ ...hit, data: structuredClone(hd) });
  const ad = after.data as TavernData;
  assert.equal(ad.hands[hd.outOrder[0]].length, 0, '淘汰者不再发牌');
  assert.equal(ad.hands.filter(h => h.length === 5).length, 3, '其余三人各 5 张');
  assert.ok(ad.theme >= 0 && ad.theme <= 2, '新局重定主题');
  console.log('tavern: challenge / punishment / redeal ok');
}

// 3b. 信息隐藏：出牌消息只报张数，不泄露牌面
{
  const s = tavernInit(31);
  const d = structuredClone(s.data as TavernData);
  d.current = 0;
  const played = tavernPlay({ ...s, data: d }, 0, [0, 1]);
  assert.ok(!/[♠♥♣♦]/.test(played.message), `出牌消息不能报花色：${played.message}`);
  assert.ok(!/牌面朝下/.test(played.message), `出牌消息不应有多余说明：${played.message}`);
  assert.match(played.message, /出了 2 张牌/);
  console.log('tavern: hidden face message ok');
}

// 3c. 摊牌结果可关闭，但不推进牌局；下一局重新可展示
{
  const base = tavernInit(23);
  const d = structuredClone(base.data as TavernData);
  d.current = 0;
  d.lastPlay = { seat: 3, cards: [card('x', d.theme === 0 ? 1 : 0, 5)] };
  d.ammo[3] = [0, 0, 1];
  const challenged = tavernChallenge({ ...base, data: d }, 0);
  assert.equal((challenged.data as TavernData).phase, 'reveal');
  const closed = tavern.action!(challenged, 'dismiss');
  assert.equal((closed.data as TavernData).revealDismissed, true);
  assert.equal((closed.data as TavernData).reveal, (challenged.data as TavernData).reveal, '关闭不能丢摊牌数据');
  assert.equal(closed.moves, challenged.moves, '关闭不算一步');
  const next = tavernNext(closed);
  assert.equal((next.data as TavernData).revealDismissed, false, '新一局恢复可展示');
  console.log('tavern: reveal dismiss & reset ok');
}

// 4. 完整自动对局：AI 出牌与开牌交替，最终剩一人并结算
{
  let st = tavernInit(2026);
  let steps = 0;
  while (st.status === 'playing' && steps < 400) {
    const d = st.data as TavernData;
    if (d.phase === 'reveal') st = tavernNext(st);
    else st = tavernAiStep(st, d.current, 'master');
    steps++;
  }
  const d = st.data as TavernData;
  assert.equal(st.status !== 'playing', true, '自动对局应结束');
  assert.equal(d.alive.filter(Boolean).length, 1, '最后应剩一人');
  assert.equal(d.outOrder.length, 3, '应淘汰三人');
  assert.ok(d.winner >= 0);
  assert.match(st.message, /幸存|第 [1-4] 名/);
  // 终局：结算弹窗仍可关闭，且「再来一局」重置牌局
  const overDismiss = tavern.action!(st, 'dismiss');
  assert.equal((overDismiss.data as TavernData).revealDismissed, true, '终局弹窗应可关闭');
  assert.equal(overDismiss.status !== 'playing', true, '关闭弹窗不改变终局状态');
  assert.deepEqual(tavern.actions!(st)?.map(a => a.id), ['next'], '终局只提供再来一局');
  const restarted = tavern.action!(overDismiss, 'next');
  const rd = restarted.data as TavernData;
  assert.equal(restarted.status, 'playing', '再来一局应回到进行中');
  assert.equal(rd.phase, 'play');
  assert.equal(rd.alive.filter(Boolean).length, 4, '四人重新存活');
  assert.equal(rd.outOrder.length, 0);
  assert.equal(rd.hands.filter(h => h.length === 5).length, 4, '四人重新各 5 张');
  assert.equal(rd.reveal, null);
  assert.equal(restarted.moves, 0, '重新开局步数清零');
  assert.equal(rd.dealSeq, d.dealSeq + 1, '发牌序号递增以便重播发牌场景');
  console.log(`tavern: full self-play ends in ${steps} steps, over dismiss/restart ok`);
}

// 5. 注册与限制：不能用魔术控牌 / 换手牌 / AI 等级
{
  assert.equal(tavern.cardGame, true);
  assert.ok(games.some(g => g.id === 'tavern'));
  const actions = tavern.actions!(tavernInit(3))?.map(a => a.id) ?? [];
  for (const banned of ['magic', 'magic-deck:', 're-deal', 'level', 'suit-on', 'suit-off']) {
    assert.ok(!actions.includes(banned), `${banned} 不该出现`);
  }
  console.log('tavern: registered & restricted actions ok');
}

// 选牌最多 3 张
{
  const s = tavernInit(5);
  let st = s;
  for (let i = 0; i < 5; i++) st = tavernSelect(st, i);
  assert.equal(((st.data as TavernData).selected).length, 3, '最多只能选 3 张');
  console.log('tavern: select capped at 3 ok');
}

// 6. 牌面只看花色：双面酒馆点数无用，牌面只画花色不画点数
{
  const { pokerFace } = require('../src/poker-face') as typeof import('../src/poker-face');
  const html = pokerFace({ rank: 14, suit: 1, suitOnly: true });
  assert.ok(html.includes('pf-suit-only'), '应带只看花色标记');
  const pips = (html.match(/<g transform="translate\(/g) || []).length;
  assert.equal(pips, 3, '只看花色：左上、右下、中央共 3 个花色图形');
  assert.ok(!html.includes('>A<') && !html.includes('>Q<'), '不应出现点数文字');
  assert.ok(!html.includes('DottedSongti'), '不应出现点数角标字体');
  const wild = pokerFace({ rank: 7, suit: 3, gold: true, suitOnly: true });
  assert.ok(wild.includes('linearGradient') && wild.includes('gold'), '万能方片仍是金色发光');
  console.log('tavern: suit-only card face ok');
}

// 彩蛋：约 1/4 概率有 AI 座位被双面人顶替；种子可复现，座位只在 1/2/3，且一定不是玩家
{
  let withImpostor = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const d = tavernInit(seed).data as TavernData;
    assert.ok(d.impostor === -1 || (d.impostor >= 1 && d.impostor <= 3), `种子 ${seed} 的双面人座位非法：${d.impostor}`);
    if (d.impostor >= 1) withImpostor++;
  }
  assert.ok(withImpostor > 40 && withImpostor < 160, `双面人出现率应在 1/4 左右，实际 ${withImpostor}/400`);
  // 同一种子必得同一结果
  assert.equal((tavernInit(123).data as TavernData).impostor, (tavernInit(123).data as TavernData).impostor);
  // 整场固定：连续发牌、重发牌都不换座位
  for (let seed = 1; seed <= 60; seed++) {
    let s = tavernInit(seed);
    const first = (s.data as TavernData).impostor;
    for (let i = 0; i < 8; i++) {
      const d = s.data as TavernData;
      if (d.phase === 'reveal') s = tavernNext(s);
      else if (d.phase === 'over') break;
      else {
        const seat = d.current;
        s = seat === 0 ? tavernPlay(s, 0, d.selected.length ? d.selected : d.hands[0].length ? [0] : [])
          : tavernAiStep(s, seat, 'normal');
      }
      assert.equal((s.data as TavernData).impostor, first, `种子 ${seed} 第 ${i + 1} 步双面人换了座位`);
      if ((s.data as TavernData).phase === 'over') break;
    }
  }
  // 整局结束点「再来一局」才算新的一场，字段始终合法
  let s = tavernInit(9);
  for (let step = 0; step < 300 && (s.data as TavernData).phase !== 'over'; step++) {
    const d = s.data as TavernData;
    if (d.phase === 'reveal') s = tavernNext(s);
    else if (d.current === 0) s = tavernPlay(s, 0, d.hands[0].length ? [0] : []);
    else s = tavernAiStep(s, d.current, 'normal');
  }
  assert.equal((s.data as TavernData).phase, 'over', '应能走到终局');
  for (let i = 0; i < 10; i++) {
    s = tavernRestart(s);
    const im = (s.data as TavernData).impostor;
    assert.ok(im === -1 || (im >= 1 && im <= 3));
  }
}
console.log('tavern: impostor easter egg ok');

console.log('all tavern tests passed');
