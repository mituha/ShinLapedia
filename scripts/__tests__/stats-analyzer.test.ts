import { describe, expect, it } from 'vitest';
import type { LoadedEntry } from '../lib/content-loader.js';
import { analyzeWorkspaceStats } from '../lib/stats-analyzer.js';

function makeEntry(partial: {
  id: string;
  lemma?: string;
  reading?: string;
  category?: LoadedEntry['frontmatter']['category'];
  synonyms?: string[];
  links?: string[];
  status?: 'published' | 'draft';
}): LoadedEntry {
  return {
    fileName: `${partial.id}.md`,
    filePath: `/tmp/${partial.id}.md`,
    frontmatter: {
      id: partial.id,
      lemma: partial.lemma ?? partial.id,
      reading: partial.reading ?? '',
      category: partial.category ?? '概念',
      tags: [],
      synonyms: partial.synonyms ?? [],
      antonyms: [],
      status: partial.status ?? 'published',
      sources: [],
      updated_at: '2026-12-12',
    },
    body: '',
    raw: '',
    references: {
      links: (partial.links ?? []).map((t) => ({
        raw: `[[${t}]]`,
        target: t,
        kind: 'wikilink' as const,
      })),
      images: [],
    },
  };
}

describe('scripts/lib/stats-analyzer', () => {
  it('未作成リンクに referencedBy と count を付与し、既存 synonyms/reading 一致を別枠に分離する', () => {
    const entries: LoadedEntry[] = [
      makeEntry({
        id: 'ダンジョンコア',
        reading: 'だんじょんこあ',
        synonyms: ['迷宮の核'],
        links: ['魔石', '魔導書'],
      }),
      makeEntry({
        id: '探索者',
        reading: 'たんさくしゃ',
        links: ['魔石', '迷宮の核', 'だんじょんこあ'],
      }),
    ];

    const analyzed = analyzeWorkspaceStats(entries, [], 26, null);
    expect(analyzed.json.entries.total).toBe(2);
    expect(analyzed.json.entries.published).toBe(2);

    // 通常の未作成リンク（参照数降順）
    expect(analyzed.json.missingLinks).toEqual([
      { lemma: '魔石', referencedBy: ['ダンジョンコア', '探索者'], count: 2 },
      { lemma: '魔導書', referencedBy: ['ダンジョンコア'], count: 1 },
    ]);

    // 既存記事の synonyms / reading に一致する未作成リンクは別枠へ
    expect(analyzed.json.missingLinkAliasCandidates).toHaveLength(2);
    const synCand = analyzed.json.missingLinkAliasCandidates.find((c) => c.lemma === '迷宮の核');
    expect(synCand?.matchedEntries[0]).toEqual({
      id: 'ダンジョンコア',
      lemma: 'ダンジョンコア',
      matchedBy: 'synonym',
    });
    const readCand = analyzed.json.missingLinkAliasCandidates.find(
      (c) => c.lemma === 'だんじょんこあ',
    );
    expect(readCand?.matchedEntries[0]).toEqual({
      id: 'ダンジョンコア',
      lemma: 'ダンジョンコア',
      matchedBy: 'reading',
    });
  });
});
