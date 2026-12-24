import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { games } from '../src/games/index';
import {
  junqi, junqiInit, junqiClick, junqiTargets, targetsFrom, judgeCombat, hasAnyLegalMove,
  isCampCell, isHQCell, uOfRow, COMPOSITION, RANK, ROWS, COLS,
  type JunqiData, type Piece, type PieceKind,
} from '../src/games/junqi';
import { chooseAiMove, legalMoves, AI_LEVELS } from '../src/ai';
import type { GameState } from '../src/types';

const at = (r: number, c: number) => r * COLS + c;
const cid = (r: number, c: number) => `${r},${c}`;
const piece = (id: string, owner: 0 | 1, kind: PieceKind, revealed = false): Piece =>
  ({ id, owner, kind, revealed });

function boardWith(entries: [number, Piece][]): JunqiData {
  const board: (Piece | null)[] = new Array(ROWS * COLS).fill(null);
  for (const [i, p] of entries) board[i] = p;
  return { board, selected: null, last: null, lastFrom: null, lastTo: null, rnd: 7, winner: null, log: '' };
}
const stateWith = (d: JunqiData, turn: 0 | 1 = 0): GameState => ({
  turn, status: 'playing', message: '', data: d, moves: 0,
});
const has = (list: string[], r: number, c: number) => list.includes(cid(r, c));

/* 1. 5×12 标准棋盘：每方 23 兵站 + 5 行营 + 2 大本营，山界河界两侧对称 */
{
  assert.equal(ROWS, 12);
  assert.equal(COLS, 5);
  for (const [lo, hi] of [[0, 5], [6, 11]]) {
    let posts = 0, camps = 0, hqs = 0;
    for (let r = lo; r <= hi; r++) for (let c = 0; c < COLS; c++) {
      if (isCampCell(r, c)) camps++;
      else if (isHQCell(r, c)) hqs++;
      else posts++;
    }
    assert.deepEqual([posts, camps, hqs], [23, 5, 2], '每半场应为 23 兵站 + 5 行营 + 2 大本营');
  }
  for (const c of [1, 3]) {
    assert.ok(isHQCell(0, c) && isHQCell(11, c));
  }
  // 对称性：u 相同处地形一致
  for (let r = 0; r <= 5; r++) for (let c = 0; c < COLS; c++) {
    assert.equal(isCampCell(r, c), isCampCell(11 - r, c));
    assert.equal(isHQCell(r, c), isHQCell(11 - r, c));
    assert.equal(uOfRow(r), uOfRow(11 - r));
  }
  console.log('junqi: 5x12 topology 23 posts / 5 camps / 2 HQs per side ok');
}

/* 2. 布阵：25 子编制精确、行营全空、军旗在大本营、雷在后两线、弹不在锋线 */
{
  for (const seed of [1, 42, 999, 123456]) {
    const s = junqiInit(seed);
    const d = s.data as JunqiData;
    assert.equal(d.board.length, 60);
    assert.ok(d.board.every(p => !p || !p.revealed), '开局全部为暗子');
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (isCampCell(r, c)) assert.equal(d.board[at(r, c)], null, '开局行营必须空置');
    }
    for (const owner of [0, 1] as const) {
      const mine = d.board.filter(p => p?.owner === owner);
      assert.equal(mine.length, 25);
      for (const [kind, count] of COMPOSITION) {
        assert.equal(mine.filter(p => p!.kind === kind).length, count, `${kind} 数量应为 ${count}`);
      }
      d.board.forEach((p, i) => {
        if (!p || p.owner !== owner) return;
        const r = Math.floor(i / COLS), c = i % COLS;
        if (p.kind === 'flag') assert.ok(isHQCell(r, c), '军旗必须在大本营');
        if (p.kind === 'mine') assert.ok(uOfRow(r) <= 1, '地雷必须在最后两线');
        if (p.kind === 'bomb') assert.ok(uOfRow(r) < 5, '炸弹不能在锋线');
      });
    }
  }
  console.log('junqi: authentic deployment composition & placement limits ok');
}

