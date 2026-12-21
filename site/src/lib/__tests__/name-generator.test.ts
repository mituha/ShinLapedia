import { describe, expect, it } from 'vitest';
import {
  composePlace,
  filterPlaces,
  findMatchingWikiId,
  findMatchingWikiIdsForPerson,
  formatPersonCopyText,
  formatSingleCopyText,
  generateComposedPlace,
  generatePerson,
  generatePlace,
  generatePlaceBatch,
  getAvailableAffixOptions,
  isStemCompatibleWithAffix,
  makeAffixKey,
  searchNameRecords,
} from '../name-generator.js';
import type { NameDataset } from '../name-data.js';

const mockDataset: Pick<NameDataset, 'surnames' | 'givenNames' | 'places'> = {
  surnames: [
    {
      id: 'sn-001',
      kind: 'surname',
      text: '彼津野',
      reading: 'かづの',
      culture: 'ja-modern',
      tags: ['古風', '自然'],
      note: '旧家向け',
      status: 'published',
    },
    {
      id: 'sn-002',
      kind: 'surname',
      text: '蒼井',
      reading: 'あおい',
      culture: 'ja-modern',
      tags: ['現代的'],
      note: '爽やか',
      status: 'published',
    },
    {
      id: 'sn-105',
      kind: 'surname',
      text: 'クレスト',
      reading: 'くれすと',
      culture: 'fantasy-western',
      tags: ['騎士・武人'],
      note: '騎士家系',
      status: 'published',
    },
  ],
  givenNames: [
    {
      id: 'gn-001',
      kind: 'given_name',
      text: '蒼真',
      reading: 'そうま',
      culture: 'ja-modern',
      gender: 'male',
      tags: ['現代的'],
      note: '',
      status: 'published',
    },
    {
      id: 'gn-002',
      kind: 'given_name',
      text: '凛',
      reading: 'りん',
      culture: 'ja-modern',
      gender: 'female',
      tags: ['凛々しい'],
      note: '',
      status: 'published',
    },
    {
      id: 'gn-124',
      kind: 'given_name',
      text: 'アレン',
      reading: 'あれん',
      culture: 'fantasy-western',
      gender: 'male',
      tags: ['凛々しい'],
      note: '',
      status: 'published',
    },
  ],
  places: [
    {
      id: 'pl-001',
      kind: 'place',
      text: '宮浜市',
      reading: 'みやはまし',
      culture: 'ja-modern',
      place_type: 'city',
      tags: ['海辺'],
      note: '港町',
      status: 'published',
    },
    {
      id: 'pl-002',
      kind: 'place',
      text: '蒼月湖',
      reading: 'そうげつこ',
      culture: 'ja-modern',
      place_type: 'nature',
      tags: ['水辺'],
      note: 'カルデラ湖',
      status: 'published',
    },
    {
      id: 'pl-064',
      kind: 'place',
      text: '王都エルディア',
      reading: 'おうとえるでぃあ',
      culture: 'fantasy-western',
      place_type: 'city',
      tags: ['王族・貴族'],
      note: '王都',
      status: 'published',
    },
  ],
};

const mockPlaceParts: NameDataset['placeParts'] = {
  stems: [
    {
      id: 'st-001',
      text: '翠',
      reading: 'みどり',
      culture: 'ja-modern',
      tags: ['自然'],
      note: '',
    },
    {
      id: 'st-025',
      text: 'エルディア',
      reading: 'えるでぃあ',
      culture: 'fantasy-western',
      tags: ['王族・貴族'],
      note: '',
    },
  ],
  affixes: [
    {
      id: 'af-004',
      text: 'ヶ丘',
      reading: 'がおか',
      reading_variants: [],
      culture: 'ja-modern',
      place_type: 'district',
      position: 'suffix',
      tags: ['学園'],
      required_stem_tags: [],
      excluded_stem_tags: [],
    },
    {
      id: 'af-020',
      text: '王都',
      reading: 'おうと',
      reading_variants: [],
      culture: 'fantasy-western',
      place_type: 'city',
      position: 'prefix',
      tags: ['王族・貴族'],
      required_stem_tags: [],
      excluded_stem_tags: [],
    },
  ],
};

