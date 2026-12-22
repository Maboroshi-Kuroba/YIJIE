/**
 * 三语国际化（简体中文 / English / 日本語）。
 * 界面文案走 t(key)，游戏元数据走 gameText()，动态状态词走 trDynamic()。
 * 语言偏好保存在 localStorage，切换时派发 yijie:locale 事件，无需重启。
 */
import { GAME_TEXT } from './i18n-games';

export type Locale = 'zh' | 'en' | 'ja';
export const LOCALES: Locale[] = ['zh', 'en', 'ja'];
export const LOCALE_LABEL: Record<Locale, string> = { zh: '中文', en: 'EN', ja: '日本語' };

const STORAGE_KEY = 'yijie.locale';

type Dict = Record<string, string>;

const ZH: Dict = {
  'app.title': 'YIJIE 弈界',
  'app.brand': 'YIJIE',
  'app.mark': '弈',
  'app.kicker': 'MARCO 的代码实验室 · 十九款棋牌',
  'app.hero': '十九款棋牌，一局尽兴',
  'app.heroSub': '从象棋到掼蛋，挑一款开局。支持人机对弈、AI 配音、实时 3D 角色、自定义主题与棋谱复盘。',
  'app.games': '款游戏',
  'app.ai': '人机对弈',
  'app.record': '棋谱复盘',
  'app.theme': '自定义主题',
  'app.voice3d': '实时 3D 角色',
  'app.homeFoot': '点卡片开始',

  'top.home': '主页',
  'top.fullscreen': '全屏',
  'top.voice': '配音',
  'top.voiceOn': '配音：开',
  'top.voiceOff': '配音：关',
  'top.theme': '主题',
  'top.rules': '规则速查',
  'top.update': '检查更新',
  'top.language': '语言',

  'stage.restart': '重新开始',
  'stage.undo': '悔棋',
  'stage.record': '棋谱',
  'stage.ready': '准备中',
  'stage.move': '第 {n} 手',
  'stage.ai': '人机对弈',
  'stage.difficulty': '难度',
  'stage.aiSide': 'AI 执',
  'stage.second': '后手',
  'stage.first': '先手',
  'stage.aiHint': '选择难度后即可与电脑对弈',
  'stage.aiThinking': 'AI 正在思考…',

  'rules.title': '规则速查',
  'record.title': '棋谱',
  'record.first': '回到开局',
  'record.prev': '上一步',
  'record.next': '下一步',
  'record.last': '最新一步',
  'record.exit': '退出复盘',
  'record.hint': '点棋谱任一步即可复盘当时的局面',

  'theme.title': '自定义主题',
  'theme.close': '关闭',
  'theme.suit': '花色样式',
  'theme.face': '牌面样式',
  'theme.back': '牌背款式',
  'theme.felt': '桌面配色',
  'theme.facePreview': '牌面',
  'theme.backPreview': '牌背',
  'theme.hint': '设置会自动保存，切换后立即应用到斗地主、掼蛋与 UNO。',

  'im.update': '检查更新',
  'im.exit': '退出全屏',
  'im.home': '回大厅',
  'im.minimize': '最小化窗口',
  'im.close': '关闭程序',
  'im.menu': '游戏功能',
  'im.rules': '规则速查',
  'im.record': '棋谱 / 复盘',
  'im.restart': '重新开始',
  'im.undo': '悔棋',
  'im.ai': '人机对弈',
  'im.voice': 'AI 配音',
  'im.theme': '自定义主题',
  'im.language': '语言 / Language / 言語',
  'im.magic': '我要洗牌',
  'im.redeal': '换一手牌',
  'im.suit': '玩花色开关',
  'im.expand': '展开游戏规则与工具',

  'upd.title': '软件更新',
  'upd.close': '关闭',
  'upd.idle': '尚未检查更新',
  'upd.check': '检查更新',
  'upd.checking': '检查中…',
  'upd.recheck': '重新检查',
  'upd.download': '下载更新',
  'upd.install': '立即重启并安装',
  'upd.feedLabel': '更新源',
  'upd.feedSave': '保存',
  'upd.feedHint': '默认锁定 GitHub Releases 发布页；也可填本地目录、file:// 或 https://…/latest.json',
  'upd.autoCheck': '启动时自动检查更新',
  'upd.autoDownload': '发现新版本后自动下载',
  'upd.latest': '已是最新版本',
  'upd.available': '发现新版本',
  'upd.toastFailCheck': '检查更新失败，请稍后再试',
  'upd.toastFailDownload': '下载更新失败，请稍后再试',
  'upd.toastEmptyFeed': '请填写更新源目录或地址',
  'upd.toastSaved': '更新源已保存，正在检查…',
  'upd.fullscreenHint': '全屏模式 · F11 / Alt+Enter / Esc 退出',

  'settings.title': '设置',
  'settings.update': '自动更新',
  'settings.updateDesc': '联网检查并安装最新版本。',
  'settings.theme': '牌桌主题',
  'settings.themeDesc': '调整花色、牌面、牌背与桌面配色。',
  'settings.voice': 'AI 配音',
  'settings.voiceDesc': '19 位角色独立音色，朗读出牌与台词。',
  'settings.language': '语言设置',
  'settings.languageDesc': '切换简体中文 / English / 日本語，立即生效。',
  'settings.github': '开源主页',
  'settings.githubDesc': '查看源码、更新日志与发布页。',

  'home.groupBoard': '棋类',
  'home.groupCard': '牌类',
  'home.groupSolo': '单人',
  'home.start': '开始 →',
  'home.open': '打开 →',
  'home.groupsBoard': '棋类对弈',
  'home.groupsBoardHint': '双人对坐，落子无悔',
  'home.groupsCard': '牌桌时刻',
  'home.groupsCardHint': '发牌、叫分，炸他个措手不及',
  'home.groupsSolo': '单人挑战',
  'home.groupsSoloHint': '一个人也能玩半天',
  'home.settingsHint': '主题、配音、语言与更新',
  'home.settingTheme': '自定义主题',
  'home.settingThemeDesc': '花色、牌面、牌背与桌布，切换后立即生效。',
  'home.settingVoice': 'AI 配音',
  'home.settingVoiceDesc': '开启后 AI 出牌与提示会朗读，随时可关。',
  'home.settingLang': '语言设置',
  'home.settingLangDesc': '简体中文 / English / 日本語，切换立即生效。',
  'home.settingGithub': '开源主页',
  'home.settingGithubDesc': '查看源码、更新日志与 GitHub 发布页。',
};

