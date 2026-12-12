# タスク手順書: 人名・地名データの新規追加（`add-names`）

- 対象ファイル:
  - `data/names/surnames.jsonl`（姓: `kind: "surname"`, ID 接頭辞 `sn-`）
  - `data/names/given-names.jsonl`（名: `kind: "given_name"`, ID 接頭辞 `gn-`）
  - `data/names/places.jsonl`（地名: `kind: "place"`, ID 接頭辞 `pl-`）
- 実行レポート出力先: `reports/YYYY-MM-DD_add-names.md`
- **1 回あたりの上限: 最大 20 件**（3 ファイル合計。方式 B の定期自動運用では **最大 15 件 / 回、毎日の目安 5〜10 件**）
- 共通ルール: [tasks/README.md](./README.md) を必ず先に確認すること

---

## 1. 追加前の確認

1. `npm run stats` または各 JSONL の末尾行を確認し、最新の連番 ID（例: `sn-100`, `gn-120`, `pl-060`）と既存の `text` 一覧を把握します。
2. `data/names/tags.yaml` を確認し、不足しているタグやバランスが偏っている `gender` / `place_type` を優先的に補います。

---

## 2. レコード契約（[schema/name.ts](../schema/name.ts) 準拠）

1 行につき 1 JSON オブジェクト（JSONL 形式・UTF-8・改行 LF）で追記します。

### 共通必須フィールド
- `id`: 既存最大番号の次の連番（`sn-101`, `gn-121`, `pl-061` 等、`^[a-z]{2}-\d{3,}$`）
- `text`: 表記（Unicode NFC 正規化済み・前後空白なし、同ファイル内で重複不可）
- `reading`: 読み（**ひらがな＋長音 `ー` のみ**、`^[\u3041-\u3096ー]+$`）
- `culture`: `"ja-modern"`（和風・現代） / `"fantasy-western"`（異世界・西洋風） / `"ja-historical"`（和風・古典）のいずれかを指定
- `tags`: `data/names/tags.yaml` に定義された 26 種の統制タグから **1 つ以上** を指定（未定義タグは検証エラー）
- `note`: 簡潔なニュアンス説明（1 文程度）
- `status`: 方式 B の定期自動運用では機械検証通過を前提に **`"published"`**（試行実行・保留項目のみ **`"draft"`**）

### 種別固有フィールド
- **`surnames.jsonl`**: `"kind": "surname"`
- **`given-names.jsonl`**: `"kind": "given_name"`, `"gender": "male" | "female" | "neutral"`
- **`places.jsonl`**: `"kind": "place"`, `"place_type": "city" | "district" | "station" | "nature" | "facility" | "region"`

### 記述例

```json
{"id":"sn-101","kind":"surname","text":"朝霧","reading":"あさぎり","culture":"ja-modern","tags":["自然","静寂","古風"],"note":"朝の霧が立ち込める山間や湖畔を思わせる響き","status":"published"}
{"id":"gn-121","kind":"given_name","text":"律","reading":"りつ","gender":"neutral","culture":"ja-modern","tags":["知的","現代的","凛々しい"],"note":"端正で理知的な印象を与える一文字名","status":"published"}
{"id":"pl-061","kind":"place","text":"翠ヶ丘","reading":"みどりがおか","place_type":"district","culture":"ja-modern","tags":["自然","穏やか","学園"],"note":"緑豊かな高台の住宅地や学園街を想起させる地区名","status":"published"}
```

---

## 3. 品質・安全性チェックリスト

- **人名・地名として成立する語のみ登録すること。** 弁当・電車・神社・豆腐・空港・食堂・給食・鳥居などの一般名詞（記事の見出し語をそのまま流用したものを含む）は、姓・名・地名のいずれにも登録しない。名前ジェネレーターで「弁当 電車」のような不自然な名前が出ないことが基準。みつはの小説由来の固有名詞や、千歳・葉月・美咲のように人名として実際に成立する語は可。判断に迷うものは登録せず、レポートで確認を仰ぐこと（2026-12-12 みつは決定）。
- 実在の著名人・特定個人を直接連想させる組み合わせや表記を避けること。
- 既存レコードと `text` が重複していないこと（`given-names.jsonl` 等で同表記別読みを意図的に追加しない限り重複させない）。
- `reading` にカタカナ・記号・空白が混入していないこと。
- `tags` がすべて `data/names/tags.yaml` の定義語彙に一致すること。

---

## 4. 検証とレポート作成

1. 以下のコマンドをすべて実行し、エラー 0 件を確認します。
   ```powershell
   npm run validate
   npm test
   npm --prefix site run build
   ```
2. `status: "draft"` として保留したレコードがある場合は、`site/dist/data/names.json` に含まれていないことを確認します。
3. [reports/TEMPLATE.md](../reports/TEMPLATE.md) を使用して `reports/YYYY-MM-DD_add-names.md` を作成し、追加件数（姓・名・地名別の内訳）と検証結果を記録します。
