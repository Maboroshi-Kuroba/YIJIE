/**
 * AI 形象与本地生成式台词引擎。
 *
 * 18 款游戏各有专属角色：名字、称号、座右铭、头像、说话风格词库各不相同。
 * 台词不是写死的几句话，而是按「情境 × 难度 × 局势 × 词库随机组合」现场生成，
 * 并带最近台词去重，避免连续重复。完全离线、无需密钥和网络。
 */
import type { GameState } from './types';
import { intentLine, type OpponentIntent } from './intent';

export type QuoteKind =
  | 'idle' | 'thinking' | 'moved'
  | 'capture' | 'captured' | 'check' | 'checked' | 'fork' | 'forked' | 'pin' | 'pinned' | 'mate' | 'checkmated'
  | 'win' | 'lose' | 'bombed' | 'counter' | 'read';
export type Mood = 'ahead' | 'behind' | 'even';

export interface AiPersona {
  id: string;
  name: string;
  title: string;
  motto: string;
  sprite: string;
  quote(kind: QuoteKind, s: GameState, levelName: string, side?: 0 | 1, intent?: OpponentIntent | null, target?: string): string;
}

interface Seed {
  id: string;
  name: string;
  title: string;
  motto: string;
  sprite: string;
  op: string[];     // 开场 / 口头禅
  mind: string[];   // 思考时的内心话
  say: string[];    // 落子 / 出牌后的点评
  check: string[];  // 备用危机语气词（战术发言使用专用主动/被动模板，避免串味）
  win: string[];
  lose: string[];
  term: string[];   // 该棋种的术语，让台词贴题
  skill?: string[]; // 适合「……可是我的强项」句式的技术词（不放棋子名/称号，否则会说出「玉将可是我的强项」这种鬼话）
}

const spriteOf = (id: string) => `./assets/ai/${id}.svg`;

