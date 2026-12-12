import { describe, expect, it } from 'vitest';
import { extractReferences } from '../../schema/links.js';
import type { LoadedEntry } from '../lib/content-loader.js';
import {
  buildLinkCandidateRanking,
  collectSearchTerms,
  findLinkCandidatesForTarget,
  findOutgoingLinkCandidates,
  maskNonLinkableRegions,
} from '../lib/link-candidates.js';

function makeEntry(overrides: {
  id: string;
  lemma?: string;
  category?: LoadedEntry['frontmatter']['category'];
  synonyms?: string[];
  world?: LoadedEntry['frontmatter']['world'];
  status?: 'published' | 'draft';
  body: string;
}): LoadedEntry {
  const lemma = overrides.lemma ?? overrides.id;
  const body = overrides.body.trim();
  return {
    fileName: `${overrides.id}.md`,
    filePath: `content/entries/${overrides.id}.md`,
    frontmatter: {
      id: overrides.id,
      lemma,
      reading: '',
      category: overrides.category ?? '概念',
      tags: [],
      synonyms: overrides.synonyms ?? [],
      antonyms: [],
      source: {},
      sources: [],
      status: overrides.status ?? 'published',
      updated_at: '2026-12-12',
      ...(overrides.world ? { world: overrides.world } : {}),
    },
    body,
    raw: body,
    references: extractReferences(body),
  };
}

describe('maskNonLinkableRegions', () => {
  it('既存リンク・コード・見出し・ルビ読みを改行保持でマスクする', () => {
    const body = [
      '# 迷宮管理者の見出し',
      '本文で [[迷宮管理者]] と [迷宮管理者](迷宮管理者.md) はリンク済み。',
      'コード `迷宮管理者` や |魔導具《迷宮管理者》 のルビ読みは除外。',
      '```novelaidraw',
      'title: 迷宮管理者',
      '```',
      'ここは未リンクの迷宮管理者です。',
    ].join('\n');

    const masked = maskNonLinkableRegions(body);
    const lines = masked.split('\n');
    expect(lines.length).toBe(body.split('\n').length);
    expect(lines[0]).not.toContain('迷宮管理者');
    expect(lines[1]).not.toContain('迷宮管理者');
    expect(lines[2]).not.toContain('迷宮管理者');
    expect(lines[4]).not.toContain('迷宮管理者');
    expect(lines[6]).toContain('迷宮管理者');
  });

  it('傍点 《《...》》 の内側はマスクしない', () => {
    const body = 'ここには《《迷宮管理者》》と強調されている。';
    const masked = maskNonLinkableRegions(body);
    expect(masked).toContain('迷宮管理者');
  });
});

describe('collectSearchTerms', () => {
  it('id / lemma / synonyms から重複除去・長さフィルタ・除外語フィルタ・長い語順で収集する', () => {
    const entry = makeEntry({
      id: '迷宮管理者',
      synonyms: ['迷宮管理者', 'ダンジョンマスター', '主', '迷宮'],
      body: 'テスト',
    });

    const { terms, skippedShortTerms } = collectSearchTerms(entry, {
      minLength: 2,
      excludeTerms: new Set(['迷宮']),
    });

    expect(skippedShortTerms).toEqual(['主']);
    expect(terms.map((t) => t.term)).toEqual(['ダンジョンマスター', '迷宮管理者']);
  });
});

