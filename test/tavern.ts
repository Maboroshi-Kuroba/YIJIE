import assert from 'node:assert/strict';
import {
  tavern, tavernInit, tavernChooseRole, tavernPlay, tavernCall, tavernChallenge,
  tavernBeg, tavernFlip, tavernPeek, tavernNext, tavernRestart, tavernSelect,
  tavernAiStep, tavernTick, CALL_TICKS, isTheme, isWild, mustChallenge, ROLES, type TavernData, type TavernRole, type TCard,
} from '../src/games/tavern';
import type { GameState } from '../src/types';
import { games } from '../src/games/index';

const card = (id: string, suit: number, rank: number): TCard => ({ id, suit, rank });
const acceptCall = (s: GameState): GameState => {
  const d = s.data as TavernData;
  return d.phase === 'call' ? tavernChallenge(s, d.pendingCall!.challenger) : s;
};
const noBean = (d: TavernData): TavernData => { d.roles = ['goose', 'shark', 'egg', 'goose']; return d; };

// 0. 四选一界面：init 进入 choose，四个角色各占一座、技能次数正确
{
  const s = tavern.init();
  const d = s.data as TavernData;
  assert.equal(d.phase, 'choose', '开局先四选一');
  assert.equal(tavern.actions!(s)?.length, 4, '四个角色可选');
  for (const role of ROLES) {
    const picked = tavernChooseRole(s, role);
    const pd = picked.data as TavernData;
    assert.equal(pd.phase, 'play');
    assert.equal(pd.chooseRole, role);
    assert.equal(new Set(pd.roles).size, 4, '四角色各一座');
    assert.equal(pd.roles[0], role);
    assert.deepEqual(pd.skillLeft, pd.roles.map(r => r === 'bean' ? 0 : 2));
    assert.deepEqual(pd.hands.map(h => h.length), [5, 5, 5, 5]);
    if (pd.impostor >= 1) assert.equal(pd.roles[pd.impostor], 'bean', '双面人强制小糖豆');
  }
  console.log('tavern: four roles choose & assignment ok');
}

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
  const d = noBean(structuredClone(s.data as TavernData));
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
  const d = noBean(structuredClone(base.data as TavernData));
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
  const d = noBean(structuredClone(base.data as TavernData));
  d.current = 0;
  d.alive = [true, true, true, false];
  d.hands = [d.hands[0], [], [], []];
  d.lastPlay = { seat: 2, cards: [card('x', d.theme === 0 ? 1 : 0, 6)] };
  d.ammo[2] = [0];
  assert.equal(mustChallenge(d, 0), true, '仅玩家有牌且上家不是自己 → 必须开牌');
  const forced = tavernPlay({ ...base, data: structuredClone(d) }, 0, [0]);
  assert.equal((forced.data as TavernData).phase, 'call', '出牌入口应转为开牌阶段');
  assert.equal((forced.data as TavernData).hands[0].length, 5, '强制开牌不能消耗手牌');
  const resolved = acceptCall(forced);
  assert.equal((resolved.data as TavernData).phase, 'reveal', '接受开牌后进入摊牌');
  const ai = tavernAiStep({ ...base, data: structuredClone(d) }, 0, 'beginner');
  assert.notEqual((ai.data as TavernData).phase, 'play', 'AI 同样必须开牌');
  console.log('tavern: forced challenge when only one hand left ok');
}

