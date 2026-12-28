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

  it('複数読み（ruby 配列）の別読みからもひらがな・カタカナ問わず検索でき、結果に別読みを含む', () => {
    const entries = [
      makeWikiEntry(
        {
          id: '魔物氾濫',
          lemma: '魔物氾濫',
          ruby: ['まものはんらん', 'スタンピード', 'オーバーフロー'],
          category: '現象・出来事',
        },
        '# 魔物氾濫\n\n## 概要\n迷宮から魔物が溢れ出す現象。',
      ),
    ];

    const docs = buildSearchDocuments(entries);
    const index = createSearchIndex(docs);

    const byStampede = searchEntries(index, 'スタンピード');
    expect(byStampede).toHaveLength(1);
    expect(byStampede[0]?.id).toBe('魔物氾濫');
    expect(byStampede[0]?.reading).toBe('まものはんらん');
    expect(byStampede[0]?.altReadings).toEqual(['スタンピード', 'オーバーフロー']);

    const byHiraAlt = searchEntries(index, 'すたんぴーど');
    expect(byHiraAlt.map((h) => h.id)).toEqual(['魔物氾濫']);

    const byOverflow = searchEntries(index, 'オーバーフロー');
    expect(byOverflow.map((h) => h.id)).toEqual(['魔物氾濫']);
  });

  it('先頭見出しルビのみ（frontmatter ruby 未定義）の記事でもプレーン読みで検索でき、記法が漏れない（Issue #419）', () => {
    const entries = [
      makeWikiEntry(
        {
          id: '藤野京',
          lemma: '藤野京',
          category: '人物',
        },
        '# |藤野《ふじの》|京《きょう》\n\n## 概要\nベータテスター。',
      ),
    ];

    const docs = buildSearchDocuments(entries);
    expect(docs[0]?.reading).toBe('ふじのきょう');
    expect(docs[0]?.reading).not.toContain('《');
    expect(docs[0]?.reading).not.toContain('|');

    const index = createSearchIndex(docs);
    const hits = searchEntries(index, 'ふじの');
    expect(hits.map((h) => h.id)).toEqual(['藤野京']);
    expect(hits[0]?.reading).toBe('ふじのきょう');
  });
});
