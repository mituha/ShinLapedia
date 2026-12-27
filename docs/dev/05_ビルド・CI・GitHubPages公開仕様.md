# 05_ビルド・CI・GitHubPages公開仕様

- 作成日: 2026-12-10
- 対象フェーズ: Phase 5（[00_開発計画書](./00_開発計画書.md)）
- 準拠仕様: [ShinLapedia 公開サイト仕様 v1.2](./spec-for-antigravity-v1.2.md) §8・§9・§13

---

## 1. 公開 URL とベースパス規約（大文字・小文字統一）

- **GitHub リポジトリ**: `mituha/ShinLapedia`
- **公開 URL**: `https://mituha.github.io/ShinLapedia/`
- **ベースパス**: `/ShinLapedia/`
  - GitHub Pages のプロジェクトサイト URL はリポジトリ名の大文字・小文字をそのまま反映し、パス部分は大文字・小文字を区別するため、`site/astro.config.mjs`・`content/wiki.yaml`・`schema/wiki.ts`・`site/src/lib/paths.ts` のすべてで `/ShinLapedia/` に統一する。
- **`.nojekyll` の配置**:
  - Astro のビルド成果物には `_astro/` ディレクトリが含まれるため、`site/public/.nojekyll`（空ファイル）を配置し、GitHub Pages 配信時にアンダースコア始まりディレクトリが無視される事故を防止する。

---

## 2. コンテキスト分離と公開対象

- 公開される成果物は **`site/dist/` のみ** とする。
- `docs/`・`making/`・`.agents/` は公開サイトへ含めない（[GEMINI.md](../../GEMINI.md) §1 厳守）。
- ビルド時生成物（`site/dist/`、`/search-index.json`、および将来の `/data/*.json`）はリポジトリへコミットせず、CI / デプロイ時のビルド工程で毎回生成する（仕様 §9）。

---

## 3. 検証 CI 仕様（`.github/workflows/ci.yml`）

- **トリガー**: `push`（`main`）、`pull_request`（`main`）、`workflow_dispatch`
- **実行環境**: `ubuntu-latest` / Node.js 26（`npm` キャッシュ有効）
- **検証ステップ（1 つでも失敗したら赤でブロック）**:
  1. ルートおよび `site/` の依存関係インストール（`npm ci` / `npm --prefix site ci`）
  2. コンテンツ検証: `npm run validate`（`content/wiki.yaml`・全記事 Zod スキーマ・重複・タグ禁止文字・画像実在）
  3. 型チェック: `npm run typecheck`（ルート、TypeScript 7）および `npm --prefix site run check`（`astro sync && tsc --noEmit --runExternalCode`、TypeScript 7 ＋ `@astrojs/ts-content-mapper`）
  4. 全ユニットテスト: `npm test`（ルート＋`site/`）
  5. 静的ビルド: `npm --prefix site run build`
  6. 成果物スモーク検証:
     - `site/dist/index.html`、`site/dist/search-index.json`、`site/dist/.nojekyll` が存在すること
     - `site/dist/docs`・`site/dist/making` が存在しないこと
     - `site/dist/index.html` に `/ShinLapedia/` パスが出力されていること

---

## 4. GitHub Pages 自動デプロイ仕様（`.github/workflows/pages.yml`）

- **トリガー**: `push`（`main`）、`workflow_dispatch`
- **権限**: `contents: read`, `pages: write`, `id-token: write`
- **同時実行制御**: `group: "pages"`, `cancel-in-progress: false`
- **構成（Jekyll 不使用・2 ジョブ構成）**:
  1. `build` ジョブ:
     - `npm ci`（ルート＆`site/`）→ `npm run validate` → `npm test` → `npm --prefix site run build`
     - `actions/configure-pages@v5`
     - `actions/upload-pages-artifact@v3`（`path: ./site/dist`）
  2. `deploy` ジョブ（`environment: github-pages`）:
     - `actions/deploy-pages@v4`

---

## 5. 初回公開時の手動設定とスモーク確認手順

1. GitHub リポジトリの **Settings → Pages → Build and deployment → Source** を **`GitHub Actions`** に設定する（初回のみ）。
2. `main` ブランチをプッシュ後、Actions タブで `CI` と `Deploy to GitHub Pages` の成功を確認する。
3. 公開 URL `https://mituha.github.io/ShinLapedia/` を開き、以下を確認する：
   - トップページ表示・スタイル読み込み（`_astro/*.css` が 200 であること）
   - 全文検索（`/ShinLapedia/search-index.json` の読み込みと検索ヒット）
   - 記事ページへの直 URL アクセス・ルビ/傍点・内部リンク・被リンク表示
   - 紙面テーマ ↔ ダークテーマ切替
