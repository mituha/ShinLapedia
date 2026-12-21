import { describe, expect, it } from 'vitest';
import {
  getGojuonRow,
  getRecentEntries,
  groupEntriesByCategory,
  groupEntriesByGojuon,
  groupEntriesByTag,
} from '../wiki-index.js';
import type { WikiEntry } from '../wiki-data.js';

function makeWikiEntry(
  overrides: Partial<WikiEntry['frontmatter']> & { id: string; lemma: string },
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
    body: '',
    backlinks: [],
    resolvedWorks: [],
    prevEntry: null,
    nextEntry: null,
  };
}

describe('site/src/lib/wiki-index', () => {
  it('ひらがな・カタカナ・濁音・英字を正しい五十音行へ分類する', () => {
    expect(getGojuonRow('アイテム')).toBe('あ');
    expect(getGojuonRow('かづのだいさんだんじょん')).toBe('か');
    expect(getGojuonRow('ダンジョンコア')).toBe('た');
    expect(getGojuonRow('ポーション')).toBe('は');
    expect(getGojuonRow('MP')).toBe('その他');
    expect(getGojuonRow('王立エルディア魔導学園')).toBe('その他');
  });

  it('五十音・カテゴリ・タグ・更新履歴のグルーピングが正しく動作する', () => {
    const entries = [
      makeWikiEntry({
        id: 'アイテム',
        lemma: 'アイテム',
        reading: 'あいてむ',
        category: '道具・アイテム',
        tags: ['探索', '装備'],
        updated_at: '2026-12-08',
      }),
      makeWikiEntry({
        id: 'ダンジョンコア',
        lemma: 'ダンジョンコア',
        reading: 'だんじょんこあ',
        category: '概念',
        tags: ['探索'],
        updated_at: '2026-12-10',
      }),
    ];

    const gojuon = groupEntriesByGojuon(entries);
    expect(gojuon.find((g) => g.row === 'あ')?.entries.map((e) => e.entry.frontmatter.id)).toEqual([
      'アイテム',
    ]);
    expect(gojuon.find((g) => g.row === 'た')?.entries.map((e) => e.entry.frontmatter.id)).toEqual([
      'ダンジョンコア',
    ]);

    const cats = groupEntriesByCategory(entries);
    expect(cats.map((c) => c.category)).toEqual(['道具・アイテム', '概念']);

    const tags = groupEntriesByTag(entries);
    expect(tags.map((t) => ({ tag: t.tag, count: t.entries.length }))).toEqual([
      { tag: '探索', count: 2 },
      { tag: '装備', count: 1 },
    ]);

    const recent = getRecentEntries(entries, 1);
    expect(recent.map((e) => e.frontmatter.id)).toEqual(['ダンジョンコア']);
  });

  it('複数の読み（ruby 配列）がある項目を別読みの五十音行にも掲載し、同一行重複は除外する', () => {
    const entries = [
      makeWikiEntry({
        id: '魔物氾濫',
        lemma: '魔物氾濫',
        ruby: ['まものはんらん', 'スタンピード', 'オーバーフロー', 'まものあふれ'],
      }),
    ];

    const gojuon = groupEntriesByGojuon(entries);
    const maRow = gojuon.find((g) => g.row === 'ま')?.entries ?? [];
    const saRow = gojuon.find((g) => g.row === 'さ')?.entries ?? [];
    const aRow = gojuon.find((g) => g.row === 'あ')?.entries ?? [];

    expect(maRow).toHaveLength(1);
    expect(maRow[0]).toMatchObject({ displayReading: 'まものはんらん', isAltReading: false });
    expect(saRow).toHaveLength(1);
    expect(saRow[0]).toMatchObject({ displayReading: 'スタンピード', isAltReading: true });
    expect(aRow).toHaveLength(1);
    expect(aRow[0]).toMatchObject({ displayReading: 'オーバーフロー', isAltReading: true });
  });

  it('最近の更新は generated.at の日時順（同日でも時刻順）になる', () => {
    const entries = [
      makeWikiEntry({ id: '朝', lemma: '朝', updated_at: '2026-12-13' }),
      makeWikiEntry({
        id: '昼',
        lemma: '昼',
        generated: { by: 'genja', at: '2026-12-13T11:20:00+09:00' },
      }),
    ];
    expect(getRecentEntries(entries, 2).map((e) => e.frontmatter.id)).toEqual(['昼', '朝']);
  });
});
