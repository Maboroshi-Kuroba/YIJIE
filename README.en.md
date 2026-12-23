# YIJIE · Board & Card Parlor

[简体中文](README.md) · [日本語](README.ja.md) · [GitHub Releases](https://github.com/Maboroshi-Kuroba/YIJIE/releases)

> Nineteen games, one table. An open-source, offline-ready desktop collection with AI opponents and live 3D characters.

![YIJIE](build/icon.png)

## Overview

YIJIE (formerly *棋类游戏合集*) is an Electron + TypeScript desktop collection of **19** classic board games, card games and solo puzzles, with instant switching between 简体中文 / English / 日本語.

| Category | Games |
| --- | --- |
| Board games (12) | Xiangqi, Chess, Shogi, Gomoku, Go (9×9), Chinese Checkers, Jungle Chess, Aeroplane Chess, Reversi, Connect Four, Connect Six, Junqi (Dark Chess) |
| Card table (4) | Dou Dizhu, UNO, Guandan, Two-Faced Tavern |
| Solo (3) | Minesweeper, Sudoku, 15 Puzzle |

## Features

- **Live in-game 3D characters**: 19 individually modeled characters rendered in real time with Three.js / WebGL — standing outside the table, with breathing, head sway and active-turn highlights. No pre-rendered portraits.
- **Distinctive AI**: Each game has its own persona, dialogue lines and Chinese voice timbre. Board-game AI stays quiet except on captures, checks, forks, pins and checkmate/checkmated.
- **Real card-table choreography**: collect → riffle shuffle → deal by seat → decreasing deck count → remaining deck settles into place → 3D flip of the first card. Card counts are strictly conserved.
- **Deep rules**: Guandan tribute, level cards, wild Heart level card, tidy toggle and suit play; Two-Faced Tavern suit themes, revolver challenges and the seat-fixed "Two-Faced" easter egg; Dou Dizhu bidding; UNO custom shuffle.
- **Three languages**: switch 中文 / EN / 日本語 from the top bar; game names, descriptions, quick rules and common status labels translate immediately and persist across launches.
- **Custom themes**: mix suit styles, card faces, card backs and table felt; saved automatically.
- **Auto-update**: installer and portable builds check the official GitHub repository, verify SHA-256, then install. The feed is locked; end users do not need Node.js.

## Getting started

Node.js 18+ and npm are needed *only to build from source or develop*. Installing a released build requires no Node.js.

```bash
npm install
npm run start        # build and launch in development mode
```

Auto-update is disabled in development mode; use a packaged installer or portable build to test updates.

## Test & build

```bash
npm run typecheck    # TypeScript check
npm test             # 16 test suites (rules, AI, animations, 3D looks, i18n, updater)
npm run pack         # build NSIS installer + portable exe into installers/
```

Output:

- `YIJIE-<version>-Setup.exe` — installer, creates and self-repairs desktop / Start Menu shortcuts.
- `YIJIE-<version>-Portable.exe` — portable build, writes no system shortcuts.

## Auto-update & releases

The feed is locked to [`latest.json`](latest.json) on the `main` branch, with installers hosted on [GitHub Releases](https://github.com/Maboroshi-Kuroba/YIJIE/releases). Both the manifest and installer URLs are restricted to official GitHub domains; neither the UI nor environment variables can change the update path. End users need no Node.js — the desktop app handles checking, downloading, SHA-256 verification and installation itself.

To cut a release:

1. Bump `version` in `package.json`, run `npm test` and `npm run pack`.
2. Attach `YIJIE-<version>-Setup.exe` and `YIJIE-<version>-Portable.exe` to a GitHub Release with tag `v<version>`.
3. Generate and push the manifest:
   ```bash
   node tools/publish-update.mjs --release-url https://github.com/Maboroshi-Kuroba/YIJIE/releases/download/v<version> --out . --notes "Release notes"
   git add latest.json && git commit -m "chore: release v<version>" && git push
   ```
4. `latest.json` lives on `main` rather than as a Release asset, so there is no per-release manifest to upload.

> The update path cannot be changed by users or environment variables. To allow in-place upgrades from the older *棋类游戏合集* builds, the app ID remains `cn.marco.chess`; any legacy custom feed in old config files is ignored.

## Project layout

```text
index.html           UI shell with data-i18n attributes
main.ts / updater.ts Electron main process and updater
preload.ts           IPC bridge
src/i18n*.ts         UI dictionary and 19-game translations
src/games/           19 game state machines and rules
src/character-3d.ts  Three.js live character modeling
src/table-scene.ts   deal / shuffle / collect / flip animations
src/update-core.ts   pure manifest and feed resolution
tools/               asset generators and release helper
test/                unit tests and CDP browser verification
assets/              piece SVGs, card backs, fonts
```

## Contributing

Issues and PRs are welcome. Please run `npm run typecheck && npm test` before submitting.

## License

[MIT](LICENSE) © 2026 コードマスター