// 3. 开牌判定：含非主题非方片 → 成功罚上家；全主题（万能算主题）→ 失败罚自己
{
  const base = tavernInit(19);
  const mk = (cards: TCard[], punishedAmmo: number[]) => {
    const d = noBean(structuredClone(base.data as TavernData));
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
  assert.ok(ad.theme >= 0 && ad.theme <= 2, '下一轮重定主题');
  assert.match(after.message, /下一轮/, '术语应为下一轮');
  console.log('tavern: challenge / punishment / redeal ok');
}

// 3b. 信息隐藏：出牌消息只报张数，不泄露牌面
{
  const s = tavernInit(31);
  const d = noBean(structuredClone(s.data as TavernData));
  d.current = 0;
  const played = tavernPlay({ ...s, data: d }, 0, [0, 1]);
  assert.ok(!/[♠♥♣♦]/.test(played.message), `出牌消息不能报花色：${played.message}`);
  assert.ok(!/牌面朝下/.test(played.message), `出牌消息不应有多余说明：${played.message}`);
  assert.match(played.message, /出了 2 张牌/);
  console.log('tavern: hidden face message ok');
}

// 3c. 摊牌结果可关闭，但不推进牌局；下一轮重新可展示
{
  const base = tavernInit(23);
  const d = noBean(structuredClone(base.data as TavernData));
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
  assert.equal((next.data as TavernData).revealDismissed, false, '下一轮恢复可展示');
  console.log('tavern: reveal dismiss & reset ok');
}

// 3d. 大鹅偷看：首次消耗 1 次机会并开启本轮窗口，同轮内不限次
{
  const base = tavernInit(67);
  const d = noBean(structuredClone(base.data as TavernData));
  d.roles[0] = 'goose'; d.skillLeft[0] = 2; d.peekOpen = [false, false, false, false];
  const s = { ...base, data: d };
  const first = tavernPeek(s, 0, 1);
  const fd = first.data as TavernData;
  assert.equal(fd.skillLeft[0], 1, '首次偷看消耗一次机会');
  assert.equal(fd.peekOpen[0], true);
  assert.equal(fd.peekView?.target, 1);
  assert.deepEqual(fd.peekView?.cards.map(c => c.id), fd.hands[1].map(c => c.id), '看到目标真实手牌');
  const second = tavernPeek(first, 0, 3);
  assert.equal((second.data as TavernData).skillLeft[0], 1, '同一轮再偷看不再扣次数');
  assert.equal((second.data as TavernData).peekView?.target, 3);
  const next = tavernNext({ ...second, data: { ...(second.data as TavernData), phase: 'reveal', reveal: { cards: [], ok: true, challenger: 0, target: 1, live: true, revived: false, shot: 0 } } });
  assert.equal((next.data as TavernData).peekOpen[0], false, '下一轮窗口重置');
  const third = tavernPeek(next, 0, 2);
  assert.equal((third.data as TavernData).skillLeft[0], 0, '第二轮偷看再扣一次');
  assert.equal(tavernPeek(third, 0, 1).data === (third.data as TavernData), true, '第二轮窗口内仍可不限次');
  const round3 = tavernNext({ ...third, data: { ...(third.data as TavernData), phase: 'reveal', reveal: { cards: [], ok: true, challenger: 0, target: 1, live: true, revived: false, shot: 0 } } });
  const beforeDenied = structuredClone(round3);
  assert.equal(tavernPeek(round3, 0, 1).moves, beforeDenied.moves, '2 次机会用尽后下一轮不能偷看');
  console.log('tavern: goose peek window & 2 charges ok');
}

// 3e. 鲨鱼磕头：开牌阶段取消开牌；2 次、单挑不可用
{
  const base = tavernInit(71);
  const d = noBean(structuredClone(base.data as TavernData));
  d.roles = ['goose', 'goose', 'goose', 'shark'];
  d.skillLeft = [2, 2, 2, 2];
  d.current = 0;
  d.lastPlay = { seat: 3, cards: [card('x', d.theme === 0 ? 1 : 0, 6)] };
  d.ammo[3] = [1];
  const s = { ...base, data: d };
  const call = tavernCall(s, 0);
  assert.equal((call.data as TavernData).phase, 'call', '被开者是鲨鱼 → 进入开牌阶段');
  assert.equal((call.data as TavernData).current, 3);
  const begged = tavernBeg(call, 3);
  assert.equal((begged.data as TavernData).phase, 'play', '磕头取消开牌');
  assert.equal((begged.data as TavernData).reveal, null, '不摊牌');
  assert.equal((begged.data as TavernData).alive[3], true, '不吃枪');
  assert.equal((begged.data as TavernData).skillLeft[3], 1, '消耗一次磕头');
  // 双人单挑时磕头不可用
  const duel = structuredClone(begged.data as TavernData);
  duel.phase = 'call'; duel.current = 3; duel.pendingCall = { challenger: 0, target: 3 };
  duel.alive = [true, false, false, true];
  assert.equal(tavernBeg({ ...begged, data: duel }, 3).moves, begged.moves, '单挑不可用磕头');
  console.log('tavern: shark beg & 1v1 restriction ok');
}

// 3f. 小糖豆赖皮：唯一被动，首次中实弹变鬼魂继续；再次中实弹淘汰
{
  const base = tavernInit(83);
  const d = noBean(structuredClone(base.data as TavernData));
  d.roles = ['goose', 'goose', 'goose', 'bean'];
  d.skillLeft = [2, 2, 2, 0];
  d.current = 0;
  d.lastPlay = { seat: 3, cards: [card('x', d.theme === 0 ? 1 : 0, 6)] };
  d.ammo[3] = [1];
  const s = { ...base, data: d };
  const first = tavernChallenge(s, 0);
  const fd = first.data as TavernData;
  assert.equal(fd.alive[3], true, '赖皮免第一次实弹');
  assert.equal(fd.ghost[3], true, '变成鬼魂');
  assert.equal(fd.laiUsed[3], true);
  assert.equal(fd.reveal?.revived, true);
  assert.match(first.message, /谁说我死了/);
  const s2 = tavernNext(first);
  const d2 = structuredClone(s2.data as TavernData);
  d2.current = 0;
  d2.lastPlay = { seat: 3, cards: [card('y', d2.theme === 0 ? 1 : 0, 7)] };
  d2.ammo[3] = [1];
  const second = tavernChallenge({ ...s2, data: d2 }, 0);
  assert.equal((second.data as TavernData).alive[3], false, '鬼魂再次中实弹才淘汰');
  assert.equal((second.data as TavernData).ghost[3], false);
  console.log('tavern: bean soul passive ok');
}

// 3g. 蛋仔掀桌：强制全场重新发牌，技能次数 2 次，保留弹药
{
  const base = tavernInit(97);
  const d = noBean(structuredClone(base.data as TavernData));
  d.roles = ['egg', 'goose', 'goose', 'goose'];
  d.skillLeft = [2, 2, 2, 2];
  const beforeAmmo = structuredClone(d.ammo);
  const beforeSeq = d.dealSeq;
  const s = { ...base, data: d };
  const flipped = tavernFlip(s, 0);
  const fd = flipped.data as TavernData;
  assert.equal(fd.dealSeq, beforeSeq + 1, '重新发牌');
  assert.deepEqual(fd.hands.map(h => h.length), [5, 5, 5, 5]);
  assert.deepEqual(fd.ammo, beforeAmmo, '弹药保留');
  assert.equal(fd.skillLeft[0], 1);
  const flipped2 = tavernFlip(flipped, 0);
  assert.equal((flipped2.data as TavernData).skillLeft[0], 0);
  assert.equal(tavernFlip(flipped2, 0), flipped2, '两次用尽');
  // 被开牌阶段也能掀桌
  const callee = structuredClone(flipped2.data as TavernData);
  callee.phase = 'call'; callee.current = 0; callee.pendingCall = { challenger: 3, target: 0 };
  callee.roles = ['goose', 'goose', 'goose', 'goose'];
  callee.skillLeft = [2, 2, 2, 2];
  callee.roles[0] = 'egg';
  const duringCall = tavernFlip({ ...flipped2, data: callee }, 0);
  assert.equal((duringCall.data as TavernData).phase, 'play', '开牌阶段掀桌可打断');
  // 非自己回合也能掀桌
  const offTurn = structuredClone(callee);
  offTurn.phase = 'play'; offTurn.current = 2; offTurn.pendingCall = null;
  offTurn.roles = ['egg', 'goose', 'goose', 'goose']; offTurn.skillLeft = [2, 2, 2, 2];
  const offState = { ...flipped2, data: offTurn };
  assert.ok((tavern.actions!(offState) ?? []).some(a => a.id === 'flip'), '非自己回合也提供掀桌按钮');
  assert.equal((tavernFlip(offState, 0).data as TavernData).skillLeft[0], 1, '非自己回合掀桌扣一次');
  // 别人开对家的牌时也能掀桌
  const otherCall = structuredClone(offTurn);
  otherCall.phase = 'call'; otherCall.current = 2;
  otherCall.pendingCall = { challenger: 3, target: 2 };
  const otherState = { ...flipped2, data: otherCall };
  assert.ok((tavern.actions!(otherState) ?? []).some(a => a.id === 'flip'), '别人开牌时也提供掀桌按钮');
  const otherFlip = tavernFlip(otherState, 0);
  assert.equal((otherFlip.data as TavernData).phase, 'play', '掀桌打断别人的开牌');
  assert.equal((otherFlip.data as TavernData).pendingCall, null);
  // AI 蛋仔：别人开它对家（座位 3）的牌时也会抢先掀桌
  let aiFlipped = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const b = tavernInit(seed * 13);
    const cd = structuredClone(b.data as TavernData);
    cd.roles = ['goose', 'egg', 'goose', 'shark'];   // 座位 1 是蛋仔，对家 3 是鲨鱼
    cd.skillLeft = [2, 2, 2, 2]; cd.current = 0;
    cd.lastPlay = { seat: 3, cards: [card('x', cd.theme === 0 ? 1 : 0, 6)] };
    cd.ammo[3] = [0, 0, 1];
    let called = tavernCall({ ...b, data: cd }, 0);
    for (let t = 0; t < CALL_TICKS && (called.data as TavernData).phase === 'call'; t++) called = tavernTick(called);
    const fd2 = called.data as TavernData;
    if (fd2.phase === 'play' && fd2.skillLeft[1] === 1) aiFlipped++;
    assert.ok(fd2.phase === 'play' || fd2.phase === 'reveal' || fd2.phase === 'over', '开牌倒计时结束后状态合法');
  }
  assert.ok(aiFlipped >= 15, `AI 蛋仔应经常在别人开对家牌时掀桌，实际 ${aiFlipped}/30`);
  console.log('tavern: egg flip table anytime ok');
}

