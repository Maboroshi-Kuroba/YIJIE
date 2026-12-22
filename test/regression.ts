import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { games } from '../src/games/index';
import { legalMoves } from '../src/ai';
import { moveNotation } from '../src/notation';
import { planFx } from '../src/fx';
import { scatterDesk } from '../src/card-table';
import { parseCombo, beats, handPower, faceSuits, shuffledDeck, type Card } from '../src/doudizhu-rules';
import { ddInit, ddBid, ddPlay, ddPass, ddHint, doudizhu, type DdData } from '../src/games/doudizhu';
import { ddAiBid, ddAiChoose } from '../src/doudizhu-ai';

const ROOT = process.cwd();
const find = (id: string) => games.find(g => g.id === id)!;

// 1. 国际象棋：兵不能斜走空位，吃过路兵仍有效
{
  const chess = find('chess');
  let s = chess.click(chess.init(), '6,4');
  assert.equal(s.data.selected, '6,4');
  const bad = chess.click(s, '5,5');
  assert.equal(bad.moves, 0, '兵不应能斜走到空格');
  assert.equal(bad.data.selected, '6,4', '非法走法不应取消选中');

  const ep = chess.init();
  for (const row of ep.data.board) row.fill(null);
  ep.data.board[3][4] = { owner: 0, kind: 'P' };
  ep.data.board[3][5] = { owner: 1, kind: 'P' };
  ep.data.ep = [2, 5];
  let t = chess.click(ep, '3,4');
  t = chess.click(t, '2,5');
  assert.equal(t.data.board[3][5], null, '吃过路兵应移除旁边的敌方兵');
  assert.equal(t.data.board[2][5]?.owner, 0);
  console.log('chess pawn diagonal / en passant: ok');
}

// 2. 将棋：先手玉、后手王；后手棋子翻转；阵型 180° 镜像；飛車/角行位置正确
{
  const shogi = find('shogi');
  const b = shogi.init().data.board;
  assert.equal(b[7][7]?.kind, 'R', '先手飛車应在 2八 (7,7)');
  assert.equal(b[7][1]?.kind, 'B', '先手角行应在 8八 (7,1)');
  assert.equal(b[1][1]?.kind, 'R', '后手飛車应在 8二 (1,1)');
  assert.equal(b[1][7]?.kind, 'B', '后手角行应在 2二 (1,7)');
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const p = b[r][c];
    if (p?.owner !== 0) continue;
    const mirror = b[8 - r][8 - c];
    assert.ok(mirror, `后手阵型缺少镜像位置 ${8 - r},${8 - c}`);
    assert.equal(mirror.owner, 1);
    assert.equal(mirror.kind, p.kind);
  }
  const kings = shogi.view(shogi.init()).nodes.filter(n => n.sprite?.endsWith('-K.svg'));
  assert.equal(kings.length, 2);
  assert.ok(kings.some(n => n.sprite!.includes('/0-K.svg')));
  assert.ok(kings.some(n => n.sprite!.includes('/1-K.svg')));
  assert.ok(readFileSync(join(ROOT, 'assets/shogi/1-K.svg'), 'utf8').includes('rotate(180'));
  assert.ok(!readFileSync(join(ROOT, 'assets/shogi/0-K.svg'), 'utf8').includes('rotate(180'));
  console.log('shogi kings / orientation / mirrored setup / rook-bishop placement: ok');
}

// 3. 围棋：9 路 + 中国数子法 + 贴 3.5；停一手交互明确
{
  const weiqi = find('weiqi');
  assert.ok(weiqi.desc.includes('中国数子法') && weiqi.desc.includes('3.5'));
  const s = weiqi.init();
  s.data.board = Array.from({ length: 9 }, () => Array<number>(9).fill(1));
  const ended = weiqi.action(s, 'end');
  assert.equal(ended.status, 'win0');
  assert.ok(ended.message.includes('中国数子法') && ended.message.includes('3.5'), ended.message);
  assert.ok(ended.message.includes('黑 81 目'), ended.message);

  let p = weiqi.action(weiqi.init(), 'pass');
  assert.equal(p.status, 'playing', '单方停一手不应终局');
  p = weiqi.action(p, 'pass');
  assert.equal(p.status, 'win1', '空盘双方停一手，白棋靠贴目胜');
  assert.ok(p.message.includes('双方连续停一手') && p.message.includes('3.5'), p.message);
  console.log('weiqi chinese area scoring / komi 3.5 / passes: ok');
}

// 4. 斗兽棋：兽穴归属、陷阱战力归零
{
  const animal = find('animal');
  const RANK: Record<string, number> = { 象: 8, 狮: 7, 虎: 6, 豹: 5, 狼: 4, 狗: 3, 猫: 2, 鼠: 1 };
  const piece = (owner: 0 | 1, kind: string) => ({ owner, kind, rank: RANK[kind] });
  const blank = () => {
    const s = animal.init();
    s.data.board = Array.from({ length: 7 }, () => Array<unknown>(9).fill(null));
    return s;
  };

  let s = blank();
  s.data.board[6][3] = piece(0, '狗');
  s = animal.click(s, '6,3');
  let bad = animal.click(s, '6,4');
  assert.equal(bad.moves, 0, '不能进入己方兽穴');

  s = blank();
  s.data.board[0][3] = piece(0, '狗');
  s = animal.click(s, '0,3');
  const win = animal.click(s, '0,4');
  assert.equal(win.status, 'win0', '进入对方兽穴应获胜');

  s = blank();
  s.data.board[6][2] = piece(0, '猫');
  s.data.board[6][3] = piece(1, '象');
  s = animal.click(s, '6,2');
  const cap = animal.click(s, '6,3');
  assert.equal(cap.data.board[6][3]?.owner, 0, '陷阱里的象应能被猫吃掉');

  s = blank();
  s.data.board[6][2] = piece(0, '猫');
  s.data.board[6][3] = piece(1, '象');
  s.turn = 1;
  s = animal.click(s, '6,3');
  bad = animal.click(s, '6,2');
  assert.equal(bad.moves, 0, '站在对方陷阱里的棋子不能吃子');
  console.log('animal dens / traps: ok');
}

