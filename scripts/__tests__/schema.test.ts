import { describe, expect, it } from 'vitest';
import {
  entryFrontmatterSchema,
  getAltReadings,
  getEntryAuthor,
  getEntryRubies,
  getEntrySources,
  getEntryUpdatedAt,
  getPrimaryReading,
  isAiSource,
  normalizeEntryId,
} from '../../schema/entry.js';
import { wikiConfigSchema } from '../../schema/wiki.js';

describe('schema/entry', () => {
  it('推奨タグ以外のタグ（所属組織名等）も許容する', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: 'テスト',
      lemma: 'テスト',
      category: '人物',
      tags: ['人名', '夢ノ宮探索者育成高校'],
      status: 'published',
      generated: { by: 'genja', at: '2026-12-14T20:00:00+09:00' },
    });
    expect(parsed.tags).toEqual(['人名', '夢ノ宮探索者育成高校']);
  });

  it('ruby（単一・配列）と互換フィールド reading を統合して代表読み・別読みを取得できる', () => {
    const multiRuby = entryFrontmatterSchema.parse({
      id: '魔物氾濫',
      lemma: '魔物氾濫',
      ruby: ['まものはんらん', 'スタンピード', 'オーバーフロー'],
      category: '現象・出来事',
      status: 'published',
      generated: { by: 'genja', at: '2026-12-21T19:00:00+09:00' },
    });
    expect(getEntryRubies(multiRuby)).toEqual(['まものはんらん', 'スタンピード', 'オーバーフロー']);
    expect(getPrimaryReading(multiRuby)).toBe('まものはんらん');
    expect(getAltReadings(multiRuby)).toEqual(['スタンピード', 'オーバーフロー']);

    const singleRuby = entryFrontmatterSchema.parse({
      id: '探索者',
      lemma: '探索者',
      ruby: 'シーカー',
      category: '概念',
      status: 'published',
      generated: { by: 'genja', at: '2026-12-21T19:00:00+09:00' },
    });
    expect(getPrimaryReading(singleRuby)).toBe('シーカー');
    expect(getAltReadings(singleRuby)).toEqual([]);

    const legacyPlusRuby = entryFrontmatterSchema.parse({
      id: '迷宮氾濫',
      lemma: '迷宮氾濫',
      reading: 'めいきゅうはんらん',
      ruby: ['スタンピード', 'めいきゅうはんらん', 'オーバーフロー'],
      category: '概念',
      status: 'published',
      updated_at: '2026-12-12',
    });
    expect(getEntryRubies(legacyPlusRuby)).toEqual([
      'めいきゅうはんらん',
      'スタンピード',
      'オーバーフロー',
    ]);
    expect(getPrimaryReading(legacyPlusRuby)).toBe('めいきゅうはんらん');
    expect(getAltReadings(legacyPlusRuby)).toEqual(['スタンピード', 'オーバーフロー']);

    expect(() =>
      entryFrontmatterSchema.parse({
        id: '空ルビ',
        lemma: '空ルビ',
        ruby: [''],
        category: '概念',
        status: 'published',
        generated: { by: 'genja', at: '2026-12-21T19:00:00+09:00' },
      }),
    ).toThrow();
  });

  it('generated {by, at} のみでパースでき、generated 優先で読み取る', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: 'テスト',
      lemma: 'テスト',
      category: '概念',
      status: 'published',
      generated: { by: 'genja', at: '2026-12-13T11:20:00+09:00' },
    });
    expect(getEntryAuthor(parsed)).toBe('genja');
    expect(getEntryUpdatedAt(parsed)).toBe('2026-12-13T11:20:00+09:00');
  });

  it('generated と旧書式が両方ある場合は generated を優先する', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: 'テスト',
      lemma: 'テスト',
      category: '概念',
      status: 'published',
      author: 'nekono-wanta',
      updated_at: '2026-12-09',
      generated: { by: 'genja', at: '2026-12-13T11:20:00+09:00' },
    });
    expect(getEntryAuthor(parsed)).toBe('genja');
    expect(getEntryUpdatedAt(parsed)).toBe('2026-12-13T11:20:00+09:00');
  });

  it('generated.at も updated_at も無い場合は拒否する', () => {
    expect(() =>
      entryFrontmatterSchema.parse({
        id: 'テスト',
        lemma: 'テスト',
        category: '概念',
        status: 'published',
      }),
    ).toThrow();
  });

  it('日本語 ID・取り込み出典の正常な frontmatter をパースできる', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: 'ダンジョンコア',
      lemma: 'ダンジョンコア',
      reading: 'だんじょんこあ',
      category: '概念',
      tags: ['ダンジョン'],
      synonyms: ['迷宮核'],
      antonyms: [],
      status: 'published',
      source: {
        repo: 'Novel-DungeonPedia',
        path: '00_ダンジョン辞典/ダンジョンコア.md',
      },
      updated_at: '2026-12-09',
    });

    expect(parsed.id).toBe('ダンジョンコア');
    expect(isAiSource(parsed.source)).toBe(false);
  });

  it('AI 生成出典と YAML Date オブジェクトの updated_at を受け付ける', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: '迷宮核',
      lemma: '迷宮核',
      category: '概念',
      status: 'draft',
      source: {
        generator: 'antigravity',
        model: 'gemini-2.5-pro',
        prompt_version: 'v1',
      },
      updated_at: new Date('2026-12-09T00:00:00Z'),
    });

    expect(parsed.updated_at).toBe('2026-12-09');
    expect(isAiSource(parsed.source)).toBe(true);
  });

  it('NFD（濁点分解）の id や禁止文字を含む id を拒否する', () => {
    const nfd = 'ダンジョン'.normalize('NFD');
    expect(() =>
      entryFrontmatterSchema.parse({
        id: nfd,
        lemma: 'ダンジョン',
        category: '地名',
        status: 'published',
        updated_at: '2026-12-09',
      }),
    ).toThrow();

    expect(() =>
      entryFrontmatterSchema.parse({
        id: '迷宮/第一',
        lemma: '迷宮/第一',
        category: '地名',
        status: 'published',
        updated_at: '2026-12-09',
      }),
    ).toThrow();
  });

  it('統制外カテゴリを拒否する', () => {
    expect(() =>
      entryFrontmatterSchema.parse({
        id: 'テスト',
        lemma: 'テスト',
        category: '未定義カテゴリ',
        status: 'draft',
        updated_at: '2026-12-09',
      }),
    ).toThrow();
  });

  it('normalizeEntryId が NFC 正規化と複数の禁止文字置換を行う', () => {
    expect(normalizeEntryId(' 迷宮/コア:第1 '.normalize('NFD'))).toBe('迷宮-コア-第1');
  });

  it('作品カテゴリと複数出典（sources）を受け付け、getEntrySources で統一取得できる', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: '魔法',
      lemma: '魔法',
      category: '作品',
      status: 'published',
      sources: [
        { work: 'ダンジョン辞典（作品）', url: 'https://kakuyomu.jp/users/mituha/works' },
        { work: '僕は「鑑定」が使いたい（仮）', repo: 'Novel-HelloWorld' },
      ],
      updated_at: '2026-12-10',
    });

    expect(getEntrySources(parsed)).toHaveLength(2);
  });

  it('統制 author 値を受け付け、不正な author 値を拒否する', () => {
    const ok = entryFrontmatterSchema.parse({
      id: 'テスト記事',
      lemma: 'テスト記事',
      category: '概念',
      status: 'published',
      author: 'genja',
      updated_at: '2026-12-12',
    });
    expect(ok.author).toBe('genja');

    expect(() =>
      entryFrontmatterSchema.parse({
        id: 'テスト記事',
        lemma: 'テスト記事',
        category: '概念',
        status: 'published',
        author: 'unknown-author',
        updated_at: '2026-12-12',
      }),
    ).toThrow();
  });

  it('world は単一統制値または重複のない統制値配列を受け付け、空配列・重複・不正値を拒否する', () => {
    const single = entryFrontmatterSchema.parse({
      id: '迷宮',
      lemma: '迷宮',
      category: '世界観',
      status: 'published',
      world: 'dungeon-pedia',
      updated_at: '2026-12-12',
    });
    expect(single.world).toBe('dungeon-pedia');

    const multi = entryFrontmatterSchema.parse({
      id: '迷宮管理者',
      lemma: '迷宮管理者',
      category: '概念',
      status: 'published',
      world: ['dungeon-pedia', 'danmas-game'],
      updated_at: '2026-12-12',
    });
    expect(multi.world).toEqual(['dungeon-pedia', 'danmas-game']);

    expect(() =>
      entryFrontmatterSchema.parse({
        id: '空配列',
        lemma: '空配列',
        category: '概念',
        status: 'published',
        world: [],
        updated_at: '2026-12-12',
      }),
    ).toThrow();

    expect(() =>
      entryFrontmatterSchema.parse({
        id: '重複配列',
        lemma: '重複配列',
        category: '概念',
        status: 'published',
        world: ['dungeon-pedia', 'dungeon-pedia'],
        updated_at: '2026-12-12',
      }),
    ).toThrow();

    expect(() =>
      entryFrontmatterSchema.parse({
        id: '不正ID',
        lemma: '不正ID',
        category: '概念',
        status: 'published',
        world: ['dungeon-pedia', 'no-such-world'],
        updated_at: '2026-12-12',
      }),
    ).toThrow();
  });
});

describe('schema/wiki', () => {
  it('有効な wiki.yaml をパースできる', () => {
    const parsed = wikiConfigSchema.parse({
      title: 'ShinLapedia（万象言海）',
      description: '小説執筆のための設定辞典',
      author: { name: '水城みつは' },
      base_path: '/ShinLapedia/',
    });
    expect(parsed.base_path).toBe('/ShinLapedia/');
  });

  it('前後スラッシュのない base_path を拒否する', () => {
    expect(() =>
      wikiConfigSchema.parse({
        title: 'ShinLapedia',
        description: '説明',
        author: { name: '水城みつは' },
        base_path: 'shinlapedia',
      }),
    ).toThrow();
  });
});
