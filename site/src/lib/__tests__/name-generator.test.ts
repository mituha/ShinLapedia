import { describe, expect, it } from 'vitest';
import {
  filterPlaces,
  findMatchingWikiId,
  findMatchingWikiIdsForPerson,
  formatPersonCopyText,
  formatSingleCopyText,
  generateComposedPlace,
  generatePerson,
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
      culture: 'ja-modern',
      place_type: 'district',
      position: 'suffix',
      tags: ['学園'],
    },
    {
      id: 'af-020',
      text: '王都',
      reading: 'おうと',
      culture: 'fantasy-western',
      place_type: 'city',
      position: 'prefix',
      tags: ['王族・貴族'],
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
});
