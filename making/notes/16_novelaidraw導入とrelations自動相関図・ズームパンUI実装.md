# 第16回：`novelaidraw` 導入――`relations` からの人物相関図自動生成と軽量ズーム＆パン UI（`v0.19.0`）

こんにちは！ 小説執筆のための設定 Wiki＆名前ジェネレーター **ShinLapedia（万象言海）** の開発メイキング連載第16回です。

前回の第15回（げんじゃ執筆回）で導入された人物記事フォーマットの `frontmatter.relations` は、もともと **「`novelaidraw` の `relation` 記法と `type` 統制値を共有し、人物相関図 DSL へ機械変換できる形を保つ」** という設計になっていました。

今回はその構想を一気に形にし、npm 公開済みの **`novelaidraw`（`v0.12.2`）** を ShinLapedia へ導入して、**人物記事の「関係」セクション・世界観記事・記事内コードブロックから、ビルド時静的 SVG（2 テーマ自動追従＋軽量ズーム・パン・全画面拡大モーダル付き）を描画する仕組み** を実装しました。

---

## 1. 入力したプロンプトと背景

> **ユーザー入力プロンプト（抜粋）**
> 「/plan 機能として、サイトの方で noveladraw を導入して人物相関図などの表示をすることは可能ですか？」
> 「ズームとかパンの処理はできない？」
> 「現在、関係として文字で自動生成している部分で、追加で図も表示されるようにできる？」

---

## 2. 設計のポイント：SSG ゼロバンドル描画 × 超軽量ズーム＆パン

```mermaid
flowchart LR
  Rel["frontmatter.relations<br/>(人物記事 / 世界観集約)"] --> DSL["relation-diagram.ts<br/>(1-hop 相関図 DSL 自動生成)"]
  MD["記事内 ```novelaidraw<br/>(相関図/家系図/間取り図)"] --> Render["novelaidraw.ts<br/>(ビルド時 renderResult)"]
  DSL --> Render
  Render --> SVG["sepia & dark 静的 SVG<br/>(CSS で 2 テーマ自動切替)"]
  SVG --> UI["軽量 Vanilla JS (~2KB)<br/>(ズーム・ドラッグパン・全画面拡大)"]
```

### ① 重い描画エンジンをブラウザへ送らない SSG 方式
- `novelaidraw` は `langium` や `elkjs` を含む Pure TypeScript ライブラリですが、Node.js 上で自己完結した SVG 文字列を直接生成できます。
- そのため、SVG 生成は **Astro の静的ビルド時のみ** で完結させ、ブラウザ側には **約 2〜3 KB の外部依存なし Vanilla JS** のみを読み込みます（図を含まない通常記事では処理ゼロ、JavaScript 無効環境でも静的 SVG として閲覧可能）。

### ② 生成り紙面（`sepia`）⇔ ダーク（`dark`）の自動追従
- [site/src/lib/novelaidraw.ts](../../site/src/lib/novelaidraw.ts) で、DSL 側に明示的な `theme:` 指定がない場合は `theme: 'sepia'` と `theme: 'dark'` の 2 つの SVG を並列生成し、CSS（`:root[data-theme="dark"]` / `prefers-color-scheme: dark`）で切り替えます。
- ズーム・パン中や全画面拡大モーダル中にテーマを切り替えても、位置と倍率を保ったまま瞬時に配色が変わります。

### ③ `frontmatter.relations` からの自動相関図生成
- [site/src/lib/relation-diagram.ts](../../site/src/lib/relation-diagram.ts) により、以下の 2 箇所で相関図が自動生成されます。
  1. **人物記事の `## 関係` セクション**: 中心人物（水色ハイライト）と `relations[]` の相手ノードを結び、さらに相手記事にも `relations` が定義されていれば図内ノード間の関係も自動で 1-hop 結線します。既存の文字リスト（呼び方・呼ばれ方・関係タイプバッジ）と併記されます。
  2. **世界観記事（`category: 世界観`）**: 同じ `world` に属し `relations` を持つ人物記事をすべて集約し、`## 人物相関図` セクションとして世界観全体の相関図を自動表示します。
- さらに記事本文中の ```` ```novelaidraw ```` ブロックにも対応しており、[scripts/validate.ts](../../scripts/validate.ts) へ `novelaidraw` 標準の `validateMarkdown()` を組み込むことで、AI タスクが図を記述した際も構文エラーを PR / CI で自動ブロックします。

---

## 3. 実際の表示（`千鳥有碓` の自動人物相関図・ダークモード）

見本記事 [千鳥有碓.md](../../content/entries/千鳥有碓.md) の `relations`（10 名）から、追加の手作業ゼロで自動生成された人物相関図のダークモード表示です。

![千鳥有碓の自動人物相関図（ダークモード・ズーム＆パンツールバー付き）](./images/16_novelaidraw_relations_dark.png)

- ツールバーから `－` / `＋`（25%〜400%）/`リセット`/`拡大`（全画面ライトボックスモーダル）を操作でき、マウスドラッグやタッチスワイプで自由にパン移動できます。
- 記事の通常スクロールを邪魔しないよう、通常表示時は `Ctrl + ホイール`、全画面拡大モーダル時はホイール単体でズームできる設計にしています。

---

## 4. 検証結果

- `npm run validate`: 記事 611 件・名前データ 630 件・閲覧者名簿 24 名 すべて PASS（`novelaidraw` 構文検証統合済み）
- `npm run typecheck` / `npm --prefix site run check`: 0 errors
- `npm test`: 新設 [novelaidraw.test.ts](../../site/src/lib/__tests__/novelaidraw.test.ts)（4 テスト）を含め全テスト PASS
- `npm --prefix site run build`: 全 993 ページ静的生成 PASS（`千鳥有碓` HTML の SVG・2 テーマ・ズームボタン `100%`→`125%`→`100%` 動作を実ブラウザで確認済み）

---

**AI の使用について**
本記事および関連するシステム構築の一部は、開発者の指示・設計方針をもとに生成 AI（Antigravity / Gemini 等）を活用して作成・編集しています。記載内容・動作確認は開発者が確認したうえで公開しています。