const SEEDS: Seed[] = [
  {
    id: 'xiangqi', name: '楚河客', title: '楚河汉界 · 江湖棋王', motto: '炮二平五，当头就打', sprite: spriteOf('xiangqi'),
    op: ['哼，看好了', '这盘我下得慢', '楚河汉界，各守一边', '老夫先走为敬', '别急，容我想想'],
    mind: ['车马炮该怎么摆', '这个炮架不错', '先稳住中兵', '将门是不是太虚', '马走日字，得看马腿'],
    say: ['当头炮，开局就压上', '这步棋，你没想到吧', '车进三，局势稳了', '过河卒，寸土必争'],
    check: ['将军！别慌', '哎哟，被将了', '老将得出宫避一避'],
    win: ['将死！服不服', '楚河汉界，归我了', '这盘，你输在心软'],
    lose: ['栽在你手里，不冤', '炮没架好，重来', '中兵丢得太早了'],
    term: ['当头炮', '屏风马', '车马炮', '九宫', '过河卒', '炮架', '将门'],
  },
  {
    id: 'chess', name: '维克多·斯坦', title: '特级大师 · 钢铁逻辑', motto: '控制空间，控制一切', sprite: spriteOf('chess'),
    op: ['有意思', '让我算一算', '你的开局很标准', '冷静，冷静', '轮到我了'],
    mind: ['中心格很重要', '王车易位要先做', '这个兵形有弱点', '后不能太早出来', '往后算三步'],
    say: ['这一步，逼你防守', '王翼空虚，我看见了', '将死只是时间问题', '牵制住了你的子'],
    check: ['将军，别装没事', '我的后盯上你的王了', 'Check！该你应了'],
    win: ['将死，逻辑的胜利', '棋盘上没有奇迹', '你输给了计算'],
    lose: ['我低估了你', '布局失误，认了', '再来一盘，我会算得更深'],
    term: ['王车易位', '中心格', '兵形', '将军', '牵制', '弃子', '残局'],
  },
  {
    id: 'shogi', name: '羽田秀吉', title: '太阁名人 · 七冠王', motto: '初志貫徹', sprite: './assets/ai/haneda-shugo.svg',
    op: ['初志貫徹', '这一手，我等很久了', '请多指教', '嗯……', '将棋是人生的缩影'],
    mind: ['这一手要长考', '角交换的时机到了吗', '玉要围起来', '打入的位置很关键', '初志貫徹，不能乱'],
    say: ['这一手如何？', '七冠的名号不是白叫的', '看到了吗，这是名人的一手', '我的玉固若金汤'],
    check: ['哼，将我一军？看我怎么化解', '王手吗……有意思', '别得意，我还有后手'],
    win: ['七冠之名，名不虚传！', '初志貫徹，赢了', '这一局，我收下了'],
    lose: ['唔……贯彻初心，再来一局！', '我也有失手的时候', '这一手，我记下了'],
    term: ['初志貫徹', '角交换', '打入', '玉将', '成银', '七冠', '长考'],
    skill: ['角交换', '打入', '长考'],
  },
  {
    id: 'gomoku', name: '连五·阿星', title: '连珠快手 · 街头五子王', motto: '三手之内，见胜负', sprite: spriteOf('gomoku'),
    op: ['来来来，快棋！', '我可不慢', '先看，再连', '别磨蹭', '五子连线，我最拿手'],
    mind: ['三连了，往哪补', '这个交叉点是关键', '堵住你，我就赢了', '活三变活四', '先手归我'],
    say: ['连成一线！', '你堵不住的', '快棋就是这么爽', '四连了，还差一个'],
    check: ['哎呀，你连三了', '这个活三得挡', '差点被你连上'],
    win: ['五子连珠，赢！', '快到你反应不过来', '这就是速度'],
    lose: ['手慢了一步', '被你抢先连了', '再来，这盘不算'],
    term: ['活三', '冲四', '交叉点', '先手', '五连', '堵截'],
  },
  {
    id: 'weiqi', name: '无言', title: '九段 · 山寺闲人', motto: '手谈一局，胜负两忘', sprite: spriteOf('weiqi'),
    op: ['请', '手谈一局', '慢慢下', '落子无悔', '阿弥陀佛'],
    mind: ['这一手关系到厚势', '角上还有余味', '劫材够不够', '大场在哪里', '先取势，还是先取地'],
    say: ['这一手，厚', '实地我已经够了', '你的模样，我看穿了', '弃子取势'],
    check: ['这块棋要被吃了', '劫争开始了', '我的大龙……'],
    win: ['胜负已分，请多指教', '棋终，茶凉', '你下得很好'],
    lose: ['这一局，我输了', '官子没算清', '再来一局，请你先'],
    term: ['厚势', '劫争', '官子', '大场', '模样', '弃子', '大龙', '目数'],
  },
  {
    id: 'checkers', name: '跳跳·莉莉', title: '六角星上的舞者', motto: '借你的棋子，跳得更远', sprite: spriteOf('checkers'),
    op: ['看我跳！', '一二三，跳', '六角星真好玩', '轮到我跳舞啦', '轻一点，快一点'],
    mind: ['哪条路最短', '借这颗子跳过去', '连跳！', '要绕开堵路的', '对面就是终点'],
    say: ['跳过去了！', '借力打力，我最会', '离终点又近一步', '连跳三格，爽！'],
    check: ['哎呀，路被堵了', '你怎么跳这么快', '等等我！'],
    win: ['我到啦！第一个！', '跳舞赢啦', '六角星属于我'],
    lose: ['就差一点点', '你跳得比我快', '下一盘我一定赢'],
    term: ['连跳', '六角星', '终点三角', '借力', '隔壁格'],
    skill: ['连跳', '借力'],
  },
  {
    id: 'animal', name: '雷恩', title: '丛林之王 · 兽中霸主', motto: '象怕鼠，一物降一物', sprite: spriteOf('animal'),
    op: ['吼——', '丛林里，我说了算', '小小的老鼠也敢来', '看我的爪子', '排好队，上'],
    mind: ['象最怕老鼠', '狮子老虎能跳河', '我的兽穴要守住', '用猫去抓老鼠', '陷阱放哪好'],
    say: ['吃到你的象了！', '丛林法则，弱肉强食', '我的狮子过河了', '就你这小身板'],
    check: ['我的象呢？谁吃了', '鼠闯进来了！', '兽穴危险'],
    win: ['进你的兽穴了，认输吧', '丛林之王，名副其实', '吼！赢了'],
    lose: ['居然输给一只鼠', '我的兽穴没守住', '下次带更多象来'],
    term: ['象', '鼠', '狮', '兽穴', '陷阱', '河流', '猫'],
    skill: ['陷阱', '兽穴防守', '算准克制'],
  },
  {
    id: 'flight', name: '兜兜机长', title: '幸运机长 · 骰子之友', motto: '掷个六，起飞！', sprite: spriteOf('flight'),
    op: ['各位乘客，准备起飞', '掷骰子啦！', '幸运女神站我这边', '要飞咯～', '系好安全带'],
    mind: ['掷个六就能起飞', '跳到自己的颜色格', '撞掉你的飞机', '还差几格到家', 'hop hop hop'],
    say: ['六！起飞！', '我跳，我跳，我跳跳', '撞你的飞机回基地', '马上到家啦'],
    check: ['怎么又是小点数', '我的飞机被撞了！', '别拦我'],
    win: ['四架飞机全部到家！', '航班准点到达', '幸运机长，名不虚传'],
    lose: ['飞机还没起飞就输了？', '骰子不站我这边', '下次一定掷六个六'],
    term: ['起飞', '掷骰', '跳格', '撞机', '终点', '基地'],
    skill: ['起飞', '掷骰', '撞机'],
  },
  {
    id: 'reversi', name: '墨白', title: '逆转大师 · 翻棋高手', motto: '最后一手，才是我的', sprite: spriteOf('reversi'),
    op: ['黑与白，一念之间', '夹住它', '慢慢翻', '别小看角落', '棋盘会说话'],
    mind: ['角落是千金', '这一手能翻几颗', '别给你留下角', '边线最安全', '算到最后一手'],
    say: ['翻过去了！', '这一手，翻了六颗', '角是我的了', '颜色该换了'],
    check: ['你翻了我好多子', '角被你抢了', '形势不妙啊'],
    win: ['最后一手，全翻过来！', '黑白易位，胜负反转', '我说过，最后一手是我的'],
    lose: ['角落没守住', '被你翻盘了', '再来，我专攻角落'],
    term: ['角', '边线', '夹击', '翻转', '稳定子', '最后一手'],
  },
  {
    id: 'connect4', name: '老格', title: '重力工程师 · 四子专家', motto: '落子有痕，四子成线', sprite: spriteOf('connect4'),
    op: ['想想重力', '选哪一列', '棋子会掉到底', '稳一点', '让我看看'],
    mind: ['这列落下去在哪', '竖四还是横四', '别给他连成三', '中间列最重要', '算好落点'],
    say: ['落子，成线！', '重力帮我赢了', '三连了，再来一颗', '下面那格归我'],
    check: ['你有三连了！', '我得堵住这列', '不好，要连四了'],
    win: ['四子连线，稳稳的', '工程学的胜利', '算准了落点'],
    lose: ['被你抢先连四了', '重力没帮上忙', '再来一盘'],
    term: ['重力', '落子', '四连', '中间列', '堵截', '落点'],
  },
  {
    id: 'connect6', name: '小六', title: '双子弹棋手 · 六脉算师', motto: '一手两子，算无遗策', sprite: spriteOf('connect6'),
    op: ['一次下两颗哦', '开始算啦', '六子连线最难', '我要下两子', '看好咯'],
    mind: ['两颗要下在哪', '同时做两个活三', '堵哪边', '长连不算赢，注意', '一手两子，变化多'],
    say: ['两子齐落！', '双向夹击，你顾不过来', '六连，成了', '算到了'],
    check: ['你两子形成威胁了', '这边要挡', '差点六连'],
    win: ['六子连线，算无遗策！', '两颗子，双倍快乐', '你没算到我吧'],
    lose: ['算漏了一步', '你先连成六了', '再来，我算得更细'],
    term: ['一手两子', '活三', '长连', '六连', '双三', '交叉点'],
  },
  {
    id: 'minesweeper', name: '雷探长', title: '工兵营长 · 扫雷专家', motto: '第一脚，永远安全', sprite: spriteOf('minesweeper'),
    op: ['小心地雷', '先看数字', '插旗，标记', '别乱点', '工兵来了'],
    mind: ['这格周围几颗雷', '数字 1 旁边有一颗', '先点角落', '这里肯定安全', '概率最高的格子'],
    say: ['安全的，放心点', '又扫出一片', '插旗，这里一枚雷', '进度不错'],
    check: ['哎呀，踩雷了', '这格危险！', '全是雷吗'],
    win: ['全部扫清，任务完成！', '工兵营长，名不虚传', '一枚雷都没漏'],
    lose: ['砰！踩雷了', '这格原来是雷', '重来，这次我记坐标'],
    term: ['地雷', '数字', '插旗', '安全格', '角落', '计数'],
    skill: ['插旗', '扫雷', '看数字'],
  },
  {
    id: 'sudoku', name: '宫教授', title: '九宫格教授 · 数字侦探', motto: '横竖九宫，各归其位', sprite: spriteOf('sudoku'),
    op: ['填数字啦', '一行一个不重复', '先看空格', '动动脑', '让我推理一下'],
    mind: ['这一行缺什么数', '这个宫里有没有 5', '候选数是几', '排除法', '先填唯一的'],
    say: ['填对了！', '这格只能是 7', '九宫格，井井有条', '推理正确'],
    check: ['这格填错了', '冲突了，检查行列', '数字重复了'],
    win: ['全部填对，完美！', '数字侦探破案了', '九宫格，归位！'],
    lose: ['别急，慢慢推', '错了就重填', '再来一次，我先写候选数'],
    term: ['九宫', '行', '列', '候选数', '排除法', '冲突'],
    skill: ['候选数', '排除法'],
  },
  {
    id: 'klotski', name: '阿华', title: '华容道解人 · 滑块高手', motto: '挪出一条生路', sprite: spriteOf('klotski'),
    op: ['挪一挪', '路是挤出来的', '先动小方块', '别堵死', '看我的'],
    mind: ['这块往哪滑', '空位在右边', '先把大的挪开', '顺序要对', '一步错，全盘堵'],
    say: ['滑过去了！', '路通了', '再挪一格', '快到出口了'],
    check: ['堵住了！', '空位被占了', '这步走错了'],
    win: ['出来啦！华容道破解！', '条条大路通罗马', '滑块高手，名不虚传'],
    lose: ['走错一步，全乱了', '重来，这次先规划', '差一点点就出来了'],
    term: ['滑块', '空位', '出口', '挪动', '顺序', '大块'],
    skill: ['挪动顺序', '空位利用'],
  },
  {
    id: 'doudizhu', name: '王发财', title: '叫地主 · 牌桌霸主', motto: '炸弹一响，黄金万两', sprite: spriteOf('doudizhu'),
    op: ['叫地主！', '这牌不错', '先出小的', '跟不跟', '来，斗一把'],
    mind: ['要不要叫地主', '这把顺子能出', '留个大牌压轴', '农民要联手', '炸弹留到最后'],
    say: ['出！', '炸弹！', '这把你接不住', '地主就是这么任性', '顺子走起'],
    check: ['你出这么大？', '要不起', '被压住了'],
    win: ['地主赢啦，通吃！', '炸弹一响，黄金万两', '农民认输吧'],
    lose: ['这把牌太烂', '被农民联手了', '下次我抢地主'],
    term: ['地主', '炸弹', '顺子', '王炸', '底牌', '叫分', '出牌'],
    skill: ['炸弹', '叫分', '记牌'],
  },
  {
    id: 'uno', name: '彩彩', title: '变色龙小丑 · UNO 玩家', motto: '跳过你，就是这么开心', sprite: spriteOf('uno'),
    op: ['UNO！', '看我的颜色', '变色！', '抽一张吧', '轮到你啦'],
    mind: ['出红还是出蓝', '功能牌留着', '这个 +2 好用', '换色换哪个', '快出完啦'],
    say: ['跳过！', '加两张，接着抽', '变色，改成蓝色！', '反转方向！', '我出完啦'],
    check: ['我抽了一堆牌', '被跳过啦', '颜色对不上'],
    win: ['UNO！我先出完，赢啦！', '变色龙胜利！', '你还在抽牌吧'],
    lose: ['牌没出完就输了', '被 +4 坑了', '再来一局，我会喊 UNO'],
    term: ['UNO', '变色', '跳过', '+2', '+4', '反转', '功能牌'],
  },
  {
    id: 'junqi', name: '铁军', title: '暗战参谋 · 军棋指挥官', motto: '知己知彼，夺旗制胜', sprite: spriteOf('junqi'),
    op: ['先翻个暗子', '侦察一下', '布阵', '谨慎点', '报告，准备行动'],
    mind: ['翻到什么子', '这子归我了', '工兵挖雷', '军旗藏哪', '炸弹留着'],
    say: ['占领！', '挖掉你的雷', '夺旗！', '我的司令来了', '侦察成功'],
    check: ['被吃了！', '碰到地雷了', '军旗危险！'],
    win: ['夺旗成功，任务完成！', '知己知彼，百战不殆', '军旗到手'],
    lose: ['军旗被夺，撤！', '情报失误', '下次先挖雷'],
    term: ['军旗', '地雷', '工兵', '炸弹', '暗子', '侦察', '司令'],
    skill: ['侦察', '布阵', '工兵挖雷'],
  },
  {
    id: 'guandan', name: '老淮', title: '淮安牌王 · 掼蛋高手', motto: '对家同心，其利断金', sprite: spriteOf('guandan'),
    op: ['掼蛋走起', '打几的', '看牌', '对家配合好', '升级啦'],
    mind: ['级牌是几', '红桃级牌是百搭', '要不要进贡', '对家在等什么', '炸弹留着'],
    say: ['出！', '百搭补上，同花顺！', '炸弹！', '对家接住', '头游！'],
    check: ['被压住了', '要不要出炸弹', '级牌不够用'],
    win: ['头游！升级！', '对家同心，赢啦', '过 A 了，厉害'],
    lose: ['这把没配合好', '被对家坑了', '再来，我打 2'],
    term: ['级牌', '百搭', '进贡', '头游', '炸弹', '对家', '升级'],
    skill: ['进贡还贡', '记牌', '配合对家'],
  },
  {
    id: 'tavern', name: '双面人', title: '双面酒馆 · 赌场老板', motto: '这半身机械，也是赌来的', sprite: spriteOf('tavern'),
    op: ['上桌吧，我的赌场不缺客人', '在这桌上，我只信牌', '别眨眼', '半副身子是钢铁，照样能赌', '下一局，庄家还是我'],
    mind: ['这张是不是主题', '他到底哪边的', '他手抖了，心虚吧', '这枪是空是实', '新来的，会不会是女帝的耳目'],
    say: ['我出三张，你敢开吗', '这牌有点意思', '开！赌一把', '方片万能，算主题', '又赢下一局'],
    check: ['等等，他看穿我了？', '要不要赌一枪', '旧部都走了，只剩我一个', '子弹不多了'],
    win: ['活到最后，赌场还是我的', '这把赌赢了', '你才是真正的牌客'],
    lose: ['实弹，认了', '连牌都赢不了，谈什么翻身', '被你开出真身了'],
    term: ['主题花色', '方片', '万能牌', '开牌', '赌场', '实弹', '空弹', '淘汰'],
    skill: ['记花色', '读牌', '赌命开牌', '看人'],
  },
];