/* 3. 不可移动：军旗、地雷、大本营内的子 */
{
  const d = boardWith([
    [at(11, 1), piece('f', 0, 'flag')],
    [at(10, 0), piece('m', 0, 'mine')],
    [at(11, 3), piece('c', 0, 'commander')],   // 调入大本营的司令也不能再动
  ]);
  assert.deepEqual(junqiTargets(d, 'f'), []);
  assert.deepEqual(junqiTargets(d, cid(10, 0)), []);
  assert.deepEqual(junqiTargets(d, 'c'), []);
  console.log('junqi: flag / mine / HQ-occupant immobile ok');
}

/* 4. 行营：免疫攻击、每次一步但可走八向斜线（含斜入斜出） */
{
  const d = boardWith([
    [at(10, 1), piece('my', 0, 'commander')],     // 行营 (9,1) 的斜下邻
    [at(9, 1), piece('foe', 1, 'platoon')],       // 敌方行营内排长
    [at(8, 2), piece('my2', 0, 'platoon')],       // 另一枚己子测试从外斜入
  ]);
  const t1 = junqiTargets(d, cid(10, 1));
  const t2 = junqiTargets(d, cid(8, 2));
  assert.ok(!has(t1, 9, 1), '行营中的敌子即使司令也不可攻击');
  // 相邻行营之间也受行营保护：敌子站在 (9,1) 行营时，(8,2) 的我方棋子同样不能吃它
  assert.ok(!has(t2, 9, 1), '行营保护对相邻行营同样生效');
  // 空行营可斜入：(8,2) 是中心行营（u=3,c=2），周边 (7,1) 非行营可沿斜线进 (8,2)
  const d2 = boardWith([[at(7, 1), piece('p', 0, 'platoon')]]);
  const t3 = junqiTargets(d2, cid(7, 1));
  assert.ok(has(t3, 8, 2), '应能沿斜线公路进入行营 (7,1)→(8,2)');
  // 行营内每次只走一步：可斜出到 (7,0)（差一格），不能两步到 (6,0)
  const d3 = boardWith([[at(8, 2), piece('in', 0, 'regiment')]]);
  const t4 = junqiTargets(d3, cid(8, 2));
  assert.ok(has(t4, 7, 1) && has(t4, 7, 2) && has(t4, 7, 3), '行营内八向斜线/直线邻格均可走');
  assert.ok(!has(t4, 6, 2), '行营内每次只能走一步');
  console.log('junqi: camp protection & one-step 8-way movement ok');
}

/* 5. 山界河界：只有 c=0、2、4 可跨中带 */
{
  // c=1 有公路线和铁路横线，但正前方 (5,1)→(6,1) 被山界阻断
  const d1 = boardWith([[at(5, 1), piece('a', 0, 'company')]]);
  const t1 = junqiTargets(d1, cid(5, 1));
  assert.ok(!has(t1, 6, 1), 'c=1 山界不可跨越');
  assert.ok(has(t1, 5, 0) && has(t1, 5, 2), '锋线横向公路仍可走');

  const d3 = boardWith([[at(5, 3), piece('b', 0, 'company')]]);
  assert.ok(!has(junqiTargets(d3, cid(5, 3)), 6, 3), 'c=3 河界不可跨越');

  for (const c of [0, 2, 4]) {
    const dc = boardWith([[at(5, c), piece('c', 0, 'company')]]);
    assert.ok(has(junqiTargets(dc, cid(5, c)), 6, c), `c=${c} 桥应可跨越`);
  }
  console.log('junqi: mountain/river border crossed only at 3 bridges ok');
}