// 5. 中国象棋：选中后必须能渲染合法落点高亮并成功落子（象在底线不应崩溃）
{
  const xq = find('xiangqi');
  let s = xq.click(xq.init(), '9,0'); // 选红车
  assert.equal(s.data.selected, '9,0');
  const view = xq.view(s); // 曾经因黑象越界读取 b[-1] 在此抛异常
  const targets = view.nodes.filter(n => n.active === 'target');
  assert.ok(targets.length >= 2, '选中后应有合法落点高亮');
  assert.ok(targets.every(n => n.r! >= 20), '落点热区应足够大（r>=20）');
  s = xq.click(s, '8,0');
  assert.equal(s.data.board[8][0]?.kind, 'R', '应能成功落子');
  assert.equal(s.moves, 1);
  assert.equal(s.data.selected, null);
  // 黑象在底线时也能正常渲染（ regressions of border assault ）
  const s2 = xq.init();
  assert.doesNotThrow(() => xq.view(xq.click(s2, '0,2')));
  console.log('xiangqi select/highlight/move + elephant edge: ok');
}

// 6. 将棋：升级决策必须就地可完成，pending 时清掉误导高亮，点棋盘有明确引导
{
  const shogi = find('shogi');
  let s = shogi.init();
  s.data.board[3][0] = { owner: 0, kind: 'S', promo: false };
  s = shogi.click(s, '3,0');
  s = shogi.click(s, '2,0');
  assert.ok(s.data.pending, '进入升级区应触发升级决策');
  const view = shogi.view(s);
  const promoteBtn = view.nodes.find(n => n.id === '__promote');
  const stayBtn = view.nodes.find(n => n.id === '__stay');
  assert.ok(promoteBtn?.clickable && stayBtn?.clickable, '棋盘上应有可点的升级/不升级按钮');
  assert.ok(!view.nodes.some(n => n.active === 'target'), 'pending 时不应残留落点高亮');
  assert.ok(!view.nodes.some(n => n.clickable && n.sprite), 'pending 时棋子不应可点');
  // 点棋盘任意格只给引导，不改状态
  const guided = shogi.click(s, '5,5');
  assert.ok(guided.message.includes('升级') && guided.moves === s.moves);
  // 就地按钮完成升级
  const promoted = shogi.click(s, '__promote');
  assert.equal(promoted.data.board[2][0]?.promo, true, '应完成升级');
  assert.equal(promoted.data.pending, null);
  assert.equal(promoted.moves, 1);
  // 不升级分支
  s = shogi.init();
  s.data.board[3][0] = { owner: 0, kind: 'S', promo: false };
  s = shogi.click(s, '3,0');
  s = shogi.click(s, '2,0');
  const stayed = shogi.click(s, '__stay');
  assert.equal(stayed.data.board[2][0]?.promo, false, '应选择不升级');
  console.log('shogi in-board promotion buttons / no stale highlight: ok');
}

// 7. 动画规划：移动/吃子/落子/升级分别产生正确动画
{
  const piece = (id: string, sprite: string, x: number, y: number) => ({ id, sprite, x, y, r: 16 });
  const view = (nodes: ReturnType<typeof piece>[]) => ({ width: 400, height: 400, nodes });

  const slide = planFx(view([piece('a', 'red-R.svg', 10, 10)]), view([piece('b', 'red-R.svg', 50, 10)]));
  assert.equal(slide.filter(s => s.kind === 'slide').length, 1, '棋子移动应产生滑动动画');
  const move = slide.find(s => s.kind === 'slide')!;
  assert.equal(move.kind === 'slide' && move.dx, -40, '滑动起点应正确');

  const capture = planFx(
    view([piece('a', 'red-R.svg', 10, 10), piece('b', 'black-R.svg', 50, 10)]),
    view([piece('b', 'red-R.svg', 50, 10)]),
  );
  assert.equal(capture.filter(s => s.kind === 'slide').length, 1, '吃子后进攻方应滑动');
  assert.equal(capture.filter(s => s.kind === 'fade').length, 1, '被吃棋子应淡出');

  const placed = planFx(view([]), view([piece('7,7', 'black.svg', 30, 30)]));
  assert.equal(placed.filter(s => s.kind === 'pop').length, 1, '落子应产生弹出动画');

  const promoted = planFx(view([piece('a', '0-P.svg', 10, 10)]), view([piece('a', '0-Pp.svg', 10, 10)]));
  assert.equal(promoted.filter(s => s.kind === 'slide').length, 0, '原地升级不应误判为移动');
  assert.equal(promoted.filter(s => s.kind === 'fade').length, 1, '升级前形态应淡出');
  assert.equal(promoted.filter(s => s.kind === 'pop').length, 1, '升级后形态应弹出');
  console.log('move animation planning: ok');
}