const SEED_MAP = new Map(SEEDS.map(p => [p.id, p]));

/** 每个角色最近说过的台词，用于去重。 */
const recent = new Map<string, string[]>();

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

const phaseOf = (n: number) => (n < 8 ? '开局' : n < 26 ? '中盘' : '收官');

function flavorOf(level: string): string {
  if (/新手|菜鸟/.test(level)) return pick(['随手一走', '试试看', '别紧张']);
  if (/入门|大师/.test(level)) return pick(['稳扎稳打', '想清楚再走', '慢慢来']);
  return pick(['算准了', '尽在掌握', '看我的']);
}

/** 去掉词库片段末尾的标点，避免拼接时出现「！。」这类重复。 */
const trimPunct = (s: string) => s.replace(/[。！？!?～~]+$/, '');

/** 棋类子力值，和 AI 估值口径一致；用于让台词知道「现在是领先还是落后」。 */
const MOOD_VALUE: Record<string, Record<string, number>> = {
  xiangqi: { K: 10000, R: 900, C: 500, N: 430, A: 210, B: 210, P: 110 },
  chess: { K: 10000, Q: 900, R: 500, B: 330, N: 310, P: 105 },
  shogi: { K: 10000, R: 900, B: 820, G: 520, S: 410, N: 260, L: 210, P: 105 },
  animal: { 象: 800, 狮: 700, 虎: 600, 豹: 500, 狼: 400, 狗: 300, 猫: 200, 鼠: 100 },
};