/* 6. 铁路：非工兵直线不拐弯不穿子；工兵 BFS 连续拐弯不穿子 */
{
  const straight = boardWith([[at(1, 1), piece('r', 0, 'regiment')]]);
  const rt = junqiTargets(straight, cid(1, 1));
  assert.ok(has(rt, 1, 4) && has(rt, 1, 0), '铁路横向整线任意步');
  assert.ok(!has(rt, 2, 0), '非工兵不能在 (1,0) 拐弯南下到 (2,0)');
  assert.ok(has(rt, 2, 1) && !has(rt, 3, 1), '(2,1) 公路一格可到，但 c=1 无纵向铁路不能继续直行到 (3,1)');

  const bend = boardWith([[at(1, 1), piece('e', 0, 'engineer')]]);
  const et = junqiTargets(bend, cid(1, 1));
  assert.ok(has(et, 2, 0), '工兵可在 (1,1)→(1,0)→(2,0) 铁路转弯');
  assert.ok(has(et, 6, 0), '工兵可沿左侧铁路跨桥一路到 (6,0)');

  // 挡子：上下纵向铁路均被堵死时，工兵也不能从任何环路绕入该区间深处
  const block = boardWith([
    [at(3, 0), piece('e', 0, 'engineer')],
    [at(2, 0), piece('own', 0, 'platoon')],     // 上方己子挡路
    [at(4, 0), piece('foe', 1, 'platoon')],     // 下方敌子挡路（可撞不可越过）
  ]);
  const bt = junqiTargets(block, cid(3, 0));
  assert.ok(!has(bt, 2, 0), '己方棋子挡路不可吃');
  assert.ok(has(bt, 4, 0), '相邻方向第一枚敌子可攻击');
  assert.ok(!has(bt, 1, 0) && !has(bt, 5, 0), '上下封锁后不可越过己子/敌子深入纵轨');
  assert.ok(has(bt, 3, 1), '同时保留一格公路横移');
  console.log('junqi: rail straight vs engineer turn + blocking ok');
}

/* 7. 裁判全分支 + 碰撞亮明 + 暗子正反面视角 */
{
  assert.equal(judgeCombat('commander', 'general'), 'attacker');
  assert.equal(judgeCombat('platoon', 'regiment'), 'defender');
  assert.equal(judgeCombat('division', 'division'), 'mutual');
  assert.equal(judgeCombat('bomb', 'commander'), 'mutual');
  assert.equal(judgeCombat('commander', 'bomb'), 'mutual');
  assert.equal(judgeCombat('engineer', 'mine'), 'attacker');
  assert.equal(judgeCombat('bomb', 'mine'), 'mutual');
  assert.equal(judgeCombat('division', 'mine'), 'defender');
  assert.equal(judgeCombat('bomb', 'flag'), 'flag');
  assert.equal(judgeCombat('platoon', 'flag'), 'flag');

  // 大吃小且双方亮明
  const d1 = boardWith([
    [at(8, 0), piece('a', 0, 'commander', false)],
    [at(8, 1), piece('b', 1, 'division', false)],  // (8,1) 非行营
    [at(0, 4), piece('e', 1, 'platoon')],         // 远处留一枚敌活动子，避免直接判困毙终局
  ]);
  let s = junqiClick(stateWith(d1), cid(8, 0));
  s = junqiClick(s, cid(8, 1));   // 点敌方格子（玩家点棋子/格子都走 cellId）
  const nd1 = s.data as JunqiData;
  assert.equal(nd1.board[at(8, 1)]!.id, 'a');
  assert.equal(nd1.board[at(8, 1)]!.revealed, true, '存活进攻子碰撞后亮明');
  assert.equal(nd1.board[at(8, 0)], null);
  assert.equal(s.turn, 1);
  assert.equal(s.moves, 1);

  // 小吃大反被吃，防守子亮明并留在原地
  const d2 = boardWith([
    [at(8, 0), piece('a', 0, 'platoon', false)],
    [at(8, 1), piece('b', 1, 'commander', false)],
  ]);
  const s2 = junqiClick(junqiClick(stateWith(d2), cid(8, 0)), cid(8, 1));
  const nd2 = s2.data as JunqiData;
  assert.equal(nd2.board[at(8, 0)], null);
  assert.equal(nd2.board[at(8, 1)]!.id, 'b');
  assert.equal(nd2.board[at(8, 1)]!.revealed, true);

  // 暗子背面视角：turn=0 时己方看正面 red-，敌未亮明子看 back.svg；turn=1 反过来
  const v0 = junqi.view(stateWith(d2, 0)).nodes.filter(n => n.sprite);
  assert.equal(v0.find(n => n.id === cid(8, 0))!.sprite, './assets/junqi/red-platoon.svg');
  assert.equal(v0.find(n => n.id === cid(8, 1))!.sprite, './assets/junqi/back.svg');
  const v1 = junqi.view(stateWith(d2, 1)).nodes.filter(n => n.sprite);
  assert.equal(v1.find(n => n.id === cid(8, 1))!.sprite, './assets/junqi/black-commander.svg');
  assert.equal(v1.find(n => n.id === cid(8, 0))!.sprite, './assets/junqi/back.svg');

  // 非碰撞普通移动不改变暗子状态
  const d3 = boardWith([[at(10, 0), piece('a', 0, 'platoon', false)]]);
  const s3 = junqiClick(junqiClick(stateWith(d3), cid(10, 0)), cid(9, 0));
  assert.equal((s3.data as JunqiData).board[at(9, 0)]!.revealed, false);
  console.log('junqi: all combat branches + reveal & dark-back perspective ok');
}

