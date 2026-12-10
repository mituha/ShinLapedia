# 第5回：GitHub Actions 検証 CI と GitHub Pages 自動公開――リポジトリ名の大文字・小文字の落とし穴を防ぐ

こんにちは！ 小説執筆のための設定 Wiki＆名前ジェネレーター **ShinLapedia（万象言海）** の開発メイキング連載第5回です。

前回の Phase 3 で Wiki 本体の索引・日本語全文検索が揃ったため、名前ジェネレーター（Phase 4）より先に **Phase 5（GitHub Actions 検証 CI と GitHub Pages 自動公開）** を先行整備し、Wiki をいつでも自動デプロイできる公開基盤を固めました。

---

## 1. 今回の課題と入力したプロンプト

公開ワークフローの設計に入る直前、開発者から非常に重要な確認が入りました（[日次作業ログ（2026-12-10）](../logs/2026-12-10.md) より）。

> GitHub Actions から進めてください。ところで、リポジトリはShinLapediaとしているのですが、大文字小文字の影響はありますか？

### GitHub Pages の大文字・小文字問題

GitHub リポジトリの実名を確認したところ `mituha/ShinLapedia`（大文字 `S`・`L` あり）でした。GitHub Pages のプロジェクトサイト URL はリポジトリ名の大文字・小文字をそのまま反映した `https://mituha.github.io/ShinLapedia/` になり、**パス部分は大文字・小文字を区別します**。

当初の仕様メモ通り小文字の `/shinlapedia/` のままビルドしていたら、本番デプロイ後に CSS・JS アセットや `/search-index.json`、記事リンクが一斉に 404 になるところでした。この確認のおかげで、公開前に先回りして `/ShinLapedia/` へ統一できました。

---

## 2. 構築した CI・デプロイパイプライン

詳細仕様書（[05_ビルド・CI・GitHubPages公開仕様.md](../../docs/dev/05_ビルド・CI・GitHubPages公開仕様.md)）をコミットしたうえで、2 つのワークフローを整備しました。

```mermaid
flowchart LR
    PR["Push / Pull Request"] --> CI["ci.yml (検証ゲート)"]
    CI --> V["validate / typecheck / astro check"]
    V --> T["全25ユニットテスト"]
    T --> B["astro build + スモーク検証"]
    Main["main ブランチ更新"] --> Pages["pages.yml (自動公開)"]
    Pages -->|"site/dist/ のみ"| GH["GitHub Pages (/ShinLapedia/)"]
```

### ポイント1：`/ShinLapedia/` 統一と `.nojekyll` による `_astro/` 配信保証

- [site/astro.config.mjs](../../site/astro.config.mjs)・[content/wiki.yaml](../../content/wiki.yaml)・[schema/wiki.ts](../../schema/wiki.ts)・[site/src/lib/paths.ts](../../site/src/lib/paths.ts) のすべてを `/ShinLapedia/` に統一（`site` `v0.6.1`）。
- Astro が出力する `_astro/` ディレクトリが GitHub Pages の Jekyll 互換ルールで無視されないよう、[site/public/.nojekyll](../../site/public/.nojekyll) を配置しました。

### ポイント2：将来の AI タスク PR を守る検証ゲート（`ci.yml`）

[.github/workflows/ci.yml](../../.github/workflows/ci.yml) では、コンテンツ検証（`npm run validate`）・型チェック・全 25 ユニットテスト・Astro ビルドに加えて、以下の **成果物スモーク検証** まで自動実行します。

- `site/dist/index.html`・`search-index.json`・`.nojekyll` が存在すること
- コンテキスト分離の原則通り `docs/`・`making/` が `site/dist/` に含まれていないこと
- 出力 HTML に `/ShinLapedia/` が使われ、小文字 `/shinlapedia/` が混入していないこと

### ポイント3：Jekyll を使わない軽量デプロイ（`pages.yml`）

[.github/workflows/pages.yml](../../.github/workflows/pages.yml) は `build` → `deploy` の 2 ジョブ構成とし、検証・テスト・ビルドを通過した `site/dist/` のみを `actions/upload-pages-artifact` と `actions/deploy-pages` で公開します。

---

## 3. 実際に検証してみた結果

- **ワークフロー YAML 構文チェック**: `ci.yml`・`pages.yml` とも正常パース確認
- **CI 同一コマンドのローカルフル実行**:
  - `npm run validate`: 全 46 件パス
  - `npm run typecheck` / `astro check`: 0 errors, 0 warnings
  - `npm test`: 全 8 ファイル **25/25 テスト全パス**
  - `astro build`: 全 127 ページ生成（4.99 秒）
  - スモーク検証: `.nojekyll`・`search-index.json`・`/ShinLapedia/`・`docs/`/`making/` 非混入すべて `True`

---

## 4. まとめと次回予告

Phase 5 により、GitHub Actions による検証 CI と GitHub Pages（`https://mituha.github.io/ShinLapedia/`）への自動公開基盤が整いました。

次回は、先行作成済みの人名・地名データ（280 件）を統合する **Phase 4（名前ジェネレーター React アイランド）**、あるいは未作成リンク優先キューから記事を育てていく **Phase 6（AI タスク運用基盤）** へ進んでいきます。

* [詳細仕様書：05_ビルド・CI・GitHubPages公開仕様](../../docs/dev/05_ビルド・CI・GitHubPages公開仕様.md)
* [開発計画書：00_開発計画書](../../docs/dev/00_開発計画書.md)
* [日次作業ログ（2026-12-10）](../logs/2026-12-10.md)
* [連載目次へ戻る](./index.md)

---

**AI の使用について**
本記事および関連するシステム構築の一部は、開発者の指示・設計方針をもとに生成 AI（Antigravity / Gemini 等）を活用して作成・編集しています。記載内容・動作確認は開発者が確認したうえで公開しています。
