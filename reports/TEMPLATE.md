# AI タスク実行レポート: `<task-name>`（YYYY-MM-DD）

- **実行日**: YYYY-MM-DD
- **対象タスク**: [tasks/<task-name>.md](../tasks/<task-name>.md)
- **実行者**: `<antigravity / muse / github-actions>`
- **使用モデル**: `<model-name>`
- **変更件数**: X 件（上限: Y 件）

---

## 1. 実施概要

（今回どの候補・方針でデータを作成・保守したかを 2〜4 行で記載）

---

## 2. 追加・変更ファイル一覧

| ファイル / ID | 種別 | ステータス | 概要・選定理由 |
| :--- | :--- | :---: | :--- |
| [ファイル名](../content/entries/サンプル.md) | 新規追加 | `draft` | 選定理由や補足を記載 |

---

## 3. 検証結果

| チェック項目 | コマンド | 結果 | 備考 |
| :--- | :--- | :---: | :--- |
| スキーマ・整合性検証 | `npm run validate` | PASS / FAIL | 件数・エラー数など |
| 単体テスト | `npm test` | PASS / FAIL | テスト件数 |
| サイトビルド | `npm --prefix site run build` | PASS / FAIL | ページ数・`draft` 除外確認 |

---

## 4. 開発者レビュー向け確認ポイント・未解決事項

- （世界観との整合確認、`published` 昇格前に確認してほしい点、今後の課題などを箇条書きで記載）
