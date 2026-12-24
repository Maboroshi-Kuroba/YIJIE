import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { games } from '../src/games/index';
import { AI_LEVELS, AI_THINK_MS, chooseAiMove, legalMoves, analyzeOpponentIntent, makeEvaluator, type AiLevel } from '../src/ai';
import { personaOf, allPersonaIds, cardBombScene, skillTermsOf } from '../src/persona';
import { readCardIntent, intentLine, enemySeats, allySeats } from '../src/intent';
import { ddAiChoose } from '../src/doudizhu-ai';
import { unoAiStep } from '../src/uno-ai';
import { unoInit, type UnoData } from '../src/games/uno';
import type { DdData } from '../src/games/doudizhu';
import { speechText, VOICE_ORDER, VOICE_PROFILES, chineseVoices, assignVoice, voiceGender } from '../src/voice';
import type { GameState } from '../src/types';

const find = (id: string) => games.find(g => g.id === id)!;
const fixed = () => 0.999;   // 固定随机数，避开随机分支、保证可复现

// 1. 人机对弈棋种（排除单人游戏）：开局都能枚举出合法着法，六档难度都能走出一步（moves+1、轮次切换）
{
  assert.equal(AI_LEVELS.length, 6);
  assert.deepEqual(AI_LEVELS.map(l => l.name), ['新手', '菜鸟', '入门', '大师', '专家', '王者']);
  for (const g of games.filter(x => !x.solo && !x.cardGame)) {
    const open = legalMoves(g, g.init());
    assert.ok(open.length > 0, `${g.id} 开局应有合法着法`);
    for (const lv of AI_LEVELS) {
      const s = g.init();
      const next = chooseAiMove(g, s, lv.id as AiLevel, fixed);
      assert.ok(next, `${g.id}/${lv.id} 应能走出一步`);
      assert.equal(next!.moves, 1, `${g.id}/${lv.id} 走子后手数应为 1`);
    }
  }
  console.log('ai: all games x all levels produce a legal move: ok');
}

// 2. 枚举出的着法确实合法：AI 连走多手不崩、状态始终可继续
{
  for (const g of games.filter(x => !x.solo && !x.cardGame)) {
    let s = g.init();
    for (let i = 0; i < 6 && s.status === 'playing'; i++) {
      const next = chooseAiMove(g, s, 'beginner', fixed);
      assert.ok(next, `${g.id} 第 ${i + 1} 手应有合法着法`);
      s = next!;
      assert.ok(s.moves === i + 1);
    }
  }
  console.log('ai: self-play stays legal for 6 plies: ok');
}

// 3. 大师档会抓住五子棋的一步杀：四连 + 空位时优先成五
{
  const g = find('gomoku');
  const s = g.init();
  // 黑棋（玩家 0）在 (7,3..6) 四连，白棋已堵住 (7,2)，唯一成五点是 (7,7)
  for (let c = 3; c <= 6; c++) s.data.board[7][c] = 1;
  s.data.board[7][2] = 2;
  s.turn = 1;
  s.moves = 9;
  const next = chooseAiMove(g, s, 'master', fixed);
  assert.ok(next, '应能堵住黑棋成五点');
  assert.equal(next!.status, 'playing', '白棋堵住后不应立即分出胜负');
  assert.equal(next!.data.board[7][7], 2, 'AI 应落在 (7,7) 堵住四连');
  console.log('ai: blocks immediate five-in-a-row threat: ok');
}

// 4. 新手档随机性：固定随机数不同取值会走出不同着法
{
  const g = find('gomoku');
  const s = g.init();
  const a = chooseAiMove(g, s, 'novice', () => 0.01);
  const b = chooseAiMove(g, s, 'novice', () => 0.99);
  const pos = (x: GameState) => x.data.last?.join(',');
  assert.notEqual(pos(a!), pos(b!), '新手档不同随机数应走出不同着法');
  console.log('ai: novice randomness: ok');
}

// 5. 终局局面不再走子
{
  const g = find('gomoku');
  const won = { ...g.init(), status: 'win0' as const };
  assert.equal(chooseAiMove(g, won, 'expert', fixed), null);
  console.log('ai: terminal state returns no move: ok');
}