const EN: Dict = {
  'app.title': 'YIJIE · Board & Card Parlor',
  'app.brand': 'YIJIE',
  'app.mark': '弈',
  'app.kicker': "MARCO'S CODE LAB · 19 GAMES",
  'app.hero': 'Nineteen games, one table',
  'app.heroSub': 'From Xiangqi to Guandan, pick a game and play. AI opponents, voice lines, live 3D characters, custom themes and move review.',
  'app.games': 'games',
  'app.ai': 'Play vs AI',
  'app.record': 'Move review',
  'app.theme': 'Custom theme',
  'app.voice3d': 'Live 3D characters',
  'app.homeFoot': 'Pick a card to start',

  'top.home': 'Home',
  'top.fullscreen': 'Fullscreen',
  'top.voice': 'Voice',
  'top.voiceOn': 'Voice: On',
  'top.voiceOff': 'Voice: Off',
  'top.theme': 'Theme',
  'top.rules': 'Rules',
  'top.update': 'Update',
  'top.language': 'Language',

  'stage.restart': 'Restart',
  'stage.undo': 'Undo',
  'stage.record': 'Moves',
  'stage.ready': 'Ready',
  'stage.move': 'Move {n}',
  'stage.ai': 'Play vs AI',
  'stage.difficulty': 'Level',
  'stage.aiSide': 'AI plays',
  'stage.second': 'Second',
  'stage.first': 'First',
  'stage.aiHint': 'Pick a level to play against the computer',
  'stage.aiThinking': 'AI is thinking…',

  'rules.title': 'Quick rules',
  'record.title': 'Moves',
  'record.first': 'First move',
  'record.prev': 'Previous',
  'record.next': 'Next',
  'record.last': 'Latest',
  'record.exit': 'Exit review',
  'record.hint': 'Click any move to review the board at that point',

  'theme.title': 'Custom theme',
  'theme.close': 'Close',
  'theme.suit': 'Suit style',
  'theme.face': 'Card face',
  'theme.back': 'Card back',
  'theme.felt': 'Table felt',
  'theme.facePreview': 'Face',
  'theme.backPreview': 'Back',
  'theme.hint': 'Saved automatically; applies to Dou Dizhu, Guandan and UNO right away.',

  'im.update': 'Check for updates',
  'im.exit': 'Exit fullscreen',
  'im.home': 'Home',
  'im.minimize': 'Minimize',
  'im.close': 'Close',
  'im.menu': 'Game tools',
  'im.rules': 'Quick rules',
  'im.record': 'Moves / Review',
  'im.restart': 'Restart',
  'im.undo': 'Undo',
  'im.ai': 'Play vs AI',
  'im.voice': 'AI voice',
  'im.theme': 'Custom theme',
  'im.language': 'Language / 中文 / 日本語',
  'im.magic': 'Shuffle',
  'im.redeal': 'Redeal',
  'im.suit': 'Suit play toggle',
  'im.expand': 'Open game tools',

  'upd.title': 'Software update',
  'upd.close': 'Close',
  'upd.idle': 'Not checked yet',
  'upd.check': 'Check for updates',
  'upd.checking': 'Checking…',
  'upd.recheck': 'Check again',
  'upd.download': 'Download update',
  'upd.install': 'Restart and install',
  'upd.feedLabel': 'Update feed',
  'upd.feedSave': 'Save',
  'upd.feedHint': 'Defaults to GitHub Releases; local folder, file:// or https://…/latest.json also accepted',
  'upd.autoCheck': 'Check on startup',
  'upd.autoDownload': 'Download automatically',
  'upd.latest': 'Up to date',
  'upd.available': 'New version available',
  'upd.toastFailCheck': 'Update check failed. Please try again later.',
  'upd.toastFailDownload': 'Download failed. Please try again later.',
  'upd.toastEmptyFeed': 'Enter a feed path or URL',
  'upd.toastSaved': 'Feed saved, checking…',
  'upd.fullscreenHint': 'Fullscreen · F11 / Alt+Enter / Esc to exit',

  'settings.title': 'Settings',
  'settings.update': 'Auto update',
  'settings.updateDesc': 'Check and install the latest release.',
  'settings.theme': 'Table theme',
  'settings.themeDesc': 'Suits, card faces, backs and table felt.',
  'settings.voice': 'AI voice',
  'settings.voiceDesc': 'Distinct voice for each of the 19 characters.',
  'settings.language': 'Language',
  'settings.languageDesc': 'Switch between 简体中文 / English / 日本語 instantly.',
  'settings.github': 'Source & releases',
  'settings.githubDesc': 'Source code, changelog and release page.',

  'home.groupBoard': 'Board',
  'home.groupCard': 'Cards',
  'home.groupSolo': 'Solo',
  'home.start': 'Play →',
  'home.open': 'Open →',
  'home.groupsBoard': 'Board games',
  'home.groupsBoardHint': 'Two players, every move counts',
  'home.groupsCard': 'Card table',
  'home.groupsCardHint': 'Deal, bid, and spring a surprise',
  'home.groupsSolo': 'Solo puzzles',
  'home.groupsSoloHint': 'Keep yourself busy for hours',
  'home.settingsHint': 'Theme, voice, language & updates',
  'home.settingTheme': 'Custom theme',
  'home.settingThemeDesc': 'Suits, faces, backs and felt — applied instantly.',
  'home.settingVoice': 'AI voice',
  'home.settingVoiceDesc': 'AI reads plays and lines aloud; toggle anytime.',
  'home.settingLang': 'Language',
  'home.settingLangDesc': '简体中文 / English / 日本語, instant switch.',
  'home.settingGithub': 'Source & releases',
  'home.settingGithubDesc': 'Source code, changelog and GitHub release page.',
};