// 3h. 开牌倒计时：统一起 3 秒倒计时，期间不摊牌，到点才结算；接受开牌可提前，磕头可打断
{
  const base = tavernInit(107);
  const d = noBean(structuredClone(base.data as TavernData));
  d.roles = ['goose', 'goose', 'goose', 'goose'];
  d.current = 0;
  d.lastPlay = { seat: 3, cards: [card('x', d.theme === 0 ? 1 : 0, 5)] };
  d.ammo[3] = [0, 0, 1];
  const raw = structuredClone(d);
  const called = tavernCall({ ...base, data: structuredClone(raw) }, 0);
  let cur = called;
  assert.equal((cur.data as TavernData).phase, 'call', '开牌先进入倒计时，不瞬间结算');
  assert.equal((cur.data as TavernData).callWait, CALL_TICKS, '倒计时取满 6 tick');
  for (let i = 0; i < CALL_TICKS - 1; i++) {
    cur = tavernTick(cur);
    const cd = cur.data as TavernData;
    assert.equal(cd.phase, 'call', `第 ${i + 1} tick 仍在开牌阶段`);
    assert.equal(cd.reveal, null, '倒计时期间不提前摊牌');
  }
  const done = tavernTick(cur);
  assert.notEqual((done.data as TavernData).phase, 'call', '倒计时归零自动摊牌');
  assert.ok((done.data as TavernData).reveal, '产生摊牌结果');
  assert.equal((done.data as TavernData).callWait, 0);
  const early = tavernChallenge(called, 0);
  assert.ok((early.data as TavernData).reveal, '接受开牌可提前摊牌');
  const sd = structuredClone(raw);
  sd.roles = ['goose', 'goose', 'goose', 'shark'];
  sd.skillLeft = [2, 2, 2, 2];
  const sc = tavernCall({ ...base, data: sd }, 0);
  const begged = tavernBeg(tavernTick(sc), 3);
  assert.equal((begged.data as TavernData).phase, 'play', '倒计时中磕头可打断');
  assert.equal((begged.data as TavernData).reveal, null);
  console.log('tavern: reveal countdown ok');
}

