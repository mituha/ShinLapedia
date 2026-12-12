import { describe, expect, it } from 'vitest';
import type { EntryRef, WikiEntry } from '../wiki-data.js';
import {
  fnv1a32,
  getJstDateKey,
  pickDailyEntry,
  pickRandomEntry,
} from '../daily-entry.js';
import {
  buildDailyEntryItems,
  countEntryComments,
  extractDailyExcerpt,
} from '../daily-entry-builder.js';

function makeWikiEntry(overrides: {
  id: string;
  lemma?: string;
  reading?: string;
  category?: WikiEntry['frontmatter']['category'];
  status?: 'published' | 'draft';
  world?: WikiEntry['frontmatter']['world'];
  synonyms?: string[];
  profile?: WikiEntry['frontmatter']['profile'];
  body?: string;
  backlinks?: EntryRef[];
}): WikiEntry {
  const lemma = overrides.lemma ?? overrides.id;
  return {
    frontmatter: {
      id: overrides.id,
      lemma,
      reading: overrides.reading ?? '',
      category: overrides.category ?? '用語',
      tags: [],
      synonyms: overrides.synonyms ?? [],
      antonyms: [],
      source: { type: 'manual' },
      status: overrides.status ?? 'published',
      created_at: '2026-12-12',
      updated_at: '2026-12-12',
      ...(overrides.world ? { world: overrides.world } : {}),
      ...(overrides.profile ? { profile: overrides.profile } : {}),
    },
    body: overrides.body ?? `# ${lemma}\n\n## 概要\n${lemma}は十分な長さを持つテスト用の解説文です。これは二文目の説明です。`,
    backlinks: overrides.backlinks ?? [],
    resolvedWorks: [],
    prevEntry: null,
    nextEntry: null,
  };
}

