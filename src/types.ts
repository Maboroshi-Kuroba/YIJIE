export type Player = 0 | 1;

export interface GameState {
  turn: Player;
  status: 'playing' | 'win0' | 'win1' | 'draw';
  message: string;
  data: any;
  moves: number;
}

export interface ViewLine {
  x1: number; y1: number; x2: number; y2: number;
  color?: string; width?: number; dash?: string;
}

export interface ViewNode {
  id: string;
  x: number; y: number;
  shape?: 'circle' | 'rect' | 'pentagon';
  r?: number; w?: number; h?: number;
  sprite?: string;
  label?: string;
  sub?: string;
  fill?: string;
  stroke?: string;
  labelColor?: string;
  opacity?: number;
  active?: 'selected' | 'target' | 'last' | 'flipped';
  clickable?: boolean;
}

export interface GameView {
  width: number;
  height: number;
  lines?: ViewLine[];      // 画在棋子下方（棋盘底纹）
  overLines?: ViewLine[];  // 画在棋子上方（走子/吃子路线指引）
  nodes: ViewNode[];
}

export interface HandItem {
  kind: string;
  label: string;
  sprite?: string;
  owner: Player;
}

export interface GameAction {
  id: string;
  label: string;
}

/** 理牌分区：把整手牌拆成若干牌型区。indices 是手牌下标，canBeat 表示当前局面能否压过桌面牌。 */
export interface HandGroup {
  indices: number[];
  label: string;
  type: string;
  canBeat: boolean;
}

export interface Game {
  id: string;
  name: string;
  icon: string;
  desc: string;
  solo?: boolean;              // 单人游戏：隐藏 AI 控制条，不参与人机对弈
  cardGame?: boolean;          // 牌类游戏：使用专用牌桌渲染层
  rules: string[];
  init(): GameState;
  view(s: GameState): GameView;
  click(s: GameState, id: string): GameState;
  hand?(s: GameState): HandItem[];
  clickHand?(s: GameState, kind: string): GameState;
  actions?(s: GameState): GameAction[];
  action?(s: GameState, id: string): GameState;
}

export const other = (p: Player): Player => (p === 0 ? 1 : 0);

export const pass = (s: GameState, message: string, data = s.data): GameState => ({
  ...s,
  turn: other(s.turn),
  message,
  data,
  moves: s.moves + 1,
});

export const same = (s: GameState, message: string, data = s.data): GameState => ({
  ...s, message, data,
});

export const finish = (s: GameState, status: GameState['status'], message: string): GameState => ({
  ...s, status, message,
});
