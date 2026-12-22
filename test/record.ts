import assert from 'node:assert/strict';
import { games } from '../src/games/index';
import { moveNotation, isRealMove } from '../src/notation';

const find = (id: string) => games.find(g => g.id === id)!;

// 1. 各棋种着法文字非空、含方名或坐标，局面快照可独立渲染
{
  const cases: { id: string; play: (g: any) => any }[] = [
    { id: 'gomoku', play: g => g.click(g.init(), '7,7') },
    { id: 'weiqi', play: g => g.click(g.init(), '4,4') },
    { id: 'connect6', play: g => g.click(g.init(), '7,7') },
    { id: 'reversi', play: g => g.click(g.init(), '2,3') },
    { id: 'connect4', play: g => g.click(g.init(), 'c3') },
    { id: 'shogi', play: g => { const a = g.init(); return g.click(g.click(a, '6,2'), '5,2'); } },
    { id: 'flight', play: g => g.action!(g.init(), 'roll') },
    { id: 'minesweeper', play: g => g.click(g.init(), '4,4') },
  ];
  for (const c of cases) {
    const g = find(c.id);
    const before = g.init();
    const after = c.play(g);
    if (!isRealMove(before, after)) continue; // 部分游戏首步是选中，跳过
    const text = moveNotation(g, before, after);
    assert.ok(text.length > 0, `${c.id} 着法文字不应为空`);
    // 复盘核心：历史快照必须能被 view 独立渲染
    const snap = structuredClone(after);
    const view = g.view(snap);
    assert.ok(Array.isArray(view.nodes), `${c.id} 局面快照应可渲染`);
    console.log(`  ${c.id}: ${text}`);
  }
  console.log('record: notation + snapshot renderable: ok');
}

// 2. 走子前后对比：移动类着法含起止坐标，且不吃子时不带「吃」
{
  const g = find('chess');
  const a = g.init();
  const s1 = g.click(a, '6,4');      // 选白兵
  const s2 = g.click(s1, '4,4');     // 兵前进两格
  const text = moveNotation(g, s1, s2);
  assert.ok(text.includes('6,4') && text.includes('4,4'), `移动着法应含起止坐标，实际: ${text}`);
  assert.ok(!text.includes('white'), `不应残留英文棋子名，实际: ${text}`);
  console.log('record: chess move coordinates: ok');
}

// 3. isRealMove：选中不算一手，落子才算
{
  const g = find('gomoku');
  const a = g.init();
  const selected = g.click(a, '0,0');  // 五子棋直接落子
  assert.equal(isRealMove(a, selected), true, '落子应算一手');
  const xq = find('xiangqi');
  const b = xq.init();
  const sel = xq.click(b, '9,0');      // 选车，仅选中
  assert.equal(isRealMove(b, sel), false, '选中不应算一手');
  console.log('record: isRealMove distinguishes select from move: ok');
}

// 4. 棋谱序列可完整回放：逐步走子、每步快照渲染、最终局面一致
{
  const g = find('gomoku');
  let s = g.init();
  const moves: string[] = [];
  const snaps: any[] = [structuredClone(s)];
  for (const id of ['7,7', '7,8', '8,7', '8,8', '6,6']) {
    const before = s;
    s = g.click(s, id);
    moves.push(moveNotation(g, before, s));
    snaps.push(structuredClone(s));
  }
  assert.equal(snaps.length, 6, '开局 + 5 手应有 6 个快照');
  for (const snap of snaps) assert.ok(g.view(snap).nodes.length > 0, '每个快照都应可渲染');
  assert.deepEqual(snaps[snaps.length - 1].data.board, s.data.board, '末快照应与最终局面一致');
  console.log('record: full replay sequence: ok');
}

// 5. 将棋标准记谱：▲△ + 筋段 + 成/不成/打/同
{
  const g = find('shogi');
  // ▲7六歩：先手步 (6,2)→(5,2)（file 9-2=7、rank 5+1=6）
  const a = g.init();
  const s1 = g.click(a, '6,2');
  const s2 = g.click(s1, '5,2');
  assert.equal(moveNotation(g, s1, s2), '▲7六歩', `实际: ${moveNotation(g, s1, s2)}`);
  // △7四歩：后手步 (2,2)→(3,2)
  const s3 = g.click(s2, '2,2');
  const s4 = g.click(s3, '3,2');
  assert.equal(moveNotation(g, s3, s4), '△7四歩', `实际: ${moveNotation(g, s3, s4)}`);
  // ▲7五歩 → △同歩：后手步吃掉刚走到 (4,2) 的先手步，用「同」
  const s5 = g.click(s4, '5,2');
  const s6 = g.click(s5, '4,2');
  const s7 = g.click(s6, '3,2');   // 选后手步（仅选中，不入谱）
  const s8 = g.click(s7, '4,2');   // 吃
  assert.equal(moveNotation(g, s5, s6), '▲7五歩');
  assert.equal(moveNotation(g, s7, s8), '△同歩', `实际: ${moveNotation(g, s7, s8)}`);
  // 升级：先手银 (3,0)→(2,0) → ▲9三銀成 / ▲9三銀不成
  let t: any = g.init();
  t.data.board[3][0] = { owner: 0, kind: 'S', promo: false };
  t = g.click(t, '3,0');
  t = g.click(t, '2,0');
  const promoted = g.click(t, '__promote');
  assert.equal(moveNotation(g, t, promoted), '▲9三銀成', `实际: ${moveNotation(g, t, promoted)}`);
  let u: any = g.init();
  u.data.board[3][0] = { owner: 0, kind: 'S', promo: false };
  u = g.click(u, '3,0');
  u = g.click(u, '2,0');
  const stayed = g.click(u, '__stay');
  assert.equal(moveNotation(g, u, stayed), '▲9三銀不成', `实际: ${moveNotation(g, u, stayed)}`);
  // 打入：先手持飞车打 5五 → ▲5五飛打
  let d: any = g.init();
  d.data.hand[0].push('R');
  d = g.clickHand(d, 'R#0');
  const dd = g.click(d, '4,4');
  assert.equal(moveNotation(g, d, dd), '▲5五飛打', `实际: ${moveNotation(g, d, dd)}`);
  console.log('record: shogi standard notation (▲7六歩/同/成/不成/打): ok');
}

console.log('all record tests passed');