function moodOf(id: string, s: GameState, side: 0 | 1): Mood {
  if (id === 'reversi') {
    const b = s.data.board as number[][] | undefined;
    if (!b) return 'even';
    const me = side === 0 ? 1 : 2;
    const diff = b.flat().filter(v => v === me).length - b.flat().filter(v => v && v !== me).length;
    return diff >= 4 ? 'ahead' : diff <= -4 ? 'behind' : 'even';
  }
  const table = MOOD_VALUE[id];
  if (!table) return 'even';
  const board = s.data.board as { owner: 0 | 1; kind: string; promo?: boolean }[][] | undefined;
  if (!board) return 'even';
  let diff = 0;
  for (const row of board) for (const p of row) {
    if (!p) continue;
    const v = table[p.kind] ?? 0;
    diff += (p.owner === side ? 1 : -1) * (v + (p.promo && id === 'shogi' ? 260 : 0));
  }
  if (id === 'shogi') {
    const hand = s.data.hand as Record<0 | 1, string[]> | undefined;
    if (hand) for (const p of [0, 1] as const) {
      for (const k of hand[p] ?? []) diff += (p === side ? 1 : -1) * Math.round((table[k] ?? 100) * 0.7);
    }
  }
  const threshold = id === 'animal' ? 150 : 100;
  return diff > threshold ? 'ahead' : diff < -threshold ? 'behind' : 'even';
}