describe('site/src/lib/name-generator', () => {
  it('姓ロック・名ロックで片方だけ振り直しできる', () => {
    const initial = {
      surname: mockDataset.surnames[0],
      givenName: mockDataset.givenNames[0],
    };

    const rerollGiven = generatePerson(mockDataset, {
      current: initial,
      lockSurname: true,
      lockGivenName: false,
      rng: () => 0.99,
    });
    expect(rerollGiven?.surname.id).toBe('sn-001');
    expect(rerollGiven?.givenName.id).toBe('gn-002');

    const rerollSurname = generatePerson(mockDataset, {
      current: initial,
      lockSurname: false,
      lockGivenName: true,
      rng: () => 0.99,
    });
    expect(rerollSurname?.surname.id).toBe('sn-002');
    expect(rerollSurname?.givenName.id).toBe('gn-001');
  });

  it('文化圏フィルタ・和風姓×西洋名ミックス・コピー形式が正しく動作する', () => {
    // 異世界・西洋風同士は 名・姓（中黒区切り）かつカタカナのみなら冗長ルビなし
    const western = generatePerson(mockDataset, {
      filter: { culture: 'fantasy-western' },
      rng: () => 0,
    });
    expect(western?.surname.id).toBe('sn-105');
    expect(western?.givenName.id).toBe('gn-124');
    expect(formatPersonCopyText(western!, 'kakuyomu')).toBe('アレン・クレスト');
    expect(formatPersonCopyText(western!, 'reading')).toBe('アレン・クレスト（あれん・くれすと）');

    // 和風姓×西洋名ミックスは 姓 名（漢字姓のみルビ付き）
    const mix = generatePerson(mockDataset, {
      filter: { culture: 'ja-western-mix' },
      rng: () => 0,
    });
    expect(mix?.surname.culture).toBe('ja-modern');
    expect(mix?.givenName.culture).toBe('fantasy-western');
    expect(formatPersonCopyText(mix!, 'kakuyomu')).toBe('|彼津野《かづの》 アレン');

    // 西洋名・姓の Wiki 一致リンク
    const wikiIds = new Set(['アレン・クレスト']);
    expect(findMatchingWikiIdsForPerson(western!, wikiIds)).toEqual(['アレン・クレスト']);
  });

  it('地名合成（prefix / suffix とロック振り直し）が正しく動作する', () => {
    const jaComposed = generateComposedPlace(mockPlaceParts, {
      filter: { culture: 'ja-modern' },
      rng: () => 0,
    });
    expect(jaComposed?.text).toBe('翠ヶ丘');
    expect(jaComposed?.reading).toBe('みどりがおか');
    expect(formatSingleCopyText(jaComposed!, 'kakuyomu')).toBe('|翠ヶ丘《みどりがおか》');

    const fwComposed = generateComposedPlace(mockPlaceParts, {
      filter: { culture: 'fantasy-western' },
      rng: () => 0,
    });
    expect(fwComposed?.text).toBe('王都エルディア');
    expect(fwComposed?.reading).toBe('おうとえるでぃあ');
    expect(formatSingleCopyText(fwComposed!, 'kakuyomu')).toBe('|王都エルディア《おうとえるでぃあ》');
  });

  it('地名フィルタと横断検索（カタカナ・ひらがな統一）が正しく動作する', () => {
    const cities = filterPlaces(mockDataset.places, { placeType: 'city', culture: 'ja-modern' });
    expect(cities.map((c) => c.id)).toEqual(['pl-001']);

    const hits = searchNameRecords(mockDataset, 'ソウゲツ');
    expect(hits.map((h) => h.id)).toEqual(['pl-002']);

    const cand = { surname: mockDataset.surnames[0], givenName: mockDataset.givenNames[0] };
    expect(formatPersonCopyText(cand, 'kakuyomu')).toBe('|彼津野《かづの》 |蒼真《そうま》');
    expect(formatPersonCopyText(cand, 'plain')).toBe('彼津野 蒼真');
    expect(formatPersonCopyText(cand, 'reading')).toBe('彼津野 蒼真（かづの そうま）');

    expect(formatSingleCopyText(mockDataset.places[0], 'kakuyomu')).toBe('|宮浜市《みやはまし》');
    expect(formatSingleCopyText(mockDataset.places[0], 'plain')).toBe('宮浜市');
    expect(formatSingleCopyText(mockDataset.places[0], 'reading')).toBe('宮浜市（みやはまし）');

    const wikiIds = new Set(['彼津野蒼真', '彼津野', '宮浜市', '真神']);
    const aliasMap = new Map<string, string>([
      ['蒼真', '真神'],
      ['蒼月湖', '宮浜市'],
    ]);
    expect(findMatchingWikiIdsForPerson(cand, wikiIds, aliasMap)).toEqual([
      '彼津野蒼真',
      '彼津野',
      '真神',
    ]);
    expect(findMatchingWikiId('宮浜市', wikiIds, aliasMap)).toBe('宮浜市');
    expect(findMatchingWikiId('蒼月湖', wikiIds, aliasMap)).toBe('宮浜市');
    expect(findMatchingWikiId('未登録地名', wikiIds, aliasMap)).toBeNull();
  });

  describe('戸籍漢字判定（名のみへ限定・Issue #393）', () => {
    const kuDataset: Pick<NameDataset, 'surnames' | 'givenNames'> = {
      surnames: [
        {
          id: 'sn-u1',
          kind: 'surname',
          text: '蟒蛇', // 戸籍の名には使えない字を含む姓
          reading: 'うわばみ',
          culture: 'ja-modern',
          tags: ['古風'],
          note: '',
          status: 'published',
        },
        {
          id: 'sn-u2',
          kind: 'surname',
          text: '佐藤', // 常用漢字のみの姓
          reading: 'さとう',
          culture: 'ja-modern',
          tags: ['現代的'],
          note: '',
          status: 'published',
        },
      ],
      givenNames: [
        {
          id: 'gn-ok',
          kind: 'given_name',
          text: '蒼真',
          reading: 'そうま',
          culture: 'ja-modern',
          gender: 'male',
          tags: ['現代的'],
          note: '',
          status: 'published',
          kanjiUsability: { usable: true, unusableChars: [] },
        },
        {
          id: 'gn-ng',
          kind: 'given_name',
          text: '朧月',
          reading: 'ろうげつ',
          culture: 'ja-modern',
          gender: 'male',
          tags: ['古風'],
          note: '',
          status: 'published',
          kanjiUsability: { usable: false, unusableChars: ['朧'] },
        },
      ],
    };

    it('姓が使用不可文字を含み名が使用可能な場合、「使用可のみ」で生成できる', () => {
      const onlyUnusableSurname: Pick<NameDataset, 'surnames' | 'givenNames'> = {
        surnames: [kuDataset.surnames[0]],
        givenNames: [kuDataset.givenNames[0]],
      };
      const res = generatePerson(onlyUnusableSurname, {
        filter: { kanjiUsability: 'usable' },
        rng: () => 0,
      });
      expect(res).not.toBeNull();
      expect(res?.surname.text).toBe('蟒蛇');
      expect(res?.givenName.text).toBe('蒼真');
    });

    it('姓が使用可能で名が使用不可文字を含む場合、「使用可のみ」では生成されない', () => {
      const onlyUnusableGiven: Pick<NameDataset, 'surnames' | 'givenNames'> = {
        surnames: [kuDataset.surnames[1]],
        givenNames: [kuDataset.givenNames[1]],
      };
      const res = generatePerson(onlyUnusableGiven, {
        filter: { kanjiUsability: 'usable' },
        rng: () => 0,
      });
      expect(res).toBeNull();
    });

    it('「不可の字を含む」では名に使用不可文字を含む候補のみ生成され、姓だけ使用不可の候補は満たさない', () => {
      const onlyUsableGiven: Pick<NameDataset, 'surnames' | 'givenNames'> = {
        surnames: [kuDataset.surnames[0]], // 姓だけ使用不可
        givenNames: [kuDataset.givenNames[0]], // 名は使用可
      };
      expect(
        generatePerson(onlyUsableGiven, { filter: { kanjiUsability: 'unusable' }, rng: () => 0 }),
      ).toBeNull();

      const res = generatePerson(kuDataset, {
        filter: { kanjiUsability: 'unusable' },
        rng: () => 0,
      });
      expect(res).not.toBeNull();
      expect(res?.givenName.id).toBe('gn-ng');
      expect(res?.givenName.kanjiUsability?.usable).toBe(false);
    });

    it('姓だけ振り直す場合も、固定中の名が条件を満たしていれば生成できる', () => {
      const current = { surname: kuDataset.surnames[0], givenName: kuDataset.givenNames[0] };
      const rerolled = generatePerson(kuDataset, {
        filter: { kanjiUsability: 'usable' },
        current,
        lockSurname: false,
        lockGivenName: true,
        rng: () => 0.99,
      });
      expect(rerolled?.surname.id).toBe('sn-u2');
      expect(rerolled?.givenName.id).toBe('gn-ok');

      // 固定中の名が条件を満たさない場合は null
      const invalidLock = generatePerson(kuDataset, {
        filter: { kanjiUsability: 'unusable' },
        current,
        lockSurname: false,
        lockGivenName: true,
        rng: () => 0,
      });
      expect(invalidLock).toBeNull();
    });
  });

  describe('地名3モード・接辞選択・読み揺れ・相性（Issue #393）', () => {
    const richParts: NameDataset['placeParts'] = {
      stems: [
        { id: 'st-001', text: '翠', reading: 'みどり', culture: 'ja-modern', tags: ['自然'], note: '' },
        { id: 'st-004', text: '星見', reading: 'ほしみ', culture: 'ja-modern', tags: ['星・空'], note: '' },
        { id: 'st-010', text: '霧島', reading: 'きりしま', culture: 'ja-modern', tags: ['山間'], note: '' },
        { id: 'st-011', text: '汐見', reading: 'しおみ', culture: 'ja-modern', tags: ['海辺'], note: '' },
        { id: 'st-025', text: 'エルディア', reading: 'えるでぃあ', culture: 'fantasy-western', tags: ['王族・貴族'], note: '' },
      ],
      affixes: [
        {
          id: 'af-001',
          text: '市',
          reading: 'し',
          reading_variants: [],
          culture: 'ja-modern',
          place_type: 'city',
          position: 'suffix',
          tags: ['現代的'],
          required_stem_tags: [],
          excluded_stem_tags: [],
        },
        {
          id: 'af-047',
          text: '峠',
          reading: 'とうげ',
          reading_variants: [],
          culture: 'ja-modern',
          place_type: 'nature',
          position: 'suffix',
          tags: ['山間'],
          required_stem_tags: [],
          excluded_stem_tags: [],
        },
        {
          id: 'af-048',
          text: '島',
          reading: 'しま',
          reading_variants: ['じま'],
          culture: 'ja-modern',
          place_type: 'nature',
          position: 'suffix',
          tags: ['海辺'],
          required_stem_tags: [],
          excluded_stem_tags: [],
        },
        {
          id: 'af-020',
          text: '王都',
          reading: 'おうと',
          reading_variants: [],
          culture: 'fantasy-western',
          place_type: 'city',
          position: 'prefix',
          tags: ['王族・貴族'],
          required_stem_tags: ['王族・貴族'],
          excluded_stem_tags: [],
        },
      ],
    };

    const placeDataset: Pick<NameDataset, 'places' | 'placeParts'> = {
      places: mockDataset.places,
      placeParts: richParts,
    };

    it('初期表示想定で結果1件と重複なし候補5件が生成でき、both で登録・合成の両方が出得る', () => {
      const oneReg = generatePlace(placeDataset, { mode: 'both', rng: () => 0.1 });
      const oneComp = generatePlace(placeDataset, { mode: 'both', rng: () => 0.9 });
      expect(oneReg?.source).toBe('registered');
      expect(oneComp?.source).toBe('composed');

      let seed = 0.07;
      const seqRng = () => {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
      };
      const batch = generatePlaceBatch(placeDataset, { mode: 'both', count: 5, rng: seqRng });
      expect(batch).toHaveLength(5);
      const uniqueKeys = new Set(batch.map((c) => `${c.text}|${c.reading}`));
      expect(uniqueKeys.size).toBe(5);
      expect(batch.some((c) => c.source === 'registered')).toBe(true);
      expect(batch.some((c) => c.source === 'composed')).toBe(true);
    });

    it('registered モードでは合成が出ず、compose モードでは登録抽出にならない', () => {
      const regBatch = generatePlaceBatch(placeDataset, { mode: 'registered', count: 5 });
      expect(regBatch.length).toBeGreaterThan(0);
      expect(regBatch.every((c) => c.source === 'registered')).toBe(true);

      const compBatch = generatePlaceBatch(placeDataset, { mode: 'compose', count: 5 });
      expect(compBatch.length).toBeGreaterThan(0);
      expect(compBatch.every((c) => c.source === 'composed')).toBe(true);
    });

    it('接辞「市」「峠」「王都（接頭辞）」の指定が正しく効き、登録地名一致も検知できる', () => {
      const city = generateComposedPlace(richParts, {
        filter: { affixKey: makeAffixKey('suffix', '市') },
        rng: () => 0,
      });
      expect(city?.text.endsWith('市')).toBe(true);

      const pass = generateComposedPlace(richParts, {
        filter: { affixKey: makeAffixKey('suffix', '峠') },
        rng: () => 0,
      });
      expect(pass?.text.endsWith('峠')).toBe(true);

      const capital = generatePlace(placeDataset, {
        mode: 'compose',
        filter: { affixKey: makeAffixKey('prefix', '王都') },
        rng: () => 0,
      });
      expect(capital?.text.startsWith('王都')).toBe(true);
      // mockDataset.places に「王都エルディア」が存在するため登録済み一致になる
      expect(capital?.isRegisteredMatch).toBe(true);

      const opts = getAvailableAffixOptions(richParts, { culture: 'fantasy-western', placeType: 'city' });
      expect(opts).toEqual([
        { key: 'prefix:王都', text: '王都', position: 'prefix', label: '王都（接頭辞）' },
      ]);
    });

    it('読みの揺れがある接辞で表記と読みが対応し、末尾重複禁止ルールが効く', () => {
      const islandAffix = richParts.affixes.find((a) => a.text === '島')!;
      const midori = richParts.stems.find((s) => s.text === '翠')!;
      const kirishima = richParts.stems.find((s) => s.text === '霧島')!;

      // 霧島×島 は末尾重複のため禁止
      expect(isStemCompatibleWithAffix(kirishima, islandAffix)).toBe(false);
      expect(isStemCompatibleWithAffix(midori, islandAffix)).toBe(true);

      // 汎用ルール: 星見×見 のような末尾一致も禁止
      const hoshimi = richParts.stems.find((s) => s.text === '星見')!;
      expect(
        isStemCompatibleWithAffix(hoshimi, {
          ...islandAffix,
          id: 'af-999',
          text: '見',
          reading: 'み',
          reading_variants: [],
        }),
      ).toBe(false);

      // 読みの揺れ（rng < 0.65 で主読み、>= 0.65 で variant）
      const primary = composePlace(midori, islandAffix, { rng: () => 0.1 });
      const variant = composePlace(midori, islandAffix, { rng: () => 0.9 });
      expect(primary.affixReading).toBe('しま');
      expect(primary.reading).toBe('みどりしま');
      expect(variant.affixReading).toBe('じま');
      expect(variant.reading).toBe('みどりじま');
    });

    it('語幹固定・接辞固定が効き、条件に合う候補がない場合に別文化圏・別種別へ黙ってフォールバックしない', () => {
      const initial = generateComposedPlace(richParts, {
        filter: { culture: 'ja-modern', placeType: 'nature' },
        rng: () => 0,
      });
      expect(initial).not.toBeNull();

      const rerollStem = generateComposedPlace(richParts, {
        filter: { culture: 'ja-modern', placeType: 'nature' },
        current: initial,
        lockStem: false,
        lockAffix: true,
        rng: () => 0.99,
      });
      expect(rerollStem?.affix.id).toBe(initial?.affix.id);

      // 異世界・西洋風 × station は richParts に存在しない → null を返す（別種別へフォールバックしない）
      const none = generateComposedPlace(richParts, {
        filter: { culture: 'fantasy-western', placeType: 'station' },
        rng: () => 0,
      });
      expect(none).toBeNull();

      const nonePlace = generatePlace(placeDataset, {
        mode: 'both',
        filter: { culture: 'ja-historical', placeType: 'station' },
        rng: () => 0,
      });
      expect(nonePlace).toBeNull();
    });
  });
});
