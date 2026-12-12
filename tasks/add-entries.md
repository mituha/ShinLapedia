# タスク手順書: Wiki 記事の追加（`add-entries`）

- 対象ファイル: `content/entries/<日本語ID>.md`
- 実行レポート出力先: `reports/YYYY-MM-DD_add-entries.md`
- **1 回あたりの上限: 最大 5 件**（方式 B の定期自動運用では **最大 3 件 / 回、毎日の目安 1〜2 件**）
- 共通ルール: [tasks/README.md](./README.md) を必ず先に確認すること

---

## 1. 対象候補の選定

以下のいずれかのモードで追加対象を最大 5 件選定します。

### モード A: 未作成リンク優先キューからの AI 新規生成（基本）
1. `npm run stats` を実行し、「未作成リンク上位」から参照回数の多い用語を優先して選定します。
2. `content/entries/` に既存記事（表記ゆれ・類義語含む）が存在しないことを確認します。
3. 参照元となっている既存記事を読み、文脈・世界観と矛盾しない設定案をまとめます。

### モード B: 自作品からの直接取り込み
1. 開発者自身の `Novel_*` リポジトリまたはカクヨム公開作品（`https://kakuyomu.jp/users/mituha/works`）から項目を選定します（他者著作物は厳禁）。
2. 同名の用語が複数作品にまたがる場合は、新規ファイルを作らず既存記事へ追記し、frontmatter の `sources` 配列と本文内の作品別見出しで複数出典・複数説明を併記します。
3. Private リポジトリのパス・リポジトリ名は本文に出さず、作品ページ（`category: 作品`）への Wiki リンク（`[[作品名]]`）と `sources[].work` / `sources[].url` で出典を示します。

---

## 2. ファイル名・Frontmatter 契約（[schema/entry.ts](../schema/entry.ts) 準拠）

- **ファイル名**: `content/entries/<id>.md`（`id` と完全一致させること）
- **`id`**: 日本語統一、Unicode NFC 正規化済み、前後空白なし、禁止文字（`/ \ : * ? " < > |`）不可
- **`category`**: 以下の統制語彙（12 種）から 1 つを選択
  - `世界観` / `作品` / `人物` / `組織` / `地名` / `種族・生物` / `道具・アイテム` / `技能・魔法` / `現象・出来事` / `概念` / `書物・媒体` / `その他`
- **`world`**: 世界観統制 ID（[schema/world.ts](../schema/world.ts) 準拠の 9 種から選択）
  - 統制値: `dungeon-pedia`（ダンジョン辞典） / `danmas-game`（ダンマスゲーム） / `yousei-butai`（妖精部隊） / `nekono-wanta`（猫乃わん太） / `unmemory-world-online`（アンメモ） / `millishira-trpg`（ミリしらTRPG） / `hello-world`（ハローワールド） / `common`（共通・汎用項目） / `unknown`（未分類・独立短編由来）
  - **判定方法**: 出典作品のリポジトリ内包関係およびカクヨムのコレクション／タグから判定する。判定できない独立短編由来は `unknown`、複数世界観に共通する汎用項目は `common` を付与する。`category: 世界観` の記事自身の `world` にはその世界観の ID を設定する（非公開リポジトリ名・内部パスは公開記事・レポートへ露出しないこと）。
- **`tags`**: URL セグメントとして安全な日本語タグ（カクヨム記法ルビや禁止文字を含めない）
- **`status`**: 方式 B の定期自動運用では機械検証通過を前提に **`published`**（試行実行・開発者確認を待ちたい保留項目のみ **`draft`**）
- **`author`**: 執筆する著者・エージェントを示す任意フィールド（統制値: `genja` / `nekono-wanta` / `developer`）。げんじゃ（Muse）が執筆する場合は **`author: genja`** を必ず設定する
- **`updated_at`**: `YYYY-MM-DD` 形式

### Frontmatter テンプレート（AI 新規生成時）

```yaml
---
id: ステータス
lemma: ステータス
reading: すてーたす
category: 概念
tags:
  - 迷宮
  - 能力
synonyms:
  - 能力値
antonyms: []
status: published
author: genja
world: dungeon-pedia
source:
  generator: muse
  model: gemini-2.5-pro
  prompt_version: v1
updated_at: "2026-12-10"
---
```

> 自作品から直接取り込む場合は、`source` または `sources` に `{ work: "作品ID", url: "https://kakuyomu.jp/works/..." }` を設定します（必要に応じて裏側管理用の `repo` / `path` を併記可）。

---

## 3. 本文フォーマット（`LexicalEntry` 準拠）

以下の見出し構成を基本とします（不要な節は省略可）。

```markdown
# ステータス

## 概要
（1〜3 文で簡潔な定義。必要に応じてカクヨム記法ルビ `|漢字《よみ》` を使用可）

## 説明
（世界観・機能・運用・制約などの詳細解説。関連する既存用語は `[[用語ID]]` でリンクする）

## 例文
- 「例文 1」
- 「例文 2」

## 関連項目
- [[関連用語1]]
- [[関連用語2]]
```

### 著者・文体ルール
- **新規記事の文体は執筆する AI エージェント側に委ねます**: 異なる AI エージェントが執筆する場合も想定し、本手順書では特定キャラクターの語調へ固定しません。各タスクの実行プロンプトや執筆エージェント自身のキャラクター設定・文体に従って記述してください。
- **既存記事の文体は変更しない**: 初期取り込み記事（猫乃わん太による「〜わん」語尾など）をはじめ、他の著者・エージェントが執筆した既存記事の文体は書き換えず、新規記事側も既存記事の文体へ無理に合わせる必要はありません。

### 本文執筆時の注意点
- 既存記事へのリンクは `[[既存ID]]` を使用します。
- 記事内で新たな未作成リンクを増やしすぎないよう、本当に独立項目として立てる価値のある重要語に絞って `[[...]]` を付与します。
- カクヨム記法ルビは本文中で使用可能ですが、frontmatter の `id`・`tags` には含めないでください。

---

## 4. 検証とレポート作成

1. 以下のコマンドをすべて実行し、エラー 0 件を確認します。
   ```powershell
   npm run validate
   npm test
   npm --prefix site run build
   ```
2. `status: draft` として保留した記事がある場合は、`site/dist/entries/` および `site/dist/search-index.json` に出力されていないことを確認します（`status: published` の場合は正常に生成・索引登録されていることを確認します）。
3. [reports/TEMPLATE.md](../reports/TEMPLATE.md) をコピーし、`reports/YYYY-MM-DD_add-entries.md` に追加ファイル一覧・選定理由・検証結果・レビュー観点を記録します。