/* 8. 夺旗立即获胜 & 困毙（对方无合法着法）获胜 */
{
  const d = boardWith([
    [at(1, 1), piece('eng', 0, 'engineer')],
    [at(0, 1), piece('f', 1, 'flag')],          // 大本营军旗可由相邻线路进入攻击
  ]);
  // 工兵走铁路：(1,1)→(1,0)→(0,0)→? 军旗在 (0,1) 公路一格直连
  const t = junqiTargets(d, cid(1, 1));
  assert.ok(has(t, 0, 1), '相邻敌旗应可进攻');
  const s = junqiClick(junqiClick(stateWith(d), cid(1, 1)), cid(0, 1));
  assert.equal(s.status, 'win0');
  assert.equal((s.data as JunqiData).winner, 0);
  assert.ok(s.message.includes('军旗') && s.message.includes('获胜'));

  // 对方只剩军旗与地雷（均不可动）→ 我方走一手后判困毙胜
  const d4 = boardWith([
    [at(6, 2), piece('my', 0, 'platoon')],
    [at(0, 1), piece('f', 1, 'flag')],
    [at(0, 0), piece('m', 1, 'mine')],
  ]);
  assert.equal(hasAnyLegalMove(d4.board, 1), false);
  const s4 = junqiClick(junqiClick(stateWith(d4), cid(6, 2)), cid(5, 2));   // (6,2)→(5,2) 中桥公路
  assert.equal(s4.status, 'win0', '困毙应判当前行棋方胜');
  assert.ok(s4.message.includes('困毙'));
  console.log('junqi: flag capture & stalemate victory ok');
}

/* 9. 点击合法性保持 data 引用（AI samePosition 契约）与选中/路线高亮 */
{
  const s0 = junqiInit(2024);
  const bad = junqiClick(s0, cid(0, 0));   // 点敌方棋子，无选中
  assert.equal(bad.data, s0.data, '非法点击不得克隆 data');
  assert.equal(bad.moves, 0);
  assert.equal(bad.turn, 0);

  // 构造一个可选中走子的简单局面看 view 高亮
  const d = boardWith([
    [at(10, 2), piece('p', 0, 'platoon')],
    [at(9, 2), piece('e', 1, 'regiment')],  // 直属上一格是敌子（(9,2) 非行营）→ 红吃子线
  ]);
  const sel = junqiClick(stateWith(d), cid(10, 2));
  const v = junqi.view(sel);
  const myNode = v.nodes.find(n => n.id === cid(10, 2) && n.sprite)!;
  assert.equal(myNode.active, 'selected');
  const foeNode = v.nodes.find(n => n.id === cid(9, 2) && n.sprite)!;
  assert.equal(foeNode.active, 'target');
  assert.equal(foeNode.clickable, true);
  assert.ok(v.overLines.some(l => l.color === '#e5484d' && !l.dash), '应有红色吃子线');
  assert.ok(v.lines.length > 50, '应画出完整公路与铁路底纹线');
  console.log('junqi: click immutability contract & selection/route highlight ok');
}