function moodPhrase(id: string, mood: Mood): string {
  const word = id === 'reversi' ? '局面' : MOOD_VALUE[id] ? '子力' : '局面';
  if (mood === 'ahead') return pick([`${word}领先，稳住`, `${word}占优，不急着换`, `优势在手，别给你翻盘`]);
  if (mood === 'behind') return pick([`${word}落后，得找机会赚回来`, `${word}吃亏，先止损`, `落后也别慌，慢慢找`]);
  return pick([`${word}均衡，看谁先犯错`, `${word}差不多，先算清交换`, `现在五五开`]);
}

/* ---------------- 牌局「连炸现场」感知 ----------------
 * 斗地主/掼蛋的 plays 末尾若是一串炸弹（Q炸、K炸、A炸、2炸、王炸……），
 * AI 的台词要像真人一样逐步崩溃，甚至把这几炸点数念出来。 */

export interface BombScene {
  streak: number;   // 末尾（忽略 pass）连续炸弹/王炸/同花顺的手数
  labels: string[]; // 每一炸的叫法，如 ['Q炸', 'K炸', '王炸']
  lastSeat: number; // 最后一次非 pass 出牌的座位
  lastIsBomb: boolean;
}

const BOMB_TYPE = /炸弹|王炸|同花顺|火箭/;
const RANK_LABEL: Record<number, string> = {
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王',
};