// 8. 飞行棋：起飞、同色跳、撞机、回家反弹、掷 6 再掷、终点判定
{
  const flight = find('flight');
  const base = () => {
    const s = flight.init();
    s.data.seed = 1;
    return s;
  };
  const plane = (s: ReturnType<typeof base>, owner: number, n: number) =>
    s.data.planes.find((p: any) => p.owner === owner && p.n === n)!;

  let s = base();
  s.data.dice = 1;
  assert.ok(!flight.view(s).nodes.some(n => n.id.startsWith('plane-') && n.clickable), '基地里的飞机只有掷 6 才能动');
  s.data.dice = 6;
  assert.equal(flight.view(s).nodes.find(n => n.id === 'plane-0-0')!.clickable, true, '掷 6 应能起飞');
  let next = flight.click(flight.click(s, 'plane-0-0'), 'to-0-0');
  assert.equal(plane(next, 0, 0).pos, 0, '起飞应停在起飞点');

  s = base();
  s.data.dice = 1;
  plane(s, 0, 0).pos = 3;
  assert.equal(flight.click(s, 'to-0-0').data.planes[0].pos, 8, '落到自己颜色的格子应跳四格');

  s = base();
  s.data.dice = 1;
  plane(s, 0, 0).pos = 4;
  plane(s, 1, 0).pos = 31;   // 与红方进度 5 同处外圈第 43 格
  next = flight.click(s, 'to-0-0');
  assert.equal(plane(next, 0, 0).pos, 5, '红方应前进到该格');
  assert.equal(plane(next, 1, 0).pos, -1, '同格对手应被撞回基地');

  s = base();
  s.data.dice = 6;
  plane(s, 0, 0).pos = 55;
  assert.equal(flight.click(s, 'to-0-0').data.planes[0].pos, 53, '回家点数超出应反弹');

  s = base();
  s.data.dice = 6;
  plane(s, 0, 0).pos = 0;
  next = flight.click(s, 'to-0-0');
  assert.equal(next.turn, 0, '掷 6 后仍由本方行棋');
  assert.equal(next.data.extra, true, '掷 6 应标记再掷一次');
  assert.equal(plane(next, 0, 0).pos, 6, '正常前进六格');

  s = base();
  s.data.dice = 1;
  plane(s, 0, 0).pos = 56;
  assert.equal(flight.click(s, 'to-0-0').status, 'win0', '正好抵达终点应获胜');

  const a = base(), b = base();
  const ra = flight.action!(a, 'roll'), rb = flight.action!(b, 'roll');
  assert.equal(ra.data.dice, rb.data.dice, '同一种子掷出的骰子应一致（AI 搜索可复现）');
  assert.equal(ra.moves, 1, '掷骰子计一手');

  for (let seed = 0; seed < 50; seed++) {
    const s = base();
    s.data.seed = seed;
    for (let n = 0; n < 12; n++) {
      s.data.dice = null;
      const r = flight.action!(s, 'roll');
      const v = Number(r.message.match(/掷出 (-?\d+)/)?.[1]);
      assert.ok(v >= 1 && v <= 6, `骰子越界：${v}（种子 ${seed} 第 ${n + 1} 次）`);
      s.data.rolls++;
    }
  }
  console.log('flight: dice always in 1..6: ok');
  console.log('flight: takeoff / jump / capture / bounce / extra roll / win: ok');
}

// 9. 将棋：棋子不分阵营配色，普通黑字、升变红字，后手仍靠 180° 旋转区分
{
  const art = (file: string) => readFileSync(join(ROOT, 'assets/shogi', file), 'utf8');
  const normal = art('0-P.svg'), promoted = art('0-Pp.svg'), back = art('1-P.svg');
  assert.ok(normal.includes('fill="#1e2228"'), '普通将棋棋子应为黑字');
  assert.ok(!normal.includes('#c7332c') && !normal.includes('#b44436'), '普通棋子不应带红色');
  assert.ok(promoted.includes('fill="#c7332c"'), '升变棋子应为红字');
  assert.ok(!promoted.includes('#1e2228'), '升变棋子不应残留黑字');
  assert.ok(back.includes('fill="#f5e7cf"') && back.includes('#3a3f46'), '后手棋子应与先手同木色黑框');
  assert.ok(!back.includes('#e6e2d4') && !back.includes('#3e4654'), '不应残留按阵营区分的配色');
  assert.ok(back.includes('rotate(180'), '后手棋子仍须旋转 180° 表示朝向');
  console.log('shogi: colorless pieces / red promoted only: ok');
}

