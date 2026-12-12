import { describe, expect, it } from 'vitest';
import { buildWikiIndex, collectSynonymRedirects, type RawWikiEntry } from '../wiki-data.js';

const dummyWiki = {
  title: 'ShinLapedia（万象言海）',
  subtitle: '',
  description: 'テスト用 Wiki',
  author: { name: '水城みつは', description: '' },
  editors: [],
  base_path: '/ShinLapedia/',
};

function makeEntry(overrides: Partial<RawWikiEntry['frontmatter']> & { id: string; lemma: string }, body = ''): RawWikiEntry {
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
  };
}

describe('site/src/lib/wiki-data', () => {
  it('draft 記事を公開一覧・被リンクから完全除外し、読み順前後ナビと被リンクを構築する', () => {
    const data = buildWikiIndex(dummyWiki, [
      makeEntry({ id: '迷宮核', lemma: '迷宮核', reading: 'めいきゅうかく' }, '[[ダンジョンコア]] を参照。'),
      makeEntry(
        { id: 'ダンジョンコア', lemma: 'ダンジョンコア', reading: 'だんじょんこあ', synonyms: ['迷宮核'] },
        '[迷宮](迷宮.md) の中心。[[下書き記事]] へのリンク。',
      ),
      makeEntry({ id: '下書き記事', lemma: '下書き記事', reading: 'したがききじ', status: 'draft' }, '[[ダンジョンコア]]'),
    ]);

    // 公開は 2 件のみ、読み順（だんじょんこあ -> めいきゅうかく）
    expect(data.entries.map((e) => e.frontmatter.id)).toEqual(['ダンジョンコア', '迷宮核']);
    expect(data.publishedIds.has('下書き記事')).toBe(false);

    const [core, nucleus] = data.entries;
    // ダンジョンコアへの被リンクは公開済みの「迷宮核」のみ（下書き記事は除外）
    expect(core.backlinks.map((b) => b.id)).toEqual(['迷宮核']);
    expect(core.prevEntry).toBeNull();
    expect(core.nextEntry?.id).toBe('迷宮核');

    // 迷宮核への被リンクは synonyms 経由の「ダンジョンコア」
    expect(nucleus.backlinks.map((b) => b.id)).toEqual(['ダンジョンコア']);
    expect(nucleus.prevEntry?.id).toBe('ダンジョンコア');
    expect(nucleus.nextEntry).toBeNull();

    // 未作成（および draft 対象）リンクが missingLinks に集計される
    expect(data.missingLinks.map((m) => m.target)).toEqual(['下書き記事', '迷宮']);
  });

  it('collectSynonymRedirects は既存記事 ID と衝突する synonym を除外し、安全な別名のみリダイレクト対象にする', () => {
    const data = buildWikiIndex(dummyWiki, [
      makeEntry({ id: '迷宮核', lemma: '迷宮核', reading: 'めいきゅうかく' }),
      makeEntry({
        id: 'ダンジョンコア',
        lemma: 'ダンジョンコア',
        reading: 'だんじょんこあ',
        synonyms: ['迷宮核', '迷宮の核', '不正/スラッシュ'],
      }),
    ]);

    const redirects = collectSynonymRedirects(data.entries, data.publishedIds);
    expect(redirects).toEqual([
      {
        synonymSlug: '迷宮の核',
        targetId: 'ダンジョンコア',
        targetLemma: 'ダンジョンコア',
      },
    ]);
  });
});