const JA: Dict = {
  'app.title': 'YIJIE 弈界 · 盤上遊戯集',
  'app.brand': 'YIJIE',
  'app.mark': '弈',
  'app.kicker': 'MARCO のコードラボ · 19 種のゲーム',
  'app.hero': '十九の盤遊、一卓で堪能',
  'app.heroSub': '象棋から掼蛋まで、好きな一局を。AI 対戦、音声読み上げ、リアルタイム 3D キャラ、テーマ変更、棋譜レビュー対応。',
  'app.games': '種のゲーム',
  'app.ai': 'AI 対戦',
  'app.record': '棋譜レビュー',
  'app.theme': 'カスタムテーマ',
  'app.voice3d': 'リアルタイム 3D キャラ',
  'app.homeFoot': 'カードを選んで開始',

  'top.home': 'ホーム',
  'top.fullscreen': '全画面',
  'top.voice': '音声',
  'top.voiceOn': '音声：オン',
  'top.voiceOff': '音声：オフ',
  'top.theme': 'テーマ',
  'top.rules': 'ルール',
  'top.update': '更新確認',
  'top.language': '言語',

  'stage.restart': 'やり直す',
  'stage.undo': '一手戻す',
  'stage.record': '棋譜',
  'stage.ready': '準備中',
  'stage.move': '{n} 手目',
  'stage.ai': 'AI 対戦',
  'stage.difficulty': '難易度',
  'stage.aiSide': 'AI の手番',
  'stage.second': '後手',
  'stage.first': '先手',
  'stage.aiHint': '難易度を選ぶとコンピュータと対戦できます',
  'stage.aiThinking': 'AI が考えています…',

  'rules.title': 'ルール早見表',
  'record.title': '棋譜',
  'record.first': '最初へ',
  'record.prev': '前へ',
  'record.next': '次へ',
  'record.last': '最新へ',
  'record.exit': 'レビュー終了',
  'record.hint': '棋譜の任意の手を押すとその時点の盤面を確認できます',

  'theme.title': 'カスタムテーマ',
  'theme.close': '閉じる',
  'theme.suit': 'スート様式',
  'theme.face': 'カード表面',
  'theme.back': 'カード裏面',
  'theme.felt': '卓の色',
  'theme.facePreview': '表面',
  'theme.backPreview': '裏面',
  'theme.hint': '設定は自動保存され、斗地主・掼蛋・UNO にすぐ反映されます。',

  'im.update': '更新確認',
  'im.exit': '全画面終了',
  'im.home': 'ホームへ',
  'im.minimize': '最小化',
  'im.close': '終了',
  'im.menu': 'ゲーム機能',
  'im.rules': 'ルール早見表',
  'im.record': '棋譜 / レビュー',
  'im.restart': 'やり直す',
  'im.undo': '一手戻す',
  'im.ai': 'AI 対戦',
  'im.voice': 'AI 音声',
  'im.theme': 'カスタムテーマ',
  'im.language': '言語 / 中文 / English',
  'im.magic': 'シャッフル',
  'im.redeal': '配り直す',
  'im.suit': 'スート遊び',
  'im.expand': 'ツールを開く',

  'upd.title': 'ソフトウェア更新',
  'upd.close': '閉じる',
  'upd.idle': '未確認',
  'upd.check': '更新確認',
  'upd.checking': '確認中…',
  'upd.recheck': '再確認',
  'upd.download': '更新をダウンロード',
  'upd.install': '再起動してインストール',
  'upd.feedLabel': '更新元',
  'upd.feedSave': '保存',
  'upd.feedHint': '既定は GitHub Releases。ローカルフォルダ・file://・https://…/latest.json も指定可',
  'upd.autoCheck': '起動時に自動確認',
  'upd.autoDownload': '新バージョンを自動ダウンロード',
  'upd.latest': '最新版です',
  'upd.available': '新しいバージョンがあります',
  'upd.toastFailCheck': '更新確認に失敗しました。しばらくしてからお試しください',
  'upd.toastFailDownload': 'ダウンロードに失敗しました。しばらくしてからお試しください',
  'upd.toastEmptyFeed': '更新元のパスまたは URL を入力してください',
  'upd.toastSaved': '更新元を保存しました。確認中…',
  'upd.fullscreenHint': '全画面 · F11 / Alt+Enter / Esc で終了',

  'settings.title': '設定',
  'settings.update': '自動更新',
  'settings.updateDesc': '最新リリースを確認してインストールします。',
  'settings.theme': '卓のテーマ',
  'settings.themeDesc': 'スート・表面・裏面・卓の色を変更します。',
  'settings.voice': 'AI 音声',
  'settings.voiceDesc': '19 キャラそれぞれの声で台詞を読み上げます。',
  'settings.language': '言語設定',
  'settings.languageDesc': '简体中文 / English / 日本語 を即時切り替え。',
  'settings.github': 'ソースとリリース',
  'settings.githubDesc': 'ソースコード、更新履歴、リリースページ。',

  'home.groupBoard': '盤上',
  'home.groupCard': 'カード',
  'home.groupSolo': 'ソロ',
  'home.start': '開始 →',
  'home.open': '開く →',
  'home.groupsBoard': '盤上対局',
  'home.groupsBoardHint': '向かい合って一着ずつ',
  'home.groupsCard': 'カード卓',
  'home.groupsCardHint': '配り、入札、奇襲を',
  'home.groupsSolo': 'ソロ挑戦',
  'home.groupsSoloHint': '一人でもじっくり遊べる',
  'home.settingsHint': 'テーマ・音声・言語・更新',
  'home.settingTheme': 'カスタムテーマ',
  'home.settingThemeDesc': 'スート・表面・裏面・卓の色を即時反映。',
  'home.settingVoice': 'AI 音声',
  'home.settingVoiceDesc': 'AI の台詞や手を読み上げ。いつでも切替可。',
  'home.settingLang': '言語設定',
  'home.settingLangDesc': '简体中文 / English / 日本語 を即時切替。',
  'home.settingGithub': 'ソースとリリース',
  'home.settingGithubDesc': 'ソースコード・更新履歴・GitHub リリースページ。',
};

