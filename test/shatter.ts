/**
 * 「将死炸开」专项回归：
 *  - 碎片几何：确定性、无缝拼接、位移/旋转/透明度有界，终态碎片不会飞出棋盘太远
 *  - 王类识别：只认国象王 / 象棋帅将 / 将棋玉将王将，只炸输方，逼和与未终局不炸
 *  - 真机规则联动：国象傻瓜将死后 data.fallen 指向被将死的白王
 */
import assert from 'node:assert/strict';
import { makeShatterPlan, royalTargetOf, hasRoyal, shatterReach } from '../src/shatter';
import { chess } from '../src/games/chess';

const fakeState = (over: any = {}) => ({
  turn: 0, status: 'playing', message: '', data: {}, moves: 0, ...over,
});
const fakeView = (pieces: { id: string; sprite: string }[]) => ({
  width: 420, height: 420,
  nodes: [
    { id: '7,4', x: 100, y: 100, shape: 'rect', w: 40, h: 40 },
    ...pieces.map(p => ({ id: p.id, x: 100, y: 100, r: 17, sprite: p.sprite })),
  ],
}) as any;

/* 1. 三大棋类才参与，其余棋类不炸 */
{
  assert.equal(hasRoyal('chess'), true);
  assert.equal(hasRoyal('xiangqi'), true);
  assert.equal(hasRoyal('shogi'), true);
  assert.equal(hasRoyal('gomoku'), false, '五子棋没有王，不该炸');
  assert.equal(hasRoyal('junqi'), false, '军棋没有王，不该炸');
  console.log('shatter: only royal games participate ok');
}

/* 2. 碎片几何：可复现、18 块、终态有界 */
{
  const a = makeShatterPlan('./assets/chess-v3/white-K.svg', 200, 160, 17, 'chess|4|7,4|win1');
  const b = makeShatterPlan('./assets/chess-v3/white-K.svg', 200, 160, 17, 'chess|4|7,4|win1');
  const c = makeShatterPlan('./assets/chess-v3/white-K.svg', 200, 160, 17, 'chess|5|7,4|win1');
  assert.deepEqual(a, b, '同一终局重绘时碎片位置必须完全一致');
  assert.notDeepEqual(a, c, '不同终局应给出不同碎裂形态');
  assert.equal(a.shards.length, 18, '9 扇区 × (核心三角 + 外圈梯形)');
  assert.equal(a.sparks.length, 16);
  for (const s of a.shards) {
    assert.ok(s.poly.length >= 3 && s.poly.length <= 4, '碎片是多边形');
    assert.ok(s.poly.every(([px, py]) => Math.hypot(px, py) <= 17 * 1.62 * 1.07), '裁剪点覆盖整枚棋子且不越界太多');
    assert.ok(s.delay >= 0 && s.delay < 1, '起飞延迟不能吃掉整段动画');
    assert.ok(s.alpha >= 0.7 && s.alpha <= 1, '残留碎片仍清晰可见');
    assert.ok(s.scale > 0.7 && s.scale < 1, '碎片略微收缩');
    assert.ok(Math.abs(s.rot) >= 18 && Math.abs(s.rot) <= 80, '碎片有可见旋转');
    assert.ok(Math.hypot(s.dx, s.dy) > 0, '每块碎片都得飞出去');
  }
  assert.ok(shatterReach(a) < 17 * 6, '碎片最远不超过棋子半径的若干倍');
  console.log('shatter: deterministic shard geometry ok');
}