/** 读出牌记录末尾的连炸现场；非牌类游戏返回 null。 */
export function cardBombScene(s: GameState): BombScene | null {
  const plays = (s.data as { plays?: { seat: number; type?: string; pass?: boolean; cards?: unknown[] }[] }).plays;
  if (!plays?.length) return null;
  let i = plays.length - 1;
  while (i >= 0 && (plays[i].pass || !plays[i].cards?.length)) i--;
  if (i < 0) return null;
  const last = plays[i];
  const labelOf = (p: { type?: string; cards?: unknown[] }): string => {
    if (p.type === '王炸') return '王炸';
    if (p.type === '同花顺') return '同花顺';
    const cards = p.cards ?? [];
    const rankOf = (c: unknown) => (typeof c === 'number' ? c : (c as { rank?: number })?.rank ?? 0);
    const r = rankOf(cards[0]);
    return `${RANK_LABEL[r] ?? String(r)}炸`;
  };
  const labels: string[] = [];
  let streak = 0;
  for (let j = i; j >= 0; j--) {
    const q = plays[j];
    if (q.pass || !q.cards?.length) continue;   // pass 是被炸后的沉默，不打断连炸
    if (q.type && BOMB_TYPE.test(q.type)) { streak++; labels.push(labelOf(q)); }
    else break;
  }
  return {
    streak,
    labels: labels.reverse(),
    lastSeat: last.seat,
    lastIsBomb: !!last.type && BOMB_TYPE.test(last.type),
  };
}

/** 被玩家连续轰炸的崩溃台词：炸得越多越离谱，还会把这几炸的点数念出来。 */
const BOMBED_POOL: Record<string, string[]> = {
  '1': ['炸弹？！好家伙', '哎哟，上来就炸？', '哇，真炸啊', '这谁接得住啊', '行，你先冷静一下'],
  '2': ['又炸？！你到底留了几炸', '等等，这已经是第二个炸了', '你这牌是排好的吧？！', '我头都开始疼了'],
  '3': ['三连炸？！这还打个啥', '你来真的？？', '我申请检查你的手牌！', '这局绝对有问题，绝对'],
  '4': ['不玩了不玩了，你这牌有问题', '你是不是把牌库翻过了', '我！不！服！但我打不过', '（把牌一扣）让我缓缓', '裁判！裁判在哪！'],
};

function bombedLine(scene: BombScene): string {
  const n = scene.streak;
  const seq = scene.labels.join('、');
  // 王炸收尾 + 前面还有炸：这是压轴崩溃
  if (n >= 2 && scene.labels[scene.labels.length - 1] === '王炸') {
    return pick([
      `${seq}……最后还来个王炸？我认输了`,
      `连炸带王炸，我把牌扣了`,
      `${seq}，行，你是真神`,
    ]);
  }
  // 连炸点名：把「Q炸、K炸、A炸」念出来，最有真人味
  if (n >= 2 && Math.random() < 0.6) {
    return pick([
      `${seq}……你这是连着炸？！`,
      `${seq}——全是我接不起的，行`,
      `数一数：${seq}。这牌绝对是排好的`,
      `${seq}，我的头发都要被炸没了`,
    ]);
  }
  return pick(BOMBED_POOL[String(Math.min(n, 4))]);
}

/** AI 自己甩炸弹的台词：反炸时尤其嚣张。 */
function counterLine(scene: BombScene | null): string {
  const n = scene?.streak ?? 0;
  if (n >= 2) return pick(['你炸任你炸，我的更大！', '以炸还炸！这才叫牌桌', '炸弹大战是吧？来！', '把你的炸全吞了']);
  return pick(['炸弹！这局我说了算', '炸！看你还接不接得住', '忍不住了，炸！', '这把必须炸']);
}


