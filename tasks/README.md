# AI タスク手順書（`tasks/`）

本ディレクトリは、ShinLapedia（万象言海）のコンテンツおよび名前データを AI エージェント（Muse 定期タスク / Antigravity / GitHub Actions 等）が継続的に追加・保守するための **実行者非依存の手順書群** です。

詳細仕様は [06_AIタスク運用仕様](../docs/dev/06_AIタスク運用仕様.md)、外部サービス（Muse / Gemini 定期タスク / GitHub Actions）からの定期実行・権限設定・プロンプト集は [07_AI自動生成・定期実行運用ガイド](../docs/dev/07_AI自動生成・定期実行運用ガイド.md) を参照してください。

---

## タスク一覧

| ファイル | 役割 | 主な変更対象 | ハード上限（定期運用上限） |
| :--- | :--- | :--- | :---: |
| [add-entries.md](./add-entries.md) | 未作成リンク優先キューまたは自作品からの Wiki 記事追加 | `content/entries/*.md`, `reports/` | 最大 5 件 / 回（定期: 3 件） |
| [add-names.md](./add-names.md) | 人名（姓・名）・地名種データの新規追加 | `data/names/*.jsonl`, `reports/` | 最大 20 件 / 回（定期: 15 件） |
| [maintain-names.md](./maintain-names.md) | 既存データ・`draft` 名前データの品質保守・公開昇格 | `data/names/*.jsonl`, `reports/` | 最大 30 件 / 回 |
| [add-comments.md](./add-comments.md) | 記事への閲覧者コメント追加・人物名簿＆人名データ反映 | `content/entries/*.md`, `data/commenters.jsonl`, `data/names/*.jsonl`, `reports/` | 最大 5 記事 / 回（定期: 3 記事） |
| [add-flavor.md](./add-flavor.md) | 既存記事へのフレーバーテキスト後付け追加 | `content/entries/*.md`, `reports/` | 最大 5 記事 / 回（定期: 3 記事） |

---

## 全タスク共通ルール（必守）

### 1. アプリコード不可触の原則
AI データタスクが変更してよいディレクトリは以下に限定します。

- **変更可能**: `content/`、`data/`（`data/names/`・`data/commenters.jsonl` 等）、`reports/`
- **変更禁止**: `site/`、`schema/`、`scripts/`、`.github/`、`docs/`、`making/`、`GEMINI.md`

スキーマやビルド仕様の不具合を見つけた場合は、アプリコードを直接修正せず、実行レポート（`reports/`）の「未解決事項・確認ポイント」へ記載して開発者へ報告してください。

### 2. 公開ステータス（全自動公開と `draft` の使い分け）
- **方式 B（Muse／げんじゃ）による定期自動実行**: 機械検証（パスガード・`validate`・`test`・`build`・件数上限）を関門として **`status: published`** で追加し、CI 通過後に自動マージ・公開します。
- **試行実行・保留時**: 仕組みの試行や設定整合に迷いがあり開発者確認を待ちたい項目のみ **`status: draft`** で追加します（`draft` は `npm run validate` の検証対象になりますが、公開サイトのビルド成果物には含まれません）。

### 3. 1 回あたりの変更件数上限
差分品質を保つため、1 回の実行（1 コミット / 1 PR）あたりの変更上限を厳守してください。

- **ハード上限（`tasks/` 共通上限）**:
  - Wiki 記事追加（`add-entries`）: **最大 5 件**
  - 名前データ追加（`add-names`）: **最大 20 件**
  - 名前データ保守（`maintain-names`）: **最大 30 件**
  - 閲覧者コメント追加（`add-comments`）: **最大 5 記事**（1 記事あたり 1〜2 コメント）
  - フレーバーテキスト追加（`add-flavor`）: **最大 5 記事**（1 記事あたり 1〜3 件の記述）
- **定期自動運用（方式 B）の運用上限**: 上記より絞った **記事 3 件 / 回・名前 15 件 / 回・閲覧者コメント 3 記事 / 回・フレーバーテキスト 3 記事 / 回**（毎日の目安は記事 1〜2 件・名前 5〜10 件・閲覧者コメント 1〜3 記事・フレーバーテキスト 1〜3 記事）を採用します。

### 4. 著作権・自作品限定および Private リポジトリ非露出（[GEMINI.md](../GEMINI.md) §6）
- AI による新規生成とは別に、実在する小説設定や本文から直接項目を取得する場合、参照元は **開発者自身の `Novel_*` リポジトリ群** および **開発者自身のカクヨム公開ページ（`https://kakuyomu.jp/users/mituha/works`）** に限定します。
- **他者の小説・著作物からの参照・引用・転載は一切禁止** です。
- `Novel_*` リポジトリは Private リポジトリのため、公開サイト画面に表示される本文・見出し・リンクへリポジトリ名や内部ファイルパスを露出しないでください。出典は作品ページ（`category: 作品`）およびカクヨム公開作品ページへのリンクとして提示します。

### 5. リンクの相対パス原則
`reports/` を含むリポジトリ内 Markdown ファイルでは、ローカル絶対パスや `file://` URI を使用せず、必ず相対パスを使用してください。

---

## 実行後の必須検証ゲート

タスク実行後は、以下のコマンドをすべて実行し、**エラー 0 件で通過すること** を確認してからコミット / PR 作成を行ってください。

```powershell
npm run validate
npm test
npm --prefix site run build
```

あわせて、必要に応じて `npm run stats` で記事数・未作成リンク数・名前データ件数の変化を確認し、実行レポート（[reports/TEMPLATE.md](../reports/TEMPLATE.md) 準拠）を `reports/YYYY-MM-DD_<task-name>.md` として必ず作成してください。

複数ファイルを 1 コミットにまとめて PR 提出する場合は、一括コミット提出スクリプト（`npm run submit -- --branch ai/<task>-YYYY-MM-DD --message "..." --pr --auto-merge`、`--dry-run` 確認可）を利用できます（詳細: [07_AI自動生成・定期実行運用ガイド](../docs/dev/07_AI自動生成・定期実行運用ガイド.md)）。
