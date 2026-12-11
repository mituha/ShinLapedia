import { describe, expect, it } from 'vitest';
import { nameRecordSchema, nameTagsConfigSchema, placePartsConfigSchema } from '../../schema/name.js';

describe('schema/name', () => {
  it('姓・名・地名の正常なレコードをパースできる', () => {
    const surname = nameRecordSchema.parse({
      id: 'sn-001',
      kind: 'surname',
      text: '彼津野',
      reading: 'かづの',
      tags: ['古風'],
    });
    expect(surname.kind).toBe('surname');
    expect(surname.status).toBe('published');

    const given = nameRecordSchema.parse({
      id: 'gn-001',
      kind: 'given_name',
      text: '蒼真',
      reading: 'そうま',
      gender: 'male',
      tags: ['現代的'],
    });
    expect(given.kind === 'given_name' && given.gender).toBe('male');

    const place = nameRecordSchema.parse({
      id: 'pl-001',
      kind: 'place',
      text: '宮浜市',
      reading: 'みやはまし',
      place_type: 'city',
      tags: ['海辺'],
    });
    expect(place.kind === 'place' && place.place_type).toBe('city');
  });

  it('カタカナ読みや不正な ID、gender 欠落の given_name を拒否する', () => {
    expect(() =>
      nameRecordSchema.parse({
        id: 'bad-id',
        kind: 'surname',
        text: '蒼井',
        reading: 'あおい',
        tags: ['現代的'],
      }),
    ).toThrow();

    expect(() =>
      nameRecordSchema.parse({
        id: 'sn-002',
        kind: 'surname',
        text: '蒼井',
        reading: 'アオイ',
        tags: ['現代的'],
      }),
    ).toThrow();

    expect(() =>
      nameRecordSchema.parse({
        id: 'gn-002',
        kind: 'given_name',
        text: '蒼',
        reading: 'あおい',
        tags: ['現代的'],
      }),
    ).toThrow();
  });

  it('tags.yaml スキーマが正常に動作する', () => {
    const cfg = nameTagsConfigSchema.parse({
      tags: [{ name: '古風', group: '印象・雰囲気', description: '伝統的な響き' }],
    });
    expect(cfg.tags).toHaveLength(1);
  });

  it('新文化圏（fantasy-western / ja-historical）と place-parts.yaml スキーマをパースできる', () => {
    const fw = nameRecordSchema.parse({
      id: 'gn-124',
      kind: 'given_name',
      text: 'アレン',
      reading: 'あれん',
      culture: 'fantasy-western',
      gender: 'male',
      tags: ['凛々しい'],
    });
    expect(fw.culture).toBe('fantasy-western');

    const jh = nameRecordSchema.parse({
      id: 'sn-135',
      kind: 'surname',
      text: '近衛',
      reading: 'このえ',
      culture: 'ja-historical',
      tags: ['王族・貴族'],
    });
    expect(jh.culture).toBe('ja-historical');

    const parts = placePartsConfigSchema.parse({
      stems: [
        {
          id: 'st-001',
          text: 'エルディア',
          reading: 'えるでぃあ',
          culture: 'fantasy-western',
          tags: ['王族・貴族'],
        },
      ],
      affixes: [
        {
          id: 'af-001',
          text: '王都',
          reading: 'おうと',
          culture: 'fantasy-western',
          place_type: 'city',
          position: 'prefix',
          tags: ['王族・貴族'],
        },
      ],
    });
    expect(parts.stems).toHaveLength(1);
    expect(parts.affixes[0]?.position).toBe('prefix');
  });
});
