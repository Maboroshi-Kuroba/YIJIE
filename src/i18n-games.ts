/**
 * 19 款游戏的英文 / 日文名称、简介与规则速查。
 * 中文沿用 src/games/*.ts 里的原始文案，避免重复维护。
 */
type GameI18n = { name: string; desc: string; rules: string[] };

export const GAME_TEXT: Record<string, { en: GameI18n; ja: GameI18n }> = {
  xiangqi: {
    en: { name: 'Xiangqi', desc: '9×10 board; checkmate the enemy general to win.', rules: [
      'Red moves first. The General stays in its 3×3 palace and the two generals may never face each other on an open file.',
      'Advisor moves one step diagonally inside the palace; Elephant moves two diagonally, blocked by an occupied eye and cannot cross the river.',
      'Horse moves in an L, blocked if its leg is occupied; Chariot moves along ranks/files; Cannon captures only over exactly one screen.',
      'Soldier moves forward only before crossing the river, then may also move sideways, never backward.',
      'No legal move loses; flying-general rule is enforced.',
    ] },
    ja: { name: '象棋（シャンチー）', desc: '9×10 の盤で相手の将を詰ませれば勝ち。', rules: [
      '赤が先手。帥・将は九宮内を直進 1 マス、同じ列で直接向かい合ってはならない。',
      '仕・士は九宮内で斜め 1 マス、相・象は斜め 2 マス（象眼が塞がると不可、川を越えられない）。',
      '馬は日字、馬脚が塞がると不可。車は直線、炮はちょうど 1 枚の駒を隔てて取る。',
      '兵・卒は川を越える前は前進のみ、越えた後は横にも進めるが後退はしない。',
      '合法手がなければ負け。将帥の向かい合い判定あり。',
    ] },
  },
  chess: {
    en: { name: 'Chess', desc: '8×8 board; checkmate the enemy king to win.', rules: [
      'White moves first. King one square; Queen orthogonal/diagonal; Rook orthogonal; Bishop diagonal; Knight in an L; Pawn forward, captures diagonally.',
      'Pawns may advance two squares on their first move; en passant and castling are implemented.',
      'Promotion is optional (Queen/Rook/Bishop/Knight); underpromotion can fork or avoid stalemate.',
      'You may not leave your own king in check; check must be answered.',
      'Checkmate wins; stalemate is a draw.',
    ] },
    ja: { name: 'チェス', desc: '8×8 の盤で相手のキングをチェックメイトに。', rules: [
      '白が先手。キングは 1 マス、クイーンは縦横斜め、ルークは縦横、ビショップは斜め、ナイトは L 字、ポーンは前進・斜め取り。',
      'ポーンの初手 2 マス、アンパッサン、キャスリング対応。',
      '成りはクイーン／ルーク／ビショップ／ナイトから選べる（アンダープロモーション可）。',
      '自玉をチェックにさらす手は不可、チェック時は必ず防衛する。',
      'チェックメイトで勝ち、ステイルメイトは引き分け。',
    ] },
  },
  shogi: {
    en: { name: 'Shogi', desc: '9×9 board; captured pieces become your own and can be dropped back.', rules: [
      'Each side has 20 pieces: King, Rook, Bishop, 2 Gold, 2 Silver, 2 Knight, 2 Lance, 9 Pawn. Black moves first.',
      'Silver steps forward/diagonal; Gold forward, sideways and straight back; Knight jumps two forward diagonals; Lance slides forward; Pawn steps one.',
      'Rook slides orthogonally, Bishop diagonally; promotion in the last three ranks (Dragon, Horse, etc.).',
      'Pawn/Lance must promote on the last rank, Knight on the last two.',
      'Captured pieces revert to unpromoted and join your hand; spend a turn to drop one on any empty square.',
      'Drop restrictions: no Nifu (two unpromoted pawns on one file), no dead-end drops, no drop-pawn mate.',
      'You may not leave your King in check; checkmate wins, and having no legal move loses (no stalemate).',
    ] },
    ja: { name: '将棋', desc: '9×9 の盤。取った駒は自分の持ち駒として打てる。', rules: [
      '各 20 枚：玉・飛・角・金2・銀2・桂2・香2・歩9。先手から開始。',
      '銀は前と斜め、金は前・斜め前・横・真後、桂は前へ 2 マス斜め、香は前へ直進、歩は 1 マス。',
      '飛車は縦横、角行は斜め。敵陣 3 段に入ると成れる（龍王・龍馬など）。',
      '歩・香は最終段、桂は最終 2 段で必ず成る。',
      '取った駒は成りを解いて持ち駒に。1 手使って空きマスに打てる。',
      '打ち歩詰め・二歩・行き所のない駒の打ち込みは禁手。',
      '自玉を王手にさらす手は不可。王手で詰めば勝ち、合法手なしは負け（ステイルメイトなし）。',
    ] },
  },
  gomoku: {
    en: { name: 'Gomoku', desc: 'Five in a row horizontally, vertically or diagonally wins.', rules: [
      'Black moves first; players alternate placing stones on intersections.',
      'Stones cannot be moved or removed after placement.',
      'Five consecutive stones in any of the four directions wins.',
      'Simplified rules: no forbidden moves.',
    ] },
    ja: { name: '五目並べ', desc: '縦・横・斜めに 5 つ並べた方が勝ち。', rules: [
      '黒が先手で、交点に交互に石を置く。',
      '置いた石は動かせない。',
      '縦・横・斜めのいずれかで 5 連すれば勝ち。',
      '簡易ルールのため禁手はなし。',
    ] },
  },
  weiqi: {
    en: { name: 'Go (9×9)', desc: '9×9 board, Chinese area scoring, Komi 3.5.', rules: [
      'Black then White place stones on intersections; placed stones cannot move.',
      'Groups with no liberties are captured; suicide is illegal.',
      'Immediate ko recapture is forbidden (simple ko rule).',
      'Scoring uses Chinese area counting (stones + surrounded empty points), Komi 3.5 for Black.',
      'A single pass does not end the game; two consecutive passes or "End & Count" settles it.',
    ] },
    ja: { name: '囲碁（9路）', desc: '9 路盤、中国ルール数え方、黒 3.5 目コミ。', rules: [
      '黒→白の順に交点へ石を置き、置いた石は動かさない。',
      '呼吸点がなくなった石は提げられる。自殺手は禁止。',
      '直後の劫の打ち返しは禁止（簡易コウ）。',
      '中国方式（石数＋囲んだ空点）、黒に 3.5 目のコミ。',
      '1 回のパスでは終局せず、連続パスまたは「終局数子」で集計。',
    ] },
  },
  checkers: {
    en: { name: 'Chinese Checkers', desc: 'Hexagram board; first to move all 10 pieces into the opposite triangle wins.', rules: [
      'Each side has 10 pieces in opposite star points.',
      'Move one piece per turn to an adjacent empty point, or jump over an adjacent piece into the empty point behind it.',
      'Multiple jumps chain in one turn; click the final landing point.',
      'You must move; jumped pieces are neither removed nor blocked by ownership.',
      'First to fill the opposite triangle with all 10 pieces wins.',
    ] },
    ja: { name: '跳棋（星型チェッカー）', desc: '六芒星の盤で 10 枚すべてを反対側の三角へ。', rules: [
      '各 10 枚、向かい合う尖頭に配置。',
      '1 手で隣の空きマスへ、または隣の駒を飛び越えて直後の空きマスへ。',
      '連続ジャンプ可。最終着地点をクリックして確定。',
      '必ず動く必要があり、飛び越えた駒は取られない。',
      '先に 10 枚すべてを反対側の三角に入れた方が勝ち。',
    ] },
  },
  animal: {
    en: { name: 'Jungle Chess', desc: 'Eight animals in a food chain; enter the enemy den to win.', rules: [
      'Strength: Elephant > Lion > Tiger > Leopard > Wolf > Dog > Cat > Rat; equal ranks capture each other.',
      'Sole exception: Rat captures Elephant, Elephant can never capture Rat.',
      'Move one step orthogonally; no diagonals, no entering your own den.',
      'Only Rat may enter water; land and water cannot capture across; a Rat in water can only be taken by another Rat.',
      'Lion and Tiger may jump straight across rivers (blocked if a Rat is in the path) and capture on landing.',
      'An enemy piece on your trap has strength 0 and can be taken by any of your pieces; a piece in the enemy trap cannot capture.',
      'Enter the enemy den or capture all enemy pieces to win.',
    ] },
    ja: { name: '斗獣棋（どうじゅうき）', desc: '8 種の強さの連鎖。相手の獣穴へ入れば勝ち。', rules: [
      '強さ：象＞獅＞虎＞豹＞狼＞狗＞猫＞鼠。同格は取り合い。',
      '唯一の例外：鼠は象を取れるが、象は鼠を取れない。',
      '縦横 1 マス移動、斜め不可、自陣の獣穴には入れない。',
      '鼠だけ川に入れる。川と陸をまたいで取れず、水中の鼠は鼠にしか取られない。',
      '獅・虎は川を直線で飛び越えられる（途中に鼠がいれば遮られる）。着地で取れる。',
      '自陣の罠にいる敵は戦力 0 となり任意の駒で取れる。敵陣の罠の駒は取れない。',
      '相手の獣穴に入るか、相手の駒を全滅させれば勝ち。',
    ] },
  },
  flight: {
    en: { name: 'Ludo / Aeroplane Chess', desc: 'Roll to take off, circle the track and reach the finish first.', rules: [
      'Each side has 4 planes; roll a 6 to leave base and roll again.',
      'After takeoff, advance by the die; landing on your own color grants a 4-step bonus jump.',
      'Landing on an opponent sends it back to base; your own planes may stack.',
      'After 52 outer squares, enter the home lane; the roll must land exactly on the finish (overshoot bounces back).',
      'Unusable rolls are skipped; first plane to reach the finish wins.',
    ] },
    ja: { name: '飛行棋（エアロプレーン）', desc: 'サイコロで離陸し、一周してゴールへ。', rules: [
      '各 4 機。6 が出たら基地から離陸でき、もう 1 回振れる。',
      '離陸後は出目だけ進み、自色マスに止まると 4 マス追加ジャンプ。',
      '相手の機があるマスに止まると相手を基地へ戻す。自機は重なってよい。',
      '外回り 52 マスを回った後、自陣の帰還路へ。ゴールにはぴったり止まる必要があり、余りは跳ね返る。',
      '動かせない出目はスキップ。先に 1 機ゴールさせた方が勝ち。',
    ] },
  },
  reversi: {
    en: { name: 'Reversi / Othello', desc: 'Flank opponent discs to flip them; most discs at the end wins.', rules: [
      'Black moves first; players alternate.',
      'A move must flank at least one opponent disc in a straight line (horizontal, vertical or diagonal).',
      'All flanked discs flip to your color; your discs never flip back.',
      'If a player has no legal move, they pass; the game ends when neither can move.',
      'The side with more discs at the end wins.',
    ] },
    ja: { name: 'オセロ', desc: '相手の石を挟んで裏返し、最終枚数が多い方が勝ち。', rules: [
      '黒が先手で交互に置く。',
      '縦・横・斜めのいずれかで相手の石を 1 枚以上挟める位置にのみ置ける。',
      '挟んだ石はすべて自分の色に変わる。自分の石が裏返ることはない。',
      '置ける場所がなければパス。双方とも置けなくなると終局。',
      '終局時の枚数が多い方が勝ち。',
    ] },
  },
  connect4: {
    en: { name: 'Connect Four', desc: 'Drop discs into columns; connect four in any direction to win.', rules: [
      'Red moves first; players choose a column each turn.',
      'Discs fall to the lowest empty cell in the chosen column.',
      'First to form four in a row horizontally, vertically or diagonally wins.',
      'If the board fills with no four-in-a-row, it is a draw.',
    ] },
    ja: { name: '四目並べ', desc: '列に石を落とし、4 つ並べた方が勝ち。', rules: [
      '赤が先手で、交互に列を選んで落とす。',
      '石は選んだ列の一番下の空きマスに落ちる。',
      '縦・横・斜めに先に 4 連した方が勝ち。',
      '盤が埋まっても 4 連がなければ引き分け。',
    ] },
  },
  connect6: {
    en: { name: 'Connect Six', desc: 'Black places one stone first, then two per turn; six in a row wins.', rules: [
      'Black places one stone on the first move; afterwards both sides place two stones per turn.',
      'Exactly six consecutive stones horizontally, vertically or diagonally wins.',
      'Overlines (more than six) do not count; Black is forbidden to overline.',
      'If the board fills with no six, it is a draw.',
    ] },
    ja: { name: '六目並べ', desc: '黒 1 手目は 1 枚、以降 1 手 2 枚。6 連で勝ち。', rules: [
      '黒の初手のみ 1 枚、以降は双方 1 手で 2 枚置く。',
      '縦・横・斜めにちょうど 6 連した方が勝ち。',
      '7 連以上（長連）は勝ちにならず、黒は長連禁止。',
      '盤が埋まっても 6 連がなければ引き分け。',
    ] },
  },
  minesweeper: {
    en: { name: 'Minesweeper', desc: 'First click is always safe; reveal all safe cells and flag the mines.', rules: [
      'Click a cell to reveal it; the number shows how many mines are in the 8 surrounding cells.',
      'The first click never hits a mine; mines are placed after the first click.',
      'Toggle "Flag" mode to mark or unmark suspected mines.',
      'Reveal every safe cell to win; hitting a mine loses.',
    ] },
    ja: { name: 'マインスイーパー', desc: '初手は必ず安全。安全なマスをすべて開け、地雷に旗を立てる。', rules: [
      'マスをクリックして開く。数字は周囲 8 マスの地雷数。',
      '最初のクリックで地雷に当たることはない（配置は初手後）。',
      '「旗」モードに切り替えて旗を立て／外す。',
      '安全なマスをすべて開けば勝ち、地雷を踏むと負け。',
    ] },
  },
  sudoku: {
    en: { name: 'Sudoku', desc: 'Fill each row, column and box with 1–9 without repeats.', rules: [
      'Click an empty cell, then pick a number from the bottom row.',
      'Digits 1–9 may not repeat in any row, column or 3×3 box.',
      'Conflicting cells turn red; use "Clear" to erase.',
      'Complete the grid with no conflicts to win.',
    ] },
    ja: { name: 'ナンプレ', desc: '各行・列・3×3 ブロックに 1〜9 を重複なく入れる。', rules: [
      '空きマスを選び、下部の数字ボタンで入力。',
      '行・列・3×3 ブロック内で同じ数字は使えない。',
      '矛盾したマスは赤く表示。「消去」でやり直せる。',
      'すべて矛盾なく埋めると完成。',
    ] },
  },
  klotski: {
    en: { name: '15 Puzzle', desc: 'Slide tiles to order 1–15 with the blank at bottom-right.', rules: [
      'A 4×4 grid with 15 numbered tiles and one empty cell.',
      'Click a tile adjacent to the blank to slide it into place.',
      'Order tiles 1 to 15 left-to-right, top-to-bottom to win.',
      'Every puzzle is generated by shuffling a solved board, so it is always solvable.',
    ] },
    ja: { name: '15 パズル', desc: 'タイルを滑らせ、1〜15 を順に並べ空きを右下へ。', rules: [
      '4×4 の盤に番号付きタイル 15 枚と空きマス 1 つ。',
      '空きに隣接するタイルをクリックして滑らせる。',
      '左上から右下へ 1〜15 の順に並べば勝ち。',
      '完成状態からシャッフルするため、必ず解ける。',
    ] },
  },
  doudizhu: {
    en: { name: 'Dou Dizhu', desc: 'Classic 3-player bidding game; farmers team up against the landlord.', rules: [
      '54 cards dealt 17 each with 3 kitty cards; highest bidder becomes landlord and takes the kitty.',
      'Landlord leads, turns pass clockwise; follow with a higher same-type combo, a bomb/rocket, or Pass.',
      'Combos: single, pair, triple, triple+1/2, straight (≥5), consecutive pairs (≥3), airplane, four+2, bomb, rocket.',
      'Two consecutive passes return the lead to the last player; first to empty their hand wins for their side.',
      'Optional "Suit play": when active, ties in rank are decided by suit (♦ < ♣ < ♥ < ♠); switch anytime without redealing.',
    ] },
    ja: { name: '闘地主（ドウディジュ）', desc: '3 人麻雀風の入札ゲーム。農民 2 人で地主 1 人に挑む。', rules: [
      '54 枚を各 17 枚配り、3 枚を伏せる。最高入札者が地主となり伏せ札を取る。',
      '地主が先手、時計回り。同じ形式でより強い札、爆弾／ロケット、またはパスを出す。',
      '形式：単張・対子・三張・三帯一／二・順子（5 枚以上）・連対・飛機・四帯二・爆弾・王炸。',
      '2 人続けてパスすると直前の出牌者へ戻る。先に手札を出し切った陣営の勝ち。',
      '「スート遊び」ON 時は同点数をスート（♦＜♣＜♥＜♠）で判定。切替えても配り直さない。',
    ] },
  },
  uno: {
    en: { name: 'UNO', desc: 'Classic color/number matching card game; empty your hand first.', rules: [
      'Three players (you + 2 AI), 7 cards each. Match the top card by color, number or symbol.',
      'Action cards: Skip, Reverse, +2 (next player draws two and loses a turn).',
      'Wild cards choose any color; Wild +4 also makes the next player draw four and skip.',
      'If you cannot play, press Draw; if the drawn card is playable you may play it immediately.',
      'Call "UNO" when down to one card. First to empty their hand wins.',
      'Optional "Shuffle": before the first play, arrange all 108 cards in any order and deal 7/7/7, rest to the draw pile (once per round).',
    ] },
    ja: { name: 'UNO', desc: '色・数字を合わせて手札を早く出し切る定番カードゲーム。', rules: [
      '3 人（自分＋AI2 人）に各 7 枚。場の札と色・数字・記号を合わせて出す。',
      '機能札：スキップ、リバース、+2（次の人は 2 枚引き手番を飛ばす）。',
      'ワイルドは色を指定。ワイルド +4 は 4 枚引かせて手番を飛ばす。',
      '出せる札がなければ「引く」。引いた札が出せればすぐ出せる。',
      '残り 1 枚になったら「UNO」を宣言。先に出し切った人が勝ち。',
      '「シャッフル」で初手前に 108 枚の順番を自由に並べ替えて配れる（1 回のみ）。',
    ] },
  },
  junqi: {
    en: { name: 'Junqi (Army Chess)', desc: 'Authentic 5x12 Luzhanqi hidden-piece battle: camps, headquarters, rail networks, engineers defusing mines and capturing the Flag.', rules: [
      'Board & setup: standard 5x12 points (60 points). Each side has 23 posts, 5 camps (X-shaped, empty at start) and 2 headquarters; 25 pieces fill every non-camp point. Ranks per side: Flag 1, Commander 1, General 1, Division 2, Brigade 2, Regiment 2, Battalion 2, Company 3, Platoon 3, Engineer 3, Bomb 2, Mine 3.',
      'Setup limits: the Flag must sit in a Headquarters; the 3 Mines go in your last two rows; the 2 Bombs cannot sit on your front line; the 5 camps start empty.',
      'Roads & rails: on thin road lines move 1 step. On thick rail lines other pieces travel any distance straight (no turning, no jumping); Engineers may turn freely along connected rails (still cannot pass through pieces). Camps connect to all 8 surrounding points.',
      'Mountain & river border: the central gap is crossed only at 3 bridges (columns 1, 3 and 5 from left). Columns 2 and 4 are cut off by mountains and water.',
      'Special squares: pieces inside camps cannot be attacked and move only 1 step per turn along connecting lines. Pieces entering a Headquarters can never move again; Flags and Mines never move.',
      'Combat (both pieces reveal on contact): higher rank captures lower, equal ranks both die; Bombs destroy any piece with themselves; only Engineers defuse Mines (Bomb+Mine both die, others die on the Mine); touching the enemy Flag captures it and wins immediately.',
      'Winning & view: you see your own pieces face-up and opponent pieces as backs until revealed in combat. Blue dashed lines = moves, red solid lines = attacks, gold dashed = last move. Capture the Flag or leave the enemy with no legal moves to win; use "Redeploy" before move 1 to reshuffle.',
    ] },
    ja: { name: '軍棋（陸戦棋）', desc: '正統5×12陸戦棋の暗棋対戦：行営・大本営・鉄道網、工兵の地雷除去と軍旗奪取。', rules: [
      '盤面と布陣：標準5×12（60点）。各陣営は兵站23・行営5（X字に配置、開始時は空）・大本営2で、25枚が行営以外を埋める。編成：軍旗1、司令1、軍長1、師長2、旅長2、団長2、営長2、連長3、排長3、工兵3、爆弾2、地雷3。',
      '布陣制限：軍旗は大本営のみ、地雷3つは最後の2列のみ、爆弾2つは最前線に置けない、5つの行営は開始時すべて空。',
      '公路と鉄道：細い公路では1マス移動。太い鉄道上では工兵以外は直線上の任意距離（曲がれない・飛び越せない）、工兵は鉄道網で曲がりながら任意距離進める（駒を飛び越せない）。行営は周囲8マスと線でつながる。',
      '山界・河界：中央の帯は第1・3・5列（左右の辺と中央）の3か所の橋でのみ渡れる。第2・4列の間は山水で断絶。',
      '特殊マス：行営内の駒は攻撃されず、行営の駒は線に沿って1マスずつ動く。大本営に入った駒は二度と動けず、軍旗と地雷は常に移動不可。',
      '戦闘判定（接触時に双方の正体を公開）：司令＞軍長＞師長＞旅長＞団長＞営長＞連長＞排長＞工兵で大が小を取り、同格は相打ち。爆弾は相手と相打ち。地雷は工兵のみ除去でき（爆弾は相打ち、他は触雷死）、軍旗に触れた側が即勝利。',
      '勝利と表示：自駒は表向き、敵駒は未交戦なら裏向き表示。青破線＝移動可、赤実線＝攻撃可、金破線＝直前の手。軍旗奪取か相手を無合法手（困斃）にすれば勝ち。1手目の前は「重新随机布阵」で配置を引き直せる。',
    ] },
  },
  guandan: {
    en: { name: 'Guandan', desc: '4-player, 2-deck partnership game with wild level cards; climb to Level A.', rules: [
      '108 cards (two decks) dealt to You (South), West, Partner (North) and East; partners sit opposite.',
      'Start at Level 2 and climb to Level A. Level cards outrank A (below jokers); the Heart level card is a wild card (not a joker). 2 is normally the lowest rank except when playing Level 2.',
      'Play passes counter-clockwise; follow with a higher same-type combo, bomb/rocket, or Pass. A trick ends only when every other active player has passed (3 passes with 4 alive, 2 with 3 alive, 1 with 2 alive).',
      'Combos: single, pair, triple, triple+pair, straight, flush straight, consecutive pairs, steel plate, bombs (4–5 of a kind), rocket (4 jokers).',
      'Finishing order gives 1st/2nd/3rd/last; partners taking 1st+2nd gain 3 levels, 1st+3rd gain 2, 1st+last gain 1. First side past Level A wins.',
      'After each round, losers tribute their highest non-wild card to winners, who return a small card.',
      'Optional "Suit play": when active, ties in combo and rank are decided by suit (♦ < ♣ < ♥ < ♠); switch anytime without redealing.',
    ] },
    ja: { name: '掼蛋（グアンダン）', desc: '2 デッキ 4 人、向かい合うペア戦。ジョーカー以外のレベル札がワイルド。', rules: [
      '108 枚（2 デッキ）を自分（南）・西・対家（北）・東へ配り、向かい合う 2 人ずつがチーム。',
      'レベル 2 から A へ昇格。レベル札は A より強く（ジョーカー下）、ハートのレベル札はワイルド。通常 2 は最小、レベル 2 の回のみ昇格札。',
      '反時計回り。同じ形式でより強い札か爆弾・ロケット、またはパス。他全員がパスした時点でトリック終了（4 人なら 3 パス、3 人なら 2 パス、2 人なら 1 パス）。',
      '形式：単張・対子・三張・三帯二・順子・同花順・連対・鋼板・爆弾（4〜5 枚）・王炸（4 ジョーカー）。',
      '上がり順で 1・2・3・最下位。ペアで 1・2 位なら 3 級、1・3 位なら 2 級、1・最下位なら 1 級上昇。先に A を越えたチームの勝ち。',
      '各ラウンド後、敗者が最大の非ワイルド札を進貢し、勝者が小さな札を 1 枚返す。',
      '「スート遊び」ON 時は同形式・同点数をスート（♦＜♣＜♥＜♠）で判定。切替えても配り直さない。',
    ] },
  },
  tavern: {
    en: { name: 'Two-Faced Tavern', desc: '20 identity cards, 5 each; bluff, reveal, risk the revolver.', rules: [
      'Deck of 20: 6 Impostor, 6 Crew, 6 Neutral, 2 Wild. Every round is reshuffled and 4 players get 5 cards each; only card type matters.',
      'Each round picks one of Impostor/Crew/Neutral as the theme card; Wild counts as any theme. Play 1–3 cards counter-clockwise; off-theme cards are allowed.',
      'Challenge the previous player when you suspect off-theme cards: if any card is neither theme nor Wild, the challenger wins and the previous player takes the shot; otherwise the challenger takes it.',
      'Punishment is one revolver pull: 3 chambers, 2 blanks and 1 live round, hidden from everyone including the owner. Blank = survive, live = eliminated.',
      'Pick 1 of 4 roles: Goose Peek (name a player to see their hand; unlimited in the same round, 2 activations), Shark Beg (cancel a reveal against you; 2 uses, disabled in 1v1), Bean Sneak (only passive: first lethal shot turns you into a ghost; 1 use), Egg Flip Table (flip anytime, even during someone else\'s reveal, for a full redeal; 2 uses).',
      'Players with an empty hand are skipped; a new deal happens only when all players are out of cards.',
      'If only one player still has cards, they must challenge the previous player\'s last play.',
      'Last survivor wins; elimination order determines the remaining places.',
    ] },
    ja: { name: '双面酒館（ふたつ顔の酒場）', desc: '20 枚の陣営札を各 5 枚。駆け引きと開牌勝負。', rules: [
      '山札は 20 枚：インポスター6・クルー6・ニュートラル6・ワイルド2。毎ラウンド洗い直し、4 人に各 5 枚配る。点数は無関係。',
      '各ラウンドでインポスター／クルー／ニュートラルのいずれかをテーマ牌に決定。ワイルドはどのテーマでも有効。反時計回りに 1〜3 枚出し、テーマ外の札も混ぜられる。',
      '前家の札に疑いがあれば「開牌」。テーマでもワイルドでもない札が 1 枚でもあれば前家が罰、すべて有効なら開牌した本人が罰。',
      '罰は 1 発のロシアンルーレット：3 発中 2 空弾・1 実弾、本人にも内容は秘密。空弾は生存、実弾は脱落。',
      '4 役から 1 つ選択：ガチョウ「覗き見」（相手の手札を確認、同ラウンド内は何度でも・全体で2回）、サメ「土下座」（開牌を取り消す・2回、1対1では不可）、小豆ちゃん「ずる賢い」（唯一のパッシブ、初の実弾で幽霊になって続行・1回）、タマゴ「卓返し」（他人の開牌中でもいつでも発動し全員再配り・2回）。',
      '手札が尽きた家は飛ばし、全員が出し切ったときのみ再配り。',
      '残り 1 家だけ手札がある場合は、必ず前家の最後の手を開牌する。',
      '最後の生存者が 1 位。脱落順に順位が決まる。',
    ] },
  },
};