// 10. 黑白棋：夹击翻转、非法落点拒绝、无子可下自动跳过、终局数子
{
  const rev = find('reversi');
  let s = rev.init();
  // 黑在 (3,3)(4,4)，白在 (3,4)(4,3)；黑落 (2,3) 夹住 (3,3)? 不。经典：黑落 (3,2) 夹住 (3,3)... 需按实际盘面推演
  // 用已知开局：黑落 (2,3)，竖方向 (3,3)=白,(4,3)=黑 → 翻转 (3,3)
  s = rev.click(s, '2,3');
  assert.equal(s.data.board[3][3], 1, '黑棋应翻转被夹的白子');
  assert.equal(s.data.board[2][3], 1, '落点应为黑子');
  assert.equal(s.turn, 1, '落子后换手');
  const illegal = rev.click(rev.init(), '0,0');
  assert.deepEqual(illegal.data.board, rev.init().data.board, '非法落点应原样返回（棋盘不变）');
  assert.equal(illegal.moves, 0, '非法落点不计手');
  console.log('reversi: flip / illegal move / turn swap: ok');

  // 整局推演不变量：任何一手都只能把「对方」棋子翻成自己的颜色，己方棋子绝不改变。
  let seed = 20261121;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  let full = rev.init();
  let hands = 0;
  while (full.status === 'playing' && hands < 80) {
    const opts = legalMoves(rev, full);
    if (!opts.length) break;
    const next = opts[Math.floor(rnd() * opts.length)];
    const before = full.data.board as number[][];
    const after = next.data.board as number[][];
    const p = full.turn === 0 ? 1 : 2;
    const flipped: string[] = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const b = before[r][c], a = after[r][c];
      if (b === a) continue;
      if (b === 0) {
        assert.equal(a, p, `新落子必须是自己的颜色 (${r},${c})`);
      } else {
        assert.equal(b, 3 - p, `只能翻转对方棋子，却翻了己方 (${r},${c})`);
        assert.equal(a, p, `被翻的棋子应变成自己的颜色 (${r},${c})`);
        flipped.push(`${r},${c}`);
      }
    }
    assert.deepEqual(
      [...(next.data.lastFlips as [number, number][] | undefined ?? [])].map(x => x.join(',')).sort(),
      flipped.sort(),
      '高亮的被翻棋子应恰好等于实际翻转的棋子',
    );
    full = next;
    hands++;
  }
  assert.ok(hands > 30, `整局推演应能下满多数棋盘，实际 ${hands} 手`);
  console.log(`reversi: ${hands} 手整局推演，无翻己方棋子: ok`);
}

// 11. 四子棋：重力落子、横竖斜连四、平局判定
{
  const c4 = find('connect4');
  let s = c4.init();
  // 红在底行连 (0,0)(0,1)(0,2)，再投第 0 列落到底... 需构造：红 c0,c1,c2；黄垫底让红落在第 1 行
  const put = (state: any, col: number, p: number) => {
    const d = structuredClone(state.data);
    for (let r = 5; r >= 0; r--) if (!d.board[r][col]) { d.board[r][col] = p; break; }
    return { ...state, data: d };
  };
  // 红在倒数第 2 行 c0..c2，底行垫白子
  for (let c = 0; c < 3; c++) { s = put(s, c, 2); s = put(s, c, 1); }
  s = put(s, 3, 2);            // c3 底行垫白，红落到同层
  s.turn = 0;
  const next = c4.click(s, 'c3');
  assert.equal(next.status, 'win0', '红棋横连四应获胜');
  // 重力：首次投第 3 列落在最底行
  const t = c4.click(c4.init(), 'c3');
  assert.equal(t.data.board[5][3], 1, '棋子应落在该列最底部');
  assert.equal(t.data.board[4][3], 0, '上方应为空');
  console.log('connect4: gravity / connect-four win: ok');
}

// 12. 六子棋：黑首手一子、之后每手两子、连六判胜、长连黑负
{
  const c6 = find('connect6');
  let s = c6.init();
  s = c6.click(s, '7,7');
  assert.equal(s.turn, 1, '黑首手后换白');
  assert.equal(s.data.firstMove, false, '首手标记清除');
  assert.equal(s.moves, 1, '黑首手计一手');
  s = c6.click(s, '0,0');
  assert.equal(s.turn, 1, '白第一子后仍轮到白');
  assert.deepEqual(s.data.pending, [0, 0], '第一子进入 pending');
  assert.equal(s.moves, 1, '第一子不计手');
  s = c6.click(s, '0,1');
  assert.equal(s.turn, 0, '白第二子后换黑');
  assert.equal(s.data.pending, null, 'pending 清除');
  assert.equal(s.moves, 2, '白方两子计一手');

  // 连六：黑先在 (7,0..4) 五子，再落 (7,5) 连六
  const win = c6.init();
  for (let c = 0; c < 5; c++) win.data.board[7][c] = 1;
  win.data.firstMove = false;
  win.turn = 0;
  const won = c6.click(win, '7,5');
  assert.equal(won.status, 'win0', '黑棋连六应获胜');

  // 长连：黑已有 (7,0..4) 与 (7,6)，落 (7,5) 形成七连 → 黑负
  const over = c6.init();
  for (const c of [0, 1, 2, 3, 4, 6]) over.data.board[7][c] = 1;
  over.data.firstMove = false;
  over.turn = 0;
  const overState = c6.click(over, '7,5');
  assert.equal(overState.status, 'win1', '黑棋长连应判负');
  console.log('connect6: first-move / two-stone / six-in-row / overline: ok');
}

