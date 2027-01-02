# Node 26・Astro 7・Zod v4・TypeScript 7.1 全面刷新と型チェック 10 倍高速化（`v0.27.0`〜`v0.27.2`）

こんにちは！ 小説執筆のための設定 Wiki＆名前ジェネレーター **ShinLapedia（万象言海）** の開発メイキング連載第25回（第3部：追加エピソード編）です。

今回は機能追加ではなく、プロジェクトを長期運用し続けるための **大規模な技術基盤刷新（`v0.27.0`〜`v0.27.2`）** の実録です。`novelaidraw` の追随更新をきっかけに、`npm outdated` に並んでいた主要ライブラリのメジャーバージョンを一気に最新化し、さらに Go 製ネイティブ実装となった **TypeScript 7.1＋`@astrojs/ts-content-mapper`** への移行で型チェックを劇的に高速化した経緯をまとめます。

---

## 1. きっかけとなったプロンプト

> /plan novelaidraw更新に伴う、nomevelaid-markdownなどのバージョンアップに伴う更新を検討してください。npm outdatedによる他のライブラリの更新も含めて検討してください。

> /plan TypeScriptの更新についても検討してください

なお、調査の結果 `novelaid-markdown` は React クライアント描画向けライブラリであり、Astro 静的生成（`marked`＋`novelaid-ruby`＋`novelaidraw` 直利用）を採る本プロジェクトでは未依存であることを確認し対象外としました。そのうえで、残るすべての依存を **3 段階（Phase 1〜3）＋ TypeScript 7.1 移行** に分けて段階的にアップグレードしました。

---

## 2. Phase 1〜3 の段階的アップグレード実録（`v0.27.0`）

```mermaid
flowchart LR
  P1["Phase 1<br/>Node 26 LTS / Vitest 5<br/>Marked 18 / novelaidraw 0.24"] --> P2["Phase 2<br/>Zod v4 移行<br/>errorMap → error / z.url()"]
  P2 --> P3["Phase 3<br/>Astro 7 / @astrojs/react 7<br/>resolveRepoRoot() 導入"]
  P3 --> TS7["Phase 4（追加）<br/>TypeScript 7.1 +<br/>@astrojs/ts-content-mapper"]
```

### Phase 1：Node.js 26 LTS・Vitest 5・Marked 18・`novelaidraw` 0.24
- GitHub Actions の 3 ワークフロー（[ci.yml](../../.github/workflows/ci.yml) / [pages.yml](../../.github/workflows/pages.yml) / [ai-task.yml](../../.github/workflows/ai-task.yml)）を `node-version: 26` へ更新し、`@types/node@^26.6.12`・`vitest@^5.1.2`・`marked@^18.4.4`・`novelaidraw@^0.24.1`（のちにプロット図改行修正を含む `^0.24.2` へ追随）を導入しました。

### Phase 2：Zod v4（`^4.6.7`）移行
- [schema/entry.ts](../../schema/entry.ts)・[schema/person.ts](../../schema/person.ts)・[schema/world.ts](../../schema/world.ts) にあった 5 箇所の `errorMap: () => ({ message: ... })` を、Zod v4 の簡潔な `error: ...` 構文へ書き換えました。
- 型チェックで `z.string().url()` が非推奨（1 hint）と報告されたため、推奨のトップレベル `z.url()` へ置換し、警告・ヒント 0 件を維持しました。

### Phase 3：Astro 7（`^7.5.3`）移行で遭遇した `ENOENT` と解決
- `astro@^7.5.3`・`@astrojs/react@^7.1.11` へ更新して `astro build` を走らせたところ、静的ルート生成で思わぬエラーに遭遇しました。
  - **原因**: Astro 5 ではチャンク出力先が `site/dist/chunks/` だったのに対し、Astro 7 では `site/dist/.prerender/chunks/` と **1 階層深く** 変わったため、`import.meta.url` から固定の `../../..` でリポジトリルートを辿っていた [site/src/lib/wiki-data.ts](../../site/src/lib/wiki-data.ts) が `site/content/wiki.yaml` を探して `ENOENT` を起こしていました。
  - **対策**: `content/wiki.yaml` の実在確認でリポジトリルートを解決する `resolveRepoRoot()` を導入し、ビルド時のチャンク配置階層に一切依存しない構造へ改善しました。この修正により、1,074 ページの静的ビルドが一発で通過しました。

---

## 3. TypeScript 7.1＋`@astrojs/ts-content-mapper` への全面移行（`v0.27.1`）

Phase 3 完了時点で `npm outdated` に残ったのは `typescript`（`6.0.3` → `7.1.2`）のみでした。ここには大きな技術的壁がありました。

- **壁の正体**: TypeScript 7 は Go 製ネイティブバイナリへ刷新されており、従来の JS Language Service API（`typescript.createLanguageService`）を持ちません。そのため Volar ベースの `@astrojs/check@0.9.12` は `typescript: ^5.0.0 || ^6.0.0` に制約され、TS 7 では動作しません。
- **解決策（Content Mapper）**: TypeScript 7.1 で導入された **Content Mapper** 仕様に対応する Astro 公式パッケージ **`@astrojs/ts-content-mapper`（`^0.2.1`）** を導入し、[site/tsconfig.json](../../site/tsconfig.json) へ以下を追記しました。

```json
"contentMappers": [
  {
    "package": "@astrojs/ts-content-mapper",
    "extensions": [".astro"]
  }
]
```

- [site/package.json](../../site/package.json) の `check` スクリプトを `astro check` から `astro sync && tsc --noEmit --runExternalCode` へ切り替え、`@astrojs/check` を削除しました。

### 移行の劇的な効果
1. **依存パッケージ 75 個削減**: Volar 周辺の言語サーバー依存が一掃されました。
2. **型チェックが約 10 倍高速化**: 従来の `astro check` で約 23 秒かかっていた診断が、Go ネイティブ `tsc` では **約 2〜3 秒** で完了するようになりました。
3. **`.astro` 型エラー検出のスモーク確認**: 一時的に `.astro` ファイルへ意図的な型エラー（`TS2322`）を入れて `npm --prefix site run check` を実行し、終了コード 2 で確実にエラー検出できることも検証しました。
4. **`npm outdated` 完全 0 件**: ルート・`site/` 双方で最新状態を達成しました。

---

## 4. まとめ

フェーズごとに検証とコミットを区切ったことで、Astro 7 のチャンク配置変更や TypeScript 7 の Content Mapper 移行といった破壊的変更も安全に乗り切れました。次回（第26回）は、第三の筆者「メルリン」の追加と OKF 準拠の複数著者設計をお届けします。

---

**AI の使用について**
本記事および関連するシステム構築の一部は、開発者の指示・設計方針をもとに生成 AI（Antigravity / Gemini 等）を活用して作成・編集しています。記載内容・動作確認は開発者が確認したうえで公開しています。