// 6. 同分着法随机化：将棋持驹打入分数完全相同，不同随机值应走出不同落点（不再固定套路）
{
  const g = find('shogi');
  const s = g.init();
  (s.data.hand as Record<number, string[]>)[0].push('P');
  // 记录棋盘快照，局面签名为「棋盘 + 手牌」
  const sig = (x: GameState) => JSON.stringify([x.data.board, x.data.hand]);
  const seen = new Set<string>();
  for (const r of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]) {
    const n = chooseAiMove(g, s, 'beginner', () => r);
    assert.ok(n, '持驹局面应能走出一步');
    seen.add(sig(n!));
  }
  assert.ok(seen.size >= 2, `同分打入应随机落点，实际只有 ${seen.size} 种（固定套路 bug）`);
  console.log('ai: tied-move randomization (shogi drops): ok');
}

// 7. 思考时长按难度递增，让「正在思考」可见
{
  const ids: AiLevel[] = ['novice', 'rookie', 'beginner', 'master', 'expert', 'king'];
  for (const id of ids) assert.ok(AI_THINK_MS[id] >= 200, `${id} 思考时长应至少 200ms`);
  for (let i = 1; i < ids.length; i++) {
    assert.ok(AI_THINK_MS[ids[i]] > AI_THINK_MS[ids[i - 1]], `${ids[i]} 思考时长应高于 ${ids[i - 1]}`);
  }
  console.log('ai: thinking time increases with level: ok');
}

