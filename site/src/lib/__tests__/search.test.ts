import { describe, expect, it } from 'vitest';
import {
  buildSearchDocuments,
  createSearchIndex,
  searchEntries,
  tokenizeJapanese,
} from '../search.js';
import type { WikiEntry } from '../wiki-data.js';

function makeWikiEntry(
  overrides: Partial<WikiEntry['frontmatter']> & { id: string; lemma: string },
  body: string,
): WikiEntry {
  return {
    frontmatter: {
      reading: '',
      category: '概念',
      tags: [],
      synonyms: [],
      antonyms: [],
      status: 'published',
      sources: [],
      updated_at: '2026-12-09',
      ...overrides,
    },
    body,
    backlinks: [],
    resolvedWorks: [],
    prevEntry: null,
    nextEntry: null,
  };
}

describe('site/src/lib/search', () => {
  it('tokenizeJapanese がカタカナ・ひらがなを統一し 2-gram と英数字トークンを生成する', () => {
    expect(tokenizeJapanese('ダンジョン')).toEqual(['だん', 'んじ', 'じょ', 'ょん']);
    expect(tokenizeJapanese('だんじょん')).toEqual(['だん', 'んじ', 'じょ', 'ょん']);
    expect(tokenizeJapanese('VRMMO 迷宮')).toEqual(['vrmmo', '迷宮']);
  });

  it('見出し語・ルビ読み（novelaid-ruby extractRubyText）・本文から検索できる', () => {
    const entries = [
      makeWikiEntry(
        {
          id: '彼津野第三迷宮',
          lemma: '彼津野第三迷宮',
          reading: 'かづのだいさんだんじょん',
          category: '地名',
          tags: ['ダンジョン'],
        },
        '# 彼津野第三迷宮\n\n*かづのだいさんだんじょん* 【固有名詞】\n\n## 意味\n最近の[迷宮《ダンジョン》再構築《リビルド》](迷宮再構築.md)で十階層になった。',
      ),
      makeWikiEntry(
        {
          id: 'ダンジョンコア',
          lemma: 'ダンジョンコア',
          reading: 'だんじょんこあ',
          category: '概念',
          tags: ['ダンジョン'],
        },
        '# ダンジョンコア\n\n## 意味\n迷宮の中心に位置する球体。',
      ),
    ];

    const docs = buildSearchDocuments(entries);
    const index = createSearchIndex(docs);

    // ルビ読み「リビルド」で「彼津野第三迷宮」がヒットすること
    const byRuby = searchEntries(index, 'リビルド');
    expect(byRuby.map((h) => h.id)).toEqual(['彼津野第三迷宮']);

    // 見出し語に一致する「ダンジョンコア」が上位に来ること
    const byLemma = searchEntries(index, 'ダンジョンコア');
    expect(byLemma[0]?.id).toBe('ダンジョンコア');

    // ひらがなクエリ「だんじょん」でもヒットすること
    const byHira = searchEntries(index, 'だんじょん');
    expect(byHira.length).toBe(2);
  });
});