describe('getJstDateKey', () => {
  it('UTC 14:59:59 は同日の JST 日付、UTC 15:00:00 は翌日の JST 日付になる', () => {
    expect(getJstDateKey(new Date('2026-12-12T14:59:59Z'))).toBe('2026-12-12');
    expect(getJstDateKey(new Date('2026-12-12T15:00:00Z'))).toBe('2026-12-13');
  });

  it('年またぎでも正しく JST の YYYY-MM-DD を返す', () => {
    expect(getJstDateKey(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01');
  });
});

describe('pickDailyEntry', () => {
  const items = Array.from({ length: 40 }, (_, i) => ({
    id: `項目_${String(i + 1).padStart(2, '0')}`,
    category: i % 2 === 0 ? '人物' : 'モンスター',
  }));

  it('同じ日付では常に同じ項目を返す（配列順が変わっても不変）', () => {
    const first = pickDailyEntry(items, '2026-12-12');
    const reversed = pickDailyEntry([...items].reverse(), '2026-12-12');
    expect(first).not.toBeNull();
    expect(reversed?.id).toBe(first?.id);
  });

  it('日付が変わると異なる項目が選ばれる', () => {
    const pickedIds = new Set<string>();
    for (let day = 1; day <= 15; day++) {
      const key = `2026-12-${String(day).padStart(2, '0')}`;
      const picked = pickDailyEntry(items, key);
      if (picked) pickedIds.add(picked.id);
    }
    expect(pickedIds.size).toBeGreaterThan(5);
  });

  it('記事追加に対して Rendezvous Hashing の高い安定性を持つ', () => {
    const expanded = [
      ...items,
      { id: '新規追加項目_A', category: '用語' },
      { id: '新規追加項目_B', category: '用語' },
    ];
    let unchanged = 0;
    const totalDays = 30;
    for (let day = 1; day <= totalDays; day++) {
      const key = `2026-11-${String(day).padStart(2, '0')}`;
      const before = pickDailyEntry(items, key);
      const after = pickDailyEntry(expanded, key);
      if (before?.id === after?.id) unchanged += 1;
    }
    // 40 件 -> 42 件の追加なら理論上 40/42 ≈ 95% が不変（最低でも 80% 以上を保証）
    expect(unchanged).toBeGreaterThanOrEqual(24);
  });

  it('category / scopeKey によりカテゴリ別の日替わり選定へ再利用できる', () => {
    const person = pickDailyEntry(items, '2026-12-12', { category: '人物' });
    const monster = pickDailyEntry(items, '2026-12-12', { category: 'モンスター' });
    expect(person?.category).toBe('人物');
    expect(monster?.category).toBe('モンスター');
    expect(pickDailyEntry(items, '2026-12-12', { category: '存在しないカテゴリ' })).toBeNull();
  });

  it('fnv1a32 は日本語文字列でも決定的な 32bit 符号なし整数を返す', () => {
    const h1 = fnv1a32('2026-12-12:all:迷宮管理者');
    const h2 = fnv1a32('2026-12-12:all:迷宮管理者');
    expect(h1).toBe(h2);
    expect(h1).toBeGreaterThanOrEqual(0);
    expect(h1).toBeLessThanOrEqual(0xffffffff);
  });
});

describe('pickRandomEntry', () => {
  const pool = [{ id: 'A' }, { id: 'B' }, { id: 'C' }];

  it('excludeId で指定した現在表示中の記事を除外して選ぶ', () => {
    for (let r = 0; r < 1; r += 0.15) {
      const picked = pickRandomEntry(pool, 'B', () => r);
      expect(picked?.id).not.toBe('B');
    }
  });

  it('候補が 1 件のみの場合はその項目を返す', () => {
    expect(pickRandomEntry([{ id: 'ONLY' }], 'ONLY')?.id).toBe('ONLY');
    expect(pickRandomEntry([])).toBeNull();
  });
});

describe('buildDailyEntryItems', () => {
  it('draft と極端に短い記事を除外し、関連項目・被リンク・コメント数・加筆ヒントを抽出する', () => {
    const publishedMain = makeWikiEntry({
      id: '迷宮管理者',
      reading: 'めいきゅうかんりしゃ',
      category: '人物',
      world: ['dungeon-pedia', 'danmas-game'],
      synonyms: ['ダンジョンマスター'],
      body: [
        '# 迷宮管理者',
        '',
        '## 概要',
        '迷宮の維持と運営を担う|存在《そんざい》。[[ダンジョンコア]]と深く結びついている。未作成の[[架空の装置]]にも関わる。',
        '',
        '## 閲覧者コメント',
        '- 現場だと一番怖い相手。 — テスト閲覧者',
        '- 待遇は悪くないらしい。 — 別の閲覧者',
      ].join('\n'),
      backlinks: [
        { id: 'ダンジョンコア', lemma: 'ダンジョンコア', reading: 'だんじょんこあ', category: 'アイテム' },
      ],
    });
    const coreEntry = makeWikiEntry({
      id: 'ダンジョンコア',
      reading: 'だんじょんこあ',
      category: 'アイテム',
    });
    const draftEntry = makeWikiEntry({
      id: '下書き項目',
      status: 'draft',
    });
    const shortEntry = makeWikiEntry({
      id: '極短項目',
      body: '# 極短項目\n\n## 概要\n短い。',
    });

    const entries = [publishedMain, coreEntry, draftEntry, shortEntry];
    const publishedIds = new Set(['迷宮管理者', 'ダンジョンコア', '極短項目']);
    const worldEntryMap = new Map([
      [
        'dungeon-pedia' as const,
        { id: 'ダンジョン辞典の世界', lemma: 'ダンジョン辞典の世界', reading: '', category: '世界観' as const },
      ],
    ]);

    const items = buildDailyEntryItems(entries, publishedIds, worldEntryMap);
    expect(items.map((i) => i.id)).toEqual(['迷宮管理者', 'ダンジョンコア']);

    const main = items[0];
    expect(main.excerpt).toContain('迷宮の維持と運営を担う存在。');
    expect(main.worlds).toEqual([
      { id: 'dungeon-pedia', label: 'ダンジョン辞典', entryId: 'ダンジョン辞典の世界' },
      { id: 'danmas-game', label: 'ダンマスゲーム' },
    ]);
    expect(main.relatedLinks).toEqual([{ id: 'ダンジョンコア', lemma: 'ダンジョンコア' }]);
    expect(main.backlinks).toEqual([{ id: 'ダンジョンコア', lemma: 'ダンジョンコア' }]);
    expect(main.backlinkCount).toBe(1);
    expect(main.commentCount).toBe(2);
    // 人物で profile 未整備のためヒントが出る（コメントはあるのでコメント未付与は出ない）
    expect(main.hints).toEqual(['プロフィール未整備']);

    // ダンジョンコアはコメント 0 件なのでコメント未付与ヒントが出る
    expect(items[1].hints).toEqual(['閲覧者コメント未付与']);
  });

  it('extractDailyExcerpt / countEntryComments が正常に動作する', () => {
    const entry = makeWikiEntry({
      id: 'テスト',
      body: '## 概要\n一文目です。二文目です。三文目です。四文目です。\n\n## 閲覧者コメント\n- コメント1\n',
    });
    expect(extractDailyExcerpt(entry, 3, 180)).toBe('一文目です。二文目です。三文目です。');
    expect(countEntryComments(entry.body)).toBe(1);
  });
});
