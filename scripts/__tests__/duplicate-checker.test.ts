import { describe, expect, it } from 'vitest';
import type { NameRecord } from '../../schema/name.js';
import type { LoadedEntry } from '../lib/content-loader.js';
import { checkEntryDuplicates, checkNameDuplicates } from '../lib/duplicate-checker.js';

function makeEntry(partial: {
  id: string;
  lemma?: string;
  reading?: string;
  ruby?: string | string[];
  category?: LoadedEntry['frontmatter']['category'];
  synonyms?: string[];
}): LoadedEntry {
  return {
    fileName: `${partial.id}.md`,
    filePath: `/tmp/${partial.id}.md`,
    frontmatter: {
      id: partial.id,
      lemma: partial.lemma ?? partial.id,
      reading: partial.reading ?? '',
      ...(partial.ruby !== undefined ? { ruby: partial.ruby } : {}),
      category: partial.category ?? '概念',
      tags: [],
      synonyms: partial.synonyms ?? [],
      antonyms: [],
      status: 'published',
      sources: [],
      updated_at: '2026-12-12',
    },
    body: '',
    raw: '',
    references: { links: [], images: [] },
  };
}

describe('scripts/lib/duplicate-checker', () => {
  it('同カテゴリ内の reading 重複と synonyms⇔別記事 lemma 衝突を警告する', () => {
    const entries: LoadedEntry[] = [
      makeEntry({
        id: 'ダンジョンコア',
        reading: 'だんじょんこあ',
        category: '概念',
        synonyms: ['迷宮核'],
      }),
      makeEntry({
        id: '迷宮核',
        reading: 'めいきゅうかく',
        category: '概念',
      }),
      makeEntry({
        id: '迷宮中核',
        reading: 'だんじょんこあ',
        category: '概念',
      }),
    ];

    const warnings = checkEntryDuplicates(entries);
    expect(warnings).toHaveLength(2);
    expect(warnings.some((w) => w.includes('reading "だんじょんこあ"'))).toBe(true);
    expect(warnings.some((w) => w.includes('synonym "迷宮核"'))).toBe(true);
  });

  it('synonyms への自己参照と自分の reading の混入を警告する', () => {
    const entries: LoadedEntry[] = [
      makeEntry({
        id: '魔素',
        reading: 'エーテル',
        synonyms: ['魔素', 'えーてる', '魔力'],
      }),
    ];

    const warnings = checkEntryDuplicates(entries);
    expect(warnings).toHaveLength(2);
    expect(warnings.some((w) => w.includes('synonym "魔素" が自分自身'))).toBe(true);
    expect(warnings.some((w) => w.includes('synonym "えーてる" が自分の reading'))).toBe(true);
  });

  it('ruby 配列の先頭（主読み）で重複検査し、2番目以降の別読みは synonyms 併記を許容する', () => {
    const entries: LoadedEntry[] = [
      makeEntry({
        id: '魔物氾濫',
        ruby: ['まものはんらん', 'スタンピード', 'オーバーフロー'],
        synonyms: ['スタンピード'],
      }),
    ];
    expect(checkEntryDuplicates(entries)).toEqual([]);
  });

  it('名前データの同種別内 text 重複と reading + kind 重複を警告する', () => {
    const records: NameRecord[] = [
      {
        id: 'sn-001',
        kind: 'surname',
        text: '真神',
        reading: 'まがみ',
        culture: 'ja-modern',
        tags: ['創作'],
        note: '',
        status: 'published',
      },
      {
        id: 'sn-002',
        kind: 'surname',
        text: '真神',
        reading: 'しんかみ',
        culture: 'ja-modern',
        tags: ['創作'],
        note: '',
        status: 'published',
      },
      {
        id: 'sn-003',
        kind: 'surname',
        text: '魔神',
        reading: 'まがみ',
        culture: 'ja-modern',
        tags: ['創作'],
        note: '',
        status: 'published',
      },
    ];

    const warnings = checkNameDuplicates(records);
    expect(warnings).toHaveLength(2);
    expect(warnings.some((w) => w.includes('text "真神"'))).toBe(true);
    expect(warnings.some((w) => w.includes('reading "まがみ"'))).toBe(true);
  });
});
