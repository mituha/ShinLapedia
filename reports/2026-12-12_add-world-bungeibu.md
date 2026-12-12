# 世界観 bungeibu（文芸部）の追加

- 実行日: 2026-12-12
- 実行者: げんじゃ（Muse）
- 指示: みつは決定 2026-12-12（カクヨムのコレクションにもある世界観。リポジトリは未独立だが将来独立予定。普通の現代の話）

## スキーマ変更
- `schema/world.ts`: WORLD_IDS に `bungeibu` を追加（hello-world の後、common の前）、WORLD_LABELS に `bungeibu: '文芸部'` を追加。
- 統制値を列挙している文書へ追記: `docs/dev/01_コンテンツデータ仕様と取り込み設計.md`（9種→10種）、`docs/dev/08_閲覧者コメント仕様とAI生成運用.md`、`tasks/add-entries.md`。

## 作成記事
- 文芸部の世界（カテゴリ: 世界観、world: bungeibu）

## world 変更した既存記事（unknown → bungeibu）
- 直・葉月・紅葉・力
- 根拠: 出典は短編『お題「手」』で、いずれも文芸部の部員として描かれ、タグにも「文芸部」が付いている。カクヨムでも『お題「手」』に文芸部タグが付き、『文芸部 部活日誌』には紅葉・葉月が登場する。文芸部コレクションにも含まれる世界観のため bungeibu へ変更した。

## 検証
- npm run validate / npm test / npm --prefix site run build の結果はPR本文に記載。
