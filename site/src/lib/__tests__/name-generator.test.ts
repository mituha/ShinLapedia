import { describe, expect, it } from 'vitest';
import {
  filterPlaces,
  findMatchingWikiId,
  findMatchingWikiIdsForPerson,
  formatPersonCopyText,
  formatSingleCopyText,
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

  it('地名フィルタと横断検索（カタカナ・ひらがな統一）が正しく動作する', () => {
    const cities = filterPlaces(mockDataset.places, { placeType: 'city' });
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

    const wikiIds = new Set(['彼津野蒼真', '彼津野', '宮浜市']);
    expect(findMatchingWikiIdsForPerson(cand, wikiIds)).toEqual(['彼津野蒼真', '彼津野']);
    expect(findMatchingWikiId('宮浜市', wikiIds)).toBe('宮浜市');
    expect(findMatchingWikiId('未登録地名', wikiIds)).toBeNull();
  });
});
