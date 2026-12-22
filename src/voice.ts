/**
 * AI 配音：使用系统自带的中文语音（Web Speech API），离线可用。
 * 每个角色按稳定顺序分配不同音色，并配独立的音高/语速，避免所有角色听起来一个样。
 * 设置保存在 localStorage。
 */

const KEY = 'chess-ai-voice';

export interface VoiceProfile {
  pitch: number;
  rate: number;
  volume?: number;
  /** 角色声线性别倾向：有对应性别的系统音色时优先匹配 */
  gender?: 'male' | 'female';
}

/** 游戏顺序即音色轮转顺序，保证不同角色尽量铺满系统里所有可用的中文音色。 */
export const VOICE_ORDER = [
  'xiangqi', 'chess', 'shogi', 'gomoku', 'weiqi', 'checkers', 'animal',
  'flight', 'reversi', 'connect4', 'connect6', 'minesweeper', 'sudoku',
  'klotski', 'doudizhu', 'uno', 'junqi', 'guandan', 'tavern',
] as const;

/** 声线按人设拉开跨度：低沉老者 / 沉稳大师 / 活泼少年 / 机械赌场老板。 */
export const VOICE_PROFILES: Record<string, VoiceProfile> = {
  xiangqi:    { pitch: 0.68, rate: 0.88, gender: 'male' },    // 楚河客：江湖老棋王
  chess:      { pitch: 0.84, rate: 0.92, gender: 'male' },    // 维克多：冷静大师
  shogi:      { pitch: 1.02, rate: 0.90, gender: 'male' },    // 羽田秀吉：名人
  gomoku:     { pitch: 1.38, rate: 1.18, gender: 'male' },    // 阿星：街头快手
  weiqi:      { pitch: 0.62, rate: 0.76, gender: 'male' },    // 无言：山寺闲人
  checkers:   { pitch: 1.52, rate: 1.16, gender: 'female' },  // 莉莉：舞者
  animal:     { pitch: 0.60, rate: 0.94, gender: 'male' },    // 雷恩：丛林之王
  flight:     { pitch: 1.24, rate: 1.26, gender: 'male' },    // 兜兜机长：欢快
  reversi:    { pitch: 0.92, rate: 0.86, gender: 'male' },    // 墨白：逆转大师
  connect4:   { pitch: 0.74, rate: 0.98, gender: 'male' },    // 老格：重力工程师
  connect6:   { pitch: 1.44, rate: 1.22, gender: 'female' },  // 小六：双子算师
  minesweeper:{ pitch: 0.86, rate: 1.10, gender: 'male' },    // 雷探长：干脆
  sudoku:     { pitch: 0.96, rate: 0.82, gender: 'male' },    // 宫教授：斯文
  klotski:    { pitch: 1.16, rate: 1.04, gender: 'male' },    // 阿华：朴实
  doudizhu:   { pitch: 0.70, rate: 1.12, gender: 'male' },    // 王发财：豪爽
  uno:        { pitch: 1.58, rate: 1.24, gender: 'female' },  // 彩彩：小丑
  junqi:      { pitch: 0.58, rate: 0.90, gender: 'male' },    // 铁军：威严参谋
  guandan:    { pitch: 0.80, rate: 1.00, gender: 'male' },    // 老淮：淮安牌王
  tavern:     { pitch: 0.54, rate: 0.84, gender: 'male' },    // 双面人：半机械赌场老板
};

const MALE_RE = /Kangkang|Yunxi|Yunjian|Yunyang|David|Mark|Ichiro|male|男/i;
const FEMALE_RE = /Huihui|Yaoyao|Xiaoxiao|Tingting|Hanhan|Xiaoyi|Zira|Haruka|Ayumi|Sayaka|female|女/i;
const ZH_NAME_RE = /Chinese|中文|普通话|Huihui|Kangkang|Yaoyao|Xiaoxiao|Yunxi|Yunyang|Tingting|Hanhan|Xiaoyi/i;

let enabled = readEnabled();
let cachedVoices: SpeechSynthesisVoice[] = [];
let lastText = '';
let lastAt = 0;

function readEnabled(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

export const voiceSupported = (): boolean => !!synth();

export function isVoiceEnabled(): boolean {
  return enabled;
}

export function setVoiceEnabled(on: boolean): boolean {
  enabled = !!on;
  try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch { /* ignore */ }
  if (!enabled) synth()?.cancel();
  return enabled;
}

function refreshVoices(): SpeechSynthesisVoice[] {
  const s = synth();
  if (s) cachedVoices = s.getVoices() || [];
  return cachedVoices;
}

if (typeof window !== 'undefined') {
  refreshVoices();
  synth()?.addEventListener?.('voiceschanged', refreshVoices);
  // Windows 上 getVoices() 首次常为空，补几次延迟刷新，避免一路退回默认音色
  for (const ms of [250, 800, 2000]) setTimeout(refreshVoices, ms);
}

/** 挑出所有能读中文的音色；本地音色排前，但不过滤掉 OneCore / 在线音色。 */
export function chineseVoices(all: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  const zh = all.filter(v =>
    /^zh([-_]|$)/i.test(v.lang) || ZH_NAME_RE.test(v.name));
  const pool = zh.length ? zh : all;
  // 同名同语言去重，避免系统把同一音色报两遍导致分配失衡
  const seen = new Set<string>();
  return pool.filter(v => {
    const key = `${v.name}|${v.lang}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name));
}

export function voiceGender(name: string): 'male' | 'female' | null {
  if (MALE_RE.test(name)) return 'male';
  if (FEMALE_RE.test(name)) return 'female';
  return null;
}

/**
 * 按角色稳定分配音色：先按声线性别匹配，再在同性别音色里轮转；
 * 同性别音色只有一个时，让相邻角色在全部音色间轮转，尽量铺满所有可用声音。
 */
export function assignVoice(gameId: string, all: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const pool = chineseVoices(all);
  if (!pool.length) return null;
  const want = VOICE_PROFILES[gameId]?.gender;
  const matched = want ? pool.filter(v => voiceGender(v.name) === want) : [];
  const usePool = matched.length >= 2 ? matched : pool;
  const idx = VOICE_ORDER.indexOf(gameId as (typeof VOICE_ORDER)[number]);
  const slot = idx >= 0 ? idx : Math.abs([...gameId].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7));
  return usePool[slot % usePool.length] ?? null;
}

/** 去掉括号里的难度/手数标注和表情，避免配音念出「大师 · 中盘 · 第 12 手」。 */
export function speechText(text: string): string {
  return text
    .replace(/（[^）]*）/g, '')
    .replace(/[「」『』]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 朗读一句 AI 台词；未开启、环境不支持或文本为空时静默跳过。 */
export function speakLine(text: string, gameId: string): void {
  if (!enabled) return;
  const s = synth();
  if (!s) return;
  const line = speechText(text);
  if (!line) return;
  const now = Date.now();
  if (line === lastText && now - lastAt < 1200) return;
  lastText = line;
  lastAt = now;

  if (!cachedVoices.length) refreshVoices();
  s.cancel();
  const u = new SpeechSynthesisUtterance(line);
  const p = VOICE_PROFILES[gameId] ?? { pitch: 1, rate: 1 };
  u.lang = 'zh-CN';
  u.pitch = p.pitch;
  u.rate = p.rate;
  u.volume = p.volume ?? 0.95;
  const v = assignVoice(gameId, cachedVoices);
  if (v) u.voice = v;
  s.speak(u);
}