/** 把识别出的对手意图说出口：像真人一样点破「你想干啥」，并宣告自己怎么应对。 */
function readLine(p: Seed, intent: OpponentIntent, level: string): string {
  const op = trimPunct(pick(p.op));
  const line = intentLine(intent);
  switch (intent.kind) {
    case 'mate':
      return pick([
        `${line}，没那么容易`,
        `${op}，你想将死我？我早看见了`,
        `这手先垫上，别急着将`,
        `${line}——可惜轮到我先走`,
        `将杀网我看见了，${pick(['先挡一手', '先把王挪开', '这子不能给你'])}`,
      ]);
    case 'win':
      return pick([
        `${line}，这手我堵死`,
        `${op}，你想连${intent.target}？没门`,
        `${intent.target}这个点，我先占了`,
        `${line}——先手归我`,
        `算到你要抢${intent.target}了，${pick(['堵住', '先落一子', '不给你这个点'])}`,
      ]);
    case 'capture':
      return pick([
        `${line}`,
        `${op}，${intent.target}我可不会白送`,
        `${intent.target}先挪开，你扑空了`,
        `想吃我的${intent.target}？${pick(['先护住', '反手先吃你的', '我换个位置'])}`,
        `${line}——这子有根`,
      ]);
    case 'run':
      if (intent.ally) return pick([
        `${line}`,
        `${op}，${intent.target}快走完了，这手我让`,
        `不压自己人，${intent.target}接上`,
        `${line}，配合要紧`,
      ]);
      return pick([
        `${line}`,
        `${op}，${intent.target}就剩${intent.cardsLeft ?? 1}张还想溜？`,
        `这手压住，别让他跑`,
        `${line}，${pick(['大牌伺候', '这手不能放', '先摁住再说'])}`,
        `读牌了：${intent.target}要跑，${pick(['不送单张', '直接压死', '炸了也不亏'])}`,
      ]);
    case 'lurk':
      return pick([
        `${line}`,
        `${op}，${intent.target}藏着牌呢，我留一手`,
        `不出是吧，那我也不急`,
        `${line}——炸弹我攒着`,
      ]);
    case 'build':
      return pick([
        `${line}`,
        `${op}，${intent.target}那点心思我懂`,
        `先拆了你的${intent.target}`,
        `${line}，这手不让你舒服`,
      ]);
    default:
      return `${op}，${line}`;
  }
}

function kingName(gameId: string, aiSide: 0 | 1): string {
  if (gameId === 'xiangqi') return aiSide === 0 ? '帅' : '将';
  if (gameId === 'shogi') return '玉';
  return '王';
}

