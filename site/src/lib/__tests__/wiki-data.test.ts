import { describe, expect, it } from 'vitest';
import {
  buildWikiIndex,
  collectSynonymRedirects,
  formatSourceDisplayUrl,
  type RawWikiEntry,
} from '../wiki-data.js';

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

  it('書誌情報付き出典（title / author / year / url）を resolvedWorks へ整形解決できる（Issue #426）', () => {
    const data = buildWikiIndex(dummyWiki, [
      makeEntry({
        id: '味噌',
        lemma: '味噌',
        reading: 'みそ',
        sources: [
          {
            title: '米こうじ味噌の製法',
            author: '農林水産省',
            year: '2024',
            url: 'https://www.maff.go.jp/example',
          },
          {
            title: '広辞苑 第七版',
            author: '新村出 編',
            year: '2018',
          },
        ],
      }),
    ]);

    expect(data.entries[0]?.resolvedWorks).toEqual([
      {
        workEntry: null,
        url: 'https://www.maff.go.jp/example',
        label: '農林水産省 『米こうじ味噌の製法』（2024）',
        title: '米こうじ味噌の製法',
        author: '農林水産省',
        year: '2024',
      },
      {
        workEntry: null,
        url: undefined,
        label: '新村出 編 『広辞苑 第七版』（2018）',
        title: '広辞苑 第七版',
        author: '新村出 編',
        year: '2018',
      },
    ]);
  });

  it('出典ラベル決定のフォールバック（作品記事 → 書誌情報 → work 文字列 → カクヨム → 参考文献）と URL 整形が正しく動作する（Issue #437）', () => {
    const data = buildWikiIndex(dummyWiki, [
      makeEntry({
        id: '自作小説A',
        lemma: '自作小説A',
        reading: 'じさくしょうせつえー',
        category: '作品',
        sources: [{ url: 'https://kakuyomu.jp/works/1234567890' }],
      }),
      makeEntry({
        id: 'ビーフン',
        lemma: 'ビーフン',
        reading: 'びーふん',
        sources: [
          {
            work: '自作小説A',
          },
          {
            work: 'ケンミン食品「タイの焼ビーフン工場見学」',
            url: 'https://www.kenmin.co.jp/community/factorytour/',
          },
          {
            url: 'https://kakuyomu.jp/works/9999999999',
          },
          {
            url: 'https://dl.ndl.go.jp/info:ndljp/pid/12345',
          },
        ],
      }),
    ]);

    const bifun = data.entries.find((e) => e.frontmatter.id === 'ビーフン');
    expect(bifun?.resolvedWorks.map((w) => ({ label: w.label, hasWorkEntry: Boolean(w.workEntry), url: w.url }))).toEqual([
      {
        label: '自作小説A',
        hasWorkEntry: true,
        url: 'https://kakuyomu.jp/works/1234567890',
      },
      {
        label: 'ケンミン食品「タイの焼ビーフン工場見学」',
        hasWorkEntry: false,
        url: 'https://www.kenmin.co.jp/community/factorytour/',
      },
      {
        label: 'カクヨム公開作品',
        hasWorkEntry: false,
        url: 'https://kakuyomu.jp/works/9999999999',
      },
      {
        label: '参考文献',
        hasWorkEntry: false,
        url: 'https://dl.ndl.go.jp/info:ndljp/pid/12345',
      },
    ]);

    expect(formatSourceDisplayUrl('https://www.kenmin.co.jp/community/factorytour/')).toBe(
      'www.kenmin.co.jp/community/factorytour',
    );
    expect(formatSourceDisplayUrl('https://kakuyomu.jp/works/16817330668565954549')).toBe(
      'kakuyomu.jp/works/16817330668565954549',
    );
    expect(formatSourceDisplayUrl('https://example.org/')).toBe('example.org');

    // Wikipedia 等の日本語 URL をデコードして表示できる（Issue #438）
    expect(
      formatSourceDisplayUrl('https://ja.wikipedia.org/wiki/%E3%83%93%E3%83%BC%E3%83%95%E3%83%B3'),
    ).toBe('ja.wikipedia.org/wiki/ビーフン');
    expect(
      formatSourceDisplayUrl(
        'https://ja.wikipedia.org/wiki/%E3%83%93%E3%83%BC%E3%83%95%E3%83%B3#%E6%AD%B4%E5%8F%B2',
      ),
    ).toBe('ja.wikipedia.org/wiki/ビーフン#歴史');

    // 不正なパーセントエンコードを含んでいても例外で落ちず安全にフォールバックする
    expect(formatSourceDisplayUrl('https://example.org/path/%E3%83/invalid%ZZ')).toBe(
      'example.org/path/%E3%83/invalid%ZZ',
    );
  });
});
