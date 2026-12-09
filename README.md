# ShinLapedia（万象言海）

小説執筆のための設定検討用 Wiki サイトおよび人名・地名ジェネレーター **「ShinLapedia（万象言海）」** のリポジトリです。

* 🌐 **公開予定サイト（GitHub Pages）**: https://mituha.github.io/shinlapedia/

## 概要

* **Wiki（メイン機能）**: Astro による静的 HTML 生成。Obsidian 互換の `[[見出し語]]` 内部リンク、カクヨム記法のルビ・傍点、被リンク、未作成リンク一覧、クライアントサイド全文検索を備えます。
* **名前ジェネレーター（補助機能）**: React アイランドによる人名・地名の絞り込み・ランダム生成（ロック付き振り直し）・横断検索・コピー機能を備えます。
* **AI タスク運用**: 未作成リンクや不足データをもとに AI タスクが下書きを作成し、自動検証 CI を通じて継続的に育てていく設計を採用します。

## ディレクトリ構成

| ディレクトリ | 役割 |
| :--- | :--- |
| `docs/dev/` | 開発仕様書・全体開発計画書（[一覧](./docs/dev/index.md)） |
| `docs/manual/` | サイト利用者向けマニュアル |
| `making/logs/` | 日次作業ログ・プロンプト記録（`YYYY-MM-DD.md`） |
| `making/notes/` | 開発メイキング連載記事（[目次](./making/notes/index.md)） |
| `site/` | 公開サイト本体（Astro + React アイランド）※Phase 2 で構築 |
| `content/` | Wiki 記事の正データ（`wiki.yaml`、`entries/*.md`）※Phase 1 で構築 |
| `data/names/` | 人名・地名データ（JSONL）※Phase 4 で統合 |
| `schema/` | Zod スキーマ定義 ※Phase 1 で構築 |
| `scripts/` | 取り込み・検証・統計スクリプト ※Phase 1 で構築 |
| `tasks/` | AI タスク手順書 ※Phase 6 で整備 |
| `reports/` | AI タスク実行レポート ※Phase 6 で整備 |

## ドキュメント・メイキング連載

* [開発仕様書インデックス](./docs/dev/index.md)
  * [ShinLapedia 公開サイト仕様 v1.2](./docs/dev/spec-for-antigravity-v1.2.md)
  * [00_開発計画書](./docs/dev/00_開発計画書.md)
* [開発メイキング連載 目次](./making/notes/index.md)
* [ワークスペースルール（GEMINI.md）](./GEMINI.md)
