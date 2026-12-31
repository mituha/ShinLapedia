# 02_サイトアーキテクチャとWiki表示仕様

- 作成日: 2026-12-09
- 対象フェーズ: Phase 2（[00_開発計画書](./00_開発計画書.md)）
- 準拠仕様: [ShinLapedia 公開サイト仕様 v1.2](./spec-for-antigravity-v1.2.md) / [01_コンテンツデータ仕様と取り込み設計](./01_コンテンツデータ仕様と取り込み設計.md)

---

## 1. サイトアーキテクチャ（`site/`）

- **フレームワーク**: Astro 7（静的出力 `output: 'static'`）＋ `@astrojs/react` 7（Phase 4 名前ジェネレーター用の React アイランド基盤を初期構成に含める）。
- **公開ベースパス**: `base: '/shinlapedia/'`（GitHub Pages プロジェクトサイト `https://mituha.github.io/shinlapedia/` 前提）。
- **コンテキスト分離の保証**:
  - サイト本体は `site/` 配下に閉じる。
  - ビルド時に参照する外部ディレクトリは `../content/`（正データ）および `../schema/`（共通 Zod スキーマ・リンク抽出ロジック）のみとし、`docs/` および `making/` は一切ビルド成果物（`site/dist/`）に含めない。
- **JavaScript レス閲覧**:
  - 記事ページはビルド時に静的 HTML としてプリレンダリングされ、ルビ・傍点・内部リンク・被リンク・出典のすべてが HTML に焼き込まれるため、JavaScript 無効環境でも完全に閲覧可能とする。

---

## 2. URL 設計と日本語 ID エンコード

| ルート | 用途 | 備考 |
| :--- | :--- | :--- |
| `/shinlapedia/` | Wiki トップページ | Phase 2 では公開記事一覧・統計の初期版。Phase 3 で索引・検索を追加 |
| `/shinlapedia/entries/<id>/` | 個別記事ページ | `<id>` は日本語統一 ID（NFC 正規化済）。`href` 生成時は `encodeURIComponent(id)` を統一適用し末尾スラッシュ付きとする |

---

## 3. カクヨム記法ルビ・傍点変換（`novelaid-ruby` 採用）

