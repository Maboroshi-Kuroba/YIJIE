# YIJIE 弈界

[English](README.en.md) · [日本語](README.ja.md) · [GitHub Releases](https://github.com/Maboroshi-Kuroba/YIJIE/releases)

> 十九款棋牌，一局尽兴。开源、离线可玩、带 AI 对手与实时 3D 角色的桌面游戏合集。

![YIJIE](build/icon.png)

## 概览

YIJIE 弈界（前身为「棋类游戏合集」）是一款基于 Electron + TypeScript 的桌面棋牌合集，内置 **19 款**经典棋类、牌类与单人益智游戏，支持简体中文 / English / 日本語三语实时切换。

| 分类 | 游戏 |
| --- | --- |
| 棋类对弈（12） | 中国象棋、国际象棋、将棋、五子棋、围棋、跳棋、斗兽棋、飞行棋、黑白棋、四子棋、六子棋、军棋 |
| 牌桌时刻（4） | 斗地主、UNO、掼蛋、双面酒馆 |
| 单人挑战（3） | 扫雷、数独、华容道 |

## 特色

- **游戏内实时 3D 角色**：Three.js / WebGL 按 19 位角色人设实时建模与渲染，坐在牌桌外，带呼吸、摆头与行动高亮；不是预渲染图片。
- **有性格的 AI**：每个游戏对应独立人设、台词与中文朗读音色；棋类 AI 默认静默，只在吃子、将军、捉双、牵制、将杀/被将杀时开口。
- **真实牌桌演出**：收牌 → 鸽尾洗牌 → 按家发牌 → 牌堆递减 → 剩余牌堆落位 → 3D 翻开首张；牌数全程守恒，桌面散牌不静默截断。
- **深度玩法**：掼蛋进贡/还贡、升级与级牌百搭、理牌开关、花色玩法；双面酒馆花色主题、开牌赌命与固定座位的「双面人」彩蛋；斗地主叫分、UNO 洗牌等。
- **三语界面**：顶栏一键切换 中文 / EN / 日本語，19 款游戏名称、简介、规则速查与常用状态同步翻译，偏好持久保存。
- **自定义主题**：花色样式、牌面、牌背、桌面配色自由组合并自动保存。
- **自动更新**：安装版 / 便携版从 GitHub 官方仓库检查更新，下载后校验 SHA-256 再安装；更新源锁死，用户无需安装 Node.js。

## 快速开始

*仅从源码构建 / 开发时需要* Node.js 18+ 与 npm；直接安装发布版无需 Node.js。

```bash
npm install
npm run start        # 构建并以开发模式启动
```

开发模式下不会触发自动更新；请以打包后的安装版或便携版体验更新功能。

## 测试与构建

```bash
npm run typecheck    # TypeScript 类型检查
npm test             # 16 组单元测试（玩法、规则、动画计划、3D 配置、三语、更新逻辑）
npm run pack         # 生成 NSIS 安装版 + 便携版到 installers/
```

构建产物：

- `YIJIE-<version>-Setup.exe`：安装版，自动创建桌面与开始菜单快捷方式，启动自修复。
- `YIJIE-<version>-Portable.exe`：便携版，不写系统快捷方式。

## 自动更新与发布页

更新源锁死在本仓库主干的 [`latest.json`](latest.json)，安装包托管在 [GitHub Releases](https://github.com/Maboroshi-Kuroba/YIJIE/releases)。清单与安装包地址只允许 GitHub 官方域，界面与环境变量均不能修改更新路径；最终用户无需安装 Node.js，桌面版内置更新器自动完成检查、下载、SHA-256 校验与安装。

发布新版本流程：

1. 更新 `package.json` 的 `version`，运行 `npm test` 与 `npm run pack`。
2. 把 `YIJIE-<version>-Setup.exe` 与 `YIJIE-<version>-Portable.exe` 上传到对应 tag 的 GitHub Release。
3. 生成清单并推送：
   ```bash
   node tools/publish-update.mjs --release-url https://github.com/Maboroshi-Kuroba/YIJIE/releases/download/v<version> --out . --notes "更新说明"
   git add latest.json && git commit -m "chore: release v<version>" && git push
   ```
4. `latest.json` 放在仓库主干（不放在 Release 资产里），因此不需要给每个 Release 再上传清单。

> 更新路径不可由用户或环境变量修改。为保持从旧版「棋类游戏合集」原地升级，应用 ID 仍为 `cn.marco.chess`；旧版遗留的自定义更新源会被自动忽略。

## 目录结构

```text
index.html          界面骨架（data-i18n 三语标记）
main.ts / updater.ts Electron 主进程与自动更新
preload.ts          IPC 桥接
src/i18n*.ts        三语词条、19 款游戏三语元数据
src/games/          19 款游戏状态机与规则
src/character-3d.ts Three.js 实时角色建模与渲染
src/table-scene.ts  发牌 / 洗牌 / 收牌 / 翻牌演出
src/update-core.ts  更新清单与地址解析（纯函数）
tools/              资源生成与发布脚本
test/               单元测试与 CDP 真机验证脚本
assets/             棋子 SVG、牌背、字体等资源
```

## 贡献

欢迎 Issue 与 Pull Request。提交前请运行 `npm run typecheck && npm test`。

## 许可证

[MIT](LICENSE) © 2026 コードマスター