const DICTS: Record<Locale, Dict> = { zh: ZH, en: EN, ja: JA };

/** 游戏内动态文案常用短语（状态、按钮、提示）。未命中的原样返回，避免破坏玩法逻辑。 */
const PHRASES: Record<string, Partial<Record<Locale, string>>> = {
  '开局': { en: 'Start', ja: '開始' },
  '出牌': { en: 'Play', ja: '出す' },
  '不出': { en: 'Pass', ja: 'パス' },
  '过': { en: 'Pass', ja: 'パス' },
  '不要': { en: 'Pass', ja: 'パス' },
  '跳过': { en: 'Skip', ja: 'スキップ' },
  '叫分': { en: 'Bid', ja: 'ビッド' },
  '不叫': { en: 'No bid', ja: '入札しない' },
  '叫地主': { en: 'Bid landlord', ja: '地主に立候補' },
  '抢地主': { en: 'Steal landlord', ja: '地主を奪う' },
  '不抢': { en: 'Pass', ja: 'パス' },
  '理牌': { en: 'Tidy', ja: '整理' },
  '控牌': { en: 'Shuffle', ja: 'シャッフル' },
  '换一手牌': { en: 'Redeal', ja: '配り直す' },
  '重新开始': { en: 'Restart', ja: 'やり直す' },
  '再来一局': { en: 'Play again', ja: 'もう一局' },
  '悔棋': { en: 'Undo', ja: '戻す' },
  '提示': { en: 'Hint', ja: 'ヒント' },
  '认输': { en: 'Resign', ja: '降参' },
  '确定': { en: 'OK', ja: '確定' },
  '取消': { en: 'Cancel', ja: 'キャンセル' },
  '关闭': { en: 'Close', ja: '閉じる' },
  '开牌': { en: 'Reveal', ja: 'めくる' },
  '弃牌': { en: 'Discard', ja: '捨てる' },
  '摸牌': { en: 'Draw', ja: '引く' },
  '出完了': { en: 'Finished', ja: '終了' },
  '等待出牌': { en: 'Waiting for play', ja: '手番待ち' },
  '红棋先手': { en: 'Red to move', ja: '赤の手番' },
  '黑棋先手': { en: 'Black to move', ja: '黒の手番' },
  '白棋先手': { en: 'White to move', ja: '白の手番' },
  '你赢啦': { en: 'You win!', ja: 'あなたの勝ち！' },
  'AI 获胜': { en: 'AI wins', ja: 'AI の勝ち' },
  '平局': { en: 'Draw', ja: '引き分け' },
  '将军': { en: 'Check', ja: '王手' },
  '将杀': { en: 'Checkmate', ja: 'チェックメイト' },
  '被将杀': { en: 'Checkmated', ja: 'チェックメイトされました' },
};