// 8. AI 专属形象：18 款游戏各有角色、素材、独立台词风格
{
  const ids = allPersonaIds();
  assert.equal(ids.length, games.length, '每款游戏都应配置形象');
  assert.deepEqual([...ids].sort(), games.map(g => g.id).sort(), '形象 id 应与游戏一一对应');

  const names = new Set<string>();
  const titles = new Set<string>();
  const mottos = new Set<string>();
  for (const g of games) {
    const p = personaOf(g.id);
    assert.ok(p, `${g.id} 应有专属形象`);
    assert.ok(p!.name && p!.title && p!.motto, `${g.id} 角色资料应完整`);
    assert.ok(existsSync(p!.sprite.replace(/^\.\//, '')), `${g.id} 形象素材应存在`);
    names.add(p!.name); titles.add(p!.title); mottos.add(p!.motto);
    const init = g.init();
    for (const kind of ['thinking', 'moved', 'capture', 'captured', 'check', 'checked', 'fork', 'forked', 'pin', 'pinned', 'mate', 'checkmated', 'win', 'lose', 'idle', 'bombed', 'counter', 'read'] as const) {
      for (let i = 0; i < 20; i++) {
        const line = p!.quote(kind, init, '大师');
        assert.ok(typeof line === 'string' && line.length > 1, `${g.id}/${kind} 应生成台词`);
        assert.ok(!line.includes(p!.name), `${g.id}/${kind} 台词不应带角色名：${line}`);
      }
    }
  }
  assert.equal(names.size, games.length, '角色名应各不相同');
  assert.equal(titles.size, games.length, '称号应各不相同');
  assert.equal(mottos.size, games.length, '座右铭应各不相同');
  console.log('ai: 18 personas with unique names/assets/quotes: ok');
}

// 9. 生成式台词：同一情境大量生成应有多种说法（避免单一），且连续台词尽量不重复
{
  const kinds = ['thinking', 'moved', 'check', 'checked', 'capture', 'captured', 'fork', 'forked', 'pin', 'pinned', 'mate', 'checkmated', 'win', 'lose', 'idle'] as const;
  for (const g of games) {
    const p = personaOf(g.id)!;
    const s = g.init();
    for (const kind of kinds) {
      const lines = new Set<string>();
      for (let i = 0; i < 30; i++) lines.add(p.quote(kind, s, '大师'));
      assert.ok(lines.size >= 3, `${g.id}/${kind} 30 次生成应至少 3 种说法，实际 ${lines.size}`);
    }
  }
  // 连续同一情境调用不应立刻重复
  const p = personaOf('xiangqi')!;
  const s = find('xiangqi').init();
  let prev = p.quote('moved', s, '大师');
  for (let i = 0; i < 12; i++) {
    const cur = p.quote('moved', s, '大师');
    assert.notEqual(cur, prev, '连续台词不应完全相同');
    prev = cur;
  }
  console.log('ai: generative quotes vary & dedupe: ok');
}

// 10. 将棋羽田秀吉保留原设
{
  const p = personaOf('shogi')!;
  assert.equal(p.name, '羽田秀吉');
  assert.equal(p.motto, '初志貫徹');
  assert.ok(p.sprite.includes('haneda-shugo'));
  console.log('ai: shogi 羽田秀吉 preserved: ok');
}

// 11. 子力交换：低难度也不能白送皇后；白送的兵仍然要吃
{
  const g = find('chess');
  const make = (defended: boolean) => {
    const board: any[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
    board[7][7] = { owner: 0, kind: 'K' };
    board[0][7] = { owner: 1, kind: 'K' };
    board[7][3] = { owner: 0, kind: 'Q' };
    board[3][3] = { owner: 1, kind: 'P' };
    if (defended) board[0][3] = { owner: 1, kind: 'Q' };
    return {
      turn: 0, status: 'playing', message: '', moves: 0,
      data: { board, castle: { wK: false, wQ: false, bK: false, bQ: false }, ep: null, selected: null, last: null },
    } as GameState;
  };

  const defended = make(true);
  const safe = chooseAiMove(g, defended, 'beginner', fixed);
  assert.ok(safe, '应能走出一步');
  assert.notEqual(safe!.data.last, '3,3', '有保护的兵不能白吃（否则皇后被吃回）');
  assert.notEqual(safe!.data.board[3][3]?.owner, 0, '白皇后不能停在有保护的兵格');

  const free = make(false);
  const eat = chooseAiMove(g, free, 'beginner', fixed);
  assert.ok(eat, '应能走出一步');
  assert.equal(eat!.data.board[3][3]?.owner, 0, '白送的兵应该吃掉');
  console.log('ai: material exchange safety at low level: ok');
}

// 12. 台词看局面 + 配音文本清理
{
  const p = personaOf('chess')!;
  const mk = (whiteExtra: boolean, blackExtra: boolean) => {
    const board: any[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
    board[7][7] = { owner: 0, kind: 'K' };
    board[0][7] = { owner: 1, kind: 'K' };
    if (whiteExtra) board[7][3] = { owner: 0, kind: 'Q' };
    if (blackExtra) board[0][3] = { owner: 1, kind: 'Q' };
    return {
      turn: 0, status: 'playing', message: '', moves: 12,
      data: { board, castle: { wK: false, wQ: false, bK: false, bQ: false }, ep: null, selected: null, last: null },
    } as GameState;
  };
  const ahead = new Set<string>();
  const behind = new Set<string>();
  for (let i = 0; i < 40; i++) {
    ahead.add(p.quote('thinking', mk(true, false), '大师', 0));
    behind.add(p.quote('thinking', mk(false, true), '大师', 0));
  }
  assert.ok([...ahead].some(x => /子力领先|子力占优|优势在手/.test(x)), '子力领先时台词应体现优势');
  assert.ok([...behind].some(x => /子力落后|子力吃亏|落后也别慌/.test(x)), '子力落后时台词应体现劣势');
  assert.equal(speechText('这步不错（大师 · 中盘 · 第12手）'), '这步不错', '配音不应念出括号里的难度/手数');
  console.log('ai: situation-aware quotes & speech cleanup: ok');
}

// 13. 连炸现场：AI 台词会点名连炸点数、随炸数逐步崩溃
{
  const mkDd = (plays: { seat: number; type: string; cards: number[] }[]) =>
    ({ turn: 1, status: 'playing', message: '', moves: 24, data: { plays } }) as GameState;

  // 玩家 Q炸→K炸→A炸→2炸→王炸 五连，中间 AI 的 pass 不打断连炸
  const plays = [
    { seat: 0, type: '炸弹', cards: [12, 12, 12, 12] },
    { seat: 1, type: '不出', cards: [] },
    { seat: 2, type: '不出', cards: [] },
    { seat: 0, type: '炸弹', cards: [13, 13, 13, 13] },
    { seat: 1, type: '不出', cards: [] },
    { seat: 0, type: '炸弹', cards: [14, 14, 14, 14] },
    { seat: 0, type: '炸弹', cards: [15, 15, 15, 15] },
    { seat: 0, type: '王炸', cards: [16, 17] },
  ];
  const s = mkDd(plays);
  const scene = cardBombScene(s)!;
  assert.ok(scene, '斗地主应能读出连炸现场');
  assert.equal(scene.streak, 5, 'pass 不应打断连炸计数');
  assert.deepEqual(scene.labels, ['Q炸', 'K炸', 'A炸', '2炸', '王炸'], '连炸点数应按顺序列出');
  assert.equal(scene.lastSeat, 0, '最后一次出牌应是玩家');
  assert.ok(scene.lastIsBomb, '最后一手应为炸弹');

  // 被炸台词：王炸收尾时崩溃，且会念出连炸点数串
  const p = personaOf('doudizhu')!;
  const bombedLines = new Set<string>();
  for (let i = 0; i < 40; i++) bombedLines.add(p.quote('bombed', s, '大师', 1));
  assert.ok([...bombedLines].some(x => /王炸/.test(x)), '王炸收尾应有专属崩溃台词');
  assert.ok([...bombedLines].some(x => x.includes('Q炸、K炸')), '连炸台词应点名点数串');

  // 掼蛋（cards 是对象）也能读；中途夹一手非炸弹会打断计数
  const gdPlays = [
    { seat: 0, type: '炸弹', cards: [{ rank: 14 }, { rank: 14 }, { rank: 14 }, { rank: 14 }] },
    { seat: 0, type: '顺子', cards: [{ rank: 6 }] },
    { seat: 0, type: '炸弹', cards: [{ rank: 15 }, { rank: 15 }, { rank: 15 }, { rank: 15 }] },
    { seat: 1, type: '不出', cards: [] },
  ];
  const gdScene = cardBombScene(mkDd(gdPlays))!;
  assert.equal(gdScene.streak, 1, '非炸弹出牌应打断连炸');
  assert.ok(cardBombScene(find('xiangqi').init()) === null, '棋类没有 plays 应返回 null');

  // AI 自己反炸：连炸中反炸要用嚣张台词
  const counterState = mkDd([
    { seat: 0, type: '炸弹', cards: [12, 12, 12, 12] },
    { seat: 1, type: '炸弹', cards: [13, 13, 13, 13] },
  ]);
  const counterLines = new Set<string>();
  for (let i = 0; i < 20; i++) counterLines.add(p.quote('counter', counterState, '大师', 1));
  assert.ok([...counterLines].every(x => /炸/.test(x)), '反炸台词必须提到炸');
  console.log('ai: bomb-streak persona reactions: ok');
}

// 14. 「强项」句式只允许技术词（棋子名/称号不能混进来，否则会说出「玉将可是我的强项」）
{
  const re = /([^。！？，]+)可是我的强项/;
  for (const g of games) {
    const p = personaOf(g.id)!;
    const allowed = new Set(skillTermsOf(g.id));
    for (let i = 0; i < 400; i++) {
      const line = p.quote('idle', g.init(), '大师');
      const m = line.match(re);
      if (!m) continue;
      assert.ok(allowed.has(m[1]), `${g.id} 强项台词混入了非技术词：「${m[1]}」`);
    }
  }
  // 抽查：将棋 1000 条闲聊里绝不允许出现棋子/称号当强项
  const shogi = personaOf('shogi')!;
  const bad = /(玉将|成银|七冠|初志貫徹)可是我的强项/;
  for (let i = 0; i < 1000; i++) {
    assert.ok(!bad.test(shogi.quote('idle', find('shogi').init(), '入门')), '将棋强项台词不应出现棋子/称号');
  }
  console.log('ai: strong-suit quotes use skill terms only: ok');
}

// 15. 国象 AI：开局谱（意大利 + 双方王车易位）、防一步被杀
{
  const g = find('chess');
  // 白方第一步按谱走 e4（开局小册子生效）
  let b = chooseAiMove(g, g.init(), 'beginner', fixed)!;
  assert.ok(!b.data.board[6][4] && b.data.board[4][4]?.kind === 'P' && b.data.board[4][4]?.owner === 0,
    `白方第一步应按谱走 e4，实际 last=${b.data.last}`);
  // 双方按谱走完意大利：e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 c3，最后黑方也易位
  const expectedLast = ['3,4', '5,5', '2,2', '4,2', '3,2', '7,6', '2,5', '5,2', '0,6'];
  for (const exp of expectedLast) {
    const m = chooseAiMove(g, b, 'beginner', fixed)!;
    assert.equal(m.data.last, exp, `意大利谱手应走到 ${exp}，实际 ${m.data.last}`);
    b = m;
  }
  assert.equal(b.data.board[7][6]?.kind, 'K', '白王应易位到 g1');
  assert.equal(b.data.board[7][5]?.kind, 'R', '白车应跟着到 f1');
  assert.equal(b.data.board[0][6]?.kind, 'K', '黑王应易位到 g8');
  assert.equal(b.data.board[0][5]?.kind, 'R', '黑车应跟着到 f8');
  console.log('ai: chess opening book (Italian + castling): ok');

  // 防一步被杀：黑车在 e8 威胁 Re1#（底线杀），白后若贪吃 b7 兵就会被将杀
  const board: any[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
  board[7][6] = { owner: 0, kind: 'K' };              // 白王 g1
  board[6][5] = { owner: 0, kind: 'P' };              // f2
  board[6][6] = { owner: 0, kind: 'P' };              // g2
  board[6][7] = { owner: 0, kind: 'P' };              // h2
  board[3][3] = { owner: 0, kind: 'Q' };              // 白后 d5
  board[1][1] = { owner: 1, kind: 'P' };              // 黑兵 b7（贪吃的诱饵）
  board[0][4] = { owner: 1, kind: 'R' };              // 黑车 e8 威胁 Re1#
  board[0][7] = { owner: 1, kind: 'R' };              // 黑车 h8（保护 e8 车）
  board[0][3] = { owner: 1, kind: 'K' };              // 黑王 d8
  const threatened: GameState = {
    turn: 0, status: 'playing', message: '', moves: 20,
    data: { board, castle: { wK: false, wQ: false, bK: false, bQ: false }, ep: null, selected: null, last: null },
  } as GameState;
  const def = chooseAiMove(g, threatened, 'beginner', fixed)!;
  assert.ok(def, '应能走出一步');
  assert.notEqual(def.data.board[1][1]?.owner, 0, '不能贪吃 b7 兵而无视 Re1# 将杀威胁');
  for (const reply of legalMoves(g, def)) {
    const w = reply.status === 'win0' ? 0 : 1;
    assert.ok(!(reply.status !== 'playing' && w === 1),
      `AI 走后（last=${def.data.last}）黑方仍能一步将杀`);
  }
  console.log('ai: chess AI avoids mate-in-1: ok');
}

// 16. 对手意图引擎：识别「对手想干啥」（棋类吃子/一步胜、牌类读牌）、压制生效、台词点破
{
  const ev = (id: string) => makeEvaluator(find(id));

  // ① 棋类：五子棋黑棋四连，白方（AI）应能「看出」对手下一手就赢
  {
    const g = find('gomoku');
    const s = g.init();
    for (let c = 3; c <= 6; c++) s.data.board[7][c] = 1;
    s.data.board[7][2] = 2;
    s.turn = 1; s.moves = 9;
    const intent = analyzeOpponentIntent(g, s, 1, ev('gomoku'));
    assert.ok(intent, '应识别出对手的一步胜威胁');
    assert.ok(intent!.urgency >= 0.9, '一步胜意图应是最紧急');
    assert.ok(intent!.kind === 'mate' || intent!.kind === 'win', `意图应为 mate/win，实际 ${intent!.kind}`);
    assert.ok(/赢|连/.test(intent!.line), '意图描述应说明对手要赢');
    // 低难度（入门，depth=1）也要通过回调收到这个意图，并挡住成五点
    let seen: typeof intent = null;
    const move = chooseAiMove(g, s, 'beginner', fixed, i => { seen = i; });
    assert.ok(seen, 'chooseAiMove 应把看出的意图交给渲染层');
    assert.ok((seen as any).urgency >= 0.9, '回调里的意图应与识别结果一致');
    assert.equal(move!.data.board[7][7], 2, '入门档也应挡住黑棋成五点');
    console.log('ai: board intent detects opponent win-in-1 & callback: ok');
  }

  // ② 棋类：国象黑车能吃白后 → 明确点名「后」
  {
    const g = find('chess');
    const board: any[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
    board[7][4] = { owner: 0, kind: 'K' };              // 白王 e1
    board[0][4] = { owner: 1, kind: 'K' };              // 黑王 e8
    board[4][3] = { owner: 0, kind: 'Q' };              // 白后 d4（暴露）
    board[4][0] = { owner: 1, kind: 'R' };              // 黑车 a4，可横吃 d4
    const s: GameState = {
      turn: 0, status: 'playing', message: '', moves: 20,
      data: { board, castle: { wK: false, wQ: false, bK: false, bQ: false }, ep: null, selected: null, last: null },
    };
    const intent = analyzeOpponentIntent(g, s, 0, ev('chess'));
    assert.ok(intent, '应识别出对手要吃子');
    assert.equal(intent!.kind, 'capture', `应为 capture，实际 ${intent!.kind}`);
    assert.equal(intent!.target, '后', '应点名被吃的子是后');
    assert.ok(intent!.line.includes('后'), '台词素材应包含棋子名');
    assert.ok(intent!.urgency >= 0.8, '吃后属于紧急威胁');
    console.log('ai: board intent names the threatened piece: ok');
  }

  // ③ 牌类读牌：敌方要跑 / 队友要跑（让路）/ 憋大招 / 凑牌型 / 掼蛋对家
  {
    const mk = (hands: unknown[][], extra: any = {}): GameState => ({
      turn: 0, status: 'playing', message: '', moves: 10, data: { hands, ...extra },
    });
    // 斗地主：AI 是地主(seat 1)，玩家 seat 0 只剩 1 张
    const run = readCardIntent(
      mk([[3], Array(10).fill(5), Array(10).fill(6)], { landlord: 1 }), 'doudizhu', 1);
    assert.equal(run?.kind, 'run', '敌方剩 1 张应识别为要跑');
    assert.equal(run?.seat, 0);
    assert.equal(run?.urgency, 1);
    assert.ok(!run?.ally, '敌方不是队友');
    assert.ok(/只剩 1 张/.test(run!.line));

    // 斗地主：AI 是农民(seat 1)，队友 seat 2 剩 1 张 → 让路
    const ally = readCardIntent(
      mk([Array(9).fill(5), Array(9).fill(6), [3]], { landlord: 0 }), 'doudizhu', 1);
    assert.equal(ally?.kind, 'run');
    assert.equal(ally?.ally, true, '农民队友应标记为 ally');
    assert.ok(/让给他/.test(ally!.line));
    assert.ok(!intentLine(ally!).includes('别想跑'), '队友要跑不能喊别想跑');

    // 憋大招：敌方连着 3 手不出却还有 9 张
    const lurk = readCardIntent(mk(
      [Array(9).fill(5), Array(9).fill(6), Array(9).fill(7)],
      { landlord: 1, plays: [0, 1, 2].map(seat => ({ seat: 0, cards: [], type: '不出' })) },
    ), 'doudizhu', 1);
    assert.equal(lurk?.kind, 'lurk', '连续不出且牌多应识别为憋大招');

    // 凑牌型：敌方最近连出两手顺子
    const build = readCardIntent(mk(
      [Array(9).fill(5), Array(9).fill(6), Array(9).fill(7)],
      { landlord: 1, plays: [
        { seat: 0, cards: [3, 4, 5], type: '顺子' },
        { seat: 0, cards: [6, 7, 8], type: '顺子' },
      ] },
    ), 'doudizhu', 1);
    assert.equal(build?.kind, 'build', '连续走大牌应识别为凑牌型');

    // 掼蛋：对家 seat 2 剩 2 张（与 seat 1 不同队？1 与 2 不同队，seat 3 才是同队）
    assert.deepEqual(enemySeats('guandan', 1, undefined, 4), [0, 2]);
    assert.deepEqual(allySeats('guandan', 1, undefined, 4), [3]);
    const gdAlly = readCardIntent(
      mk([Array(9).fill(5), Array(9).fill(6), Array(9).fill(7), [3, 4]]), 'guandan', 1);
    assert.equal(gdAlly?.ally, true, '掼蛋对家剩 2 张应让路');

    // UNO：两家都是敌人
    assert.deepEqual(enemySeats('uno', 1, undefined, 3), [0, 2]);
    console.log('ai: card intent reads run/ally/lurk/build: ok');
  }

  // ④ 牌类 AI 实际决策：敌方剩 1 张时斗地主不送单张、UNO 出功能牌卡他
  {
    const ddState = (playerHand: number[]): GameState => {
      const hands = [playerHand, [3, 3, 7, 8, 9, 10, 11], [4, 5, 6, 12, 13, 14, 15]];
      return {
        turn: 0, status: 'playing', message: '', moves: 12,
        data: {
          phase: 'play', suitMode: false, hands,
          handSuits: hands.map(h => h.map(() => 0)),
          bottom: [], bottomSuits: [], current: 1, landlord: 1,
          bids: [0, 0, 0], bidStart: 0, bidTurns: 3, highest: 3, highestSeat: 1,
          selected: [], lastCombo: null, lastSeat: 1, passCount: 0,
          plays: [], winner: -1, rnd: 1, dealSeq: 1, magicUsed: false,
        } as DdData,
      };
    };
    const danger = ddAiChoose(ddState([3]), 1, 'king');
    const calm = ddAiChoose(ddState([3, 4, 5, 6, 7, 8, 9]), 1, 'king');
    assert.ok(danger && danger.length >= 2, '敌方剩 1 张时领出不能送小单张');
    assert.ok(calm && calm.length === 1, '没有跑牌威胁时仍按常规出小单张');

    // UNO：玩家(seat 0) 只剩 1 张，AI 手里同时有普通牌与 skip，应优先出 skip 卡他
    const us = unoInit(20261126);
    const ud = us.data as UnoData;
    ud.hands[0] = [{ c: 'r', v: '9' }];
    ud.hands[1] = [{ c: 'r', v: '5' }, { c: 'r', v: 'skip' }, { c: 'b', v: '3' }];
    ud.hands[2] = [{ c: 'g', v: '7' }, { c: 'g', v: '8' }, { c: 'y', v: '1' }];
    ud.discard = [{ c: 'r', v: '5' }];
    ud.currentColor = 'r';
    ud.current = 1; ud.phase = 'play'; ud.selected = -1; ud.pendingWild = -1;
    const blocked = unoAiStep(us, 1, 'expert').data as UnoData;
    assert.equal(blocked.discard[blocked.discard.length - 1].v, 'skip',
      '对手剩 1 张应出功能牌跳过他');
    // 对照：玩家牌还多，AI 按常规出小数字牌
    const us2 = unoInit(20261126);
    const ud2 = us2.data as UnoData;
    ud2.hands[0] = [{ c: 'r', v: '9' }, { c: 'g', v: '4' }, { c: 'b', v: '2' }];
    ud2.hands[1] = [{ c: 'r', v: '5' }, { c: 'r', v: 'skip' }, { c: 'b', v: '3' }];
    ud2.hands[2] = [{ c: 'g', v: '7' }, { c: 'g', v: '8' }, { c: 'y', v: '1' }];
    ud2.discard = [{ c: 'r', v: '5' }];
    ud2.currentColor = 'r';
    ud2.current = 1; ud2.phase = 'play'; ud2.selected = -1; ud2.pendingWild = -1;
    const normal = unoAiStep(us2, 1, 'expert').data as UnoData;
    assert.notEqual(normal.discard[normal.discard.length - 1].v, 'skip',
      '没有跑牌威胁时功能牌应留着');
    console.log('ai: card AIs act on opponent intent (no free single / block UNO): ok');
  }

  // ⑤ 台词：'read' 把意图点破，且队友要跑不会误喊别想跑
  {
    const g = find('chess');
    const s = g.init();
    const p = personaOf('chess')!;
    const capture = { kind: 'capture' as const, target: '后', urgency: 0.9, line: '你下一步想吃我的后' };
    let hit = false;
    for (let i = 0; i < 30; i++) if (/后|扑空|护住|挪开/.test(p.quote('read', s, '入门', 1, capture))) hit = true;
    assert.ok(hit, '识破吃子意图的台词应提到被吃的子');
    const ally = { kind: 'run' as const, target: '对家', urgency: 0.7, cardsLeft: 1, ally: true,
      line: '对家只剩 1 张，这手我让给他' };
    for (let i = 0; i < 40; i++) {
      const q = p.quote('read', s, '入门', 1, ally);
      assert.ok(!q.includes('别想跑'), `队友要跑不该喊别想跑：${q}`);
    }
    const run = { kind: 'run' as const, target: '你', urgency: 1, cardsLeft: 1,
      line: '你只剩 1 张了，这是要跑' };
    assert.ok(intentLine(run).includes('别想跑'));
    console.log('ai: read quotes name the intent, ally variant stays friendly: ok');
  }
}

// 音色分配：19 个角色都有独立声线，不同音色尽量铺满，音高/语速有明显区分
{
  assert.equal(VOICE_ORDER.length, games.length, '音色轮转表应覆盖全部游戏');
  const pairs = new Set<string>();
  const pitches: number[] = [];
  for (const id of VOICE_ORDER) {
    const p = VOICE_PROFILES[id];
    assert.ok(p, `${id} 应配置声线（含双面人）`);
    assert.ok(p.pitch >= 0.5 && p.pitch <= 1.65, `${id} 音高应在合理范围`);
    assert.ok(p.rate >= 0.7 && p.rate <= 1.35, `${id} 语速应在合理范围`);
    pairs.add(`${p.pitch}|${p.rate}`);
    pitches.push(p.pitch);
  }
  assert.equal(pairs.size, VOICE_ORDER.length, '每个角色的音高/语速组合应各不相同');
  assert.ok(Math.max(...pitches) - Math.min(...pitches) >= 0.8, '音高跨度应足以听出区别');

  const mk = (name: string, lang = 'zh-CN', localService = true) =>
    ({ name, lang, localService, default: false }) as SpeechSynthesisVoice;
  const system = [mk('Microsoft Huihui Desktop - Chinese (Simplified)', 'zh-CN', true),
    mk('Microsoft Kangkang - Chinese (Simplified, PRC)', 'zh-CN', true),
    mk('Microsoft Yaoyao - Chinese (Simplified, PRC)', 'zh-CN', true),
    mk('Microsoft David - English (United States)', 'en-US', true)];
  const zh = chineseVoices(system);
  assert.equal(zh.length, 3, '应挑出全部中文音色，不被英文音色干扰');
  assert.equal(voiceGender('Microsoft Kangkang - Chinese'), 'male');
  assert.equal(voiceGender('Microsoft Huihui - Chinese'), 'female');
  const used = new Set(VOICE_ORDER.map(id => assignVoice(id, system)?.name));
  assert.equal(used.size, 3, '应把所有可用中文音色分配给不同角色');
  assert.ok(assignVoice('unknown-game', system), '未知游戏也能分到音色');
  assert.equal(assignVoice('xiangqi', []), null, '无音色时安全返回 null');
  console.log('ai: distinct voice timbres ok');
}

console.log('all ai tests passed');
