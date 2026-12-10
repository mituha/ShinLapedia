## 変更概要

- 対象タスク（該当する場合）: `add-entries` / `add-names` / `maintain-names` / その他
- 変更件数: X 件
- 実行レポート: `reports/YYYY-MM-DD_<task-name>.md`

## チェックリスト

- [ ] 変更対象が許可ディレクトリ（`content/`・`data/names/`・`reports/`）のみである（※AI データタスクの場合）
- [ ] 1 回あたりの変更件数上限を守っている（記事: 最大 5 件 / 名前追加: 最大 20 件 / 名前保守: 最大 30 件）
- [ ] 新規追加データは原則 `status: draft` になっている
- [ ] 他者著作物からの参照・転載がなく、Private リポジトリ名・内部パスが本文に露出していない
- [ ] `npm run validate`・`npm test`・`npm --prefix site run build` がすべて通過している
- [ ] 実行レポート（`reports/YYYY-MM-DD_<task-name>.md`）が添付されている
