# タスク手順書: 人名・地名データの保守・公開昇格（`maintain-names`）

- 対象ファイル: `data/names/surnames.jsonl`, `data/names/given-names.jsonl`, `data/names/places.jsonl`
- 実行レポート出力先: `reports/YYYY-MM-DD_maintain-names.md`
- **1 回あたりの上限: 最大 30 件**（変更・昇格したレコード合計）
- 共通ルール: [tasks/README.md](./README.md) を必ず先に確認すること

---

## 1. 保守タスクの目的

既存レコード（`published`）の読み・タグ・メモの不整合修正や品質補強、および試行・保留で残っている `status: "draft"` レコードの確認・公開昇格（`published` 化）を行います。

---

## 2. 実施内容

以下の観点で対象レコードを最大 30 件まで見直します。

1. **`draft` レコードのレビューと `published` 昇格**
   - `reading`（ひらがな表記）が表記 `text` に対して自然で誤りがないか確認する。
   - `tags` が `data/names/tags.yaml` の定義・ニュアンスに合致しているか確認する（通常 2〜4 タグが目安）。
   - `gender` / `place_type` の分類が適切か確認する。
   - 問題がなければ `"status": "published"` へ更新する（判断に迷うものは `draft` のまま残し、レポートへ記載する）。
2. **既存レコードの表記・タグ整合性チェック**
   - 重複 ID・重複 `text` がないか確認する。
   - `note` の誤字脱字や、極端にタグが少ない（1 個のみ等）レコードの補強を行う。
3. **削除の禁止原則**
   - 既存 ID の物理削除や採番の詰め直しは原則行わない。公開を取り下げたい場合は `"status": "draft"` に戻し、理由をレポートへ記録する。

---

## 3. 検証とレポート作成

1. 以下のコマンドをすべて実行し、エラー 0 件を確認します。
   ```powershell
   npm run validate
   npm test
   npm --prefix site run build
   ```
2. `npm run stats` で公開件数（`published`）と下書き件数（`draft`）の推移を確認します。
3. [reports/TEMPLATE.md](../reports/TEMPLATE.md) を使用して `reports/YYYY-MM-DD_maintain-names.md` を作成し、昇格した ID 一覧・修正内容・保留事項・検証結果を記録します。