/* 3. 王类识别：只炸输方，逼和/未终局/无王均不炸 */
{
  const kings = [
    { id: '7,4', sprite: './assets/chess-v3/white-K.svg' },
    { id: '0,4', sprite: './assets/chess-v3/black-K.svg' },
  ];
  const v = fakeView(kings);
  const alive = royalTargetOf('chess', fakeState(), v);
  assert.equal(alive, null, '未终局不炸');

  const draw = royalTargetOf('chess', fakeState({ status: 'draw', message: '逼和' }), v);
  assert.equal(draw, null, '国象逼和不炸王');

  const blackWins = royalTargetOf('chess', fakeState({ status: 'win1', moves: 4 }), v);
  assert.ok(blackWins, '黑方将死白方应触发');
  assert.equal(blackWins!.sprite, './assets/chess-v3/white-K.svg', '炸的是输方白王');
  assert.equal(blackWins!.r, 17);
  assert.equal(blackWins!.x, 100);
  assert.equal(blackWins!.key, 'chess|4|7,4|win1');

  const whiteWins = royalTargetOf('chess', fakeState({ status: 'win0', moves: 4 }), v);
  assert.equal(whiteWins!.sprite, './assets/chess-v3/black-K.svg', '红/白方胜时炸黑王');

  const xiq = fakeView([
    { id: '9,4', sprite: './assets/xiangqi/red-K.svg' },
    { id: '0,4', sprite: './assets/xiangqi/black-K.svg' },
  ]);
  assert.equal(royalTargetOf('xiangqi', fakeState({ status: 'win0' }), xiq)!.sprite,
    './assets/xiangqi/black-K.svg', '象棋炸黑将');

  const sho = fakeView([
    { id: '8,4', sprite: './assets/shogi/0-K.svg' },
    { id: '0,4', sprite: './assets/shogi/1-K.svg' },
  ]);
  assert.equal(royalTargetOf('shogi', fakeState({ status: 'win1' }), sho)!.sprite,
    './assets/shogi/0-K.svg', '将棋炸玉将');

  const other = royalTargetOf('gomoku', fakeState({ status: 'win0' }), v);
  assert.equal(other, null, '无王棋类即使在终局也不炸');
  console.log('shatter: royal target detection ok');
}

/* 4. 将棋「夺得敌方玉」：玉已离盘，靠 data.fallen 显式指定爆心 */
{
  // 玉已被吃离盘，盘上只剩胜方玉与落点格；落点格节点是爆心坐标的来源。
  const boardOnly: any = {
    width: 420, height: 420,
    nodes: [
      { id: '8,4', x: 100, y: 100, shape: 'rect' },
      { id: '0,4', x: 100, y: 100, shape: 'rect' },
      { id: '8,4', x: 100, y: 100, r: 19, sprite: './assets/shogi/0-K.svg' },
    ],
  };
  const noFallen = royalTargetOf('shogi', fakeState({ status: 'win0' }), boardOnly);
  assert.equal(noFallen, null, '盘上找不到输方的王且没有标记时，宁可不炸');
  const withFallen = royalTargetOf('shogi', fakeState({
    status: 'win0', moves: 27,
    data: { fallen: { id: '0,4', sprite: './assets/shogi/1-K.svg' } },
  }), boardOnly);
  assert.ok(withFallen, '夺得敌方玉仍应炸开');
  assert.equal(withFallen!.sprite, './assets/shogi/1-K.svg');
  assert.equal(withFallen!.x, 100, '爆心取落点格坐标');
  console.log('shatter: captured jade uses explicit fallen marker ok');
}

/* 5. 真实国象：傻瓜将死 f3 e5 / g4 Qh4# 会写入 data.fallen */
{
  let s = chess.init();
  const step = (from: string, to: string) => { s = chess.click(s, from); s = chess.click(s, to); };
  step('6,5', '5,5');   // f2-f3
  step('1,4', '3,4');   // e7-e5
  step('6,6', '4,6');   // g2-g4
  step('0,3', '4,7');   // Qd8-h4#
  assert.equal(s.status, 'win1', '黑后 h4 将死白王');
  assert.match(s.message, /将死/);
  assert.equal(s.data.fallen.sprite, './assets/chess-v3/white-K.svg', '标记输方白王');
  const t = royalTargetOf('chess', s, chess.view(s));
  assert.ok(t, '渲染层能定位被炸的白王');
  assert.equal(t!.sprite, './assets/chess-v3/white-K.svg');
  console.log('shatter: real fool\'s mate writes fallen royal ok');
}

console.log('shatter: ALL OK');
