import { describe, expect, it } from 'vitest';
import { nameRecordSchema, nameTagsConfigSchema } from '../../schema/name.js';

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
});
