# YIJIE 弈界 · 盤上遊戯集

[简体中文](README.md) · [English](README.en.md) · [GitHub Releases](https://github.com/Maboroshi-Kuroba/YIJIE/releases)

> 十九の盤遊、一卓で堪能。AI 対戦とリアルタイム 3D キャラを備えたオープンソースのデスクトップゲーム集。

![YIJIE](build/icon.png)

## 概要

YIJIE 弈界（旧称「棋类游戏合集」）は Electron + TypeScript 製のデスクトップゲーム集で、**19 種**の盤上ゲーム・カードゲーム・ソロパズルを収録しています。简体中文 / English / 日本語 を即時切り替えられます。

| 分類 | ゲーム |
| --- | --- |
| 盤上対局（12） | 象棋、チェス、将棋、五目並べ、囲碁（9 路）、跳棋、斗獣棋、飛行棋、オセロ、四目並べ、六目並べ、軍棋 |
| カード卓（4） | 闘地主、UNO、掼蛋、双面酒館 |
| ソロ（3） | マインスイーパー、ナンプレ、15 パズル |

## 特徴

- **ゲーム内リアルタイム 3D キャラ**：19 人のキャラクターを Three.js / WebGL でその場に建模・描画。卓の外に立ち、呼吸・首振り・手番ハイライトを備えます（事前レンダリング画像ではありません）。
- **個性ある AI**：ゲームごとに独自の人設・台詞・中国語読み上げ音色。盤上ゲームの AI は通常沈黙し、取る・王手・フォーク・ピン・詰み／詰まされた時のみ発言します。
- **本格的なカード演出**：全員の札を集める → リッフル → 席ごとに配る → 山札が減る → 残り山札が所定位置へ着地 → 最初の 1 枚を 3D でめくる。札数は常に保存されます。
- **奥深いルール**：掼蛋の進貢・級札・ワイルド・理牌・スート遊び、双面酒館のスートテーマとロシアンルーレットおよび席固定の「双面人」彩蛋、闘地主の入札、UNO のシャッフルなど。
- **三言語 UI**：上部ツールバーから 中文 / EN / 日本語 を切替。19 種の名称・简介・ルール早見表・よく使う状態表示が即時に翻訳され、設定は保存されます。
- **カスタムテーマ**：スート・カード表面・裏面・卓の色を自由に組み合わせて自動保存。
- **自動更新**：インストール版／ポータブル版は公式 GitHub リポジトリを確認し、SHA-256 検証後に更新します。更新元は固定で、利用者が Node.js をインストールする必要はありません。

## はじめ方

Node.js 18+ と npm は *ソースからのビルド・開発時のみ* 必要です。リリース版のインストールには不要です。

```bash
npm install
npm run start        # ビルドして開発モードで起動
```

開発モードでは自動更新は無効です。更新を試す場合はパッケージ版をご利用ください。

## テストとビルド

```bash
npm run typecheck    # TypeScript 型チェック
npm test             # 16 組のユニットテスト（ルール・AI・演出・3D・三語・更新）
npm run pack         # installers/ に NSIS インストーラとポータブル版を生成
```

生成物：

- `YIJIE-<version>-Setup.exe` — インストール版。デスクトップ／スタートメニューショートカットを作成・自己修復します。
- `YIJIE-<version>-Portable.exe` — ポータブル版。システムショートカットは作成しません。

## 自動更新とリリースページ

更新元は `main` ブランチの [`latest.json`](latest.json) に固定され、インストーラは [GitHub Releases](https://github.com/Maboroshi-Kuroba/YIJIE/releases) に配置します。マニフェストとインストーラの URL は GitHub 公式ドメインのみ許可し、画面・環境変数ともに更新先を変更できません。利用者は Node.js 不要で、デスクトップ版が確認・ダウンロード・SHA-256 検証・インストールまで自動で行います。

新バージョンの手順：

1. `package.json` の `version` を上げ、`npm test` と `npm run pack` を実行。
2. `YIJIE-<version>-Setup.exe` と `YIJIE-<version>-Portable.exe` を `v<version>` タグの Release に添付。
3. マニフェストを生成して push：
   ```bash
   node tools/publish-update.mjs --release-url https://github.com/Maboroshi-Kuroba/YIJIE/releases/download/v<version> --out . --notes "更新内容"
   git add latest.json && git commit -m "chore: release v<version>" && git push
   ```
4. `latest.json` は Release 資産ではなく `main` ブランチに置くため、各 Release にマニフェストを添付する必要はありません。

> 更新先は利用者・環境変数ともに変更できません。旧「棋类游戏合集」からの上書き更新を維持するため AppID は `cn.marco.chess` のままです。旧設定に残ったカスタム更新元は起動時に無視されます。

## ディレクトリ構成

```text
index.html           UI 骨格（data-i18n 属性）
main.ts / updater.ts Electron メインプロセスと自動更新
preload.ts           IPC ブリッジ
src/i18n*.ts         三語辞書と 19 ゲームの翻訳
src/games/           19 ゲームの状態機とルール
src/character-3d.ts  Three.js リアルタイムキャラ
src/table-scene.ts   配り・シャッフル・集め・めくり演出
src/update-core.ts   マニフェスト解析（純関数）
tools/               アセット生成・リリース補助
test/                ユニットテスト・CDP 実機検証
assets/              駒 SVG・カード裏・フォント
```

## コントリビュート

Issue と Pull Request を歓迎します。提出前に `npm run typecheck && npm test` を実行してください。

## ライセンス

[MIT](LICENSE) © 2026 コードマスター