describe('findLinkCandidatesForTarget (既存記事 → 対象記事)', () => {
  const target = makeEntry({
    id: '迷宮管理者',
    synonyms: ['ダンジョンマスター'],
    world: 'dungeon-pedia',
    body: '# 迷宮管理者\n\n迷宮管理者自身の記事本文。',
  });

  const entryUnlinkedSameWorld = makeEntry({
    id: 'ダンジョンコア',
    world: 'dungeon-pedia',
    body: [
      '# ダンジョンコア',
      '',
      '迷宮管理者が所有する核。ダンジョンマスターの魔力で動く。',
    ].join('\n'),
  });

  const entryAlreadyLinked = makeEntry({
    id: '迷宮再構築',
    world: 'dungeon-pedia',
    body: [
      '# 迷宮再構築',
      '',
      '[[迷宮管理者]]が行う大規模改修。',
      '二度目の迷宮管理者は未リンク。',
    ].join('\n'),
  });

  const entryOnlyLinked = makeEntry({
    id: '探索者ギルド',
    world: 'dungeon-pedia',
    body: '# 探索者ギルド\n\n[[迷宮管理者]]への対策を協議する。',
  });

  const entryOtherWorld = makeEntry({
    id: '別世界の用語',
    world: 'danmas-game',
    body: '# 別世界の用語\n\nこちらのダンジョンマスターは別の仕組み。',
  });

  const draftEntry = makeEntry({
    id: '下書き記事',
    status: 'draft',
    world: 'dungeon-pedia',
    body: '# 下書き記事\n\n迷宮管理者の下書きメモ。',
  });

  const allEntries = [
    target,
    entryUnlinkedSameWorld,
    entryAlreadyLinked,
    entryOnlyLinked,
    entryOtherWorld,
    draftEntry,
  ];

  it('未リンク言及のみを検出し、対象自身・完全リンク済み・draft を除外する', () => {
    const res = findLinkCandidatesForTarget(target, allEntries);
    expect(res.candidateEntryCount).toBe(3);
    expect(res.unlinkedEntryCount).toBe(2);
    expect(res.totalOccurrenceCount).toBe(4);

    // 並び順: 未リンク・同世界観（ダンジョンコア） -> 未リンク・別世界観（別世界の用語） -> 別箇所でリンク済（迷宮再構築）
    expect(res.candidates.map((c) => c.sourceId)).toEqual([
      'ダンジョンコア',
      '別世界の用語',
      '迷宮再構築',
    ]);

    const first = res.candidates[0];
    expect(first.alreadyLinkedInEntry).toBe(false);
    expect(first.sameWorld).toBe(true);
    expect(first.occurrences).toHaveLength(2);
    expect(first.occurrences[0]).toMatchObject({
      line: 3,
      term: '迷宮管理者',
      termSource: 'id',
    });
    expect(first.occurrences[1]).toMatchObject({
      line: 3,
      term: 'ダンジョンマスター',
      termSource: 'synonym',
    });

    const third = res.candidates[2];
    expect(third.alreadyLinkedInEntry).toBe(true);
    expect(third.occurrences).toHaveLength(1);
    expect(third.occurrences[0].line).toBe(4);
  });

  it('unlinkedOnly と sameWorldOnly フィルタが正しく機能する', () => {
    const res = findLinkCandidatesForTarget(target, allEntries, {
      unlinkedOnly: true,
      sameWorldOnly: true,
    });
    expect(res.candidates.map((c) => c.sourceId)).toEqual(['ダンジョンコア']);
  });
});

describe('findOutgoingLinkCandidates (逆方向: 対象記事自身の本文 → 既存記事)', () => {
  const newEntry = makeEntry({
    id: '新規記事',
    world: 'dungeon-pedia',
    body: [
      '# 新規記事',
      '',
      '迷宮探索許可証を持たずに迷宮へ入るのは危険。',
      'なお[[探索者]]は登録が必要。',
    ].join('\n'),
  });

  const permitEntry = makeEntry({
    id: '迷宮探索許可証',
    world: 'dungeon-pedia',
    body: '許可証の説明。',
  });

  const dungeonEntry = makeEntry({
    id: '迷宮',
    world: 'dungeon-pedia',
    body: '迷宮の説明。',
  });

  const seekerEntry = makeEntry({
    id: '探索者',
    world: 'dungeon-pedia',
    body: '探索者の説明。',
  });

  it('長い語を優先して重複検出を防ぎつつ、未リンクの既存記事を検出する', () => {
    const res = findOutgoingLinkCandidates(newEntry, [
      newEntry,
      permitEntry,
      dungeonEntry,
      seekerEntry,
    ]);

    // 「探索者」は既に [[探索者]] なので候補に出ない
    expect(res.candidates.map((c) => c.targetId).sort()).toEqual(['迷宮', '迷宮探索許可証'].sort());
    // 「迷宮探索許可証」の内部にある「迷宮」は重複カウントされず、後半の単独「迷宮」のみ 1 件
    const dungeonHit = res.candidates.find((c) => c.targetId === '迷宮');
    expect(dungeonHit?.occurrences).toHaveLength(1);
    expect(dungeonHit?.occurrences[0].context).toContain('【迷宮】へ入るのは危険');
  });
});

describe('buildLinkCandidateRanking (全記事横断ランキング)', () => {
  it('未リンク言及記事数の多い順にランキングを返す', () => {
    const a = makeEntry({ id: '魔石', world: 'dungeon-pedia', body: '魔石の説明。' });
    const b = makeEntry({ id: '迷宮核', world: 'dungeon-pedia', body: '魔石が集まった核。' });
    const c = makeEntry({ id: '魔道具', world: 'dungeon-pedia', body: '魔石と迷宮核を使う道具。' });
    const d = makeEntry({ id: 'ポーション', world: 'dungeon-pedia', body: '魔石の粉を混ぜる。' });

    const ranking = buildLinkCandidateRanking([a, b, c, d], { top: 10 });
    expect(ranking[0]).toMatchObject({
      targetId: '魔石',
      unlinkedEntryCount: 3,
      candidateEntryCount: 3,
    });
    expect(ranking[1]).toMatchObject({
      targetId: '迷宮核',
      unlinkedEntryCount: 1,
    });
  });
});