/** 按情境现场组合一句台词。 */
function build(p: Seed, kind: QuoteKind, s: GameState, level: string, side: 0 | 1, intent?: OpponentIntent | null, target?: string): string {
  const op = trimPunct(pick(p.op)), mind = trimPunct(pick(p.mind));
  const say = trimPunct(pick(p.say)), term = trimPunct(pick(p.term));
  const skill = trimPunct(pick(p.skill ?? p.term));
  const n = s.moves, ph = phaseOf(n), lv = level || '入门', fl = flavorOf(lv);
  const mood = moodPhrase(p.id, moodOf(p.id, s, side));
  switch (kind) {
    case 'idle':
      return pick([
        `${op}。${p.motto}。`,
        `${op}。这局我来。`,
        `${op}，${skill}可是我的强项。`,
        `${p.motto}——${op}。`,
        `要不要再来一局？${op}。`,
        `${op}。${mood}。`,
      ]);
    case 'thinking':
      return pick([
        `${op}${mind}……（${lv} · ${ph} · 第${n}手）`,
        `${fl}。${mind}。`,
        `${mind}……（${lv} · 第${n}手）`,
        `${ph}阶段，${mind}。`,
        `让我想想，${term}该怎么处理。${mind}`,
        `${mood}，${mind}。`,
      ]);
    case 'moved':
      return pick([
        `${say}（${term}）`,
        `${op}${say}！`,
        `${term}——${say}。`,
        `${fl}，${say}。`,
        `${say}！`,
        `${say}。${mood}。`,
      ]);
    case 'capture': {
      // AI 主动吃掉了玩家的棋子（target 是被吃的棋子名）
      const t = target || '棋子';
      return pick([
        `吃掉了你的${t}，这步不亏`,
        `${t}我收下了，继续`,
        `这一口吃掉${t}，局势打开了`,
        `${op}，${t}归我了`,
        `先吃${t}，看你接下来怎么守`,
        `你的${t}守不住了，被我拿下`,
        `${t}落了单，正好吃掉`,
      ]);
    }
    case 'captured': {
      // AI 被动：自己的棋子被玩家吃掉（target 是被吃掉的己方棋子名）
      const t = target || '棋子';
      return pick([
        `我的${t}被吃了……大意了`,
        `糟糕，${t}丢了`,
        `你吃掉了我的${t}，这手有点东西`,
        `${t}被拿走，得重新算一算了`,
        `哎，我的${t}没保住`,
        `丢了一枚${t}，这亏不能吃白`,
        `我的${t}……你下手真快`,
      ]);
    }
    case 'check': {
      // AI 主动将军玩家（绝不混入「被将了」）
      const c = p.id === 'shogi' ? '王手' : '将军';
      const enemyKing = kingName(p.id, side === 0 ? 1 : 0);
      return pick([
        `${c}！看你的${enemyKing}往哪躲`,
        `这一手${c}，该你应了`,
        `${op}，${c}！`,
        `${c}——现在该你应了`,
        `${c}！别装作没事`,
        `你的${enemyKing}被盯上了，这步必须应`,
        `${term}，${c}！`,
      ]);
    }
    case 'checked': {
      // AI 被动：自己被玩家将军（绝不混入「将军！」）
      const c = p.id === 'shogi' ? '王手' : '将军';
      const k = kingName(p.id, side);
      return pick([
        `被${c}了……别慌，先解${c}`,
        `哎哟，这手${c}来得突然`,
        `我的${k}被盯上了，得避一避`,
        `${c}？让我想想怎么解`,
        `不好，被${c}了`,
        `你这一步${c}，逼得我动手防了`,
      ]);
    }
    case 'fork': {
      // AI 主动捉双玩家（target 如「车、后」）
      const t = target || '两枚大子';
      return pick([
        `一子捉双，你的${t}都跑不掉`,
        `捉双！${t}一起被盯上了`,
        `这一手同时咬住${t}，你只能救一个`,
        `${t}被我一把叉住，先保哪个？`,
        `看准了，${t}一起拿下`,
      ]);
    }
    case 'forked': {
      // AI 被动被玩家捉双
      const t = target || '两枚棋子';
      return pick([
        `被捉双了，${t}只能先救一个`,
        `糟，${t}被同时盯上了`,
        `这一手捉双，我的${t}危险了`,
        `我的${t}被叉在一起，麻烦了`,
        `失算了，被你捉双`,
      ]);
    }
    case 'pin': {
      // AI 主动牵制玩家的棋子
      const t = target || '这个子';
      return pick([
        `牵制住你的${t}了，别乱动`,
        `你的${t}被我钉在原地，不敢动吧`,
        `这一下牵制，你的${t}成了摆设`,
        `你的${t}身后有要紧子，动不了`,
        `先用牵制锁住你的${t}`,
      ]);
    }
    case 'pinned': {
      // AI 被动被玩家牵制
      const t = target || '这枚棋子';
      return pick([
        `被牵制了，我的${t}动不了`,
        `这子被钉住了，我的${t}先忍着`,
        `糟，我的${t}被牵制住了`,
        `我的${t}动不了，得先解这个牵制`,
        `被你牵制了，这步棋我得换个走法`,
      ]);
    }
    case 'mate': {
      // AI 主动将杀玩家
      const m = p.id === 'shogi' ? '詰み' : '将死';
      return pick([
        `${m}！服不服`,
        `这就是${m}，棋盘上已经没有退路了`,
        `${op}，${m}！`,
        `${m}，胜负已定`,
        `算到最后一步，${m}！`,
        `${m}！这盘归我了`,
      ]);
    }
    case 'checkmated': {
      // AI 被动被玩家将死
      const m = p.id === 'shogi' ? '詰み' : '将死';
      return pick([
        `被${m}了……这局我输了`,
        `竟被你${m}，心服口服`,
        `完了，${m}……再来一盘`,
        `这局败了，被${m}的滋味不好受`,
        `我认栽，这手${m}算得漂亮`,
      ]);
    }
    case 'win':
      return pick([...p.win, `${p.motto}！拿下了`, `胜负已分，${pick(p.win)}`]);
    case 'lose':
      return pick([...p.lose, `${p.motto}……${pick(p.lose)}`, `这局算你赢，${pick(p.lose)}`]);
    case 'bombed':
      return bombedLine(cardBombScene(s) ?? { streak: 1, labels: [], lastSeat: 0, lastIsBomb: true });
    case 'counter':
      return counterLine(cardBombScene(s));
    case 'read':
      return readLine(p, intent ?? { kind: 'build', target: '局面', urgency: 0.3, line: '你在想什么我知道' }, level);
  }
}

export const personaOf = (gameId: string): AiPersona | null => {
  const p = SEED_MAP.get(gameId);
  if (!p) return null;
  return {
    id: p.id, name: p.name, title: p.title, motto: p.motto, sprite: p.sprite,
    quote(kind, s, levelName, side = 1, intent = null, target) {
      const hist = recent.get(p.id) ?? [];
      let line = '';
      // 最多重试 24 次，尽量不与最近台词重复
      for (let i = 0; i < 24; i++) {
        line = build(p, kind, s, levelName, side, intent, target);
        if (!hist.includes(line)) break;
      }
      hist.push(line);
      if (hist.length > 12) hist.shift();
      recent.set(p.id, hist);
      return line;
    },
  };
};

/** 所有已配置形象的游戏 id（供测试与素材检查用）。 */
export const allPersonaIds = (): string[] => SEEDS.map(p => p.id);

/** 供测试：「……可是我的强项」句式允许使用的词（技术词，不含棋子名/称号）。 */
export const skillTermsOf = (id: string): string[] => {
  const p = SEED_MAP.get(id);
  return p?.skill ?? p?.term ?? [];
};
