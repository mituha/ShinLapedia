import { describe, expect, it } from 'vitest';
import { renderEntryMarkdown, stripDuplicateHeader } from '../markdown.js';

describe('site/src/lib/markdown', () => {
  it('本文先頭の重複 H1 と *よみ* 【品詞】 行を除去する', () => {
    const body = `# ダンジョンコア

*だんじょんこあ* 【名詞】

## 意味
1. 迷宮の心臓。`;

    expect(stripDuplicateHeader(body, 'ダンジョンコア')).toBe('## 意味\n1. 迷宮の心臓。');
  });

  it('公開済み記事への WikiLink / Markdown リンクをエンコード済み <a> に変換し、未作成リンクは通常テキストにする（案 A）', () => {
    const publishedIds = new Set(['迷宮核', '迷宮再構築']);
    const body = `
- [[迷宮核]]
- [[未作成用語]]
- [迷宮《ダンジョン》再構築《リビルド》](迷宮再構築.md)
- [未知の[用語]](./未知用語.md)
`;

    const html = renderEntryMarkdown(body, {
      lemma: 'テスト',
      publishedIds,
      basePath: '/ShinLapedia/',
    });

    expect(html).toContain(
      `href="/ShinLapedia/entries/${encodeURIComponent('迷宮核')}/"`,
    );
    expect(html).toContain(
      `href="/ShinLapedia/entries/${encodeURIComponent('迷宮再構築')}/"`,
    );
    expect(html).toContain('<ruby>迷宮<rt>ダンジョン</rt></ruby>');
    // 未作成リンクは <a> にも <span> にもならず通常テキストになる
    expect(html).toContain('<li>未作成用語</li>');
    expect(html).not.toContain('wiki-link-missing');
    expect(html).not.toContain('未知用語.md');
  });

  it('インラインコード内の [[リンク]] やルビ記法を変換しない', () => {
    const html = renderEntryMarkdown('例: `[[迷宮核]]` と `漢字《かんじ》`', {
      lemma: 'テスト',
      publishedIds: new Set(['迷宮核']),
    });
    expect(html).toContain('<code>[[迷宮核]]</code>');
    expect(html).toContain('<code>漢字《かんじ》</code>');
  });
});