// 4. 完整自动对局：AI 出牌/开牌/技能交替，最终剩一人并结算
{
  let st = tavernInit(2026);
  let steps = 0;
  while (st.status === 'playing' && steps < 600) {
    const d = st.data as TavernData;
    if (d.phase === 'reveal') st = tavernNext(st);
    else if (d.phase === 'call') st = tavernTick(st);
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
  assert.equal(rd.chooseRole, d.chooseRole, '再来一局保留所选角色');
  assert.deepEqual(rd.skillLeft, rd.roles.map(r => r === 'bean' ? 0 : 2), '再来一局技能次数重置');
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
  const d = s.data as TavernData;
  d.current = 0;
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

// 彩蛋：约 1/4 概率有 AI 座位被双面人顶替；座位只在 1/2/3，且强制小糖豆
{
  let withImpostor = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const d = tavernInit(seed).data as TavernData;
    assert.ok(d.impostor === -1 || (d.impostor >= 1 && d.impostor <= 3), `种子 ${seed} 的双面人座位非法：${d.impostor}`);
    if (d.impostor >= 1) {
      withImpostor++;
      assert.equal(d.roles[d.impostor], 'bean', `种子 ${seed} 双面人不是小糖豆`);
    }
  }
  assert.ok(withImpostor > 40 && withImpostor < 160, `双面人出现率应在 1/4 左右，实际 ${withImpostor}/400`);
  assert.equal((tavernInit(123).data as TavernData).impostor, (tavernInit(123).data as TavernData).impostor);
  // 整场固定：连续发牌、重发牌都不换座位
  for (let seed = 1; seed <= 60; seed++) {
    let s = tavernInit(seed);
    const first = (s.data as TavernData).impostor;
    for (let i = 0; i < 8; i++) {
      const d = s.data as TavernData;
      if (d.phase === 'reveal') s = tavernNext(s);
      else if (d.phase === 'over') break;
      else if (d.phase === 'call') s = tavernTick(s);
      else s = d.current === 0 ? tavernPlay(s, 0, d.selected.length ? d.selected : d.hands[0].length ? [0] : [])
        : tavernAiStep(s, d.current, 'normal');
      assert.equal((s.data as TavernData).impostor, first, `种子 ${seed} 第 ${i + 1} 步双面人换了座位`);
      if ((s.data as TavernData).phase === 'over') break;
    }
  }
  // 整局结束点「再来一局」才算新的一场，字段始终合法
  let s = tavernInit(9);
  for (let step = 0; step < 600 && (s.data as TavernData).phase !== 'over'; step++) {
    const d = s.data as TavernData;
    if (d.phase === 'reveal') s = tavernNext(s);
    else if (d.phase === 'call') s = tavernTick(s);
    else if (d.current === 0) s = tavernPlay(s, 0, d.hands[0].length ? [0] : []);
    else s = tavernAiStep(s, d.current, 'normal');
  }
  assert.equal((s.data as TavernData).phase, 'over', '应能走到终局');
  for (let i = 0; i < 10; i++) {
    s = tavernRestart(s);
    const im = (s.data as TavernData).impostor;
    assert.ok(im === -1 || (im >= 1 && im <= 3));
    if (im >= 1) assert.equal((s.data as TavernData).roles[im], 'bean');
  }
}
console.log('tavern: impostor easter egg ok');

console.log('all tavern tests passed');