// 13. 扫雷：首击安全（init 不布雷、首击周围八格无雷）、插旗、胜负
{
  const ms = find('minesweeper');
  const init = ms.init();
  assert.equal(init.data.generated, false, 'init 时不应布雷');
  assert.equal((init.data.board as any[]).flat().filter((x: any) => x.mine).length, 0, 'init 棋盘应无雷');

  // 首击多个位置，验证永远安全且周围八格无雷
  for (const [r, c] of [[0, 0], [4, 4], [8, 8], [2, 6], [7, 1]]) {
    let s = ms.click(init, `${r},${c}`);
    const board = s.data.board as any[][];
    assert.equal(s.data.generated, true, '首击后应布雷');
    assert.equal(board[r][c].mine, false, `首击格 ${r},${c} 不应有雷`);
    assert.equal(board[r][c].open, true, '首击格应被翻开');
    let around = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < 9 && cc >= 0 && cc < 9 && board[rr][cc].mine) around++;
    }
    assert.equal(around, 0, `首击 ${r},${c} 周围八格不应有雷`);
    assert.equal(board.flat().filter((x: any) => x.mine).length, 10, '应布 10 枚雷');
  }

  // 插旗模式切换
  let s = ms.action!(init, 'flag');
  assert.equal(s.data.flagMode, true);
  s = ms.click(s, '3,3');
  assert.equal(s.data.board[3][3].flag, true, '插旗模式点击应插旗');
  assert.equal(s.data.board[3][3].open, false, '插旗不应翻开');
  console.log('minesweeper: first-click safe / no pre-generated mines / flag mode: ok');
}

// 14. 数独：初始无冲突、填对完成、填错标红
{
  const su = find('sudoku');
  const init = su.init();
  assert.equal(init.data.wrong.length, 0, '题目初始不应有冲突');
  // 点击给定格应无效
  assert.equal(su.click(init, '0,0'), init, '给定格不可选中');
  // 填第一行第一个空格 (0,2)，正确答案 4
  let s = su.click(init, '0,2');
  s = su.action!(s, 'n4');
  assert.equal(s.data.board[0][2], 4, '应填入数字');
  assert.equal(s.data.wrong.length, 0, '填对不应有冲突');
  s = su.action!(s, 'n9');
  assert.ok(s.data.wrong.length > 0, '填错应标红冲突');
  console.log('sudoku: given cells / fill / conflict detection: ok');
}

// 15. 华容道：打乱可解（能沿合法步还原）、只滑动相邻块
{
  const kl = find('klotski');
  const init = kl.init();
  const tiles = init.data.tiles as number[];
  assert.equal(tiles.length, 16, '应有 16 格');
  assert.equal(tiles.filter(v => v === 0).length, 1, '应恰有一个空位');
  // 与空位不相邻的块点击应无效
  const blank = tiles.indexOf(0);
  const br = Math.floor(blank / 4), bc = blank % 4;
  let far = -1;
  for (let i = 0; i < 16; i++) {
    const r = Math.floor(i / 4), c = i % 4;
    if (Math.abs(r - br) + Math.abs(c - bc) > 1) { far = i; break; }
  }
  const s0 = kl.click(init, `${Math.floor(far / 4)},${far % 4}`);
  assert.equal(s0, init, '非相邻块不可滑动');
  // 逆序回放打乱步骤，验证局面可沿合法步还原
  const scramble = init.data.scramble as number[];
  assert.ok(Array.isArray(scramble) && scramble.length > 0, '应记录打乱步骤');
  let t = { ...init, data: { ...init.data, tiles: [...tiles], last: null } };
  // scramble[i] 是打乱时「空位移到的位置」；撤销第 i 步要点其旧空位位置。
  // 旧空位序列为 [15, scramble[0], ..., scramble[m-1]]，逆序依次点击即还原。
  for (const pos of [15, ...scramble].reverse()) {
    const r = Math.floor(pos / 4), c = pos % 4;
    t = kl.click(t, `${r},${c}`);
  }
  assert.deepEqual(t.data.tiles, [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,0], '逆序回放应还原棋盘');
  assert.equal(t.status, 'win0', '还原后应判定获胜');
  console.log('klotski: shuffle reversible / adjacent-only slide: ok');
}

