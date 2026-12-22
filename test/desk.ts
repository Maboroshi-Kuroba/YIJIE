/** 桌面牌守恒：收轮后旧牌离桌，plays 仍保留完整流水；当前一轮全部摊开，不再按手数静默截断。 */
import assert from 'node:assert/strict';
import { gdInit, gdPlay, gdPass, type GdData } from '../src/games/guandan';
import { candidateCombos as gdCombos } from '../src/guandan-rules';
import { ddInit, ddBid, ddPlay, ddPass, type DdData } from '../src/games/doudizhu';
import { onDesk, scatterDesk } from '../src/card-table';

// 1. 掼蛋：一家出、三家不出 → 收轮；旧牌离桌，新轮重新从 0 张开始
{
  let s = gdInit(7);
  const d = s.data as GdData;
  d.current = 0;
  d.leader = 0;
  const combo = gdCombos(d.hands[0], d.level, null, false)[0];
  const idxs = combo.cards.map(card => d.hands[0].findIndex(c => c.id === card.id));
  s = gdPlay(s, 0, idxs);
  assert.equal(onDesk(s.data as GdData).length, 1, '领出后桌面应有一手牌');

  s = gdPass(s, 3);
  s = gdPass(s, 2);
  s = gdPass(s, 1);
  let after = s.data as GdData;
  assert.equal(after.deskFrom, 5, '三家不出后旧牌应标记为已收走');
  assert.equal(onDesk(after).length, 0, '新轮开始前桌面应清空，不是把旧牌继续摊着');
  assert.equal(after.plays.length, 4, '完整流水不能丢，否则牌数对不上');

  const combo2 = gdCombos(after.hands[0], after.level, null, false)[0];
  const idxs2 = combo2.cards.map(card => after.hands[0].findIndex(c => c.id === card.id));
  s = gdPlay(s, 0, idxs2);
  after = s.data as GdData;
  assert.equal(onDesk(after).length, 1, '新轮第一手应重新出现在桌面');
  assert.equal(onDesk(after)[0].seq, 5, '新轮手号接着旧流水，位置不跳');

  const inHands = after.hands.reduce((n, h) => n + h.length, 0);
  const inPlays = after.plays.reduce((n, p) => n + p.cards.length, 0);
  assert.equal(inHands + inPlays, 108, '掼蛋整副牌必须守恒：手牌 + 全部出牌 = 108');
  console.log('desk: guandan trick boundary and card conservation ok');
}

// 2. 斗地主：两家不出 → 收轮；地主拿走底牌后，底牌只是展示用
{
  let s = ddInit(7);
  s = ddBid(s, (s.data as DdData).current, 3);
  let d = s.data as DdData;
  d.current = d.landlord;
  d.lastCombo = null;
  d.lastSeat = -1;
  s = ddPlay(s, d.landlord, [0]);
  assert.equal(onDesk(s.data as DdData).length, 1);

  const p1 = ((d.landlord + 1) % 3 + 3) % 3;
  const p2 = ((d.landlord + 2) % 3 + 3) % 3;
  s = ddPass(s, p1);
  s = ddPass(s, p2);
  d = s.data as DdData;
  assert.equal(d.deskFrom, 4, '两家不出后旧牌应标记为已收走');
  assert.equal(onDesk(d).length, 0, '斗地主收轮后桌面同样清空');
  assert.equal(d.plays.length, 3, '流水保留三家记录');

  const inHands = d.hands.reduce((n, h) => n + h.length, 0);
  const inPlays = d.plays.reduce((n, p) => n + p.cards.length, 0);
  assert.equal(inHands + inPlays, 54, '斗地主守恒：手牌（含已并入的底牌）+ 出牌 = 54');
  console.log('desk: doudizhu trick boundary and card conservation ok');
}

// 3. 桌面散牌：传进来的每一手都要渲染，不能再写死只画最近 9/10 手
{
  const mk = (seq: number, seat: number) => ({ seq, seat, who: `座位${seat}`, cards: ['A'] });
  const html = scatterDesk(Array.from({ length: 12 }, (_, i) => mk(i + 1, i % 3)), 3);
  assert.equal((html.match(/dd-desk-play/g) ?? []).length, 12, '12 手都在当前轮时一双手都不能少');
  console.log('desk: no silent truncation ok');
}

console.log('all desk tests passed');