- 最新のルビ・傍点ライブラリ **`novelaid-ruby` (`^0.3.0`)** を採用する（[novelaid-ruby-ts](https://github.com/mituha/novelaid-ruby-ts)）。
- `site/src/lib/ruby.ts` にて `applyRubyToHtml(html)` を実装し、HTML タグ（`<...>`）および `<pre>...</pre>`・`<code>...</code>` ブロック内を保護したうえで、テキストノード相当部分のみに `novelaid-ruby` の `transformToHtml()` を適用する。
  - パイプありルビ: `|親文字《ルビ》` / `｜親文字《ルビ》` → `<ruby>親文字<rt>ルビ</rt></ruby>`
  - パイプなし漢字ルビ: `漢字《ルビ》`（`々`・`〇`・拡張漢字対応）→ `<ruby>漢字<rt>ルビ</rt></ruby>`
  - 傍点: `《《強調》》` → `<span class="bouten">強調</span>`（CSS `text-emphasis: filled dot;` で描画）

---

## 4. 内部リンク解決と未作成リンクの扱い（案 A 確定）

- **対応する内部リンク記法**:
  1. `[[見出し語]]` / `[[見出し語|表示名]]` / `[[見出し語#節]]`
  2. `[表示名](記事名.md)` / `[表示名](./記事名.md#節)`
- **解決ルール**:
  - 参照先が **公開済み記事（`status === 'published'`）** に存在する場合 → `<a href="/shinlapedia/entries/<encoded>/ " class="wiki-link">表示名</a>` へ変換する（表示名にカクヨム記法ルビが含まれる場合も後段の `applyRubyToHtml` で `<ruby>` 化される）。
  - 参照先が **未作成（または `status === 'draft'`）** の場合 → 静的サイトではその場での記事作成機能が提供できないため、読者ノイズを避けて **装飾なしの通常テキスト**（表示名または見出し語）として出力する（案 A 確定）。
  - 未作成リンクの集計・優先度管理は、公開サイト上の専用ページではなく開発・運用側の `npm run stats` および Phase 6 の AI タスク優先追加キューで扱う。将来 AI タスクで記事が追加されると、本文中の記述は自動的に有効な内部リンクへ昇格する。

---

## 5. Markdown レンダリングパイプライン（`site/src/lib/markdown.ts`）

1. **重複ヘッダー整理**: 記事ヘッダー領域で `lemma`・`reading`・`category` を構造化表示するため、本文先頭の重複 `# 見出し語` および `*よみ* 【品詞】` 行のみレンダリング時に除去する（正データ `.md` 自体は変更しない）。
2. **内部リンク・画像プリプロセス**: コードブロック・インラインコードを保護しつつ、内部リンクを `<a>` またはプレーンテキストへ展開し、`![[image.png]]` を画像要素へ変換する。
3. **Markdown → HTML**: `marked` で GFM 互換の HTML へ変換する。
4. **ルビ・傍点変換**: `applyRubyToHtml()` で `<pre>` / `<code>` を除外しつつ `<ruby>`・`<span class="bouten">` へ変換する。

---

## 6. Wiki データローダーとリンクグラフ（`site/src/lib/wiki-data.ts`）

- `../content/wiki.yaml` と `../content/entries/*.md` を読み込み、`../schema/` の Zod スキーマで検証する。
- `status === 'draft'` の記事は公開一覧・ページ生成・被リンク・前後ナビのすべてから除外する。
- 公開済み記事を `getPrimaryReading(frontmatter) || lemma`（`ruby`／互換 `reading` の先頭代表読み）の日本語照合順（`localeCompare('ja')`）で整列し、以下を事前計算する：
  - `backlinks`: 各記事へリンク（本文・`synonyms`・`antonyms`）している公開記事一覧
  - `prevEntry` / `nextEntry`: 読み順の前後の記事
  - `missingLinks`: 内部データとしての未作成リンク集計（将来の拡張やビルド時統計に利用可能）

---

## 7. 記事ページの構成と辞典風デザイン（`site/src/pages/entries/[slug].astro`）

管理画面風を避け、紙の辞典・書籍の読みやすさを重視した体裁とする。

- **レスポンシブ 2〜3 カラムレイアウト＆「集中表示／広画面」切替**:
  - 本文の読みやすい行長（約 `46〜52rem`）を保ちつつ、画面幅に応じてコンテナ全体を拡張する。
  - **モバイル／タブレット（`< 1024px`）**: 1 カラム表示。左ナビ（カテゴリ一覧）は折りたたみ `<details>` に収納（JS 不要）。
  - **狭めデスクトップ（`1024px〜1279px`）**: 左サイドバー（sticky 固定・約 `14.5rem`：共通ナビ＋カテゴリ一覧）＋中央メインの 2 カラム表示。
  - **広幅デスクトップ（`>= 1280px`）**: 左サイドバー＋中央メイン＋右文脈サイドバー（`slot="aside"`：記事ページでは見出し目次・被リンク・出典ショートカット、トップページでは最近の更新、名前ジェネレーターでは右サイドバーなしで中央広幅）の 3 カラム表示。
  - **デスクトップ向けレイアウト切替トグル**: ヘッダーに「集中表示／広画面」切替ボタン（`data-layout="wide" | "focus"`、`localStorage` キー `shinlapedia-layout`、FOUC 防止）を配置し、集中読書時は 1 カラム中央寄せへ切り替え可能とする。
  - **デスクトップ専用の上下固定（Sticky ヘッダー・ボトムバー）**:
    - `>= 1024px` ではヘッダー（`.site-header`、`position: sticky; top: 0`）および注意事項バナー＋フッターをまとめたボトムバー（`.site-bottom-bar`、`position: sticky; bottom: 0`）を画面上下へ固定し、ナビゲーション・切替ボタン・重要な免責注意事項・バージョン表記へ常時アクセスできるようにする。
    - 縦幅占有を抑えるためデスクトップ固定時のみ余白をコンパクト化し、左右サイドバーの `top` / `max-height` および見出しアンカーの `scroll-margin-top` を固定高さに合わせて補正する。
    - `< 1024px`（モバイル・タブレット）では縦幅確保のため上下固定を行わず通常スクロールを維持する。
- **フッターへの自動バージョン表記**:
  - `site/package.json` の `version` をビルド時に読み込み、フッターへ `vX.Y.Z` を自動表示する（`npm version` 更新に自動追従）。
- **2 テーマ切替方式（生成り紙面 `paper` ／ ダーク `dark`）**:
  - 標準の白ベースライトテーマは設けず、以下の 2 テーマをヘッダーのボタンから切り替える方式とする。
  - **生成り紙面（`paper`・既定）**: 紙面 `#faf8f3`、墨色テキスト `#23211e`、深藍リンク `#24476e`、臙脂アクセント `#7c3636`。
  - **ダーク（`dark`）**: 深い夜海・書斎トーン背景 `#13161c`、カード `#1b1f27`、生成り白テキスト `#e6e2d8`、空藍リンク `#7ab3ef`、朱アクセント `#d98a7c`。
  - 初期テーマは `localStorage`（キー: `shinlapedia-theme`）を優先し、未保存時は OS の `prefers-color-scheme: dark` に自動追従する。`<head>` 先頭の極小同期スクリプトで FOUC（初回チラつき）を防止し、JavaScript 無効環境でも `@media (prefers-color-scheme: dark)` と生成り紙面フォールバックにより破綻なく閲覧可能とする。
- **タイポグラフィ**: 明朝系見出し＋読みやすい本文行間（`1.85`）・最大幅 `46rem`。
- **記事ページ表示要素**:
  1. パンくず（トップ / カテゴリ）
  2. 見出し語（`lemma`）・見出し下の辞書風一行（`【読み】〔品詞・語種〕`、`Issue #426`）・別読み（2 番目以降がある場合 `別読み: ...` としてプレーン読みを表示）・カテゴリバッジ・タグ一覧
     - 代表ルビがカクヨム記法（例: `# |藤野《ふじの》|京《きょう》` や `ruby: "探索者《シーカー》"`）の場合は、見出し（`<h1 class="entry-lemma entry-lemma-ruby">`）に漢字ごとの `<ruby>` を直接描画し、見出し下の辞書風一行には品詞・語種（`〔固有名詞・人名〕` 等）のみを表示する。
     - 素の読み（例: `ruby: るーだんまおうじょう`）の場合は見出し下に `【読み】〔品詞・語種〕` の辞書風一行を表示する。固有名詞はカテゴリー（人物・地名・組織・作品・世界観）から自動判定し、`lexical.part_of_speech` があればそちらを優先する。
     - `## 概要` 直後の番号付き語義リスト（`<ol>`）は辞典風のぶら下げインデント（`.dict-definitions`）で整形表示する。
     - 検索インデックス・五十音索引・カテゴリ/タグ一覧・人物一覧・日替わり項目には、ルビ記法から読みを展開したプレーン文字列のみを使用し、`|...《...》` 記法が UI に漏れない構造とする。
  3. AI 生成バッジ＆生成元情報（`isAiSource(source)` が真の場合のみ表示）
  4. 本文（ルビ・傍点・内部リンク適用済み）
  5. 類義語・対義語（公開済み記事ならリンク、未作成なら通常テキスト）
  6. **被リンク**（この記事を参照している記事一覧）
  7. **前後の記事** ナビゲーション
  8. **出典（列挙形式・複数対応・作品ページリンク＋カクヨム公開作品ページリンク・書誌情報＋URL 表示。Private リポジトリ名・内部パスは非表示）** と最終更新日（`updated_at` / `generated.at`）
     - 出典セクション（`#section-sources`）は記事骨格に従い **関連項目の後・閲覧者コメント／メモの前** に `<ul class="source-list">` で列挙表示し、各出典にラベル（リンク）＋ドメイン・パス形式の URL を併記する（Issue #437）。URL 表示文字列のみ安全に日本語デコードし（不正エンコード時はフォールバック）、`href` はエンコード済み元 URL を維持する（Issue #438）。
     - ラベル決定は `作品記事解決 → 書誌情報（author/title/year） → work 文字列フォールバック → カクヨム URL → 「参考文献」` の優先順とする。
- **全ページ共通の注意書き（免責）**:
  - フッター上部に「本サイトに収録されている項目には、執筆中の小説のネタバレ、嘘バレ、ネタ、および AI による誤情報・創作補完などが含まれる場合があります。」と明記する。
- **`synonyms` リダイレクトページの静的生成**:
  - 公開記事の `synonyms` のうち、既存公開記事の `id` と衝突せず URL 安全な別名について、`/entries/<synonym>/index.html` の静的リダイレクトページ（`<meta http-equiv="refresh">` + `<link rel="canonical">` + `noindex` + 手動リンク）を生成する。
  - リダイレクトページはトップ索引・カテゴリ/タグ一覧・検索インデックス（`search-index.json`）には含めない。
- **`novelaidraw` による人物相関図・ダイアグラム描画（SSG SVG＋軽量ズーム・パン、`^0.24.2` 対応）**:
  - 人物記事の `frontmatter.relations` から `novelaidraw` の `relation` DSL をビルド時に自動生成し、`## 関係` セクションに文字リストと併せて人物相関図 SVG を自動表示する（相手記事に定義された図内ノード間の 1-hop 関係も自動補完。詳細な変換ルールは [09_人物記事フォーマット仕様](./09_人物記事フォーマット仕様.md) §4.2 を参照）。
  - `category: 世界観` の記事では、同一 `world` に属する全人物記事の `relations` を集約した世界観全体の人物相関図（`#section-world-relations`）を自動表示する（エッジ 1 本以上時）。
  - さらに `category: 世界観` の記事では、人物相関図の直下に同一 `world` に属する `category: 人物` の公開記事を集約した **関連人物一覧（`#section-world-persons`）** を自動生成する（対象 0 人時は非表示）。再利用可能な純粋モジュール [site/src/lib/person-directory.ts](../../site/src/lib/person-directory.ts) により、`profile.affiliation` でグループ分け（人数降順・同数五十音順、「その他」末尾）、グループ内は双方向ユニーク関係数降順→五十音順で表形式描画し、右サイドバー目次へもリンクを追加する。
  - 記事 Markdown 本文中の対象コードブロックもビルド時に静的 SVG へ変換する（全 7 図種：`relation` / `family` / `floor` / `plot` / `map` / `panel` / `radar` に対応）。
    - **対象コードブロック言語タグ（6 種）**: `novelaidraw` / `novelaid` / `ndraw` / `novelaid-draw` / `radar` / `novelaid-radar`。
    - **`type` 指定の対応経路**:
      1. **コードフェンス言語タグによる上位指定**: ```` ```radar ```` / ```` ```novelaid-radar ```` は暗黙の上位指定 `type: 'radar'` を付与し、既存簡易記法（先頭 `radar` 行省略）をそのまま描画・検証する。
      2. **DSL 内 YAML フロントマター指定**: `type:`（エイリアス `kind:` / `図種:` / `タイプ:`、英語・日本語値両対応）により、全 7 図種で本文先頭の図種キーワード行を省略可能。
      3. **TypeScript API オプション**: `renderNovelaidrawFigureHtml(code, { type })` 経由でプログラム側から図種を上書き可能。
    - **非対応経路・制約事項**:
      - コードフェンス info string の属性指定（例: ```` ```novelaidraw type=map ````）は非対応（本文先頭キーワード行、DSL フロントマター `type:`、または `radar` / `novelaid-radar` タグを使用する）。
      - Wiki 記事自身の外部 YAML フロントマターから本文内コードブロックの `type` を指定する経路は設けない（1 記事内に複数図が混在し得るため）。
      - `frontmatter.relations` 自動生成経路は `relation` 専用。
      - `novelaidraw` 本体の対象言語に含まれる ```` ```novel ```` は、小説本文引用との衝突を避けるため ShinLapedia では意図的に対象外としている。
      - `novelaidraw@0.20.0` の仕様上、`radar` で複数グループを記述した場合は先頭系列のみ描画される。
  - 既定では生成り紙面（`sepia`）とダーク（`dark`）の 2 つの SVG を生成して CSS で自動切替し（DSL フロントマターで `theme:` / `テーマ:` が明示指定された場合は単一 SVG を出力）、約 2〜3 KB の Vanilla JS でズーム（25%〜400%）・ドラッグパン・リセット・全画面拡大モーダルを提供する。
  - **ビルド時パイプラインとモジュール責務**:
    - [schema/novelaidraw-fence.ts](../../schema/novelaidraw-fence.ts): 対象 6 言語タグのフェンス抽出・置換・暗黙 `overrideType` 解決・タイトル抽出を一元提供する純粋モジュール。描画（`markdown.ts`）・構文検証（`scripts/validate.ts`）・検索抜粋（`search.ts`）・日替わり抜粋（`daily-entry-builder.ts`）の 4 経路で共用し、認識範囲のズレを防ぐ。
    - [site/src/lib/relation-diagram.ts](../../site/src/lib/relation-diagram.ts): `frontmatter.relations` から `novelaidraw` DSL を生成する純粋関数群（`buildEntryRelationDsl` / `buildWorldRelationDsl`）。
    - [site/src/lib/novelaidraw.ts](../../site/src/lib/novelaidraw.ts): `novelaidraw`（内部: `langium` パーサー + `elkjs` グラフ配置）の `renderResult(code, { type, theme })` で `sepia` / `dark` 2 枚の SVG を生成し、ツールバー付き `<figure>` HTML を返す。
    - [site/src/lib/markdown.ts](../../site/src/lib/markdown.ts): `renderEntryMarkdownAsync()` で記事内対象コードブロックを抽出し、`applyRubyToHtml()` 適用後に安全に SVG を差し戻す。
    - [site/src/layouts/BaseLayout.astro](../../site/src/layouts/BaseLayout.astro): ページ内に図が存在する場合のみ軽量 Vanilla JS を初期化し、ズーム・パン・全画面モーダルを制御する。

```mermaid
flowchart LR
  YAML["frontmatter.relations<br/>(gray-matter + Zod)"] --> Text["Astro テンプレート<br/>(関係テキストリスト HTML)"]
  YAML --> DSL["relation-diagram.ts<br/>(DSL 自動生成)"]
  Code["本文コードブロック<br/>(novelaidraw / novelaid / radar 等)"] --> Fence["schema/novelaidraw-fence.ts<br/>(共通抽出・overrideType 解決)"]
  Fence --> Validate["scripts/validate.ts<br/>(novelaidraw.validate)"]
  Fence --> RenderMD["markdown.ts<br/>(非同期 SVG 置換)"]
  RenderMD --> Render["novelaidraw.ts<br/>(renderResult + type/theme)"]
  DSL --> Render
  Render --> SVG["sepia & dark 静的 SVG<br/>(ビルド時 HTML 埋込)"]
  SVG --> JS["BaseLayout.astro<br/>(軽量ズーム・パン・拡大)"]
```

### 7.2 トップページ「今日の項目・ランダム記事」仕様

トップページ（`site/src/pages/index.astro`）のヒーロー直下に **「今日の項目」** セクションを配置し、読者の回遊および作者による設定の深掘り・加筆のきっかけを提供する。

- **日替わり安定選定（JST × Rendezvous Hashing）**:
  - 選定キーは JST 日付（`YYYY-MM-DD`、UTC+9 固定で環境タイムゾーン非依存）とする。
  - 単純な `hash(date) % entries.length` ではなく、各記事ごとに `FNV-1a 32bit("${dateKey}:${scopeKey}:${id}")` のスコアを算出して最大値を選ぶ **Rendezvous Hashing（最高ランダム重み法）** を採用する。これにより、同日中に新規記事が追加されても当日の「今日の項目」がほぼ変動せず、記事配列の並び順にも依存しない。
  - `scopeKey` / `category` オプションにより、将来の「今日の人物」「今日のモンスター」等カテゴリ別日替わりへそのまま再利用できる純粋モジュール（[site/src/lib/daily-entry.ts](../../site/src/lib/daily-entry.ts)）として分離する。
- **対象記事のフィルタリング**:
  - `status === 'published'` の公開記事全体を対象とする（`draft` は除外）。
  - 概要抜粋（2〜3 文・最大約 180 文字）が 20 文字未満の極端に短い記事は除外する（対象が 0 件になる場合のみ全公開記事へフォールバック）。
- **軽量な専用静的 JSON とクライアント側引き直し**:
  - ビルド時に `site/dist/data/daily-entries.json`（[site/src/pages/data/daily-entries.json.ts](../../site/src/pages/data/daily-entries.json.ts)）を出力する。本文全文を含む `search-index.json` とは分離し、表示に必要な最小フィールド（`id`・`lemma`・`reading`・`category`・`worlds`・`synonyms`・`excerpt`・`relatedLinks`・`backlinks`・`backlinkCount`・`commentCount`・`hints`）のみを格納する。
  - ビルド側ビルダー（[site/src/lib/daily-entry-builder.ts](../../site/src/lib/daily-entry-builder.ts)）とブラウザ側純粋ロジック（`daily-entry.ts`）を分離し、クライアントバンドルへ Node 依存モジュールが混入しないようにする。
  - 初回描画はビルド日（JST）の選定結果を SSR で出力し、JS 無効環境でもそのまま閲覧可能とする。クライアント側（[site/src/components/DailyFeaturedEntry.tsx](../../site/src/components/DailyFeaturedEntry.tsx)）はマウント時に現在 JST 日付とビルド日を比較し、日付が変わっていれば `/data/daily-entries.json` を遅延取得して当日の項目へ自動更新する。
  - **「別の項目を見る」** ボタン押下時は現在表示中の `id` を除外してランダムに引き直し、同じカード形式で切り替える。引き直し中は **「今日の項目に戻る」** ボタンを表示する。
- **表示要素と深掘り導線**:
  - 見出し語（記事リンク）・読み・カテゴリバッジ・世界観バッジ（世界観記事リンク付き）・類義語（ある場合）・概要冒頭 2〜3 文。
  - **深掘り導線**: 関連項目（公開記事への内部リンク上位 5 件）、被リンク（「この項目を参照している記事」上位 5 件＋総件数）、閲覧者コメント件数（1 件以上時）。
  - **控えめな加筆ヒント**: 作者の深掘り用として、人物記事の `profile` 未整備や（作品・世界観以外の）閲覧者コメント未付与を、カード最下部に極小ミュート表記の 1 行メモとして控えめに表示する。

---

## 8. ローカル開発・動作確認手順

### 8.1 静的ビルド結果のプレビュー（本番同一構成）

```powershell
cd site
npm run build
npm run preview
```

- ブラウザで `http://localhost:4321/shinlapedia/` を開く（`base: '/shinlapedia/'` が付与される）。
- 主な確認ポイント:
  - トップページから各記事への日本語 URL 遷移が正常に動作すること
  - カクヨム記法のルビ（`<ruby>`）・傍点（`.bouten`）が正しく描画されること
  - 公開済み記事への内部リンク（`[[...]]`・`[...](*.md)`）が有効であり、未作成リンクが通常テキストとして自然に読めること
  - 被リンク一覧・類義語/対義語・前後記事ナビ・出典・最終更新日が表示されること

### 8.2 開発サーバー（ホットリロード）

```powershell
cd site
npm run dev
```

- 同じく `http://localhost:4321/shinlapedia/` で変更を即時確認できる。

### 8.3 自動検証コマンド

```powershell
# サイト側の型チェック・テスト・ビルド
cd site
npm run check
npm test
npm run build

# リポジトリルート側のデータ検証・統計・全テスト
npm run validate
npm run stats
npm test
```

