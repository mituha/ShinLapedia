import { describe, expect, it } from 'vitest';
import type { LoadedEntry } from '../lib/content-loader.js';
import { analyzeWorkspaceStats } from '../lib/stats-analyzer.js';

function makeEntry(partial: {
  id: string;
  lemma?: string;
  reading?: string;
  category?: LoadedEntry['frontmatter']['category'];
  world?: LoadedEntry['frontmatter']['world'];
  synonyms?: string[];
  links?: string[];
  status?: 'published' | 'draft';
  author?: LoadedEntry['frontmatter']['author'];
  generated?: LoadedEntry['frontmatter']['generated'];
  lexical?: LoadedEntry['frontmatter']['lexical'];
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
      ...(partial.author ? { author: partial.author } : {}),
      ...(partial.generated ? { generated: partial.generated } : {}),
      ...(partial.lexical ? { lexical: partial.lexical } : {}),
      world: partial.world,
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

  it('名前⇔記事の未連携一覧と読み一致連携候補を算出できる', () => {
    const entries: LoadedEntry[] = [
      makeEntry({
        id: '真神',
        reading: 'まがみ',
        category: '概念',
        synonyms: ['真神家'],
      }),
      makeEntry({
        id: '未登録太郎',
        reading: 'みとうろくたろう',
        category: '人物',
      }),
    ];
    const names = [
      {
        id: 'sn-102',
        kind: 'surname' as const,
        text: '真神',
        reading: 'まがみ',
        culture: 'ja-modern' as const,
        tags: ['創作'],
        note: '',
        status: 'published' as const,
      },
      {
        id: 'sn-200',
        kind: 'surname' as const,
        text: '魔神',
        reading: 'まがみ',
        culture: 'ja-modern' as const,
        tags: ['創作'],
        note: '',
        status: 'published' as const,
      },
    ];

    const analyzed = analyzeWorkspaceStats(entries, names, 26, null);
    expect(analyzed.json.nameWikiLinks.unlinkedNames.map((n) => n.id)).toEqual(['sn-200']);
    expect(analyzed.json.nameWikiLinks.unlinkedPersonEntries.map((p) => p.id)).toEqual([
      '未登録太郎',
    ]);
    expect(analyzed.json.nameWikiLinks.readingLinkCandidates).toHaveLength(1);
    expect(analyzed.json.nameWikiLinks.readingLinkCandidates[0]?.matchedEntries[0]?.id).toBe('真神');
  });

  it('world 別の記事数・コメント未付与記事内訳・閲覧者数を集計できる（複数 world は各 world へ計上）', () => {
    const entries: LoadedEntry[] = [
      makeEntry({ id: '迷宮', world: 'dungeon-pedia' }),
      makeEntry({ id: '迷宮管理者', world: ['dungeon-pedia', 'danmas-game'] }),
      makeEntry({ id: 'ダンジョン辞典', category: '世界観', world: 'dungeon-pedia' }),
      makeEntry({ id: '汎用概念', world: 'common' }),
      makeEntry({ id: '未分類項目' }),
    ];
    const commenters = [
      {
        id: 'cm-001',
        name: 'アッシュ',
        reading: 'あっしゅ',
        title: '情報屋',
        culture: 'fantasy-western' as const,
        world: 'dungeon-pedia' as const,
        persona: '情報屋',
        is_anonymous: false,
        name_refs: {},
        status: 'published' as const,
      },
      {
        id: 'cm-020',
        name: '匿名希望',
        reading: 'とくめいきぼう',
        title: '一般閲覧者',
        culture: 'other' as const,
        world: 'common' as const,
        persona: '一般',
        is_anonymous: true,
        name_refs: {},
        status: 'published' as const,
      },
    ];

    const analyzed = analyzeWorkspaceStats(entries, [], 26, null, commenters);
    expect(analyzed.json.entries.byWorld).toEqual({
      'dungeon-pedia': 3,
      '(未指定)': 1,
      common: 1,
      'danmas-game': 1,
    });
    // 世界観カテゴリ記事は未付与キューから除外され、複数 world 記事は各 world へ計上される
    expect(analyzed.json.comments.entriesWithoutCommentsByWorld).toEqual({
      'dungeon-pedia': ['迷宮', '迷宮管理者'],
      '(未指定)': ['未分類項目'],
      common: ['汎用概念'],
      'danmas-game': ['迷宮管理者'],
    });
    expect(analyzed.json.comments.commentersByWorld).toEqual({
      common: 1,
      'dungeon-pedia': 1,
    });
  });

  it('著者別記事数（byAuthor）にメルリンを含む表示名で集計できる（Issue #424）', () => {
    const entries: LoadedEntry[] = [
      makeEntry({
        id: '記事A',
        generated: { by: 'merlin', at: '2026-12-31T08:00:00+09:00' },
      }),
      makeEntry({
        id: '記事B',
        generated: { by: 'genja', at: '2026-12-31T08:00:00+09:00' },
      }),
      makeEntry({ id: '記事C', author: 'nekono-wanta' }),
      makeEntry({ id: '記事D' }),
    ];

    const analyzed = analyzeWorkspaceStats(entries, [], 26, null);
    expect(analyzed.json.entries.byAuthor).toEqual({
      '(未指定)': 1,
      げんじゃ: 1,
      メルリン: 1,
      猫乃わん太: 1,
    });
  });

  it('辞典メタデータ（lexical）の記入率と品詞・語種分布を集計できる（Issue #426）', () => {
    const entries: LoadedEntry[] = [
      makeEntry({ id: '魔導具', lexical: { part_of_speech: '名詞', etymology_type: '混種語' } }),
      makeEntry({ id: '探索者', lexical: { part_of_speech: '名詞' } }),
      makeEntry({ id: '猫乃王' }),
      makeEntry({ id: '迷宮' }),
    ];

    const analyzed = analyzeWorkspaceStats(entries, [], 26, null);
    expect(analyzed.json.lexicalFormat).toEqual({
      entriesWithPartOfSpeech: 2,
      entriesWithEtymologyType: 1,
      partOfSpeechRate: 50,
      etymologyTypeRate: 25,
      byPartOfSpeech: { 名詞: 2 },
      byEtymologyType: { 混種語: 1 },
    });
  });
});
