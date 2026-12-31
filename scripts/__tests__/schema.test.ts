import { describe, expect, it } from 'vitest';
import {
  ENTRY_AUTHOR_LABELS,
  entryFrontmatterSchema,
  getAllEntryAuthors,
  getAltReadings,
  getEntryAuthor,
  getEntryContributors,
  getEntryRubies,
  getEntrySources,
  getEntryUpdatedAt,
  getPrimaryEntryRuby,
  getPrimaryReading,
  getResolvedLexicalTags,
  isAiSource,
  normalizeEntryId,
  renderRubyNotationHtml,
  validateRubyNotationBaseTexts,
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

  it('先頭見出しのルビ記法と frontmatter ruby のルビ記法を統合・優先解決し、本文途中は無視する（Issue #419）', () => {
    // 1. frontmatter の ruby 未定義でも先頭見出しのルビ記法で読み・HTML 表示が成立する
    const headingOnly = entryFrontmatterSchema.parse({
      id: '藤野京',
      lemma: '藤野京',
      category: '人物',
      status: 'published',
      generated: { by: 'genja', at: '2026-12-29T08:00:00+09:00' },
    });
    const headingBody = '# |藤野《ふじの》|京《きょう》\n\n## 概要\nテスト本文。';
    const primary = getPrimaryEntryRuby(headingOnly, headingBody);
    expect(primary?.isRubyNotation).toBe(true);
    expect(primary?.source).toBe('heading');
    expect(primary?.reading).toBe('ふじのきょう');
    expect(renderRubyNotationHtml(primary!.raw)).toBe(
      '<ruby>藤野<rt>ふじの</rt></ruby><ruby>京<rt>きょう</rt></ruby>',
    );
    expect(getPrimaryReading(headingOnly, headingBody)).toBe('ふじのきょう');
    expect(getAltReadings(headingOnly, headingBody)).toEqual([]);

    // 2. 見出しルビと frontmatter ruby が共存する場合は見出し優先＋同読み重複除去＋別読み保持
    const both = entryFrontmatterSchema.parse({
      id: '藤野京',
      lemma: '藤野京',
      ruby: ['ふじのきょう', 'ケイ'],
      category: '人物',
      status: 'published',
      generated: { by: 'genja', at: '2026-12-29T08:00:00+09:00' },
    });
    expect(getPrimaryEntryRuby(both, headingBody)?.isRubyNotation).toBe(true);
    expect(getPrimaryReading(both, headingBody)).toBe('ふじのきょう');
    expect(getAltReadings(both, headingBody)).toEqual(['ケイ']);

    // 3. frontmatter の ruby にルビ記法を書いた場合も漢字別ルビ表示・プレーン読み抽出できる
    const fmNotation = entryFrontmatterSchema.parse({
      id: '探索者',
      lemma: '探索者',
      ruby: ['探索者《シーカー》', 'たんさくしゃ'],
      category: '概念',
      status: 'published',
      generated: { by: 'genja', at: '2026-12-29T08:00:00+09:00' },
    });
    expect(getPrimaryEntryRuby(fmNotation)?.isRubyNotation).toBe(true);
    expect(getPrimaryReading(fmNotation)).toBe('シーカー');
    expect(getAltReadings(fmNotation)).toEqual(['たんさくしゃ']);

    // 4. 本文途中のルビ記法・H2 以降は一切拾わない
    const bodyMidOnly = '# 藤野京\n\n## |概要《がいよう》\n本文中の|探索者《シーカー》。';
    expect(getPrimaryEntryRuby(headingOnly, bodyMidOnly)).toBeNull();
    expect(getPrimaryReading(headingOnly, bodyMidOnly)).toBe('');

    // 5. 部分ルビ（カナ混在）でもルビ以外の文字を落とさずプレーン読みを抽出する
    const partialBody = '# |王立《おうりつ》エルディア|魔導学園《まどうがくえん》\n\n## 概要\n学園。';
    expect(getPrimaryReading(headingOnly, partialBody)).toBe('おうりつエルディアまどうがくえん');
  });

  it('validateRubyNotationBaseTexts はルビ記法の親文字と題名の不一致をエラー検出し、素の読みや作品タイトルルビは許容する（Issue #419）', () => {
    const baseFm = entryFrontmatterSchema.parse({
      id: '藤野京',
      lemma: '藤野京',
      ruby: 'ふじのきょう',
      category: '人物',
      status: 'published',
      generated: { by: 'genja', at: '2026-12-29T08:00:00+09:00' },
    });

    // 親文字一致＋素の読み → エラーなし
    expect(validateRubyNotationBaseTexts(baseFm, '# |藤野《ふじの》|京《きょう》')).toEqual([]);

    // 見出しの親文字不一致 → エラー
    const headingMismatch = validateRubyNotationBaseTexts(baseFm, '# |藤野《ふじの》|今日《きょう》');
    expect(headingMismatch).toHaveLength(1);
    expect(headingMismatch[0]).toContain('一致しません');

    // frontmatter ruby の親文字不一致 → エラー
    const fmMismatch = entryFrontmatterSchema.parse({
      ...baseFm,
      ruby: '|藤野《ふじの》|今日《きょう》',
    });
    expect(validateRubyNotationBaseTexts(fmMismatch)).toHaveLength(1);

    // 作品タイトル自体にルビ記法を含む場合も stripRuby(lemma) 同士で一致するためエラーなし
    const workFm = entryFrontmatterSchema.parse({
      id: '中途半端な魔法《マジック》は手品《トリック》と区別がつかない',
      lemma: '中途半端な魔法《マジック》は手品《トリック》と区別がつかない',
      reading: 'ちゅうとはんぱなまほうまじっくはてじなとりっくとくべつがつかない',
      category: '作品',
      status: 'published',
      generated: { by: 'genja', at: '2026-12-29T08:00:00+09:00' },
    });
    expect(
      validateRubyNotationBaseTexts(
        workFm,
        '# 中途半端な魔法《マジック》は手品《トリック》と区別がつかない',
      ),
    ).toEqual([]);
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

  it('generated.by / author に merlin（メルリン）を指定してパースできる（Issue #424）', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: 'テスト記事',
      lemma: 'テスト記事',
      ruby: 'てすときじ',
      category: '概念',
      status: 'published',
      generated: { by: 'merlin', at: '2026-12-31T08:00:00+09:00' },
    });
    expect(getEntryAuthor(parsed)).toBe('merlin');
    expect(ENTRY_AUTHOR_LABELS.merlin).toBe('メルリン');
  });

  it('contributors（編集協力者）と OKF verified をパースし、主著者重複を除去して取得できる', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: '共同記事',
      lemma: '共同記事',
      ruby: 'きょうどうきじ',
      category: '概念',
      status: 'published',
      generated: { by: 'nekono-wanta', at: '2026-12-31T08:30:00+09:00' },
      contributors: ['nekono-wanta', 'merlin', 'genja', 'merlin'],
      verified: { by: 'genja', at: '2026-12-31T08:35:00+09:00' },
    });
    expect(getEntryAuthor(parsed)).toBe('nekono-wanta');
    expect(getEntryContributors(parsed)).toEqual(['merlin', 'genja']);
    expect(getAllEntryAuthors(parsed)).toEqual(['nekono-wanta', 'merlin', 'genja']);
    expect(parsed.verified?.by).toBe('genja');
  });

  it('lexical 任意ネスト（品詞・語種）・カテゴリー固有名詞自動判定・書誌出典をパースできる（Issue #426）', () => {
    const withLexical = entryFrontmatterSchema.parse({
      id: '魔導具',
      lemma: '魔導具',
      ruby: 'まどうぐ',
      category: '道具・アイテム',
      lexical: {
        part_of_speech: '名詞',
        etymology_type: '混種語',
      },
      sources: [
        {
          title: '広辞苑 第七版',
          author: '新村出 編',
          year: 2018,
        },
      ],
      status: 'published',
      generated: { by: 'merlin', at: '2026-12-31T09:50:00+09:00' },
    });
    expect(getResolvedLexicalTags(withLexical)).toEqual(['名詞', '混種語']);
    expect(withLexical.sources[0]).toMatchObject({
      title: '広辞苑 第七版',
      author: '新村出 編',
      year: '2018',
    });

    // 人物・地名・組織・作品・世界観は lexical 未指定でも固有名詞ラベルを自動判定する
    const personAuto = entryFrontmatterSchema.parse({
      id: '猫乃王',
      lemma: '猫乃王',
      category: '人物',
      status: 'published',
      generated: { by: 'merlin', at: '2026-12-31T09:50:00+09:00' },
    });
    expect(getResolvedLexicalTags(personAuto)).toEqual(['固有名詞・人名']);

    // lexical.part_of_speech が明示されていればカテゴリー自動判定より優先する
    const personOverride = entryFrontmatterSchema.parse({
      id: '猫乃王',
      lemma: '猫乃王',
      category: '人物',
      lexical: { part_of_speech: '名詞', etymology_type: '造語' },
      status: 'published',
      generated: { by: 'merlin', at: '2026-12-31T09:50:00+09:00' },
    });
    expect(getResolvedLexicalTags(personOverride)).toEqual(['名詞', '造語']);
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

  it('generated.by / author に merlin（メルリン）を指定してパースできる（Issue #424）', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: 'テスト記事',
      lemma: 'テスト記事',
      ruby: 'てすときじ',
      category: '概念',
      status: 'published',
      generated: { by: 'merlin', at: '2026-12-31T08:00:00+09:00' },
    });
    expect(getEntryAuthor(parsed)).toBe('merlin');
    expect(ENTRY_AUTHOR_LABELS.merlin).toBe('メルリン');
  });

  it('contributors（編集協力者）と OKF verified をパースし、主著者重複を除去して取得できる', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: '共同記事',
      lemma: '共同記事',
      ruby: 'きょうどうきじ',
      category: '概念',
      status: 'published',
      generated: { by: 'nekono-wanta', at: '2026-12-31T08:30:00+09:00' },
      contributors: ['nekono-wanta', 'merlin', 'genja', 'merlin'],
      verified: { by: 'genja', at: '2026-12-31T08:35:00+09:00' },
    });
    expect(getEntryAuthor(parsed)).toBe('nekono-wanta');
    expect(getEntryContributors(parsed)).toEqual(['merlin', 'genja']);
    expect(getAllEntryAuthors(parsed)).toEqual(['nekono-wanta', 'merlin', 'genja']);
    expect(parsed.verified?.by).toBe('genja');
  });

  it('lexical 任意ネスト（品詞・語種）・カテゴリー固有名詞自動判定・書誌出典をパースできる（Issue #426）', () => {
    const withLexical = entryFrontmatterSchema.parse({
      id: '魔導具',
      lemma: '魔導具',
      ruby: 'まどうぐ',
      category: '道具・アイテム',
      lexical: {
        part_of_speech: '名詞',
        etymology_type: '混種語',
      },
      sources: [
        {
          title: '広辞苑 第七版',
          author: '新村出 編',
          year: 2018,
        },
      ],
      status: 'published',
      generated: { by: 'merlin', at: '2026-12-31T09:50:00+09:00' },
    });
    expect(getResolvedLexicalTags(withLexical)).toEqual(['名詞', '混種語']);
    expect(withLexical.sources[0]).toMatchObject({
      title: '広辞苑 第七版',
      author: '新村出 編',
      year: '2018',
    });

    // 人物・地名・組織・作品・世界観は lexical 未指定でも固有名詞ラベルを自動判定する
    const personAuto = entryFrontmatterSchema.parse({
      id: '猫乃王',
      lemma: '猫乃王',
      category: '人物',
      status: 'published',
      generated: { by: 'merlin', at: '2026-12-31T09:50:00+09:00' },
    });
    expect(getResolvedLexicalTags(personAuto)).toEqual(['固有名詞・人名']);

    // lexical.part_of_speech が明示されていればカテゴリー自動判定より優先する
    const personOverride = entryFrontmatterSchema.parse({
      id: '猫乃王',
      lemma: '猫乃王',
      category: '人物',
      lexical: { part_of_speech: '名詞', etymology_type: '造語' },
      status: 'published',
      generated: { by: 'merlin', at: '2026-12-31T09:50:00+09:00' },
    });
    expect(getResolvedLexicalTags(personOverride)).toEqual(['名詞', '造語']);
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
