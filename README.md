# ShinLapedia（万象言海）

小説執筆のための設定検討用 Wiki サイトおよび人名・地名ジェネレーター **「ShinLapedia（万象言海）」** のリポジトリです。

* 🌐 **公開サイト（GitHub Pages）**: https://mituha.github.io/ShinLapedia/

## 概要

* **Wiki（メイン機能）**: Astro による静的 HTML 生成。Obsidian 互換の `[[見出し語]]`・Markdown 相対リンク、カクヨム記法のルビ・傍点（`novelaid-ruby`）、被リンク、クライアントサイド全文検索を備えます。
* **名前ジェネレーター（補助機能）**: React アイランドによる人名・地名の絞り込み・ランダム生成（ロック付き振り直し）・横断検索・コピー機能を備えます。
* **AI タスク運用**: `npm run stats` で集計される未作成リンク優先キューや不足データをもとに AI タスクが下書きを作成し、自動検証 CI を通じて継続的に育てていく設計を採用します。

## ディレクトリ構成

| ディレクトリ | 役割 |
| :--- | :--- |
| `docs/dev/` | 開発仕様書・全体開発計画書（[一覧](./docs/dev/index.md)） |
| `docs/manual/` | サイト利用者向けマニュアル |
| `making/logs/` | 日次作業ログ・プロンプト記録（`YYYY-MM-DD.md`） |
| `making/notes/` | 開発メイキング連載記事（[目次](./making/notes/index.md)） |
| `site/` | 公開サイト本体（Astro + React アイランド） |
| `content/` | Wiki 記事の正データ（`wiki.yaml`、`entries/*.md`） |
| `data/names/` | 人名・地名データ（JSONL 280 件・統制タグ 22 種） |
| `schema/` | Zod スキーマ・リンク抽出の共通定義 |
| `scripts/` | 取り込み・検証・統計スクリプト |
| `tasks/` | AI タスク手順書（[一覧](./tasks/README.md)） |
| `reports/` | AI タスク実行レポート（[一覧](./reports/README.md)） |

## ローカルでの開発・動作確認方法

### 初回セットアップ

```powershell
# ルート（データ検証・統計・インポート用）
npm install

# サイト本体（Astro + React）
cd site
npm install
```

### サイトのローカル確認（ブラウザ）

```powershell
# 1. 本番（GitHub Pages）と同じ静的ビルド結果をプレビュー確認
cd site
npm run build
npm run preview

# 2. 記事や CSS を編集しながら即時反映（開発サーバー）
cd site
npm run dev
```

起動後、ブラウザで以下を開いて確認します（`base: '/ShinLapedia/'` が付与されます）：

* **トップページ**: `http://localhost:4321/ShinLapedia/`
* **個別記事ページ**: `http://localhost:4321/ShinLapedia/entries/<記事ID>/`

### データ検証・統計・テスト（CLI）

```powershell
# リポジトリルートで実行
npm run validate    # content/wiki.yaml・全記事・名前データの Zod スキーマ・重複・画像検証
npm run stats       # 記事数・カテゴリ分布・被リンク上位・未作成リンク優先キュー集計
npm run promote -- --list  # draft 状態の Wiki 記事・名前データ一覧表示（昇格補助）
npm run typecheck   # schema/・scripts/ の型チェック
npm test            # 全ユニットテスト（ルート + site コア）

# site/ 配下で実行
cd site
npm run check       # Astro 型・テンプレートチェック
npm test            # site コアロジックのユニットテスト
```

## ドキュメント・メイキング連載

* [開発仕様書インデックス](./docs/dev/index.md)
  * [ShinLapedia 公開サイト仕様 v1.2](./docs/dev/spec-for-antigravity-v1.2.md)
  * [00_開発計画書](./docs/dev/00_開発計画書.md)
  * [01_コンテンツデータ仕様と取り込み設計](./docs/dev/01_コンテンツデータ仕様と取り込み設計.md)
  * [02_サイトアーキテクチャとWiki表示仕様](./docs/dev/02_サイトアーキテクチャとWiki表示仕様.md)
  * [03_Wiki索引・検索仕様](./docs/dev/03_Wiki索引・検索仕様.md)
  * [04_人名地名データとジェネレーター仕様](./docs/dev/04_人名地名データとジェネレーター仕様.md)
  * [05_ビルド・CI・GitHubPages公開仕様](./docs/dev/05_ビルド・CI・GitHubPages公開仕様.md)
  * [06_AIタスク運用仕様](./docs/dev/06_AIタスク運用仕様.md)
  * [07_AI自動生成・定期実行運用ガイド](./docs/dev/07_AI自動生成・定期実行運用ガイド.md)
* [AI タスク手順書（tasks/README.md）](./tasks/README.md)
* [利用者マニュアル：サイト利用ガイド](./docs/manual/01_サイト利用ガイド.md)
* [利用者マニュアル：名前ジェネレーター利用ガイド](./docs/manual/02_名前ジェネレーター利用ガイド.md)
* [開発メイキング連載 目次](./making/notes/index.md)
* [ワークスペースルール（GEMINI.md）](./GEMINI.md)
