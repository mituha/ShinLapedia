# AI タスク実行レポート（`reports/`）

本ディレクトリには、`tasks/` 配下の手順書に従って実行された AI タスクの作業記録・検証結果・レビュー観点を保存します。

## 命名規則

- ファイル名: `YYYY-MM-DD_<task-name>.md`
  - 例: `2026-12-10_add-entries.md`
  - 例: `2026-12-15_add-names.md`
  - 同日に同一タスクを複数回実行した場合は末尾に連番を付与する（例: `2026-12-10_add-entries-2.md`）。

## 作成ルール

1. [TEMPLATE.md](./TEMPLATE.md) の見出し構成に従って作成すること（`npm run report -- --task <task-name>` で変更ファイル一覧入りの雛形を自動生成可能）。
2. 変更対象ファイルへのリンクはすべて相対パス（例: `../content/entries/ステータス.md`）で記述し、ローカル絶対パスや `file://` URI は使用しないこと。
3. `npm run validate`・`npm test`・`npm --prefix site run build` の実行結果を必ず明記すること。
4. 開発者が `status: draft` → `published` への昇格判断をしやすいよう、確認ポイントや懸念事項を簡潔にまとめること。