let current: Locale = detectLocale();

export function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'zh' || saved === 'en' || saved === 'ja') return saved;
    const nav = (navigator.language || '').toLowerCase();
    if (nav.startsWith('ja')) return 'ja';
    if (nav.startsWith('zh')) return 'zh';
    return 'en';
  } catch {
    return 'zh';
  }
}

export function getLocale(): Locale {
  return current;
}

export function setLocale(loc: Locale): void {
  if (!LOCALES.includes(loc)) return;
  current = loc;
  try { localStorage.setItem(STORAGE_KEY, loc); } catch { /* 忽略存储受限 */ }
  applyI18n();
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('yijie:locale', { detail: loc }));
}

export function nextLocale(): Locale {
  return LOCALES[(LOCALES.indexOf(current) + 1) % LOCALES.length];
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let s = DICTS[current][key] ?? ZH[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function gameText(id: string): { name?: string; desc?: string; rules?: string[] } {
  return (GAME_TEXT[id] as any)?.[current] ?? {};
}

/** 动态状态/按钮文案：命中短语表则翻译，否则对「前缀：」结构只翻译前缀。 */
export function trDynamic(s: string | undefined | null): string {
  if (!s || current === 'zh') return s ?? '';
  const text = String(s).trim();
  if (PHRASES[text]?.[current]) return PHRASES[text][current]!;
  const m = text.match(/^([^：:]{1,12})[：:]\s*(.*)$/);
  if (m && PHRASES[m[1]]?.[current]) return `${PHRASES[m[1]][current]}: ${m[2]}`;
  return text;
}

/** 把静态 DOM 上带 data-i18n 系列属性的文案换成当前语言。 */
export function applyI18n(root?: ParentNode): void {
  if (typeof document === 'undefined') return;
  const scope = root ?? document;
  docLang();
  scope.querySelectorAll<HTMLElement>('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n!;
    if (DICTS[current][key] !== undefined) el.textContent = DICTS[current][key];
  });
  scope.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach(el => {
    const key = el.dataset.i18nTitle!;
    if (DICTS[current][key] !== undefined) el.title = DICTS[current][key];
  });
  scope.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach(el => {
    const key = el.dataset.i18nAria!;
    if (DICTS[current][key] !== undefined) el.setAttribute('aria-label', DICTS[current][key]);
  });
  scope.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]').forEach(el => {
    const key = el.dataset.i18nPlaceholder!;
    if (DICTS[current][key] !== undefined) el.placeholder = DICTS[current][key];
  });
  document.title = t('app.title');
}

function docLang(): void {
  document.documentElement.lang = current === 'zh' ? 'zh-CN' : current === 'ja' ? 'ja' : 'en';
}