// 斗地主：牌型识别、比较、叫分、出牌、胜负、AI 决策
{
  const typeOf = (cards: number[]) => parseCombo(cards)?.type ?? 'null';

  assert.equal(typeOf([3]), 'single');
  assert.equal(typeOf([5, 5]), 'pair');
  assert.equal(typeOf([16, 17]), 'rocket');
  assert.equal(typeOf([7, 7, 7, 7]), 'bomb');
  assert.equal(typeOf([5, 5, 5, 9]), 'triple1');
  assert.equal(typeOf([5, 5, 5, 9, 9]), 'triple2');
  assert.equal(typeOf([3, 4, 5, 6, 7]), 'straight');
  assert.equal(typeOf([3, 3, 4, 4, 5, 5]), 'doubleStraight');
  assert.equal(typeOf([3, 3, 3, 4, 4, 4]), 'plane');
  assert.equal(typeOf([3, 3, 3, 4, 4, 4, 7, 8]), 'plane1');
  assert.equal(typeOf([3, 3, 3, 4, 4, 4, 7, 7, 8, 8]), 'plane2');
  assert.equal(typeOf([6, 6, 6, 6, 9, 10]), 'four2');
  assert.equal(typeOf([3, 4]), 'null', '不同单张不能组成对子');
  assert.equal(typeOf([11, 12, 13, 14, 15]), 'null', '顺子不能含 2');
  assert.equal(typeOf([13, 14, 15, 16, 17]), 'null', '顺子不能含王');

  assert.ok(beats(parseCombo([4, 4])!, parseCombo([3, 3])!), '对4 压 对3');
  assert.ok(!beats(parseCombo([3, 3])!, parseCombo([4, 4])!), '对3 不能压 对4');
  assert.ok(beats(parseCombo([3, 3, 3, 3])!, parseCombo([3, 4, 5, 6, 7])!), '炸弹压顺子');
  assert.ok(beats(parseCombo([16, 17])!, parseCombo([15, 15, 15, 15])!), '王炸压炸弹');
  assert.ok(!beats(parseCombo([3, 4, 5, 6, 7])!, parseCombo([4, 5, 6, 7, 8])!), '小顺子不能压大顺子');

  // 发牌：54 张分完，三家各 17，底牌 3
  const init = ddInit(12345);
  const dd = init.data;
  assert.equal(dd.hands[0].length + dd.hands[1].length + dd.hands[2].length + dd.bottom.length, 54);
  assert.equal(dd.phase, 'bid');

  // 叫分：不叫可推进，叫 3 分立即定地主
  let s = ddInit(1);
  const seat0 = (s.data as any).bidStart === 0 ? 0 : (s.data as any).bidStart;
  if ((s.data as any).bidStart !== 0) {
    for (let i = 0; i < 3 && (s.data as any).phase === 'bid'; i++) {
      const cur = (s.data as any).current;
      if (cur !== 0) s = ddBid(s, cur, cur === seat0 ? 3 : 0);
    }
  }
  if ((s.data as any).phase === 'bid') s = ddBid(s, 0, 3);
  assert.equal((s.data as any).phase, 'play', '叫 3 分后进入出牌阶段');
  assert.equal((s.data as any).hands.find((h: number[]) => h.length === 20).length, 20, '地主拿 20 张');
  assert.equal((s.data as any).landlord >= 0, true);

  // 出牌：自由出单张，计手并轮转；非法牌型不改变
  const cur = (s.data as any).current;
  if (cur === 0) {
    const before = s.moves;
    s = ddPlay(s, 0, [0]);
    assert.equal(s.moves, before + 1, '出牌计一手');
    const bad = ddPlay(s, (s.data as any).current, [0, 1]);
    // 可能合法（若两张同 rank），只断言不会抛错
    assert.ok(bad);
  }

  // 不出：无上一手时不能不出
  const p = ddInit(2);
  if ((p.data as any).bidStart === 0) {
    let q = ddBid(p, 0, 3);
    const passed = ddPass(q, 0);
    assert.equal(passed.message.includes('先出'), true, '先手不能不出');
  }

  // 回归：两家不出后应回到「上一手出牌者」重新领出，而不是第一个不出的人
  {
    const d: DdData = {
      phase: 'play',
      hands: [[3, 4], [5, 6], [7, 8]], handSuits: [[0, 1], [0, 1], [0, 1]],
      bottom: [], bottomSuits: [], suitMode: false,
      current: 1, landlord: 0,
      bids: [3, 0, 0], bidStart: 0, bidTurns: 3, highest: 3, highestSeat: 0,
      selected: [], lastCombo: parseCombo([15])!, lastSeat: 0, passCount: 0,
      plays: [], winner: -1, rnd: 1, dealSeq: 1, magicUsed: false,
    };
    const s0: any = { turn: 1, status: 'playing', message: '', data: d, moves: 0 };
    const p1 = ddPass(s0, 1);                       // 座位1（左边）不出
    assert.equal((p1.data as DdData).current, 2, '第一家不出后轮到第二家');
    const p2 = ddPass(p1, 2);                       // 座位2（右边）不出
    const d2 = p2.data as DdData;
    assert.equal(d2.current, 0, '两家不出应回到上一出牌者（座位0）重新领出');
    assert.equal(d2.lastCombo, null, '新一圈应清空上一手，可自由出牌');
    assert.equal(d2.passCount, 0, '新一圈连续不出数清零');

    // 三种出牌者都必须回到自己（防止只在座位0正确）
    for (const first of [0, 1, 2]) {
      const dd: DdData = { ...d, current: (first + 1) % 3, lastSeat: first, passCount: 0,
        hands: [[3], [4], [5]], handSuits: [[0], [0], [0]], plays: [] };
      let st: any = { turn: dd.current, status: 'playing', message: '', data: dd, moves: 0 };
      st = ddPass(st, (first + 1) % 3);              // 顺时针第一家不出
      st = ddPass(st, (first + 2) % 3);              // 第二家不出
      const after = st.data as DdData;
      assert.equal(after.current, first, `出牌者=${first}：两家不出后应回到该出牌者，而非第一个不出的人`);
    }
  }

  // 提示：给出合法组合
  const h = ddHint(init);
  assert.ok(h === init || Array.isArray((h.data as any).selected), '提示返回选中数组');

  // AI：叫分合法、出牌选择合法
  const power = handPower([17, 16, 15, 15, 15, 15, 14, 14, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.ok(power > 50, '强牌评分应较高');
  const aiState = ddInit(7);
  const bid = ddAiBid(aiState, (aiState.data as any).bidStart, 'king');
  assert.ok(bid >= 0 && bid <= 3, 'AI 叫分在 0..3');
  const choose = ddAiChoose(aiState, (aiState.data as any).bidStart, 'king');
  assert.ok(choose === null || (Array.isArray(choose) && choose.every(i => Number.isInteger(i))), 'AI 选牌为下标数组或不出');

  assert.equal(doudizhu.cardGame, true, '斗地主标记专用渲染层');

  // 回归：AI 座位通过通用 action 入口叫分/出牌必须推进状态（不能写死玩家座位 0）
  // 直接把 current 设成 AI 座位，模拟 AI 回合（不依赖随机的 bidStart）
  const aiSeat = 2;
  const aiTurnState = { ...ddInit(1) };
  (aiTurnState.data as any).current = aiSeat;   // AI 座位叫牌
  const afterAiBid = doudizhu.action!(aiTurnState, 'bid-3');
  assert.notEqual(afterAiBid, aiTurnState, 'AI 叫分应改变状态（否则会卡在叫牌中）');
  assert.equal((afterAiBid.data as any).landlord, aiSeat, 'AI 叫 3 分应成为地主');

  // 回归：AI 座位出牌（真实路径是 ddAiStep → ddPlay 传 indices）必须推进
  const playState = { ...afterAiBid };
  const beforeMoves = playState.moves;
  const afterPlay = ddPlay(playState, aiSeat, [0]);
  assert.ok(afterPlay.moves > beforeMoves, 'AI 出牌应推进手数');
  assert.equal((afterPlay.data as any).hands[aiSeat].length, 19, '出牌后地主手牌减少');
  console.log('doudizhu: AI action via generic entry advances state: ok');
  console.log('doudizhu: combos / compare / bid / play / pass / hint / AI: ok');
}

// 回归：同点数的牌必须显示不同花色（旧实现用点数算花色，三张 8 全是红桃）
{
  assert.deepEqual(faceSuits([8, 8, 8, 8]), [0, 1, 2, 3], '四张 8 应分到四种花色');
  assert.deepEqual(faceSuits([3, 3, 5]), [0, 1, 0], '不同点数各自从第一种花色开始');
  assert.deepEqual(faceSuits([16, 17, 9]), [-1, -1, 0], '王没有花色');
  // 真实发牌：任意一手里同 rank 的牌花色互不相同
  const deck: Card[] = shuffledDeck();
  for (const hand of [deck.slice(0, 17), deck.slice(17, 34), deck.slice(34)]) {
    const suits = faceSuits(hand);
    for (let i = 0; i < hand.length; i++) {
      for (let j = i + 1; j < hand.length; j++) {
        if (hand[i] === hand[j] && suits[i] === suits[j]) {
          assert.fail(`点数 ${hand[i]} 的两张牌分到了同一花色`);
        }
      }
    }
  }
  console.log('doudizhu: same-rank cards get distinct suits: ok');
}

// 散落出牌：位置只依赖稳定序号，新增一手不会让旧牌跳位
{
  const mk = (seq: number, seat: number) => ({ seq, seat, who: '玩家', cards: ['A'] });
  const poses = (html: string) =>
    [...html.matchAll(/--px:([\d.]+)%;--py:([\d.]+)%/g)].map(m => `${m[1]},${m[2]}`);
  const few = poses(scatterDesk([mk(1, 0), mk(2, 1), mk(3, 2)], 3));
  const many = poses(scatterDesk([mk(1, 0), mk(2, 1), mk(3, 2), mk(4, 0)], 3));
  assert.deepEqual(poses(scatterDesk([mk(1, 0), mk(2, 1), mk(3, 2)], 3)), few, '同一牌局重复渲染位置应完全一致');
  assert.deepEqual(many.slice(0, 3), few, '新增一手牌后，已有牌的桌面位置不应改变');

  // 出牌记录里的 seq 必须单调递增
  let s = ddInit(42);
  s = ddBid(s, (s.data as DdData).current, 3);
  let d = s.data as DdData;
  const landlord = d.landlord;
  const idx = d.hands[landlord].findIndex(c => c === 3);
  s = ddPlay(s, landlord, [idx >= 0 ? idx : 0]);
  d = s.data as DdData;
  s = ddPass(s, (landlord + 1) % 3);
  d = s.data as DdData;
  assert.deepEqual(d.plays.map(p => p.seq), [1, 2], '出牌序号应从 1 单调递增');
  console.log('card table: scatter positions stable / play seq monotonic: ok');
}

// 将棋打入规则：二歩 / 末行末两行禁手 / 香打前路空列合法 / 打歩诘禁手
{
  const shogi = find('shogi');
  // 干净空盘 + 双方玉；持驹、局外棋子按需摆放，避开初始布阵占位干扰
  const bare = (extra: [number, number, 0 | 1, string][], hand: string[]) => {
    const s: any = shogi.init();
    const b: any[][] = Array.from({ length: 9 }, () => Array(9).fill(null));
    b[8][4] = { owner: 0, kind: 'K', promo: false };   // 先手玉
    b[0][4] = { owner: 1, kind: 'K', promo: false };   // 后手玉
    for (const [r, c, o, k] of extra) b[r][c] = { owner: o, kind: k, promo: false };
    s.data.board = b;
    s.data.hand = { 0: [...hand], 1: [] };
    s.turn = 0;
    return s;
  };
  const pick = (s: any, k: string) => shogi.clickHand(s, `${k}#0`);
  const drop = (s: any, id: string) => shogi.click(s, id);

  // 二歩：第 5 列（c=4）有己方未成步就禁，清掉后同列可打
  let s = bare([[6, 4, 0, 'P']], ['P']);
  s = pick(s, 'P');
  assert.equal(drop(s, '4,4').message, '这里不能打入', '同列已有己方步应判二歩');
  const s2 = bare([], ['P']);
  const okCol = shogi.clickHand(s2, 'P#0');
  assert.ok(drop(okCol, '4,4').moves > okCol.moves, '空列应允许打步');

  // 末行/末两行禁手：步、香不得打最后一行（先手 r=0），桂不得打最后两行（r=0/1）
  s = bare([], ['L', 'N', 'P']);
  s = pick(s, 'L');
  assert.equal(drop(s, '0,1').message, '这里不能打入', '香不能打最后一行');
  s = pick(s, 'N');
  assert.equal(drop(s, '1,1').message, '这里不能打入', '桂不能打倒数第二行');
  assert.equal(drop(s, '2,1').moves, s.moves + 1, '桂打第 3 行应合法');

  // 回归：香打在「前方整列全空」的位置是合法的（旧代码误判成死驹禁手）
  s = bare([], ['L']);
  s = pick(s, 'L');
  assert.ok(drop(s, '5,1').moves > s.moves, '香打前路空列应合法（死驹只看位置，不看前方有无棋子）');

  // 打歩诘：用步打 (1,4) 直接把后手玉困死（玉在 5一，四周被封），是禁手
  // 对照：抽掉封 (1,5) 的银，玉能逃，只是王手不诘——合法
  const siege = (guard: boolean): [number, number, 0 | 1, string][] => {
    const a: [number, number, 0 | 1, string][] = [
      [1, 2, 0, 'S'], [1, 6, 0, 'S'], [2, 3, 0, 'G'], [5, 0, 1, 'P'],
    ];
    if (guard) a.push([2, 5, 0, 'S']);   // 封 (1,5)：有它才是诘
    return a;
  };
  const m = pick(bare(siege(true), ['P']), 'P');
  assert.equal(drop(m, '1,4').message, '这里不能打入', '打歩诘（步打直接将死）应是禁手');
  const c = pick(bare(siege(false), ['P']), 'P');
  const notMate = drop(c, '1,4');
  assert.equal(notMate.message, '王手！', '不构成诘的步打应合法并报王手');
  assert.equal(notMate.data.board[1][4]?.kind, 'P', '打入的步应落在 (1,4)');
  console.log('shogi drops: nifu / last-ranks / lance open file / ustepuzume ban: ok');
}

// 国象兵升变：不再强制变后，玩家自选后/车/象/马；AI 不卡在决策；棋谱标出选了什么
{
  const chess = find('chess');
  const bare = () => {
    const s: any = chess.init();
    for (const row of s.data.board) row.fill(null);
    s.data.board[7][4] = { owner: 0, kind: 'K' };   // 白王 e1
    s.data.board[0][4] = { owner: 1, kind: 'K' };   // 黑王 e8
    s.data.board[1][0] = { owner: 0, kind: 'P' };   // 白兵 a7，一步到底线
    s.data.castle = { wK: false, wQ: false, bK: false, bQ: false };
    s.data.ep = null; s.data.selected = null; s.data.last = null;
    s.turn = 0; s.moves = 0; s.status = 'playing';
    return s;
  };
  let s: any = chess.click(chess.click(bare(), '1,0'), '0,0');
  assert.ok(s.data.promo, '兵到底线应弹出升变选择，而不是直接变后');
  assert.equal(s.moves, 0, '升变决策期间不能算作一手');
  assert.deepEqual(chess.actions!(s).map(a => a.id), ['promo_Q', 'promo_R', 'promo_B', 'promo_N'], '四个升变选项都要有');
  const blocked = chess.click(s, '7,4');
  assert.equal(blocked.moves, 0, '没选升变前不能去走别的棋子');

  for (const k of ['Q', 'R', 'B', 'N']) {
    const done = chess.action!(s, `promo_${k}`);
    assert.equal(done.data.board[0][0]?.kind, k, `应能升变成 ${k}`);
    assert.equal(done.moves, 1, '选完就完成这一手');
    assert.equal(done.data.promo, undefined, 'pending 应清除');
    assert.equal(done.data.promoChoice, `0,0=${k}`);
  }
  assert.equal(chess.click(s, '__promo_N').data.board[0][0]?.kind, 'N', '棋盘就地按钮也要能选');

  const aiMoves = legalMoves(chess, bare());
  const kinds = aiMoves.filter(m => m.data?.board?.[0]?.[0]).map(m => m.data.board[0][0].kind);
  for (const k of ['Q', 'R', 'B', 'N']) assert.ok(kinds.includes(k), `AI 候选应包含升 ${k}`);
  assert.ok(aiMoves.every(m => !m.data?.promo), 'AI 候选必须是已完成的着法，不能卡在 pending');

  const nota = moveNotation(chess, bare(), chess.action!(s, 'promo_N'));
  assert.ok(nota.includes('a8=N') && nota.includes('升马'), `棋谱应写出 a8=N，实际：${nota}`);
  console.log('chess promotion: choose Q/R/B/N, ai candidates, notation: ok');
}

console.log('all regression tests passed');