/* 10. 重新布阵 action：手数不变、行营仍空；AI legalMoves 排除 redeploy 且全部走完一手 */
{
  const s = junqiInit(555);
  const acts = junqi.actions!(s);
  assert.deepEqual(acts.map(a => a.id), ['redeploy']);
  const r = junqi.action!(s, 'redeploy');
  assert.equal(r.moves, 0);
  assert.equal(r.turn, 0);
  const rd = r.data as JunqiData;
  assert.equal(rd.board.filter(Boolean).length, 50);
  assert.equal(rd.board.filter((p, i) => p && isCampCell(Math.floor(i / COLS), i % COLS)).length, 0);

  const g = games.find(x => x.id === 'junqi')!;
  const moves = legalMoves(g, s);
  assert.ok(moves.length > 10, '开局应有充足合法着法');
  assert.ok(moves.every(m => m.moves === 1 && m.turn === 1), 'legalMoves 不能混入不换手/不加手数的重布阵');
  assert.equal(junqi.actions!(r).length, 1);
  console.log('junqi: redeploy action & legalMoves cleanliness ok');
}

/* 11. AI 六档走子与连续自走合法性 + 子力大小顺序 */
{
  const order: PieceKind[] = ['commander', 'general', 'division', 'brigade', 'regiment', 'battalion', 'company', 'platoon', 'engineer'];
  for (let i = 1; i < order.length; i++) assert.ok(RANK[order[i - 1]] > RANK[order[i]]);

  const g = games.find(x => x.id === 'junqi')!;
  for (const lv of AI_LEVELS) {
    const t0 = Date.now();
    const next = chooseAiMove(g, junqiInit(4242), lv.id);
    assert.ok(next && next.moves === 1 && next.turn === 1, `${lv.id} 应走出合法一手`);
    assert.ok(Date.now() - t0 < 8000, `${lv.id} 思考耗时不应过长`);
  }
  let s = junqiInit(777);
  for (let i = 0; i < 16 && s.status === 'playing'; i++) {
    const legal = legalMoves(g, s);
    assert.ok(legal.length > 0);
    s = legal[i % legal.length];
    assert.equal(s.moves, i + 1);
  }
  console.log('junqi: 6 AI levels & 16-ply self-play legal ok');
}

/* 12. 素材齐全：12 子种 × 红黑 + 牌背 = 25 个 SVG */
{
  for (const name of [
    'back',
    'red-commander', 'black-commander', 'red-general', 'black-general', 'red-division', 'black-division',
    'red-brigade', 'black-brigade', 'red-regiment', 'black-regiment', 'red-battalion', 'black-battalion',
    'red-company', 'black-company', 'red-platoon', 'black-platoon', 'red-engineer', 'black-engineer',
    'red-bomb', 'black-bomb', 'red-mine', 'black-mine', 'red-flag', 'black-flag',
  ]) {
    assert.ok(existsSync(`assets/junqi/${name}.svg`), `缺少 assets/junqi/${name}.svg`);
  }
  assert.equal(junqi.rules.length, 7, '军旗中文规则应为 7 条与英日对齐');
  console.log('junqi: all 25 sprite assets & 7 rules ok');
}

console.log('all junqi tests passed');
